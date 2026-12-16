export type AgentConnectionStatus =
  | "UNPAIRED"
  | "CONNECTING"
  | "ONLINE"
  | "OFFLINE"
  | "DEGRADED";

export type LocalJobStatus =
  | "RECEIVED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED"
  | "UNCERTAIN";

export type AgentJobType = "PRINT_RECEIPT" | "OPEN_CASH_DRAWER" | "TEST_PRINT";

export type DeviceConnectionType =
  | "USB"
  | "SERIAL"
  | "NETWORK"
  | "OS_QUEUE"
  | "MOCK";

export type PrinterProtocolType =
  | "ESCPOS"
  | "OS_SPOOLER"
  | "RAW_TCP"
  | "MOCK"
  | "UNKNOWN";

export type ReceiptPaperWidthMm = 58 | 80;

export interface PrinterCapabilities {
  protocol: PrinterProtocolType;
  supportsEscpos: boolean;
  supportsCashDrawerKick: boolean;
  supportsBarcode: boolean;
  supportsQrCode: boolean;
  supportsPaperCut: boolean;
  paperWidthsMm: number[];
}

export interface DiscoveredDevice {
  deviceId: string;
  deviceName: string;
  connectionType: DeviceConnectionType;
  manufacturer: string | null;
  model: string | null;
  available: boolean;
  address?: string;
  port?: number;
  capabilities: PrinterCapabilities;
}

export interface TestPrintResult {
  success: boolean;
  deviceId: string;
  deviceName: string;
  connectionType: DeviceConnectionType;
  printedAt: string;
  message: string;
}

export interface ReceiptLineItem {
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
}

export interface ReceiptPayloadData {
  receiptNo: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  date: string;
  currency: string;
  items: ReceiptLineItem[];
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  paymentMethod: string;
  paidAmount: string;
  footerNote?: string;
  barcodeValue?: string;
  qrValue?: string;
}

export interface AgentJobPayload {
  jobId: string;
  type: AgentJobType;
  terminalId?: string;
  paperWidthMm?: ReceiptPaperWidthMm;
  drawerPin?: 2 | 5;
  pulseOnMs?: number;
  pulseOffMs?: number;
  receipt?: ReceiptPayloadData;
  createdAt?: string;
  [key: string]: unknown;
}

export interface PrintExecutionResult {
  success: boolean;
  jobId: string;
  deviceId: string;
  deviceName: string;
  connectionType: DeviceConnectionType;
  paperWidthMm: ReceiptPaperWidthMm;
  bytesWritten: number;
  executedAt: string;
  message: string;
}

export interface LocalQueueJobRecord {
  jobId: string;
  payloadJson: string;
  status: LocalJobStatus;
  attempts: number;
  receivedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  lastError: string | null;
  nextRetryAt: string | null;
  updatedAt: string;
}

export interface QueueCounts {
  received: number;
  processing: number;
  completed: number;
  failed: number;
  uncertain: number;
}

export interface AgentCredentialsRecord {
  deviceId: string;
  agentToken: string;
  tenantId: string;
  storeId: string;
  terminalId: string;
  pairedAt: string;
}

export interface RegisterAgentRequest {
  pairingCode: string;
  agentName: string;
  agentVersion: string;
  platform: string;
  hostname: string;
}

export interface RegisterAgentResponse {
  deviceId: string;
  agentToken: string;
  tenantId: string;
  storeId: string;
  terminalId: string;
  pairedAt?: string;
}

export interface BackendPolledJob {
  jobId: string;
  type: AgentJobType;
  terminalId?: string;
  paperWidthMm?: ReceiptPaperWidthMm;
  drawerPin?: 2 | 5;
  pulseOnMs?: number;
  pulseOffMs?: number;
  receipt?: ReceiptPayloadData;
  createdAt?: string;
  payload?: AgentJobPayload;
}

export interface AgentRuntimeConfig {
  agentVersion: string;
  dataDir: string;
  logDir: string;
  backendBaseUrl: string | null;
  heartbeatIntervalMs: number;
  idlePollIntervalMs: number;
  activePollIntervalMs: number;
  autostartEnabled: boolean;
}

export interface AgentStatusSnapshot {
  agentName: string;
  agentVersion: string;
  pid: number;
  startedAt: string;
  connectionStatus: AgentConnectionStatus;
  paired: boolean;
  deviceId: string | null;
  storeId: string | null;
  terminalId: string | null;
  selectedPrinterId: string | null;
  discoveredDevicesCount: number;
  pendingJobsCount: number;
  failedJobsCount: number;
  uncertainJobsCount: number;
  lastHeartbeatAt: string | null;
  lastPollAt: string | null;
}

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  context?: Record<string, unknown>;
}
