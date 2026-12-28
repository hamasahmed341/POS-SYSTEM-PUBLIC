import { create } from 'zustand';
import type { Line } from '../../utils/bill';

type Cart = {
  lines: Line[];
  add: (l: Omit<Line, 'qty'>) => void;
  change: (key: string, by: number) => void;
  clear: () => void;
};

export const useCart = create<Cart>(set => ({
  lines: [],
  add: line => set(s => s.lines.some(l => l.key === line.key)
    ? { lines: s.lines.map(l => (l.key === line.key ? { ...l, qty: l.qty + 1 } : l)) }
    : { lines: [...s.lines, { ...line, qty: 1 }] }),
  change: (key, by) => set(s => ({
    lines: s.lines.map(l => (l.key === key ? { ...l, qty: l.qty + by } : l)).filter(l => l.qty > 0),
  })),
  clear: () => set({ lines: [] }),
}));
