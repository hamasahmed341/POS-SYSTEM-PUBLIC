export type AgentLifecycleState =
  | "STARTING"
  | "RUNNING"
  | "DEGRADED"
  | "STOPPING"
  | "STOPPED";

export type ConnectionState = "UNPAIRED" | "ONLINE" | "OFFLINE";

export type JobStatus =
  | "PENDING"
  | "CLAIMED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type JobType = "PRINT_RECEIPT" | "OPEN_CASH_DRAWER" | "TEST_PRINT";

export type TaxAuthorityType = "NONE" | "FBR" | "PRA";

export interface FiscalMetadata {
  authority: TaxAuthorityType;
  posId?: string;
  fiscalInvoiceNo?: string;
  ntn?: string;
  strn?: string;
  includeQr?: boolean;
}

export interface ReceiptItem {
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
}

export interface ReceiptLogoRaster {
  widthBytes: number;
  heightDots: number;
  dataBase64: string;
}

export interface ReceiptPayload {
  receiptNo: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  cashierName?: string;
  date: string;
  currency: string;
  items: ReceiptItem[];
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  paymentMethod: string;
  paidAmount: string;
  changeAmount?: string;
  footer?: string;
  barcodeValue?: string;
  qrValue?: string;
  fiscal?: FiscalMetadata;
  logoRaster?: ReceiptLogoRaster;
  paperWidthMm?: 58 | 80;
}

export interface PrintReceiptJobPayload {
  receipt: ReceiptPayload;
  printerId?: string;
}

export interface DrawerPulseConfig {
  pin: 2 | 5;
  onTimeMs: number;
  offTimeMs: number;
}

export type DrawerOpenReason =
  | "SALE_CASH"
  | "SHIFT_OPEN"
  | "MANUAL_TEST"
  | "REFUND";

export interface OpenCashDrawerJobPayload {
  printerId?: string;
  authorized: boolean;
  actorId?: string;
  reason: DrawerOpenReason;
  pulse?: Partial<DrawerPulseConfig>;
}

export interface CashDrawerResult {
  success: boolean;
  deviceId: string;
  message: string;
  timestamp: string;
}

export interface PrintStatusReport {
  jobId: string;
  status: "COMPLETED" | "FAILED";
  attempt: number;
  deviceId: string;
  timestamp: string;
  error?: string;
  uncertainPhysicalOutcome?: boolean;
}

export interface QueuedJob {
  jobId: string;
  idempotencyKey: string;
  terminalId: string;
  type: JobType;
  payload: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  uncertainPhysicalOutcome: boolean;
  receivedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  nextRetryAt: string | null;
  lastError: string | null;
  syncedToBackend: boolean;
}

export interface QueueStats {
  pending: number;
  claimed: number;
  processing: number;
  completed: number;
  failed: number;
  uncertain: number;
}

export type DeviceConnectionType =
  | "USB"
  | "SERIAL"
  | "NETWORK"
  | "OS_QUEUE"
  | "MOCK";

export interface PrinterCapabilities {
  escposLikely: boolean;
  cashDrawerKickLikely: boolean;
  paperWidthsMm: number[];
}

export interface DiscoveredDevice {
  deviceId: string;
  name: string;
  connectionType: DeviceConnectionType;
  address: string;
  manufacturer?: string;
  model?: string;
  available: boolean;
  capabilities: PrinterCapabilities;
}

export interface TestPrintResult {
  success: boolean;
  deviceId: string;
  message: string;
  timestamp: string;
}

export interface AgentRuntimeInfo {
  version: string;
  pid: number;
  platform: NodeJS.Platform;
  arch: string;
  lifecycle: AgentLifecycleState;
  connection: ConnectionState;
  uptimeSeconds: number;
  queueStats: QueueStats;
  selectedPrinterId: string | null;
  discoveredDevicesCount: number;
  agentId: string | null;
  storeId: string | null;
  terminalId: string | null;
  storeName: string | null;
  terminalName: string | null;
  localBridgePort: number | null;
  timestamp: string;
}

export type IpcInboundCommand =
  | { id: string; type: "ping" }
  | { id: string; type: "get_status" }
  | { id: string; type: "get_queue_stats" }
  | { id: string; type: "get_latest_receipt" }
  | { id: string; type: "discover_devices" }
  | { id: string; type: "select_printer"; payload: { deviceId: string } }
  | { id: string; type: "test_print"; payload?: { deviceId?: string } }
  | { id: string; type: "test_drawer"; payload?: { deviceId?: string } }
  | {
      id: string;
      type: "custom_print";
      payload: { receipt: ReceiptPayload; printerId?: string };
    }
  | {
      id: string;
      type: "pair_agent";
      payload: { backendUrl: string; pairingCode: string };
    }
  | { id: string; type: "unpair_agent" }
  | { id: string; type: "list_failed_jobs" }
  | { id: string; type: "retry_job"; payload: { jobId: string } }
  | { id: string; type: "shutdown" };

export type IpcOutboundMessage =
  | { type: "ready"; payload: AgentRuntimeInfo }
  | { type: "pong"; id: string; payload: { timestamp: string } }
  | { type: "status"; id?: string; payload: AgentRuntimeInfo }
  | { type: "queue_stats"; id: string; payload: QueueStats }
  | { type: "latest_sale_receipt"; id?: string; payload: ReceiptPayload | null }
  | {
      type: "devices";
      id?: string;
      payload: {
        devices: DiscoveredDevice[];
        selectedPrinterId: string | null;
      };
    }
  | {
      type: "printer_selected";
      id: string;
      payload: { selectedPrinterId: string };
    }
  | { type: "test_print_result"; id: string; payload: TestPrintResult }
  | { type: "test_drawer_result"; id: string; payload: CashDrawerResult }
  | { type: "custom_print_result"; id: string; payload: TestPrintResult }
  | {
      type: "pair_result";
      id: string;
      payload: {
        success: boolean;
        message: string;
        runtime?: AgentRuntimeInfo;
      };
    }
  | { type: "failed_jobs"; id?: string; payload: { jobs: QueuedJob[] } }
  | { type: "print_status"; payload: PrintStatusReport }
  | { type: "heartbeat"; payload: AgentRuntimeInfo }
  | { type: "shutting_down"; payload: { reason: string; timestamp: string } }
  | {
      type: "log";
      payload: {
        level: "info" | "warn" | "error" | "debug";
        message: string;
        context?: Record<string, unknown>;
        timestamp: string;
      };
    };
