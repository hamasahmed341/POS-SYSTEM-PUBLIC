import { loadAgentConfig, StructuredLogger } from "../config/settings.js";
import { EscposCashDrawerAdapter } from "../devices/cash-drawer/escpos-cash-drawer.js";
import type {
  CashDrawerOpenResult,
  CashDrawerPulseConfig,
} from "../devices/cash-drawer/cash-drawer.interface.js";
import { DeviceDiscoveryService } from "../devices/discovery/device-discovery-service.js";
import { ReceiptPrintService } from "../printing/print-service.js";
import { LocalQueueService } from "../queue/local-queue.js";
import { AGENT_NAME } from "../shared/constants.js";
import type {
  AgentConnectionStatus,
  AgentJobPayload,
  AgentRuntimeConfig,
  AgentStatusSnapshot,
  DiscoveredDevice,
  PrintExecutionResult,
  ReceiptPaperWidthMm,
  TestPrintResult,
} from "../shared/types.js";

export class AgentManager {
  private readonly config: AgentRuntimeConfig;
  private readonly logger: StructuredLogger;
  private readonly startedAt: string;
  private readonly queue: LocalQueueService;
  private readonly discovery: DeviceDiscoveryService;
  private readonly printService: ReceiptPrintService;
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
  }

  public async start(): Promise<void> {
    if (this.running) {
      this.logger.warn("Agent start called while already running");
      return;
    }

    this.running = true;
    const recoveredCount = this.queue.recoverOnStartup();
    await this.discovery.discoverAll(true);
    this.status = this.config.backendBaseUrl ? "CONNECTING" : "UNPAIRED";

    this.logger.info("POS Hardware Agent starting", {
      agentName: AGENT_NAME,
      version: this.config.agentVersion,
      pid: process.pid,
      platform: process.platform,
      dataDir: this.config.dataDir,
      hasBackendUrl: Boolean(this.config.backendBaseUrl),
      recoveredUncertainJobs: recoveredCount,
      discoveredDevicesCount: this.discovery.getDiscoveredDevices().length,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      status: this.status,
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
    this.queue.close();
  }

  public getQueueService(): LocalQueueService {
    return this.queue;
  }

  public getDiscoveryService(): DeviceDiscoveryService {
    return this.discovery;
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
      const drawerRes = await this.openCashDrawer(
        deviceId,
        pulseConfig,
        payload.jobId,
      );
      return drawerRes;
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
    return {
      agentName: AGENT_NAME,
      agentVersion: this.config.agentVersion,
      pid: process.pid,
      startedAt: this.startedAt,
      connectionStatus: this.status,
      paired: false,
      storeId: null,
      terminalId: null,
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      discoveredDevicesCount: discovered.length,
      pendingJobsCount: counts.received + counts.processing,
      failedJobsCount: counts.failed,
      uncertainJobsCount: counts.uncertain,
    };
  }
}
