import { Line, Payment, subtotalOf } from '../utils/bill';
import { newId } from './menu';
import type { Sql } from './migrations';

export async function saveOrder(db: Sql, lines: Line[], discount: number, result: { payments: Payment[]; tax: number; total: number }) {
  if (!lines.length) throw new Error('The cart is empty');
  const id = newId();
  await db.execute('BEGIN');
  try {
    await db.execute(
      `INSERT INTO orders (id, bill_no, created_at, subtotal, discount, tax, total)
       VALUES (?, (SELECT COALESCE(MAX(bill_no), 0) + 1 FROM orders), ?, ?, ?, ?, ?)`,
      [id, Date.now(), subtotalOf(lines), discount, result.tax, result.total]);
    for (const l of lines) {
      await db.execute('INSERT INTO order_items (order_id, item_id, name, unit_price, qty) VALUES (?, ?, ?, ?, ?)',
        [id, l.itemId, l.name, l.unitPrice, l.qty]);
    }
    for (const p of result.payments) {
      await db.execute('INSERT INTO payments (order_id, method, amount, tax, rate_bp) VALUES (?, ?, ?, ?, ?)',
        [id, p.method, p.amount, p.tax, p.rateBp]);
    }
    const { rows } = await db.execute('SELECT bill_no FROM orders WHERE id = ?', [id]);
    await db.execute('COMMIT');
    return rows[0].bill_no as number;
  } catch (e) {
    await db.execute('ROLLBACK');
    throw e;
  }
}
