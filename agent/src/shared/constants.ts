export const AGENT_NAME = "pos-hardware-agent";
export const AGENT_VERSION = "0.1.0";

// Low-bandwidth sync defaults: slow check when idle (1 hour), faster drain when queue has work
export const DEFAULT_IDLE_HEARTBEAT_INTERVAL_MS = 3_600_000; // 1 hour
export const DEFAULT_IDLE_POLL_INTERVAL_MS = 3_600_000; // 1 hour when idle
export const DEFAULT_ACTIVE_POLL_INTERVAL_MS = 5_000; // 5s while draining queued jobs

// Queue & retry defaults
export const MAX_JOB_PAYLOAD_BYTES = 262_144; // 256 KB
export const MAX_JOB_ATTEMPTS = 5;
export const BASE_RETRY_DELAY_MS = 2_000;
export const MAX_RETRY_DELAY_MS = 60_000;
export const MAX_SYNC_REPORT_ATTEMPTS = 10;

// Local bridge defaults (localhost-only)
export const DEFAULT_BRIDGE_HOST = "127.0.0.1";
export const DEFAULT_BRIDGE_PORT = 47821;
export const BRIDGE_RATE_LIMIT_WINDOW_MS = 60_000;
export const BRIDGE_RATE_LIMIT_MAX_REQUESTS = 60;

export const ALLOWED_JOB_TYPES = [
  "PRINT_RECEIPT",
  "OPEN_CASH_DRAWER",
  "TEST_PRINT",
] as const;

export const LOG_DIRECTORY_NAME = "logs";
export const DATA_DIRECTORY_NAME = "data";
export const SQLITE_DB_FILENAME = "pos-hardware-agent.sqlite";
