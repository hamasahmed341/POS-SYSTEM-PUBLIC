import { PosBackendClient } from "../api/client.js";
import { AgentDevicesApi } from "../api/devices.js";
import { AgentJobsApi } from "../api/jobs.js";
import { loadAgentConfig, StructuredLogger } from "../config/settings.js";
import type { CashDrawerAdapter } from "../devices/cash-drawer/cash-drawer.interface.js";
import { EscposCashDrawerAdapter } from "../devices/cash-drawer/escpos-cash-drawer.js";
import { DeviceDiscoveryService } from "../devices/discovery/device-discovery-service.js";
import type { PrinterAdapter } from "../devices/printers/printer.interface.js";
import {
  DiagnosticsService,
  type DiagnosticsBundle,
} from "../diagnostics/diagnostics-service.js";
import { ReceiptPrintService } from "../printing/print-service.js";
import { JobProcessor } from "../queue/job-processor.js";
import { LocalQueueService } from "../queue/local-queue.js";
import { CredentialStore } from "../security/credentials.js";
import { SecureLocalBridgeServer } from "../security/local-bridge.js";
import { AGENT_NAME } from "../shared/constants.js";
import type {
  AgentConnectionStatus,
  AgentCredentialsRecord,
  AgentJobPayload,
  AgentRuntimeConfig,
  AgentStatusSnapshot,
  DiscoveredDevice,
  LocalJobHistoryEntry,
  LocalQueueJobRecord,
  PrintExecutionResult,
  ReceiptPaperWidthMm,
  TestPrintResult,
} from "../shared/types.js";
import { ConnectionStateMachine } from "./connection.js";
import { AgentHeartbeatService } from "./heartbeat.js";
import { AgentPollingService } from "./polling.js";
import { AgentRegistrationService } from "./registration.js";

export class AgentManager {
  private readonly config: AgentRuntimeConfig;
  private readonly logger: StructuredLogger;
  private readonly startedAt: string;
  private readonly queue: LocalQueueService;
  private readonly discovery: DeviceDiscoveryService;
  private readonly printService: ReceiptPrintService;
  private readonly credentials: CredentialStore;
  private readonly connection: ConnectionStateMachine;
  private readonly backendClient: PosBackendClient | null;
  private readonly devicesApi: AgentDevicesApi | null;
  private readonly jobsApi: AgentJobsApi | null;
  private readonly registration: AgentRegistrationService | null;
  private readonly processor: JobProcessor;
  private readonly heartbeat: AgentHeartbeatService;
  private readonly polling: AgentPollingService;
  private readonly bridge: SecureLocalBridgeServer;
  private readonly diagnostics: DiagnosticsService;
  private running = false;

