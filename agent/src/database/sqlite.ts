import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { logger } from "../shared/logger";

export function resolveDefaultDbPath(): string {
  if (process.env.POS_AGENT_DB_PATH) {
    return process.env.POS_AGENT_DB_PATH;
  }

  const appName = "POS Hardware Agent";
  let baseDir: string;

  if (process.platform === "darwin") {
    baseDir = path.join(
      os.homedir(),
      "Library",
      "Application Support",
      appName,
    );
  } else if (process.platform === "win32") {
    baseDir = path.join(
      process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"),
      appName,
    );
  } else {
    baseDir = path.join(os.homedir(), ".local", "share", "pos-hardware-agent");
  }

  return path.join(baseDir, "agent.db");
}

export class SqliteDatabase {
  public readonly db: Database.Database;
  public readonly dbPath: string;

  constructor(dbPath: string = resolveDefaultDbPath()) {
    this.dbPath = dbPath;

    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }

    const bundledBinding = path.join(
      __dirname,
      "native",
      "better_sqlite3.node",
    );
    const options: Database.Options = fs.existsSync(bundledBinding)
      ? { nativeBinding: bundledBinding }
      : {};

    this.db = new Database(dbPath, options);
    this.configurePragmas();
    this.runMigrations();

    logger.info("database", "SQLite database initialized", { dbPath });
  }

  private configurePragmas(): void {
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("synchronous = NORMAL");
    this.db.pragma("foreign_keys = ON");
    this.db.pragma("busy_timeout = 5000");
  }

  private runMigrations(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS print_jobs (
        job_id TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        terminal_id TEXT NOT NULL,
        type TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        uncertain_physical_outcome INTEGER NOT NULL DEFAULT 0,
        received_at TEXT NOT NULL,
        started_at TEXT,
        completed_at TEXT,
        next_retry_at TEXT,
        last_error TEXT,
        synced_to_backend INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_print_jobs_status_retry
        ON print_jobs (status, next_retry_at, received_at);

      CREATE TABLE IF NOT EXISTS job_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (job_id) REFERENCES print_jobs(job_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS agent_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cash_drawer_audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT,
        device_id TEXT NOT NULL,
        actor_id TEXT,
        reason TEXT NOT NULL,
        authorized INTEGER NOT NULL,
        outcome TEXT NOT NULL,
        details TEXT,
        created_at TEXT NOT NULL
      );
    `);

    const applyMigration = (version: number) => {
      const existing = this.db
        .prepare("SELECT version FROM schema_migrations WHERE version = ?")
        .get(version);
      if (!existing) {
        this.db
          .prepare(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
          )
          .run(version, new Date().toISOString());
      }
    };

    applyMigration(1);
    applyMigration(2);
  }

  close(): void {
    this.db.close();
  }
}
