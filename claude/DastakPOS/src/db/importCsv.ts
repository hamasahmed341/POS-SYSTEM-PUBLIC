import { toPaisa } from '../utils/money';
import { addCategory, Item, listCategories, listItems, newId, saveItem } from './menu';
import type { Sql } from './migrations';

type Row = { category: string; name: string; price: number; size: string };

// category,name,price,size  (size optional; no commas inside values)
export function parseCsv(text: string): Row[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines[0]?.toLowerCase().startsWith('category,')) lines.shift();
  return lines.map(line => {
    const cells = line.split(',').map(c => c.trim());
    const [category, name, price, size = ''] = cells;
    if (cells.length > 4 || !category || !name || !price) throw new Error(`Bad row: ${line}`);
    return { category, name, price: toPaisa(price), size };
  });
}

// The whole file is checked before anything is written. Existing item names are skipped.
export async function importCsv(db: Sql, text: string) {
  const rows = parseCsv(text);
  const taken = new Set((await listItems(db, null)).map(i => i.name.toLowerCase()));
  const items = new Map<string, Item & { category: string }>();
  let skipped = 0;
  for (const r of rows) {
    const key = r.name.toLowerCase();
    if (taken.has(key)) { skipped++; continue; }
    const item = items.get(key) ?? { id: newId(), categoryId: null, category: r.category,
      name: r.name, pricePaisa: r.price, trackStock: null, pctCode: '', sizes: [] };
    if (r.size) item.sizes.push({ name: r.size, pricePaisa: r.price });
    items.set(key, item);
  }
  for (const item of items.values()) {
    const find = async () => (await listCategories(db)).find(c => c.name.toLowerCase() === item.category.toLowerCase());
    let category = await find();
    if (!category) { await addCategory(db, item.category); category = await find(); }
    await saveItem(db, { ...item, categoryId: category!.id });
  }
  return { added: items.size, skipped };
}
