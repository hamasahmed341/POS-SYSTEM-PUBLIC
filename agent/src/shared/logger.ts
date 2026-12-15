import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  component: string;
  message: string;
  context?: Record<string, unknown>;
}

function resolveLogFilePath(): string | null {
  if (process.env.NODE_ENV === "test" || process.env.POS_AGENT_NO_FILE_LOG === "1") {
    return null;
  }
  const appName = "POS Hardware Agent";
  let baseDir: string;
  if (process.platform === "darwin") {
    baseDir = path.join(os.homedir(), "Library", "Logs", appName);
  } else if (process.platform === "win32") {
    baseDir = path.join(
      process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"),
      appName,
      "logs"
    );
  } else {
    baseDir = path.join(os.homedir(), ".local", "share", "pos-hardware-agent", "logs");
  }
  return path.join(baseDir, "agent.log");
}

class StructuredLogger {
  private readonly logFilePath: string | null;

  constructor() {
    this.logFilePath = resolveLogFilePath();
    if (this.logFilePath) {
      try {
        fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
      } catch {
        // Fallback to stderr only if directory creation fails
      }
    }
  }

  private write(level: LogLevel, component: string, message: string, context?: Record<string, unknown>): void {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      component,
      message,
      ...(context ? { context } : {}),
    };
    const line = `${JSON.stringify(entry)}\n`;
    process.stderr.write(line);

    if (this.logFilePath) {
      try {
        fs.appendFileSync(this.logFilePath, line, "utf8");
      } catch {
        // Never crash hardware agent on log write failure
      }
    }
  }

  debug(component: string, message: string, context?: Record<string, unknown>): void {
    this.write("debug", component, message, context);
  }

  info(component: string, message: string, context?: Record<string, unknown>): void {
    this.write("info", component, message, context);
  }

  warn(component: string, message: string, context?: Record<string, unknown>): void {
    this.write("warn", component, message, context);
  }

  error(component: string, message: string, context?: Record<string, unknown>): void {
    this.write("error", component, message, context);
  }
}

export const logger = new StructuredLogger();