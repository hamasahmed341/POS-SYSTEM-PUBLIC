import type { Sql } from './migrations';

export async function getSetting(db: Sql, key: string): Promise<string | null> {
  const { rows } = await db.execute('SELECT value FROM settings WHERE key = ?', [key]);
  return rows[0]?.value ?? null;
}
export async function setSetting(db: Sql, key: string, value: string) {
  await db.execute(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}
