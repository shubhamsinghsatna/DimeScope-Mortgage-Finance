import { z } from 'zod';

import { getDb } from '../client';
import { LATEST_SCHEMA_VERSION } from '../migrations';
import type { SqlValue } from '../types';

/**
 * Local backup & restore. A backup is a JSON document containing the rows of every user-data
 * table. It is written to the device and shared only where the user chooses — never uploaded.
 */

export const BACKUP_FORMAT = 1;

const text = z.string().max(200_000);
const shortText = z.string().max(500);
const int = z.number().int().finite();
const real = z.number().finite();
const nullableText = shortText.nullable();

/** Whitelisted columns per table. Keys are trusted constants used to build INSERT statements. */
const TABLES = {
  user_preferences: z.object({
    id: z.literal(1),
    theme: shortText,
    currency: shortText,
    locale: shortText,
    decimal_preference: shortText,
    notification_preferences: text,
    // Added in schema v2; older backups default to 0.
    limit_ad_personalization: int.default(0),
    // Added in schema v3; older backups default to 1 (on).
    share_analytics: int.default(1),
    created_at: shortText,
    updated_at: shortText,
  }),
  saved_calculations: z.object({
    id: shortText,
    calculator_id: shortText,
    name: shortText,
    schema_version: int,
    serialized_inputs: text,
    serialized_assumptions: text,
    result_snapshot: text,
    is_pinned: int,
    created_at: shortText,
    updated_at: shortText,
  }),
  favorite_calculators: z.object({ calculator_id: shortText, added_at: shortText }),
  financial_goals: z.object({
    id: shortText,
    name: shortText,
    goal_type: shortText,
    target_amount_cents: int,
    current_amount_cents: int,
    target_date: nullableText,
    contribution_schedule: text,
    created_at: shortText,
    updated_at: shortText,
  }),
  loan_accounts: z.object({
    id: shortText,
    name: shortText,
    initial_balance_cents: int,
    current_balance_cents: int,
    interest_rate: real,
    payment_amount_cents: int,
    start_date: shortText,
    term_months: int,
    created_at: shortText,
    updated_at: shortText,
  }),
  payment_records: z.object({
    id: shortText,
    loan_account_id: shortText,
    payment_date: shortText,
    principal_paid_cents: int,
    interest_paid_cents: int,
    extra_principal_cents: int,
    recorded_amount_cents: int,
  }),
  budget_categories: z.object({ id: shortText, name: shortText, type: z.enum(['income', 'expense', 'savings']), sort_order: int, is_default: int }),
  budget_entries: z.object({
    id: shortText,
    category_id: shortText,
    amount_cents: int,
    entry_date: shortText,
    recurrence_rule: shortText,
    note: shortText,
    created_at: shortText,
  }),
  net_worth_snapshots: z.object({
    id: shortText,
    snapshot_date: shortText,
    assets: text,
    liabilities: text,
    total_assets_cents: int,
    total_liabilities_cents: int,
    created_at: shortText,
  }),
} as const;

type TableName = keyof typeof TABLES;
/** Insert order respects foreign keys; delete order is the reverse. */
const TABLE_ORDER: TableName[] = [
  'user_preferences',
  'saved_calculations',
  'favorite_calculators',
  'financial_goals',
  'loan_accounts',
  'payment_records',
  'budget_categories',
  'budget_entries',
  'net_worth_snapshots',
];

const MAX_ROWS = 100_000;

const backupSchema = z.object({
  app: z.literal('DimeScope'),
  format: z.literal(BACKUP_FORMAT),
  schemaVersion: int.min(1),
  exportedAt: shortText,
  tables: z.object(
    Object.fromEntries(TABLE_ORDER.map((t) => [t, z.array(TABLES[t]).max(MAX_ROWS).default([])])) as { [K in TableName]: z.ZodDefault<z.ZodArray<(typeof TABLES)[K]>> },
  ),
});

export type BackupDocument = z.infer<typeof backupSchema>;

export async function exportBackup(): Promise<BackupDocument> {
  const db = await getDb();
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLE_ORDER) {
    const cols = Object.keys(TABLES[t].shape).join(', ');
    tables[t] = await db.getAllAsync(`SELECT ${cols} FROM ${t}`);
  }
  return {
    app: 'DimeScope',
    format: BACKUP_FORMAT,
    schemaVersion: LATEST_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    tables: tables as BackupDocument['tables'],
  };
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

/** Parse and validate a backup file. Throws a user-facing BackupError for corrupt or incompatible files. */
export function parseBackup(json: string): BackupDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new BackupError('This file is not a valid DimeScope backup (it could not be read as JSON).');
  }
  const parsed = backupSchema.safeParse(raw);
  if (!parsed.success) {
    const app = (raw as { app?: unknown } | null)?.app;
    if (app !== 'DimeScope') throw new BackupError('This file is not a DimeScope backup.');
    throw new BackupError('This backup file is damaged or incomplete, so nothing was restored.');
  }
  if (parsed.data.schemaVersion > LATEST_SCHEMA_VERSION) {
    throw new BackupError('This backup was created by a newer version of DimeScope. Update the app, then try again.');
  }
  return parsed.data;
}

/** Replace all local data with the backup contents in a single transaction (all-or-nothing). */
export async function restoreBackup(doc: BackupDocument): Promise<{ restoredRows: number }> {
  const db = await getDb();
  let restored = 0;
  await db.withTransactionAsync(async () => {
    for (const t of [...TABLE_ORDER].reverse()) await db.runAsync(`DELETE FROM ${t}`);
    for (const t of TABLE_ORDER) {
      const cols = Object.keys(TABLES[t].shape);
      const sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const row of doc.tables[t] as Record<string, SqlValue>[]) {
        await db.runAsync(sql, cols.map((c) => row[c] ?? null));
        restored += 1;
      }
    }
  });
  return { restoredRows: restored };
}

export type ClearScope = 'all' | 'saved' | 'history' | 'planning';

/** Permanently delete local user data. Preferences survive unless scope is 'all'. */
export async function clearLocalData(scope: ClearScope): Promise<void> {
  const db = await getDb();
  const groups: Record<ClearScope, string[]> = {
    saved: ['saved_calculations'],
    history: ['calculation_history', 'favorite_calculators'],
    planning: ['payment_records', 'loan_accounts', 'financial_goals', 'budget_entries', 'budget_categories', 'net_worth_snapshots', 'reminders'],
    all: [
      'payment_records',
      'loan_accounts',
      'financial_goals',
      'budget_entries',
      'budget_categories',
      'net_worth_snapshots',
      'reminders',
      'saved_calculations',
      'calculation_history',
      'favorite_calculators',
      'user_preferences',
    ],
  };
  await db.withTransactionAsync(async () => {
    for (const t of groups[scope]) await db.runAsync(`DELETE FROM ${t}`);
  });
}
