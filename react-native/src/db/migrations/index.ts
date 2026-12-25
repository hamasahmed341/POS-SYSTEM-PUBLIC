
import database from '../connection/database';
import initialSchemaMigration from './001_initial_schema';

interface MigrationRow {
  version: number;
}

const migrations = [initialSchemaMigration];

const initializeDatabase = async (): Promise<void> => {
  // Enable foreign key constraints.
  await database.executeAsync('PRAGMA foreign_keys = ON');

  // Create migration tracking table.
  await database.executeAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Get previously applied migrations.
  const result = await database.executeAsync<MigrationRow>(
    'SELECT version FROM schema_migrations',
  );

  const appliedVersions = new Set(
    result.rows._array.map((row: MigrationRow) => row.version),
  );

  // Apply pending migrations.
  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    await database.executeAsync('BEGIN TRANSACTION');

    try {
      for (const statement of migration.statements) {
        await database.executeAsync(statement);
      }

      await database.executeAsync(
        `INSERT INTO schema_migrations (version, name)
         VALUES (?, ?)`,
        [migration.version, migration.name],
      );

      await database.executeAsync('COMMIT');

      console.log(`Migration ${migration.version} applied successfully.`);
    } catch (error) {
      await database.executeAsync('ROLLBACK');
      throw error;
    }
  }

  console.log('Database initialization completed.');
};

export default initializeDatabase;
