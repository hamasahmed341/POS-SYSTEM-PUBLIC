import database from '../connection/database';
import initialSchemaMigration from './001_initial_schema';

const migrations = [initialSchemaMigration];

const initializeDatabase = async (): Promise<void> => {
  database.execute('PRAGMA foreign_keys = ON');

  database.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const result = database.execute<{ version: number }>(
    'SELECT version FROM schema_migrations',
  );

  const appliedVersions = new Set(
    result.rows._array.map(row => row.version),
  );

  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    database.execute('BEGIN TRANSACTION');

    try {
      for (const statement of migration.statements) {
        database.execute(statement);
      }

      database.execute(
        `INSERT INTO schema_migrations (version, name)
         VALUES (?, ?)`,
        [migration.version, migration.name],
      );

      database.execute('COMMIT');
    } catch (error) {
      database.execute('ROLLBACK');
      throw error;
    }
  }
};

export default initializeDatabase;