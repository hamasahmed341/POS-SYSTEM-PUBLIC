import { listItems, parseSizes, removeItem, saveItem } from '../src/db/menu';
import { migrate, Sql } from '../src/db/migrations';

const { DatabaseSync } = require('node:sqlite');

test('items with sizes save, update and remove', async () => {
  const raw = new DatabaseSync(':memory:');
  const db: Sql = { execute: async (q, p = []) => ({ rows: raw.prepare(q).all(...p) }) };
  await migrate(db);
  const item = { id: 'a', categoryId: null, name: 'Pizza', pricePaisa: 50000,
    trackStock: null, pctCode: '', sizes: parseSizes('Small = 500\nLarge = 900') };
  await saveItem(db, item);
  await saveItem(db, { ...item, name: 'Fajita Pizza' });
  const [saved] = await listItems(db, null);
  expect(saved.name).toBe('Fajita Pizza');
  expect(saved.sizes).toHaveLength(2);
  await removeItem(db, 'a');
  expect(await listItems(db, null)).toHaveLength(0);
  expect(() => parseSizes('Large 900')).toThrow();
});
