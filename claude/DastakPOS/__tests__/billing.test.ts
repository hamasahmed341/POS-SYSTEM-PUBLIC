import { migrate, Sql } from '../src/db/migrations';
import { saveOrder } from '../src/db/orders';
import { discountOf, settle } from '../src/utils/bill';

const { DatabaseSync } = require('node:sqlite');
const rates = { cash: 1600, card: 800 };

test('tax, split and discount', () => {
  expect(settle(100000, rates, 0, 0).total).toBe(116000);
  expect(settle(100000, rates, 108000, 0).payments).toHaveLength(1);
  const split = settle(100000, rates, 54000, 0);
  expect(split.total).toBe(112000);
  expect(split.tax).toBe(12000);
  expect(() => settle(100000, rates, 200000, 0)).toThrow();
  expect(discountOf(100000, 1000, 0)).toBe(10000);
});

test('bill numbers are sequential', async () => {
  const raw = new DatabaseSync(':memory:');
  const db: Sql = { execute: async (q, p = []) => ({ rows: raw.prepare(q).all(...p) }) };
  await migrate(db);
  const lines = [{ key: 'a', itemId: 'a', name: 'Cola', unitPrice: 10000, qty: 2 }];
  const result = settle(20000, rates, 0, 0);
  expect(await saveOrder(db, lines, 0, result)).toBe(1);
  expect(await saveOrder(db, lines, 0, result)).toBe(2);
});
