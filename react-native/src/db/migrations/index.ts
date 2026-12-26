import database from '../connection/database';
import type { MigrationRow } from '../types';

import initialSchemaMigration from './001_initial_schema';
import refundsMigration from './002_refunds';

const migrations = [
  initialSchemaMigration,
  refundsMigration,
];

const initializeDatabase = async (): Promise<void> => {
  await database.executeAsync('PRAGMA foreign_keys = ON');

  await database.executeAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const result = await database.executeAsync<MigrationRow>(
    'SELECT version, name FROM schema_migrations',
  );

  const appliedVersions = new Set(
    result.rows._array.map(row => row.version),
  );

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
    } catch (error) {
      await database.executeAsync('ROLLBACK');
      throw error;
    }
  }
};

export default initializeDatabase;