import { taxOn } from './money';

export type Line = { key: string; itemId: string; name: string; unitPrice: number; qty: number };
export type Rates = Record<string, number>;
export type Payment = { method: string; amount: number; tax: number; rateBp: number };

export const subtotalOf = (lines: Line[]) => lines.reduce((s, l) => s + l.unitPrice * l.qty, 0);

// "10%" or an amount already in paisa
export function discountOf(subtotal: number, percentBp: number | null, amount: number) {
  const d = percentBp === null ? amount : taxOn(subtotal, percentBp);
  if (d > subtotal) throw new Error('Discount is more than the bill');
  return d;
}

// card and wallet are the amounts charged (tax included). Cash pays the rest.
export function settle(taxable: number, rates: Rates, card: number, wallet: number) {
  let left = taxable;
  const payments: Payment[] = [];
  for (const [method, amount] of [['card', card], ['wallet', wallet]] as const) {
    if (!amount) continue;
    const rateBp = rates[method] ?? 0;
    let net = Math.round((amount * 10000) / (10000 + rateBp));
    if (Math.abs(amount - (left + taxOn(left, rateBp))) <= 1) net = left;
    if (net > left) throw new Error(`The ${method} amount is more than the balance`);
    payments.push({ method, amount, tax: amount - net, rateBp });
    left -= net;
  }
  if (left > 0 || !payments.length) {
    const rateBp = rates.cash ?? 0;
    payments.push({ method: 'cash', amount: left + taxOn(left, rateBp), tax: taxOn(left, rateBp), rateBp });
  }
  const tax = payments.reduce((s, p) => s + p.tax, 0);
  return { payments, tax, total: payments.reduce((s, p) => s + p.amount, 0) };
}
