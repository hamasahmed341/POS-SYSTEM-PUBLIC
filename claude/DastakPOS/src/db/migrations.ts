export type Sql = {
  execute: (query: string, params?: (string | number | null)[]) => Promise<{ rows: any[] }>;
};

// Never edit a released entry. Add a new one at the end for every change.
export const migrations: string[][] = [
  [
    'CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
    `CREATE TABLE categories (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE items (id TEXT PRIMARY KEY NOT NULL,
      category_id TEXT REFERENCES categories(id), name TEXT NOT NULL,
      price_paisa INTEGER NOT NULL, track_stock INTEGER, pct_code TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
    `CREATE TABLE tax_rates (id TEXT PRIMARY KEY NOT NULL, payment_method TEXT NOT NULL,
      rate_bp INTEGER NOT NULL, effective_from INTEGER NOT NULL,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER)`,
  ],
  [
    `CREATE TABLE item_variants (id TEXT PRIMARY KEY NOT NULL,
      item_id TEXT NOT NULL REFERENCES items(id), name TEXT NOT NULL,
      price_paisa INTEGER NOT NULL, position INTEGER NOT NULL)`,
    'CREATE INDEX idx_items_category ON items(category_id)',
    'CREATE INDEX idx_variants_item ON item_variants(item_id)',
  ],
  [
    `CREATE TABLE addons (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL,
      price_paisa INTEGER NOT NULL, category_id TEXT REFERENCES categories(id), deleted_at INTEGER)`,
    `CREATE TABLE deal_items (deal_id TEXT NOT NULL REFERENCES items(id),
      item_id TEXT NOT NULL REFERENCES items(id), qty INTEGER NOT NULL)`,
  ],
  [
    `CREATE TABLE orders (id TEXT PRIMARY KEY NOT NULL, bill_no INTEGER NOT NULL UNIQUE,
      created_at INTEGER NOT NULL, subtotal INTEGER NOT NULL, discount INTEGER NOT NULL,
      tax INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'paid')`,
    `CREATE TABLE order_items (order_id TEXT NOT NULL REFERENCES orders(id), item_id TEXT NOT NULL,
      name TEXT NOT NULL, unit_price INTEGER NOT NULL, qty INTEGER NOT NULL)`,
    `CREATE TABLE payments (order_id TEXT NOT NULL REFERENCES orders(id), method TEXT NOT NULL,
      amount INTEGER NOT NULL, tax INTEGER NOT NULL, rate_bp INTEGER NOT NULL)`,
  ],
];

export async function migrate(db: Sql) {
  const { rows } = await db.execute('PRAGMA user_version');
  for (let v = Number(rows[0].user_version); v < migrations.length; v++) {
    await db.execute('BEGIN');
    try {
      for (const statement of migrations[v]) await db.execute(statement);
      await db.execute(`PRAGMA user_version = ${v + 1}`);
      await db.execute('COMMIT');
    } catch (e) {
      await db.execute('ROLLBACK');
      throw e;
    }
  }
}
