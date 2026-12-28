// All money is an integer number of paisa. Tax rates are basis points (1600 = 16%).
export function toPaisa(input: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/,/g, ''));
  if (!m) throw new Error('Invalid amount');
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}
export function formatPaisa(p: number): string {
  const sign = p < 0 ? '-' : '';
  const a = Math.abs(p);
  const rupees = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}Rs ${rupees}.${String(a % 100).padStart(2, '0')}`;
}
export function taxOn(paisa: number, rateBp: number): number {
  return Math.round((paisa * rateBp) / 10000);
}
