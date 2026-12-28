import { migrate, Sql } from '../src/db/migrations';
import { getSetting, setSetting } from '../src/db/settings';

const { DatabaseSync } = require('node:sqlite');

test('migrations run once and settings are saved', async () => {
  const raw = new DatabaseSync(':memory:');
  const db: Sql = { execute: async (q, p = []) => ({ rows: raw.prepare(q).all(...p) }) };
  await migrate(db);
  await migrate(db);
  await setSetting(db, 'businessType', 'food');
  await setSetting(db, 'businessType', 'retail');
  expect(await getSetting(db, 'businessType')).toBe('retail');
});