  constructor() {
    this.config = loadAgentConfig();
    this.logger = new StructuredLogger(this.config.logDir, "AgentManager");
    this.startedAt = new Date().toISOString();

    this.queue = new LocalQueueService(this.config.dataDir, this.config.logDir);
    this.discovery = new DeviceDiscoveryService(
      this.queue.getDatabase(),
      this.config.logDir,
    );
    this.printService = new ReceiptPrintService(this.config.logDir);
    this.credentials = new CredentialStore(
      this.queue.getDatabase(),
      this.config.logDir,
    );
    this.diagnostics = new DiagnosticsService(
      this.config.dataDir,
      this.config.logDir,
      this.queue,
      this.discovery,
    );

    const initialCreds = this.credentials.getCredentials();
    const initialStatus: AgentConnectionStatus = initialCreds
      ? this.config.backendBaseUrl
        ? "DEGRADED"
        : "OFFLINE"
      : "UNPAIRED";
    this.connection = new ConnectionStateMachine(
      initialStatus,
      this.config.logDir,
    );

    if (this.config.backendBaseUrl) {
      this.backendClient = new PosBackendClient(
        this.config.backendBaseUrl,
        this.config.logDir,
      );
      this.devicesApi = new AgentDevicesApi(this.backendClient);
      this.jobsApi = new AgentJobsApi(this.backendClient);
      this.registration = new AgentRegistrationService(
        this.credentials,
        this.devicesApi,
        this.config.logDir,
      );
    } else {
      this.backendClient = null;
      this.devicesApi = null;
      this.jobsApi = null;
      this.registration = null;
    }

    this.processor = new JobProcessor(
      {
        queue: this.queue,
        printService: this.printService,
        resolvePrinterAdapter: (deviceId?: string) =>
          this.resolvePrinterAdapter(deviceId),
        resolveCashDrawerAdapter: (deviceId?: string) =>
          this.resolveCashDrawerAdapter(deviceId),
        jobsApi: this.jobsApi,
        getAgentToken: () =>
          this.credentials.getCredentials()?.agentToken ?? null,
        isBackendOnline: () => this.connection.getStatus() === "ONLINE",
        onBackendSuccess: () =>
          this.connection.recordBackendSuccess("api_call_succeeded"),
        onBackendFailure: (reason: string, err: unknown) =>
          this.handleBackendError(reason, err),
        recordHistorySynced: (jobId: string, eventType: string) => {
          this.queue.recordHistory({
            jobId,
            jobType: "SYNC_REPORT",
            source: "RECONNECTION_SYNC",
            status: "SYNCED",
            attempts: 1,
            syncStatus: "SYNCED",
            detail: `Synced ${eventType} report to POS backend`,
          });
        },
      },
      this.config.logDir,
    );

    this.heartbeat = new AgentHeartbeatService(
      this.devicesApi,
      () => {
        const c = this.credentials.getCredentials();
        return c ? { deviceId: c.deviceId, agentToken: c.agentToken } : null;
      },
      () => this.getStatusSnapshot(),
      (healthy: boolean) => {
        if (healthy) {
          this.connection.recordBackendSuccess("heartbeat_ack");
        } else {
          this.connection.recordBackendFailure(
            "heartbeat_failed",
            "Heartbeat check failed",
            this.queue.getPendingSyncReportsCount() > 0,
          );
        }
      },
      this.config.logDir,
    );

    this.polling = new AgentPollingService(
      this.queue,
      this.processor,
      this.jobsApi,
      () => this.credentials.getCredentials()?.agentToken ?? null,
      () => this.credentials.getCredentials() !== null,
      () => this.connection.getStatus() === "ONLINE",
      () => this.connection.recordBackendSuccess("poll_succeeded"),
      (reason: string, err: unknown) => this.handleBackendError(reason, err),
      {
        idlePollIntervalMs: this.config.idlePollIntervalMs,
        activePollIntervalMs: this.config.activePollIntervalMs,
      },
      this.config.logDir,
    );

    this.bridge = new SecureLocalBridgeServer(
      this.config.bridge,
      () => {
        if (this.config.bridge.authToken) {
          return this.config.bridge.authToken;
        }
        const paired = this.credentials.getCredentials();
        return paired?.bridgeToken ?? paired?.agentToken ?? null;
      },
      this.queue,
      async () => {
        await this.processor.drainLocalQueue();
      },
      this.config.logDir,
    );
  }

  private handleBackendError(reason: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    const isAuthRejected = /\b(401|403)\b/.test(message);

    if (isAuthRejected) {
      this.logger.warn(
        "POS backend rejected agent credential; re-pairing may be required",
        {
          reason,
          error: message,
        },
      );
      this.connection.transitionTo(
        "DEGRADED",
        `${reason}_auth_rejected`,
        "Agent credential rejected by POS backend (401/403)",
      );
      return;
    }

    this.connection.recordBackendFailure(
      reason,
      message,
      this.queue.getPendingSyncReportsCount() > 0,
    );
  }

  private async resolvePrinterAdapter(
    deviceId?: string,
  ): Promise<PrinterAdapter> {
    return this.discovery.resolvePrinterAdapter(deviceId);
  }

  private async resolveCashDrawerAdapter(
    deviceId?: string,
  ): Promise<CashDrawerAdapter> {
    const printerAdapter = await this.resolvePrinterAdapter(deviceId);
    return new EscposCashDrawerAdapter(printerAdapter, this.config.logDir);
  }

  public async start(): Promise<void> {
    if (this.running) {
      this.logger.warn("Agent start called while already running");
      return;
    }

    this.running = true;
    const recoveredCount = this.queue.recoverOnStartup();
    await this.discovery.discoverAll(true);

    // Process any already-persisted local jobs immediately even before cloud sync
    await this.processor.drainLocalQueue();

    await this.bridge.start();

    const creds = this.credentials.getCredentials();
    if (!creds) {
      this.connection.markUnpaired("no_credentials");
    } else if (!this.config.backendBaseUrl) {
      this.connection.transitionTo("OFFLINE", "no_backend_url_configured");
    } else {
      this.heartbeat.start(this.config.idleHeartbeatIntervalMs);
      this.polling.start();
    }

    this.logger.info("POS Hardware Agent starting", {
      agentName: AGENT_NAME,
      version: this.config.agentVersion,
      pid: process.pid,
      platform: process.platform,
      dataDir: this.config.dataDir,
      hasBackendUrl: Boolean(this.config.backendBaseUrl),
      paired: Boolean(creds),
      recoveredUncertainJobs: recoveredCount,
      discoveredDevicesCount: this.discovery.getDiscoveredDevices().length,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      bridgeListening: this.bridge.isListening(),
      status: this.connection.getStatus(),
    });
  }

