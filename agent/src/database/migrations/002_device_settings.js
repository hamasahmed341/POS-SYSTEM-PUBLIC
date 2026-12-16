export function runDeviceSettingsMigration(db, logger) {
    const applied = db
        .prepare("SELECT version FROM schema_migrations WHERE version = 2")
        .get();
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
