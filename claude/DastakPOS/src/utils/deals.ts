import type { Item, Part } from '../db/menu';

export function parseParts(text: string, items: Item[]): Part[] {
  return text.split('\n').filter(l => l.trim()).map(line => {
    const m = /^\s*(\d+)\s*x\s+(.+?)\s*$/i.exec(line);
    if (!m || Number(m[1]) < 1) throw new Error(`Write deal lines as 2 x Item name: ${line}`);
    const found = items.filter(i => i.name.toLowerCase() === m[2].toLowerCase());
    if (found.length !== 1) throw new Error(found.length ? `Two items are named ${m[2]}` : `No item named ${m[2]}`);
    return { itemId: found[0].id, qty: Number(m[1]) };
  });
}
export function formatParts(parts: Part[], items: Item[]) {
  return parts.map(p => `${p.qty} x ${items.find(i => i.id === p.itemId)?.name ?? '?'}`).join('\n');
}
