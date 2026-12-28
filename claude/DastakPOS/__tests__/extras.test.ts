import { importCsv } from '../src/db/importCsv';
import { listItems, removeItem, saveItem } from '../src/db/menu';
import { migrate, Sql } from '../src/db/migrations';
import { currentRates, saveRates } from '../src/db/tax';
import { parseParts } from '../src/utils/deals';

const { DatabaseSync } = require('node:sqlite');

test('import, deal and tax rates', async () => {
  const raw = new DatabaseSync(':memory:');
  const db: Sql = { execute: async (q, p = []) => ({ rows: raw.prepare(q).all(...p) }) };
  await migrate(db);
  const csv = 'category,name,price,size\nPizza,Fajita,500,Small\nPizza,Fajita,900,Large\nDrinks,Cola,100';
  expect(await importCsv(db, csv)).toEqual({ added: 2, skipped: 0 });
  expect((await importCsv(db, csv)).added).toBe(0);
  const all = await listItems(db, null);
  const cola = all.find(i => i.name === 'Cola')!;
  await saveItem(db, { ...cola, id: 'deal', name: 'Deal 1', parts: parseParts('2 x cola', all) });
  await expect(removeItem(db, cola.id)).rejects.toThrow('Deal 1');
  await saveRates(db, { cash: '16', card: '8', wallet: '8' });
  expect(await currentRates(db)).toEqual({ cash: 1600, card: 800, wallet: 800 });
});
