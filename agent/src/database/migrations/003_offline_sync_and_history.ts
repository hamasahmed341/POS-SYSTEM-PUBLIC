import type Database from "better-sqlite3";
import type { StructuredLogger } from "../../config/settings.js";

export function runMigrationV3(
  db: Database.Database,
  logger: StructuredLogger,
): void {
  const applied = db
    .prepare("SELECT version FROM schema_migrations WHERE version = 3")
    .get() as { version: number } | undefined;

  if (applied) {
    return;
  }

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS pending_sync_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        jobId TEXT NOT NULL,
        eventType TEXT NOT NULL CHECK (eventType IN ('ACKNOWLEDGE', 'START', 'COMPLETE', 'FAIL')),
        payloadJson TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SYNCED', 'DEAD_LETTER')),
        attempts INTEGER NOT NULL DEFAULT 0,
        lastError TEXT,
        createdAt TEXT NOT NULL,
        syncedAt TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_pending_sync_reports_status_id
        ON pending_sync_reports (status, id);

      CREATE TABLE IF NOT EXISTS local_job_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        jobId TEXT NOT NULL,
        jobType TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        syncStatus TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
        detail TEXT,
        recordedAt TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_job_history_jobId_id
        ON local_job_history (jobId, id);

      CREATE INDEX IF NOT EXISTS idx_local_job_history_recordedAt
        ON local_job_history (recordedAt);

      INSERT INTO schema_migrations (version, appliedAt)
      VALUES (3, '${new Date().toISOString()}');
    `);
  });

  migrate();
  logger.info(
    "Applied SQLite migration version 3 (pending_sync_reports & local_job_history)",
  );
}
