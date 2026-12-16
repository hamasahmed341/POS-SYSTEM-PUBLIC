export type AgentConnectionStatus =
  | "UNPAIRED"
  | "CONNECTING"
  | "ONLINE"
  | "OFFLINE"
  | "DEGRADED";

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
}

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  context?: Record<string, unknown>;
}
