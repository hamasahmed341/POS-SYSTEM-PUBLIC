import { toPaisa } from '../utils/money';
import { newId } from './menu';
import type { Sql } from './migrations';

export const methods = ['cash', 'card', 'wallet'] as const;

// "16" -> 1600 basis points
export function toBp(percent: string) {
  const bp = toPaisa(percent);
  if (bp > 10000) throw new Error('Tax cannot be above 100%');
  return bp;
}
// Old rates are kept, so past bills can be explained.
export async function saveRates(db: Sql, rates: Record<string, string>) {
  const values = methods.map(m => [m, toBp(rates[m] ?? '')] as const);
  const now = Date.now();
  for (const [method, bp] of values) {
    await db.execute(`INSERT INTO tax_rates (id, payment_method, rate_bp, effective_from, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`, [newId(), method, bp, now, now, now]);
  }
}
export async function currentRates(db: Sql) {
  const { rows } = await db.execute('SELECT payment_method, rate_bp FROM tax_rates ORDER BY effective_from, rowid');
  return Object.fromEntries(rows.map(r => [r.payment_method, r.rate_bp as number]));
}
