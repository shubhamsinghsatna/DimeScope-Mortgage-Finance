import { newId } from '@/utils/id';

import { getDb } from '../client';
import { nowIso } from '../types';

/* ------------------------------ Favorites ------------------------------ */

export async function listFavorites(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ calculator_id: string }>('SELECT calculator_id FROM favorite_calculators ORDER BY added_at DESC');
  return rows.map((r) => r.calculator_id);
}

export async function addFavorite(calculatorId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT OR IGNORE INTO favorite_calculators (calculator_id, added_at) VALUES (?, ?)', [calculatorId, nowIso()]);
}

export async function removeFavorite(calculatorId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM favorite_calculators WHERE calculator_id = ?', [calculatorId]);
}

/* --------------------------- Usage history ----------------------------- */
// Only calculator identifiers and timestamps are recorded — never input values.

const HISTORY_LIMIT = 200;

export async function recordUsage(calculatorId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO calculation_history (id, calculator_id, created_at) VALUES (?, ?, ?)', [newId(), calculatorId, nowIso()]);
  await db.runAsync(
    `DELETE FROM calculation_history WHERE id NOT IN (SELECT id FROM calculation_history ORDER BY created_at DESC LIMIT ?)`,
    [HISTORY_LIMIT],
  );
}

export async function recentCalculators(limit = 8): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ calculator_id: string }>(
    'SELECT calculator_id, MAX(created_at) AS last_used FROM calculation_history GROUP BY calculator_id ORDER BY last_used DESC LIMIT ?',
    [limit],
  );
  return rows.map((r) => r.calculator_id);
}

export async function frequentCalculators(limit = 6): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ calculator_id: string }>(
    'SELECT calculator_id, COUNT(*) AS uses FROM calculation_history GROUP BY calculator_id ORDER BY uses DESC, MAX(created_at) DESC LIMIT ?',
    [limit],
  );
  return rows.map((r) => r.calculator_id);
}

export async function clearHistory(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM calculation_history');
}

/* ----------------------------- Preferences ----------------------------- */

export type ThemePreference = 'system' | 'light' | 'dark';
export type DecimalPreference = 'cents' | 'whole';

export interface NotificationPreferences {
  enabled: boolean;
  hour: number;
  minute: number;
}

export interface UserPreferences {
  theme: ThemePreference;
  currency: 'USD';
  locale: 'en-US';
  decimalPreference: DecimalPreference;
  notifications: NotificationPreferences;
  /** Request non-personalized ads only. */
  limitAdPersonalization: boolean;
  /** Send anonymous usage analytics (screens and features used, never entered values). */
  shareAnalytics: boolean;
  updatedAt: string | null;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'system',
  currency: 'USD',
  locale: 'en-US',
  decimalPreference: 'cents',
  notifications: { enabled: false, hour: 9, minute: 0 },
  limitAdPersonalization: false,
  shareAnalytics: true,
  updatedAt: null,
};

interface PrefRow {
  theme: string;
  currency: string;
  locale: string;
  decimal_preference: string;
  notification_preferences: string;
  limit_ad_personalization: number;
  share_analytics?: number;
  updated_at: string;
}

export async function getPreferences(): Promise<UserPreferences> {
  const db = await getDb();
  const row = await db.getFirstAsync<PrefRow>('SELECT * FROM user_preferences WHERE id = 1');
  if (!row) return DEFAULT_PREFERENCES;
  let notifications = DEFAULT_PREFERENCES.notifications;
  try {
    notifications = { ...notifications, ...(JSON.parse(row.notification_preferences) as Partial<NotificationPreferences>) };
  } catch {
    // keep defaults on corrupt JSON
  }
  return {
    theme: row.theme === 'light' || row.theme === 'dark' ? row.theme : 'system',
    currency: 'USD',
    locale: 'en-US',
    decimalPreference: row.decimal_preference === 'whole' ? 'whole' : 'cents',
    notifications,
    limitAdPersonalization: row.limit_ad_personalization === 1,
    shareAnalytics: row.share_analytics !== 0,
    updatedAt: row.updated_at,
  };
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  const db = await getDb();
  const now = nowIso();
  await db.runAsync(
    `INSERT INTO user_preferences (id, theme, currency, locale, decimal_preference, notification_preferences, limit_ad_personalization, share_analytics, created_at, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET theme = excluded.theme, currency = excluded.currency, locale = excluded.locale,
       decimal_preference = excluded.decimal_preference, notification_preferences = excluded.notification_preferences,
       limit_ad_personalization = excluded.limit_ad_personalization, share_analytics = excluded.share_analytics,
       updated_at = excluded.updated_at`,
    [
      prefs.theme,
      prefs.currency,
      prefs.locale,
      prefs.decimalPreference,
      JSON.stringify(prefs.notifications),
      prefs.limitAdPersonalization ? 1 : 0,
      prefs.shareAnalytics ? 1 : 0,
      now,
      now,
    ],
  );
}
