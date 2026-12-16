import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AGENT_NAME,
  AGENT_VERSION,
  BRIDGE_RATE_LIMIT_MAX_REQUESTS,
  BRIDGE_RATE_LIMIT_WINDOW_MS,
  DATA_DIRECTORY_NAME,
  DEFAULT_ACTIVE_POLL_INTERVAL_MS,
  DEFAULT_BRIDGE_HOST,
  DEFAULT_BRIDGE_PORT,
  DEFAULT_IDLE_HEARTBEAT_INTERVAL_MS,
  DEFAULT_IDLE_POLL_INTERVAL_MS,
  LOG_DIRECTORY_NAME,
  MAX_JOB_PAYLOAD_BYTES,
} from "../shared/constants.js";
import type {
  AgentRuntimeConfig,
  LogLevel,
  StructuredLogEntry,
} from "../shared/types.js";

const DEFAULT_MAX_LOG_BYTES = 10 * 1024 * 1024; // 10 MB

function getDefaultBaseDir(): string {
  const home = os.homedir();
  if (process.platform === "win32") {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    return path.join(localAppData, AGENT_NAME);
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", AGENT_NAME);
  }
  const xdgData =
    process.env.XDG_DATA_HOME || path.join(home, ".local", "share");
  return path.join(xdgData, AGENT_NAME);
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes")
    return true;
  if (normalized === "false" || normalized === "0" || normalized === "no")
    return false;
  return fallback;
}

function parseOriginList(raw: string | undefined): string[] {
  if (!raw || !raw.trim()) {
    return ["http://localhost:3000", "http://127.0.0.1:3000"];
  }
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function loadAgentConfig(): AgentRuntimeConfig {
  const customBaseDir = process.env.POS_AGENT_DATA_DIR?.trim();
  const baseDir =
    customBaseDir && customBaseDir.length > 0
      ? customBaseDir
      : getDefaultBaseDir();

  const dataDir = path.join(baseDir, DATA_DIRECTORY_NAME);
  const logDir = path.join(baseDir, LOG_DIRECTORY_NAME);

  const backendUrlRaw = process.env.POS_BACKEND_URL?.trim();
  const backendBaseUrl =
    backendUrlRaw && backendUrlRaw.length > 0 ? backendUrlRaw : null;

  const idleHeartbeatIntervalMs = parsePositiveInt(
    process.env.POS_AGENT_IDLE_HEARTBEAT_MS ??
      process.env.POS_AGENT_HEARTBEAT_MS,
    DEFAULT_IDLE_HEARTBEAT_INTERVAL_MS,
  );
  const idlePollIntervalMs = parsePositiveInt(
    process.env.POS_AGENT_IDLE_POLL_MS ?? process.env.POS_AGENT_POLL_MS,
    DEFAULT_IDLE_POLL_INTERVAL_MS,
  );
  const activePollIntervalMs = parsePositiveInt(
    process.env.POS_AGENT_ACTIVE_POLL_MS,
    DEFAULT_ACTIVE_POLL_INTERVAL_MS,
  );

  const autostartEnabled = parseBoolean(process.env.POS_AGENT_AUTOSTART, true);

  const bridgeTokenRaw = process.env.POS_AGENT_BRIDGE_TOKEN?.trim();
  const bridgePort = parsePositiveInt(
    process.env.POS_AGENT_BRIDGE_PORT,
    DEFAULT_BRIDGE_PORT,
  );
  const bridgeEnabled = parseBoolean(
    process.env.POS_AGENT_BRIDGE_ENABLED,
    true,
  );
  const allowedOrigins = parseOriginList(process.env.POS_AGENT_ALLOWED_ORIGINS);

  return {
    agentVersion: AGENT_VERSION,
    dataDir,
    logDir,
    backendBaseUrl,
    idleHeartbeatIntervalMs,
    idlePollIntervalMs,
    activePollIntervalMs,
    autostartEnabled,
    bridge: {
      enabled: bridgeEnabled,
      host: DEFAULT_BRIDGE_HOST,
      port: bridgePort,
      authToken:
        bridgeTokenRaw && bridgeTokenRaw.length > 0 ? bridgeTokenRaw : null,
      allowedOrigins,
      maxPayloadBytes: MAX_JOB_PAYLOAD_BYTES,
      rateLimitWindowMs: BRIDGE_RATE_LIMIT_WINDOW_MS,
      rateLimitMaxRequests: BRIDGE_RATE_LIMIT_MAX_REQUESTS,
    },
  };
}

export class StructuredLogger {
  private readonly logFilePath: string;

  constructor(
    private readonly logDir: string,
    private readonly component: string,
    private readonly maxLogBytes = DEFAULT_MAX_LOG_BYTES,
  ) {
    fs.mkdirSync(logDir, { recursive: true });
    this.logFilePath = path.join(logDir, `${AGENT_NAME}.jsonl`);
  }

  public getLogFilePath(): string {
    return this.logFilePath;
  }

  private rotateIfNeeded(): void {
    try {
      if (!fs.existsSync(this.logFilePath)) return;
      const stat = fs.statSync(this.logFilePath);
      if (stat.size < this.maxLogBytes) return;

      const archiveName = `${AGENT_NAME}-${Date.now()}.jsonl`;
      const archivePath = path.join(this.logDir, archiveName);
      fs.renameSync(this.logFilePath, archivePath);

      const archives = fs
        .readdirSync(this.logDir)
        .filter((f) => f.startsWith(`${AGENT_NAME}-`) && f.endsWith(".jsonl"))
        .sort()
        .reverse();

      for (const oldFile of archives.slice(5)) {
        fs.unlinkSync(path.join(this.logDir, oldFile));
      }
    } catch {
      // Ignore rotation errors during logging
    }
  }

  private write(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>,
  ): void {
    this.rotateIfNeeded();

    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      component: this.component,
      message,
      ...(context ? { context } : {}),
    };
    const serialized = `${JSON.stringify(entry)}\n`;

    try {
      fs.appendFileSync(this.logFilePath, serialized, "utf8");
    } catch {
      // Avoid throwing from logger
    }

    if (level === "error") {
      process.stderr.write(serialized);
    } else {
      process.stdout.write(serialized);
    }
  }

  public debug(message: string, context?: Record<string, unknown>): void {
    this.write("debug", message, context);
  }

  public info(message: string, context?: Record<string, unknown>): void {
    this.write("info", message, context);
  }

  public warn(message: string, context?: Record<string, unknown>): void {
    this.write("warn", message, context);
  }

  public error(message: string, context?: Record<string, unknown>): void {
    this.write("error", message, context);
  }
}
