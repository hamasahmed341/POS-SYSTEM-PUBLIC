import Database from "better-sqlite3";
import path from "node:path";
import { app } from "electron";

export interface PrinterConfig {
  connectionType: "WINDOWS" | "NETWORK";
  windowsPrinterName: string | null;
  networkHost: string | null;
  networkPort: number;
  paperWidth: 58 | 80;
  autoCut: boolean;
}

export class AgentDatabase {
  private readonly db: Database.Database;

  constructor() {
    const dbPath = path.join(
      app.getPath("userData"),
      "agent.sqlite"
    );

    this.db = new Database(dbPath);

    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");

    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS credentials (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        encrypted_value BLOB NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL,
        claimed_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `);
  }

  getSetting(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as { value: string } | undefined;

    return row?.value ?? null;
  }

  setSetting(key: string, value: string): void {
    this.db.prepare(`
      INSERT INTO settings (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, value);
  }

  saveEncryptedCredential(encryptedValue: Buffer): void {
    this.db.prepare(`
      INSERT INTO credentials (id, encrypted_value, updated_at)
      VALUES (1, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        encrypted_value = excluded.encrypted_value,
        updated_at = excluded.updated_at
    `).run(encryptedValue, new Date().toISOString());
  }

  getEncryptedCredential(): Buffer | null {
    const row = this.db.prepare(`
      SELECT encrypted_value
      FROM credentials
      WHERE id = 1
    `).get() as { encrypted_value: Buffer } | undefined;

    return row?.encrypted_value ?? null;
  }

  hasCredential(): boolean {
    return this.getEncryptedCredential() !== null;
  }

  clearCredential(): void {
    this.db.prepare(
      "DELETE FROM credentials WHERE id = 1"
    ).run();
  }

  saveClaimedJobs(jobs: Array<{
    id: string;
    type: string;
    payload: unknown;
  }>): void {
    const insert = this.db.prepare(`
      INSERT OR IGNORE INTO jobs (
        id,
        type,
        payload,
        status,
        claimed_at
      )
      VALUES (?, ?, ?, 'CLAIMED', ?)
    `);

    const transaction = this.db.transaction(() => {
      const claimedAt = new Date().toISOString();

      for (const job of jobs) {
        insert.run(
          job.id,
          job.type,
          JSON.stringify(job.payload),
          claimedAt
        );
      }
    });

    transaction();
  }

  getClaimedJobCount(): number {
    const row = this.db.prepare(`
      SELECT COUNT(*) AS count
      FROM jobs
      WHERE status = 'CLAIMED'
    `).get() as { count: number };

    return row.count;
  }

  savePrinterConfig(config: PrinterConfig): void {
    this.setSetting(
      "printerConfig",
      JSON.stringify(config)
    );
  }

  getPrinterConfig(): PrinterConfig | null {
    const raw = this.getSetting("printerConfig");

    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as PrinterConfig;

      if (
        !["WINDOWS", "NETWORK"].includes(
          parsed.connectionType
        ) ||
        ![58, 80].includes(parsed.paperWidth) ||
        typeof parsed.autoCut !== "boolean" ||
        !Number.isInteger(parsed.networkPort) ||
        parsed.networkPort < 1 ||
        parsed.networkPort > 65535
      ) {
        return null;
      }

      if (
        parsed.connectionType === "WINDOWS" &&
        (!parsed.windowsPrinterName ||
          parsed.windowsPrinterName.length > 300)
      ) {
        return null;
      }

      if (
        parsed.connectionType === "NETWORK" &&
        (!parsed.networkHost ||
          parsed.networkHost.length > 253)
      ) {
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }

  close(): void {
    this.db.close();
  }
}