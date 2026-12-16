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

export interface ReceiptLineItem {
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
}

export interface ReceiptPayloadData {
  receiptNo: string;
  storeName: string;
  date: string;
  currency: string;
  items: ReceiptLineItem[];
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  paymentMethod: string;
  paidAmount: string;
}

export interface AgentJobPayload {
  jobId: string;
  type: AgentJobType;
  terminalId?: string;
  receipt?: ReceiptPayloadData;
  createdAt?: string;
  [key: string]: unknown;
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

export interface AgentRuntimeConfig {
  agentVersion: string;
  dataDir: string;
  logDir: string;
  backendBaseUrl: string | null;
  heartbeatIntervalMs: number;
  pollIntervalMs: number;
  autostartEnabled: boolean;
}

export interface AgentStatusSnapshot {
  agentName: string;
  agentVersion: string;
  pid: number;
  startedAt: string;
  connectionStatus: AgentConnectionStatus;
  paired: boolean;
  storeId: string | null;
  terminalId: string | null;
  pendingJobsCount: number;
  failedJobsCount: number;
  uncertainJobsCount: number;
}

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  context?: Record<string, unknown>;
}