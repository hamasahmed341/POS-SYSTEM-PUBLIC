import type { SQLiteValue } from 'react-native-nitro-sqlite';

import database from '../connection/database';
import type { MigrationRow } from '../types';

import initialSchemaMigration from './001_initial_schema';
import refundsMigration from './002_refunds';

interface Migration {
  version: number;
  name: string;
  statements: string[];
}

type IntegrityCheckRow = Record<string, SQLiteValue> & {
  integrity_check: string;
};

type ForeignKeyCheckRow = Record<string, SQLiteValue> & {
  table: string;
  rowid: number;
  parent: string;
  fkid: number;
};

const migrations: Migration[] = [
  initialSchemaMigration,
  refundsMigration,
];

const runMigrations = async (): Promise<void> => {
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
      try {
        await database.executeAsync('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'Database migration rollback failed:',
          rollbackError,
        );
      }

      throw error;
    }
  }
};

const verifyDatabaseIntegrity = async (): Promise<void> => {
  const integrityResult =
    await database.executeAsync<IntegrityCheckRow>(
      'PRAGMA integrity_check',
    );

  const integrityStatus =
    integrityResult.rows._array[0]?.integrity_check;

  if (integrityStatus !== 'ok') {
    throw new Error(
      `Database integrity check failed: ${
        integrityStatus ?? 'Unknown database error'
      }`,
    );
  }

  const foreignKeyResult =
    await database.executeAsync<ForeignKeyCheckRow>(
      'PRAGMA foreign_key_check',
    );

  const foreignKeyErrors = foreignKeyResult.rows._array;

  if (foreignKeyErrors.length > 0) {
    const firstError = foreignKeyErrors[0];

    throw new Error(
      `Database relationship check failed in table "${firstError.table}".`,
    );
  }
};

const initializeDatabase = async (): Promise<void> => {
  await runMigrations();
  await verifyDatabaseIntegrity();
};

export default initializeDatabase;