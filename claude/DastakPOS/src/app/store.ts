import { create } from 'zustand';
import { db } from '../db/client';
import { migrate } from '../db/migrations';
import { getSetting, setSetting } from '../db/settings';
import type { BusinessType } from '../utils/business';

type State = {
  businessType: BusinessType | null;
  error: string | null;
  ready: boolean;
  load: () => Promise<void>;
  choose: (t: BusinessType) => Promise<void>;
};

export const useApp = create<State>(set => ({
  businessType: null,
  error: null,
  ready: false,
  load: async () => {
    try {
      await migrate(db);
      const saved = await getSetting(db, 'businessType');
      set({ businessType: saved as BusinessType | null, ready: true });
    } catch (e) {
      set({ error: 'Could not open the database: ' + String(e) });
    }
  },
  choose: async t => {
    try {
      await setSetting(db, 'businessType', t);
      set({ businessType: t, error: null });
    } catch {
      set({ error: 'Could not save. Check free storage and try again.' });
    }
  },
}));
