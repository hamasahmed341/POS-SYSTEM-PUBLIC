import { toPaisa } from '../utils/money';
import type { Sql } from './migrations';

export type Category = { id: string; name: string };
export type Size = { name: string; pricePaisa: number };
export type Item = {
  id: string; categoryId: string | null; name: string; pricePaisa: number;
  trackStock: boolean | null; pctCode: string; sizes: Size[]; parts?: Part[];
};

export type Part = { itemId: string; qty: number };

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

// One size per line: "Large = 850"
export function parseSizes(text: string): Size[] {
  return text.split('\n').filter(l => l.trim()).map(line => {
    const [name, price, extra] = line.split('=');
    if (!name?.trim() || price === undefined || extra !== undefined) {
      throw new Error(`Write sizes as Name = Price: ${line}`);
    }
    return { name: name.trim(), pricePaisa: toPaisa(price) };
  });
}

export async function listCategories(db: Sql): Promise<Category[]> {
  const { rows } = await db.execute('SELECT id, name FROM categories WHERE deleted_at IS NULL ORDER BY name');
  return rows;
}
export async function addCategory(db: Sql, name: string) {
  const now = Date.now();
  await db.execute('INSERT INTO categories (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)',
    [newId(), name.trim(), now, now]);
}

export async function listItems(db: Sql, categoryId: string | null): Promise<Item[]> {
  const { rows } = await db.execute(
    `SELECT * FROM items WHERE deleted_at IS NULL ${categoryId ? 'AND category_id = ?' : ''} ORDER BY name`,
    categoryId ? [categoryId] : []);
  const sizes = await db.execute('SELECT * FROM item_variants ORDER BY position');
  const parts = await db.execute('SELECT * FROM deal_items');
  return rows.map(r => ({
    parts: parts.rows.filter(d => d.deal_id === r.id).map(d => ({ itemId: d.item_id, qty: d.qty })),
    id: r.id, categoryId: r.category_id, name: r.name, pricePaisa: r.price_paisa,
    trackStock: r.track_stock === null ? null : !!r.track_stock, pctCode: r.pct_code ?? '',
    sizes: sizes.rows.filter(s => s.item_id === r.id).map(s => ({ name: s.name, pricePaisa: s.price_paisa })),
  }));
}

export async function saveItem(db: Sql, item: Item) {
  const now = Date.now();
  await db.execute('BEGIN');
  try {
    await db.execute(
      `INSERT INTO items (id, category_id, name, price_paisa, track_stock, pct_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, name = excluded.name,
         price_paisa = excluded.price_paisa, track_stock = excluded.track_stock,
         pct_code = excluded.pct_code, updated_at = excluded.updated_at`,
      [item.id, item.categoryId, item.name.trim(), item.pricePaisa,
        item.trackStock === null ? null : Number(item.trackStock), item.pctCode.trim() || null, now, now]);
    await db.execute('DELETE FROM item_variants WHERE item_id = ?', [item.id]);
    for (const [i, s] of item.sizes.entries()) {
      await db.execute('INSERT INTO item_variants (id, item_id, name, price_paisa, position) VALUES (?, ?, ?, ?, ?)',
        [newId(), item.id, s.name, s.pricePaisa, i]);
    }
    await db.execute('DELETE FROM deal_items WHERE deal_id = ?', [item.id]);
    for (const d of item.parts ?? []) {
      await db.execute('INSERT INTO deal_items (deal_id, item_id, qty) VALUES (?, ?, ?)', [item.id, d.itemId, d.qty]);
    }
    await db.execute('COMMIT');
  } catch (e) {
    await db.execute('ROLLBACK');
    throw e;
  }
}

export async function removeItem(db: Sql, id: string) {
  const used = await db.execute(
    'SELECT i.name FROM deal_items d JOIN items i ON i.id = d.deal_id WHERE d.item_id = ? AND i.deleted_at IS NULL', [id]);
  if (used.rows.length) throw new Error(`Used in deal: ${used.rows[0].name}. Edit that deal first.`);
  await db.execute('UPDATE items SET deleted_at = ? WHERE id = ?', [Date.now(), id]);
}

export async function renameCategory(db: Sql, id: string, name: string) {
  await db.execute('UPDATE categories SET name = ?, updated_at = ? WHERE id = ?', [name.trim(), Date.now(), id]);
}
export async function removeCategory(db: Sql, id: string) {
  await db.execute('UPDATE items SET category_id = NULL WHERE category_id = ?', [id]);
  await db.execute('UPDATE addons SET category_id = NULL WHERE category_id = ?', [id]);
  await db.execute('UPDATE categories SET deleted_at = ? WHERE id = ?', [Date.now(), id]);
}
