import { PosBackendClient } from "../api/client.js";
import { AgentDevicesApi } from "../api/devices.js";
import { AgentJobsApi } from "../api/jobs.js";
import { loadAgentConfig, StructuredLogger } from "../config/settings.js";
import { EscposCashDrawerAdapter } from "../devices/cash-drawer/escpos-cash-drawer.js";
import type {
  CashDrawerOpenResult,
  CashDrawerPulseConfig,
} from "../devices/cash-drawer/cash-drawer.interface.js";
import { DeviceDiscoveryService } from "../devices/discovery/device-discovery-service.js";
import { ReceiptPrintService } from "../printing/print-service.js";
import { QueueJobProcessor } from "../queue/job-processor.js";
import { LocalQueueService } from "../queue/local-queue.js";
import { CredentialStore } from "../security/credentials.js";
import { AGENT_NAME } from "../shared/constants.js";
import type {
  AgentConnectionStatus,
  AgentCredentialsRecord,
  AgentJobPayload,
  AgentRuntimeConfig,
  AgentStatusSnapshot,
  DiscoveredDevice,
  PrintExecutionResult,
  ReceiptPaperWidthMm,
  TestPrintResult,
} from "../shared/types.js";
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
  private readonly credentialsStore: CredentialStore;
  private readonly backendClient: PosBackendClient | null;
  private readonly devicesApi: AgentDevicesApi | null;
  private readonly jobsApi: AgentJobsApi | null;
  private readonly registration: AgentRegistrationService;
  private readonly heartbeat: AgentHeartbeatService;
  private readonly polling: AgentPollingService;
  private readonly jobProcessor: QueueJobProcessor;

  private status: AgentConnectionStatus = "UNPAIRED";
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
    this.credentialsStore = new CredentialStore(
      this.queue.getDatabase(),
      this.config.logDir,
    );

    this.backendClient = this.config.backendBaseUrl
      ? new PosBackendClient(this.config.backendBaseUrl, this.config.logDir)
      : null;
    this.devicesApi = this.backendClient
      ? new AgentDevicesApi(this.backendClient)
      : null;
    this.jobsApi = this.backendClient
      ? new AgentJobsApi(this.backendClient)
      : null;

    this.registration = new AgentRegistrationService(
      this.credentialsStore,
      this.devicesApi,
      this.config.logDir,
    );

    this.jobProcessor = new QueueJobProcessor(
      this.queue,
      async (payload) => {
        const res = await this.executeJobPayload(payload);
        return res as unknown as Record<string, unknown>;
      },
      this.jobsApi,
      () => this.registration.getCurrentCredentials()?.agentToken ?? null,
      this.config.logDir,
    );

    this.heartbeat = new AgentHeartbeatService(
      this.devicesApi,
      () => {
        const creds = this.registration.getCurrentCredentials();
        return creds
          ? { deviceId: creds.deviceId, agentToken: creds.agentToken }
          : null;
      },
      () => this.getStatusSnapshot(),
      (healthy) => {
        const currentCreds = this.registration.getCurrentCredentials();
        if (!currentCreds) {
          this.status = "UNPAIRED";
          return;
        }
        this.status = healthy ? "ONLINE" : "DEGRADED";
      },
      this.config.logDir,
    );

    this.polling = new AgentPollingService(
      this.jobsApi,
      this.queue,
      () => {
        const creds = this.registration.getCurrentCredentials();
        return creds
          ? { agentToken: creds.agentToken, terminalId: creds.terminalId }
          : null;
      },
      () => this.jobProcessor.processNextEligibleJob(),
      (err) => {
        const creds = this.registration.getCurrentCredentials();
        if (creds) {
          this.status = "OFFLINE";
        }
        this.logger.warn("Polling error while communicating with POS backend", {
          error: err instanceof Error ? err.message : String(err),
        });
      },
      this.config.idlePollIntervalMs,
      this.config.activePollIntervalMs,
      this.config.logDir,
    );
  }

  public async start(): Promise<void> {
    if (this.running) {
      this.logger.warn("Agent start called while already running");
      return;
    }

    this.running = true;
    const recoveredCount = this.queue.recoverOnStartup();
    const devices = await this.discovery.discoverAll(true);
    const creds = this.registration.getCurrentCredentials();

    if (!creds) {
      this.status = "UNPAIRED";
    } else if (this.config.backendBaseUrl) {
      this.status = "CONNECTING";
    } else {
      this.status = "OFFLINE";
    }

    this.logger.info("POS Hardware Agent starting", {
      agentName: AGENT_NAME,
      version: this.config.agentVersion,
      pid: process.pid,
      platform: process.platform,
      dataDir: this.config.dataDir,
      hasBackendUrl: Boolean(this.config.backendBaseUrl),
      paired: Boolean(creds),
      idleHeartbeatMs: this.config.heartbeatIntervalMs,
      idlePollMs: this.config.idlePollIntervalMs,
      recoveredUncertainJobs: recoveredCount,
      discoveredDevicesCount: devices.length,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      status: this.status,
    });

    if (creds && this.devicesApi && this.config.backendBaseUrl) {
      // Only fire background timers on idle/active schedule; avoid extra startup cloud calls when idle
      this.heartbeat.start(this.config.heartbeatIntervalMs);
      this.polling.start(
        this.config.idlePollIntervalMs,
        this.config.activePollIntervalMs,
      );
    }
  }

  public async stop(reason: string): Promise<void> {
    if (!this.running) {
      return;
    }

    this.logger.info("POS Hardware Agent stopping", {
      reason,
      pid: process.pid,
    });
    this.heartbeat.stop();
    this.polling.stop();
    this.running = false;
    this.queue.close();
  }

  public getQueueService(): LocalQueueService {
    return this.queue;
  }

  public getDiscoveryService(): DeviceDiscoveryService {
    return this.discovery;
  }

  public async pairAgent(pairingCode: string): Promise<AgentCredentialsRecord> {
    const record = await this.registration.pairWithCode(pairingCode);
    this.status = this.config.backendBaseUrl ? "ONLINE" : "OFFLINE";

    if (this.devicesApi && this.config.backendBaseUrl) {
      try {
        await this.devicesApi.syncDiscoveredDevices(
          record.agentToken,
          record.deviceId,
          record.terminalId,
          this.discovery.getSelectedPrinterId(),
          this.discovery.getDiscoveredDevices(),
        );
      } catch (err) {
        this.logger.warn("Post-pairing device sync failed", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
      this.heartbeat.start(this.config.heartbeatIntervalMs);
      this.polling.start(
        this.config.idlePollIntervalMs,
        this.config.activePollIntervalMs,
      );
    }

    return record;
  }

  public unpairAgent(): void {
    this.heartbeat.stop();
    this.polling.stop();
    this.registration.unpair();
    this.status = "UNPAIRED";
  }

  public async syncOnce(): Promise<{
    heartbeatSent: boolean;
    importedJobs: number;
  }> {
    const heartbeatSent = await this.heartbeat.sendOnce();
    const importedJobs = await this.polling.pollAndDrainOnce();
    return { heartbeatSent, importedJobs };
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

  public async openCashDrawer(
    deviceId?: string,
    pulseConfig?: CashDrawerPulseConfig,
    jobId?: string,
  ): Promise<CashDrawerOpenResult> {
    const adapter = await this.discovery.resolvePrinterAdapter(deviceId);
    const drawerAdapter = new EscposCashDrawerAdapter(
      adapter,
      this.config.logDir,
    );
    return drawerAdapter.openDrawer(pulseConfig, jobId);
  }

  public async executeJobPayload(
    payload: AgentJobPayload,
    deviceId?: string,
  ): Promise<PrintExecutionResult | CashDrawerOpenResult> {
    if (payload.type === "OPEN_CASH_DRAWER") {
      const pulseConfig: CashDrawerPulseConfig = {
        pin: payload.drawerPin === 5 ? 5 : 2,
        onTimeMs:
          typeof payload.pulseOnMs === "number" ? payload.pulseOnMs : undefined,
        offTimeMs:
          typeof payload.pulseOffMs === "number"
            ? payload.pulseOffMs
            : undefined,
      };
      return this.openCashDrawer(deviceId, pulseConfig, payload.jobId);
    }

    const adapter = await this.discovery.resolvePrinterAdapter(deviceId);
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

    const result = await this.executeJobPayload(sampleJob, deviceId);
    return result as PrintExecutionResult;
  }

  public getStatusSnapshot(): AgentStatusSnapshot {
    const counts = this.queue.getCounts();
    const discovered = this.discovery.getDiscoveredDevices();
    const creds = this.registration.getCurrentCredentials();
    return {
      agentName: AGENT_NAME,
      agentVersion: this.config.agentVersion,
      pid: process.pid,
      startedAt: this.startedAt,
      connectionStatus: this.status,
      paired: Boolean(creds),
      deviceId: creds?.deviceId ?? null,
      storeId: creds?.storeId ?? null,
      terminalId: creds?.terminalId ?? null,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      discoveredDevicesCount: discovered.length,
      pendingJobsCount: counts.received + counts.processing,
      failedJobsCount: counts.failed,
      uncertainJobsCount: counts.uncertain,
      lastHeartbeatAt: this.heartbeat.getLastHeartbeatAt(),
      lastPollAt: this.polling.getLastPollAt(),
    };
  }
}
