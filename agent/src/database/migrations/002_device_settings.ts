import type Database from "better-sqlite3";
import type { StructuredLogger } from "../../config/settings.js";

export function runDeviceSettingsMigration(
  db: Database.Database,
  logger: StructuredLogger,
): void {
  const applied = db
    .prepare("SELECT version FROM schema_migrations WHERE version = 2")
    .get() as { version: number } | undefined;

  if (applied) {
    return;
  }

  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS agent_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );

      INSERT INTO schema_migrations (version, appliedAt)
      VALUES (2, '${new Date().toISOString()}');
    `);
  });

  migrate();
  logger.info("Applied SQLite migration version 2 (agent_settings)");
}
