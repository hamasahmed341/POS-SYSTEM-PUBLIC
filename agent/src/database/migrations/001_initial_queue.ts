import type Database from "better-sqlite3";
import type { StructuredLogger } from "../../config/settings.js";

export function runMigrations(
  db: Database.Database,
  logger: StructuredLogger,
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      appliedAt TEXT NOT NULL
    );
  `);

  const applied = db
    .prepare("SELECT version FROM schema_migrations WHERE version = 1")
    .get() as { version: number } | undefined;

  if (applied) {
    return;
  }

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS local_print_jobs (
        jobId TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('RECEIVED', 'PROCESSING', 'COMPLETED', 'FAILED', 'UNCERTAIN')),
        attempts INTEGER NOT NULL DEFAULT 0,
        receivedAt TEXT NOT NULL,
        startedAt TEXT,
        completedAt TEXT,
        lastError TEXT,
        nextRetryAt TEXT,
        updatedAt TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_print_jobs_status_retry
        ON local_print_jobs (status, nextRetryAt, receivedAt);

      CREATE TABLE IF NOT EXISTS job_audit_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        jobId TEXT NOT NULL,
        eventType TEXT NOT NULL,
        detail TEXT,
        createdAt TEXT NOT NULL,
        FOREIGN KEY (jobId) REFERENCES local_print_jobs(jobId) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_job_audit_events_jobId
        ON job_audit_events (jobId, id);

      INSERT INTO schema_migrations (version, appliedAt)
      VALUES (1, '${new Date().toISOString()}');
    `);
  });

  migrate();
  logger.info(
    "Applied SQLite migration version 1 (local_print_jobs & job_audit_events)",
  );
}
