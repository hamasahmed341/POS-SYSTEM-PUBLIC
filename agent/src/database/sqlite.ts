import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { StructuredLogger } from "../config/settings.js";
import { SQLITE_DB_FILENAME } from "../shared/constants.js";
import { runMigrations } from "./migrations/001_initial_queue.js";
import { runDeviceSettingsMigration } from "./migrations/002_device_settings.js";

export interface SqliteConnection {
  db: Database.Database;
  dbPath: string;
  close: () => void;
}

export function openSqliteDatabase(dataDir: string, logger: StructuredLogger): SqliteConnection {
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, SQLITE_DB_FILENAME);

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = FULL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  runMigrations(db, logger);
  runDeviceSettingsMigration(db, logger);

  logger.info("SQLite database initialized", {
    dbPath,
    journalMode: "WAL",
  });

  return {
    db,
    dbPath,
    close: () => {
      try {
        db.close();
        logger.info("SQLite database closed cleanly", { dbPath });
      } catch (err) {
        logger.error("Error closing SQLite database", {
          dbPath,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    },
  };
}