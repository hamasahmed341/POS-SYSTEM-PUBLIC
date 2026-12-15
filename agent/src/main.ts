import * as readline from "node:readline";
import { HeartbeatService } from "./agent/heartbeat";
import {
  DEFAULT_LOCAL_BRIDGE_PORT,
  SecureLocalBridge,
} from "./agent/local-bridge";
import { OfflineSyncService } from "./agent/offline-sync";
import { JobPollingService } from "./agent/polling";
import { AgentRegistrationService } from "./agent/registration";
import { SqliteDatabase } from "./database/sqlite";
import { CashDrawerManager } from "./devices/cash-drawer";
import { DeviceDiscoveryService } from "./devices/discovery";
import { PrinterManager } from "./devices/printer";
import { PrintJobProcessor } from "./printing/print-job";
import { LocalQueue } from "./queue/local-queue";
import {
  DeviceCredentials,
  DeviceCredentialStore,
} from "./security/device-credentials";
import { logger } from "./shared/logger";
import {
  AgentLifecycleState,
  AgentRuntimeInfo,
  ConnectionState,
  IpcInboundCommand,
  IpcOutboundMessage,
  PrintReceiptJobPayload,
  ReceiptPayload,
} from "./shared/types";

const AGENT_VERSION = "0.1.0";
const HEARTBEAT_INTERVAL_MS = 120_000; // 2 minutes (reduced backend load)
const MIN_POLL_INTERVAL_MS = 5_000; // 5s when jobs are active
const MAX_POLL_INTERVAL_MS = 60_000; // 60s when idle
const DISABLE_CLOUD_POLLING =
  process.env.POS_AGENT_DISABLE_CLOUD_POLLING === "true";

let lifecycleState: AgentLifecycleState = "STARTING";
let connectionState: ConnectionState = "UNPAIRED";
let heartbeatTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let currentPollIntervalMs = MIN_POLL_INTERVAL_MS;
let isShuttingDown = false;

let sqliteDb: SqliteDatabase | null = null;
let localQueue: LocalQueue | null = null;
let discoveryService: DeviceDiscoveryService | null = null;
let printerManager: PrinterManager | null = null;
let cashDrawerManager: CashDrawerManager | null = null;
let printProcessor: PrintJobProcessor | null = null;
let credentialStore: DeviceCredentialStore | null = null;
let currentCreds: DeviceCredentials | null = null;
let latestSaleReceipt: ReceiptPayload | null = null;

let registrationService: AgentRegistrationService | null = null;
let heartbeatService: HeartbeatService | null = null;
let pollingService: JobPollingService | null = null;
let offlineSyncService: OfflineSyncService | null = null;
let localBridge: SecureLocalBridge | null = null;

function sendIpc(message: IpcOutboundMessage): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function captureLatestReceiptFromJob(jobId: string): void {
  if (!localQueue) return;
  const job = localQueue.getJobById(jobId);
  if (!job || job.type !== "PRINT_RECEIPT") return;
  try {
    const parsed = JSON.parse(job.payload) as PrintReceiptJobPayload;
    if (parsed?.receipt) {
      latestSaleReceipt = parsed.receipt;
      sendIpc({ type: "latest_sale_receipt", payload: latestSaleReceipt });
    }
  } catch {
    // Ignore malformed payload
  }
}

function getRuntimeInfo(): AgentRuntimeInfo {
  const queueStats = localQueue
    ? localQueue.getStats()
    : {
        pending: 0,
        claimed: 0,
        processing: 0,
        completed: 0,
        failed: 0,
        uncertain: 0,
      };

  return {
    version: AGENT_VERSION,
    pid: process.pid,
    platform: process.platform,
    arch: process.arch,
    lifecycle: lifecycleState,
    connection: connectionState,
    uptimeSeconds: Math.floor(process.uptime()),
    queueStats,
    selectedPrinterId: printerManager
      ? printerManager.getSelectedPrinterId()
      : null,
    discoveredDevicesCount: discoveryService
      ? discoveryService.getCachedDevices().length
      : 0,
    agentId: currentCreds?.agentId ?? null,
    storeId: currentCreds?.storeId ?? null,
    terminalId: currentCreds?.terminalId ?? null,
    storeName: currentCreds?.storeName ?? null,
    terminalName: currentCreds?.terminalName ?? null,
    localBridgePort: localBridge ? localBridge.getPort() : null,
    timestamp: new Date().toISOString(),
  };
}

