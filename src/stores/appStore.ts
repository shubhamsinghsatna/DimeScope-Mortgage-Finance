import { create } from 'zustand';

import type { TableSpec, Values } from '@/calculators/types';
import {
  DEFAULT_PREFERENCES,
  type UserPreferences,
  addFavorite,
  frequentCalculators,
  getPreferences,
  listFavorites,
  recentCalculators,
  recordUsage,
  removeFavorite,
  savePreferences,
} from '@/database/repositories/usage';
import { track } from '@/services/analytics/analytics';

/**
 * Lightweight shared app state. Persistent data lives in SQLite; this store
 * mirrors what many screens need and keeps it in sync with the repositories.
 */
interface AppState {
  hydrated: boolean;
  /** Set if the local database could not be opened; the app still works for calculations. */
  storageError: string | null;
  preferences: UserPreferences;
  favorites: string[];
  recents: string[];
  frequent: string[];
  /** Saved-data revision counter — screens re-query when it changes. */
  dataRevision: number;
  hydrate: () => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  toggleFavorite: (calculatorId: string) => Promise<void>;
  trackUsage: (calculatorId: string) => Promise<void>;
  refreshUsage: () => Promise<void>;
  bumpData: () => void;
  resetInMemory: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  hydrated: false,
  storageError: null,
  preferences: DEFAULT_PREFERENCES,
  favorites: [],
  recents: [],
  frequent: [],
  dataRevision: 0,

  hydrate: async () => {
    try {
      const [preferences, favorites, recents, frequent] = await Promise.all([getPreferences(), listFavorites(), recentCalculators(), frequentCalculators()]);
      set({ preferences, favorites, recents, frequent, hydrated: true, storageError: null });
    } catch {
      // Never block the app on storage: calculators work without the database.
      set({ hydrated: true, storageError: 'Saved data is temporarily unavailable. Calculators still work.' });
    }
  },

  updatePreferences: async (patch) => {
    const next = { ...get().preferences, ...patch };
    set({ preferences: next });
    try {
      await savePreferences(next);
    } catch {
      set({ storageError: 'Could not save your settings.' });
    }
  },

  toggleFavorite: async (id) => {
    const isFav = get().favorites.includes(id);
    set({ favorites: isFav ? get().favorites.filter((f) => f !== id) : [id, ...get().favorites] });
    try {
      if (isFav) await removeFavorite(id);
      else await addFavorite(id);
    } catch {
      set({ storageError: 'Could not update favorites.' });
    }
  },

  trackUsage: async (id) => {
    track({ name: 'calculator_view', params: { calculator_id: id } });
    set({ recents: [id, ...get().recents.filter((r) => r !== id)].slice(0, 8) });
    try {
      await recordUsage(id);
    } catch {
      // Usage history is non-essential.
    }
  },

  refreshUsage: async () => {
    try {
      const [favorites, recents, frequent] = await Promise.all([listFavorites(), recentCalculators(), frequentCalculators()]);
      set({ favorites, recents, frequent });
    } catch {
      // ignore
    }
  },

  bumpData: () => set({ dataRevision: get().dataRevision + 1 }),

  resetInMemory: () => set({ favorites: [], recents: [], frequent: [], preferences: DEFAULT_PREFERENCES, dataRevision: get().dataRevision + 1 }),
}));

/* ---------------------------------------------------------------------------
 * Drafts keep in-progress calculator inputs in memory while navigating, so a
 * user can leave a calculator and come back without losing what they typed.
 * They are intentionally NOT persisted (no sensitive inputs written to disk
 * unless the user explicitly saves a scenario).
 * ------------------------------------------------------------------------- */

interface DraftState {
  drafts: Record<string, Values>;
  setDraft: (calculatorId: string, values: Values) => void;
  clearDraft: (calculatorId: string) => void;
  clearAll: () => void;
}

export const useDraftStore = create<DraftState>((set) => ({
  drafts: {},
  setDraft: (id, values) => set((s) => ({ drafts: { ...s.drafts, [id]: values } })),
  clearDraft: (id) =>
    set((s) => {
      const next = { ...s.drafts };
      delete next[id];
      return { drafts: next };
    }),
  clearAll: () => set({ drafts: {} }),
}));

/* ---------------------------------------------------------------------------
 * Hand-off for the full-screen schedule viewer (tables can be thousands of rows,
 * too large for route params).
 * ------------------------------------------------------------------------- */


interface ViewerState {
  table: TableSpec | null;
  calculatorTitle: string;
  open: (table: TableSpec, calculatorTitle: string) => void;
}

export const useTableViewerStore = create<ViewerState>((set) => ({
  table: null,
  calculatorTitle: '',
  open: (table, calculatorTitle) => set({ table, calculatorTitle }),
}));