  public async stop(reason: string): Promise<void> {
    if (!this.running) {
      return;
    }

    this.logger.info("POS Hardware Agent stopping", {
      reason,
      pid: process.pid,
    });
    this.running = false;
    this.polling.stop();
    this.heartbeat.stop();
    await this.bridge.stop();
    this.queue.close();
  }

  public getQueueService(): LocalQueueService {
    return this.queue;
  }

  public getDiscoveryService(): DeviceDiscoveryService {
    return this.discovery;
  }

  public getBridgeServer(): SecureLocalBridgeServer {
    return this.bridge;
  }

  public async pairWithCode(
    pairingCode: string,
  ): Promise<AgentCredentialsRecord> {
    if (!this.registration) {
      throw new Error(
        "POS_BACKEND_URL is not configured; cannot pair with POS backend",
      );
    }
    const paired = await this.registration.pairWithCode(pairingCode);
    this.connection.recordBackendSuccess("paired_with_backend");
    this.heartbeat.start(this.config.idleHeartbeatIntervalMs);
    this.polling.start();
    return paired;
  }

  public unpair(): void {
    this.polling.stop();
    this.heartbeat.stop();
    this.credentials.clearCredentials();
    this.connection.markUnpaired("unpaired_by_operator");
  }

  public async syncOnce(): Promise<void> {
    await this.processor.drainLocalQueue();
    if (this.credentials.getCredentials() && this.devicesApi) {
      await this.heartbeat.sendOnce();
    }
    await this.polling.runTick();
  }

  public retryOrReprintJob(jobId: string): LocalQueueJobRecord {
    return this.queue.retryOrReprintJob(jobId);
  }

  public async discoverDevices(
    includeMock = true,
  ): Promise<DiscoveredDevice[]> {
    return this.discovery.discoverAll(includeMock);
  }

  public selectPrinter(deviceId: string): DiscoveredDevice {
    return this.discovery.selectPrinter(deviceId);
  }

  public async runTestPrint(
    deviceId?: string,
    note?: string,
  ): Promise<TestPrintResult> {
    return this.discovery.runTestPrint(deviceId, note);
  }

  public async executeJobPayload(
    payload: AgentJobPayload,
    deviceId?: string,
  ): Promise<PrintExecutionResult> {
    const adapter = await this.resolvePrinterAdapter(deviceId);
    return this.printService.executePrintJob(payload, adapter);
  }

  public async printSampleReceipt(
    paperWidthMm: ReceiptPaperWidthMm = 80,
    deviceId?: string,
  ): Promise<PrintExecutionResult> {
    const sampleJob: AgentJobPayload = {
      jobId: `sample-receipt-${Date.now()}`,
      type: "PRINT_RECEIPT",
      paperWidthMm,
      receipt: {
        receiptNo: "POS-2026-00001",
        storeName: "Example Store",
        date: new Date().toISOString(),
        currency: "PKR",
        items: [
          {
            name: "Product A",
            quantity: "2",
            unitPrice: "500.00",
            total: "1000.00",
          },
        ],
        subtotal: "1000.00",
        discount: "0.00",
        tax: "0.00",
        total: "1000.00",
        paymentMethod: "CASH",
        paidAmount: "1000.00",
      },
      createdAt: new Date().toISOString(),
    };

    return this.executeJobPayload(sampleJob, deviceId);
  }

  public getJobHistory(limit = 50, jobId?: string): LocalJobHistoryEntry[] {
    return this.queue.listJobHistory(limit, jobId);
  }

  public getDiagnosticsBundle(): DiagnosticsBundle {
    return this.diagnostics.buildBundle(this.getStatusSnapshot());
  }

  public exportDiagnosticsBundle(): string {
    return this.diagnostics.exportBundleToFile(this.getStatusSnapshot());
  }

  public getStatusSnapshot(): AgentStatusSnapshot {
    const counts = this.queue.getCounts();
    const discovered = this.discovery.getDiscoveredDevices();
    const creds = this.credentials.getCredentials();
    const conn = this.connection.getSnapshot();

    return {
      agentName: AGENT_NAME,
      agentVersion: this.config.agentVersion,
      pid: process.pid,
      startedAt: this.startedAt,
      connectionStatus: conn.status,
      lastConnectionChangeAt: conn.lastChangedAt,
      lastOnlineAt: conn.lastOnlineAt,
      lastError: conn.lastError,
      paired: Boolean(creds),
      tenantId: creds?.tenantId ?? null,
      storeId: creds?.storeId ?? null,
      terminalId: creds?.terminalId ?? null,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      discoveredDevicesCount: discovered.length,
      pendingJobsCount: counts.received + counts.processing,
      failedJobsCount: counts.failed,
      uncertainJobsCount: counts.uncertain,
      pendingSyncReportsCount: counts.pendingSyncReports,
      bridgeListening: this.bridge.isListening(),
    };
  }
}