function handleRevoked(): void {
  credentialStore?.clear();
  currentCreds = null;
  connectionState = "UNPAIRED";
  void localBridge?.stop();
  sendIpc({ type: "status", payload: getRuntimeInfo() });
}

async function runBackgroundTick(): Promise<{
  fetched: number;
  processed: number;
}> {
  let processed = 0;

  if (printProcessor) {
    while (true) {
      const report = await printProcessor.processNextPendingJob();
      if (!report) break;
      processed++;
      captureLatestReceiptFromJob(report.jobId);
      sendIpc({ type: "print_status", payload: report });
    }
  }

  if (!currentCreds) return { fetched: 0, processed };

  if (offlineSyncService) {
    await offlineSyncService.syncUnsyncedResults(currentCreds);
  }

  if (!DISABLE_CLOUD_POLLING && pollingService && currentCreds) {
    const res = await pollingService.pollAndProcessOnce(currentCreds);
    return {
      fetched: res.fetched,
      processed: processed + res.processed,
    };
  }

  return { fetched: 0, processed };
}

function scheduleNextPoll(delayMs?: number): void {
  if (isShuttingDown) return;
  if (pollTimer) clearTimeout(pollTimer);

  const waitMs = delayMs ?? currentPollIntervalMs;
  pollTimer = setTimeout(async () => {
    const { fetched, processed } = await runBackgroundTick();
    if (fetched > 0 || processed > 0) {
      currentPollIntervalMs = MIN_POLL_INTERVAL_MS;
    } else {
      currentPollIntervalMs = Math.min(
        MAX_POLL_INTERVAL_MS,
        currentPollIntervalMs * 2,
      );
    }
    scheduleNextPoll();
  }, waitMs);
}

