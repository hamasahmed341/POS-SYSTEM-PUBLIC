import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  AGENT_NAME,
  AGENT_VERSION,
  DATA_DIRECTORY_NAME,
  DEFAULT_ACTIVE_POLL_INTERVAL_MS,
  DEFAULT_IDLE_HEARTBEAT_INTERVAL_MS,
  DEFAULT_IDLE_POLL_INTERVAL_MS,
  LOG_DIRECTORY_NAME,
} from "../shared/constants.js";
import type {
  AgentRuntimeConfig,
  LogLevel,
  StructuredLogEntry,
} from "../shared/types.js";

function resolveBaseAppDir(): string {
  if (
    process.env.POS_AGENT_DATA_DIR &&
    process.env.POS_AGENT_DATA_DIR.trim().length > 0
  ) {
    return path.resolve(process.env.POS_AGENT_DATA_DIR.trim());
  }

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

export function loadAgentConfig(): AgentRuntimeConfig {
  const baseDir = resolveBaseAppDir();
  const dataDir = path.join(baseDir, DATA_DIRECTORY_NAME);
  const logDir = path.join(baseDir, LOG_DIRECTORY_NAME);

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(logDir, { recursive: true });

  const backendUrlRaw = process.env.POS_BACKEND_URL?.trim();
  const backendBaseUrl =
    backendUrlRaw && backendUrlRaw.length > 0 ? backendUrlRaw : null;

  const heartbeatIntervalMs = parsePositiveInt(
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

  return {
    agentVersion: AGENT_VERSION,
    dataDir,
    logDir,
    backendBaseUrl,
    heartbeatIntervalMs,
    idlePollIntervalMs,
    activePollIntervalMs,
    autostartEnabled: process.env.POS_AGENT_AUTOSTART !== "false",
  };
}

export class StructuredLogger {
  private readonly logFilePath: string;

  constructor(
    logDir: string,
    private readonly component: string,
  ) {
    const day = new Date().toISOString().slice(0, 10);
    this.logFilePath = path.join(logDir, `${AGENT_NAME}-${day}.log`);
  }

  public log(
    level: LogLevel,
    message: string,
    context?: Record<string, unknown>,
  ): void {
    const entry: StructuredLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      component: this.component,
      message,
      ...(context ? { context } : {}),
    };

    const serialized = JSON.stringify(entry);
    if (level === "error") {
      process.stderr.write(`${serialized}\n`);
    } else {
      process.stdout.write(`${serialized}\n`);
    }

    try {
      fs.appendFileSync(this.logFilePath, `${serialized}\n`, "utf8");
    } catch {
      // Avoid throwing from logger if file system write fails
    }
  }

  public debug(message: string, context?: Record<string, unknown>): void {
    this.log("debug", message, context);
  }

  public info(message: string, context?: Record<string, unknown>): void {
    this.log("info", message, context);
  }

  public warn(message: string, context?: Record<string, unknown>): void {
    this.log("warn", message, context);
  }

  public error(message: string, context?: Record<string, unknown>): void {
    this.log("error", message, context);
  }
}
