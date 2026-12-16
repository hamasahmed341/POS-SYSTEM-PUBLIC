export type AgentConnectionStatus =
  | "UNPAIRED"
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

export type SyncReportEventType = "ACKNOWLEDGE" | "START" | "COMPLETE" | "FAIL";

export type SyncReportStatus = "PENDING" | "SYNCED" | "DEAD_LETTER";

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

export interface CashDrawerJobConfig {
  pin?: 2 | 5;
  onTimeMs?: number;
  offTimeMs?: number;
}

export interface AgentJobPayload {
  jobId: string;
  type: AgentJobType;
  terminalId?: string;
  storeId?: string;
  paperWidthMm?: ReceiptPaperWidthMm;
  receipt?: ReceiptPayloadData;
  drawer?: CashDrawerJobConfig;
  createdAt?: string;
  [key: string]: unknown;
}

export interface BackendPolledJob {
  id?: string;
  jobId?: string;
  type: AgentJobType;
  terminalId?: string;
  storeId?: string;
  payload?: Partial<AgentJobPayload>;
  paperWidthMm?: ReceiptPaperWidthMm;
  receipt?: ReceiptPayloadData;
  drawer?: CashDrawerJobConfig;
  createdAt?: string;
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

export interface PendingSyncReportRecord {
  id: number;
  jobId: string;
  eventType: SyncReportEventType;
  payloadJson: string;
  status: SyncReportStatus;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  syncedAt: string | null;
}

export interface LocalJobHistoryEntry {
  id: number;
  jobId: string;
  jobType: string;
  source: string;
  status: LocalJobStatus | string;
  attempts: number;
  syncStatus: string;
  detail: string | null;
  recordedAt: string;
}

export interface QueueCounts {
  received: number;
  processing: number;
  completed: number;
  failed: number;
  uncertain: number;
  pendingSyncReports: number;
}

export interface AgentCredentialsRecord {
  deviceId: string;
  agentToken: string;
  bridgeToken?: string;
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
  deviceId?: string;
  id?: string;
  agentToken?: string;
  token?: string;
  bridgeToken?: string;
  tenantId: string;
  storeId: string;
  terminalId: string;
  pairedAt?: string;
}

export interface LocalBridgeConfig {
  enabled: boolean;
  host: string;
  port: number;
  authToken: string | null;
  allowedOrigins: string[];
  maxPayloadBytes: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}

export interface AgentRuntimeConfig {
  agentVersion: string;
  dataDir: string;
  logDir: string;
  backendBaseUrl: string | null;
  idleHeartbeatIntervalMs: number;
  idlePollIntervalMs: number;
  activePollIntervalMs: number;
  autostartEnabled: boolean;
  bridge: LocalBridgeConfig;
}

export interface AgentStatusSnapshot {
  agentName: string;
  agentVersion: string;
  pid: number;
  startedAt: string;
  connectionStatus: AgentConnectionStatus;
  lastConnectionChangeAt: string;
  lastOnlineAt: string | null;
  lastError: string | null;
  paired: boolean;
  tenantId: string | null;
  storeId: string | null;
  terminalId: string | null;
  selectedPrinterId: string | null;
  discoveredDevicesCount: number;
  pendingJobsCount: number;
  failedJobsCount: number;
  uncertainJobsCount: number;
  pendingSyncReportsCount: number;
  bridgeListening: boolean;
}

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  context?: Record<string, unknown>;
}