async function handleCommand(rawLine: string): Promise<void> {
  const trimmed = rawLine.trim();
  if (!trimmed) return;

  let cmd: IpcInboundCommand;
  try {
    cmd = JSON.parse(trimmed) as IpcInboundCommand;
  } catch (err) {
    logger.warn("ipc", "Invalid JSON command received from parent", {
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  switch (cmd.type) {
    case "ping":
      sendIpc({
        type: "pong",
        id: cmd.id,
        payload: { timestamp: new Date().toISOString() },
      });
      break;
    case "get_status":
      sendIpc({ type: "status", id: cmd.id, payload: getRuntimeInfo() });
      break;
    case "get_queue_stats":
      if (localQueue) {
        sendIpc({
          type: "queue_stats",
          id: cmd.id,
          payload: localQueue.getStats(),
        });
      }
      break;
    case "get_latest_receipt":
      sendIpc({
        type: "latest_sale_receipt",
        id: cmd.id,
        payload: latestSaleReceipt,
      });
      break;
    case "discover_devices":
      if (discoveryService && printerManager) {
        const devices = await discoveryService.discoverAll(true);
        sendIpc({
          type: "devices",
          id: cmd.id,
          payload: {
            devices,
            selectedPrinterId: printerManager.getSelectedPrinterId(),
          },
        });
      }
      break;
    case "select_printer":
      if (printerManager && cmd.payload?.deviceId) {
        const selectedPrinterId = printerManager.setSelectedPrinterId(
          cmd.payload.deviceId,
        );
        sendIpc({
          type: "printer_selected",
          id: cmd.id,
          payload: { selectedPrinterId },
        });
        sendIpc({ type: "status", payload: getRuntimeInfo() });
      }
      break;
    case "test_print":
      if (discoveryService && printerManager) {
        const devices =
          discoveryService.getCachedDevices().length > 0
            ? discoveryService.getCachedDevices()
            : await discoveryService.discoverAll(true);
        const result = await printerManager.runTestPrint(
          devices,
          cmd.payload?.deviceId,
        );
        sendIpc({ type: "test_print_result", id: cmd.id, payload: result });
      }
      break;
    case "test_drawer":
      if (discoveryService && cashDrawerManager) {
        const devices =
          discoveryService.getCachedDevices().length > 0
            ? discoveryService.getCachedDevices()
            : await discoveryService.discoverAll(true);
        const result = await cashDrawerManager.testDrawer(
          devices,
          cmd.payload?.deviceId,
        );
        sendIpc({ type: "test_drawer_result", id: cmd.id, payload: result });
      }
      break;
    case "custom_print":
      if (localQueue && printProcessor && cmd.payload?.receipt) {
        const jobId = `ui-custom-${Date.now()}`;
        latestSaleReceipt = cmd.payload.receipt;
        localQueue.enqueue({
          jobId,
          terminalId: currentCreds?.terminalId ?? "local-ui",
          type: "PRINT_RECEIPT",
          payload: {
            receipt: cmd.payload.receipt,
            printerId: cmd.payload.printerId,
          },
        });
        const report = await printProcessor.processNextPendingJob();
        sendIpc({
          type: "custom_print_result",
          id: cmd.id,
          payload: {
            success: report?.status === "COMPLETED",
            deviceId: report?.deviceId ?? "unknown",
            message:
              report?.status === "COMPLETED"
                ? `Printed ${cmd.payload.receipt.receiptNo}`
                : (report?.error ?? "Custom print failed"),
            timestamp: new Date().toISOString(),
          },
        });
        sendIpc({ type: "status", payload: getRuntimeInfo() });
      }
      break;
    case "pair_agent":
      if (registrationService && discoveryService && localBridge) {
        try {
          const creds = await registrationService.pairWithCode(
            cmd.payload.backendUrl,
            cmd.payload.pairingCode,
          );
          currentCreds = creds;
          connectionState = "ONLINE";
          await localBridge.start(DEFAULT_LOCAL_BRIDGE_PORT);
          const devices =
            discoveryService.getCachedDevices().length > 0
              ? discoveryService.getCachedDevices()
              : await discoveryService.discoverAll(true);
          await registrationService.syncDevices(creds, devices).catch(() => {});
          const runtime = getRuntimeInfo();
          sendIpc({
            type: "pair_result",
            id: cmd.id,
            payload: { success: true, message: "Paired successfully", runtime },
          });
          sendIpc({ type: "status", payload: runtime });
          currentPollIntervalMs = MIN_POLL_INTERVAL_MS;
          scheduleNextPoll(1_000);
        } catch (err) {
          sendIpc({
            type: "pair_result",
            id: cmd.id,
            payload: {
              success: false,
              message: err instanceof Error ? err.message : String(err),
            },
          });
        }
      }
      break;
    case "unpair_agent":
      handleRevoked();
      break;
    case "list_failed_jobs":
      if (localQueue) {
        sendIpc({
          type: "failed_jobs",
          id: cmd.id,
          payload: { jobs: localQueue.listFailedJobs(25) },
        });
      }
      break;
    case "retry_job":
      if (localQueue && cmd.payload?.jobId) {
        localQueue.manualRetry(cmd.payload.jobId);
        await runBackgroundTick();
        sendIpc({
          type: "failed_jobs",
          id: cmd.id,
          payload: { jobs: localQueue.listFailedJobs(25) },
        });
        sendIpc({ type: "status", payload: getRuntimeInfo() });
      }
      break;
    case "shutdown":
      void shutdown("parent_command");
      break;
    default:
      logger.warn("ipc", "Unknown IPC command received");
  }
}

async function shutdown(reason: string): Promise<void> {
  if (isShuttingDown) return;
  isShuttingDown = true;
  lifecycleState = "STOPPING";

  logger.info("lifecycle", "Shutting down POS Hardware Agent sidecar", {
    reason,
  });

  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearTimeout(pollTimer);
  await localBridge?.stop();
  sqliteDb?.close();

  sendIpc({
    type: "shutting_down",
    payload: { reason, timestamp: new Date().toISOString() },
  });

  lifecycleState = "STOPPED";
  process.exit(0);
}

async function bootstrap(): Promise<void> {
  logger.info("lifecycle", "Starting POS Hardware Agent sidecar", {
    version: AGENT_VERSION,
    pid: process.pid,
    platform: process.platform,
    arch: process.arch,
    cloudPollingEnabled: !DISABLE_CLOUD_POLLING,
  });

  sqliteDb = new SqliteDatabase();
  localQueue = new LocalQueue(sqliteDb.db);
  localQueue.recoverInterruptedJobs();

  discoveryService = new DeviceDiscoveryService(sqliteDb.db);
  printerManager = new PrinterManager(sqliteDb.db);
  cashDrawerManager = new CashDrawerManager(sqliteDb.db, printerManager);
  credentialStore = new DeviceCredentialStore(sqliteDb.db);

  printProcessor = new PrintJobProcessor(
    localQueue,
    discoveryService,
    printerManager,
    cashDrawerManager,
    (report) => {
      captureLatestReceiptFromJob(report.jobId);
      sendIpc({ type: "print_status", payload: report });
    },
  );

  registrationService = new AgentRegistrationService(
    credentialStore,
    AGENT_VERSION,
  );
  heartbeatService = new HeartbeatService(
    AGENT_VERSION,
    (state) => {
      connectionState = state;
      sendIpc({ type: "status", payload: getRuntimeInfo() });
    },
    handleRevoked,
  );
  pollingService = new JobPollingService(
    sqliteDb.db,
    localQueue,
    printProcessor,
    (state) => {
      connectionState = state;
    },
    handleRevoked,
  );
  offlineSyncService = new OfflineSyncService(sqliteDb.db, handleRevoked);
  localBridge = new SecureLocalBridge(
    localQueue,
    printProcessor,
    () => currentCreds,
  );

  currentCreds = credentialStore.load();
  if (currentCreds) {
    connectionState = "OFFLINE";
    await localBridge.start(DEFAULT_LOCAL_BRIDGE_PORT).catch((err) => {
      logger.warn("local-bridge", "Could not bind local bridge port", {
        error: err instanceof Error ? err.message : String(err),
      });
    });
  }

  const devices = await discoveryService.discoverAll(true);

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });
  rl.on("line", (line) => void handleCommand(line));
  rl.on("close", () => void shutdown("stdin_closed"));

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  lifecycleState = "RUNNING";
  sendIpc({ type: "ready", payload: getRuntimeInfo() });
  sendIpc({
    type: "devices",
    payload: {
      devices,
      selectedPrinterId: printerManager.getSelectedPrinterId(),
    },
  });

  await runBackgroundTick();
  scheduleNextPoll();

  heartbeatTimer = setInterval(() => {
    if (currentCreds && heartbeatService && localQueue && printerManager) {
      const stats = localQueue.getStats();
      void heartbeatService.sendOnce(currentCreds, {
        selectedPrinterId: printerManager.getSelectedPrinterId(),
        pendingLocalJobs: stats.pending + stats.claimed + stats.processing,
      });
    }
    sendIpc({ type: "heartbeat", payload: getRuntimeInfo() });
  }, HEARTBEAT_INTERVAL_MS);
}

void bootstrap();