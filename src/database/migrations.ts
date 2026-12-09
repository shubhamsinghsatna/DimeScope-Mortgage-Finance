import type { Db } from './types';

/**
 * Versioned, forward-only migrations. NEVER edit a migration that has shipped —
 * append a new one. `PRAGMA user_version` records the applied version.
 */
export interface Migration {
  version: number;
  description: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description: 'Initial schema',
    sql: `
      CREATE TABLE IF NOT EXISTS user_preferences (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        theme TEXT NOT NULL DEFAULT 'system',
        currency TEXT NOT NULL DEFAULT 'USD',
        locale TEXT NOT NULL DEFAULT 'en-US',
        decimal_preference TEXT NOT NULL DEFAULT 'cents',
        notification_preferences TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS saved_calculations (
        id TEXT PRIMARY KEY NOT NULL,
        calculator_id TEXT NOT NULL,
        name TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        serialized_inputs TEXT NOT NULL,
        serialized_assumptions TEXT NOT NULL DEFAULT '[]',
        result_snapshot TEXT NOT NULL DEFAULT '{}',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_saved_calculator ON saved_calculations (calculator_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_saved_updated ON saved_calculations (updated_at DESC);

      CREATE TABLE IF NOT EXISTS calculation_history (
        id TEXT PRIMARY KEY NOT NULL,
        calculator_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_history_created ON calculation_history (created_at DESC);

      CREATE TABLE IF NOT EXISTS favorite_calculators (
        calculator_id TEXT PRIMARY KEY NOT NULL,
        added_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS financial_goals (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        goal_type TEXT NOT NULL,
        target_amount_cents INTEGER NOT NULL,
        current_amount_cents INTEGER NOT NULL DEFAULT 0,
        target_date TEXT,
        contribution_schedule TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS loan_accounts (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        initial_balance_cents INTEGER NOT NULL,
        current_balance_cents INTEGER NOT NULL,
        interest_rate REAL NOT NULL,
        payment_amount_cents INTEGER NOT NULL,
        start_date TEXT NOT NULL,
        term_months INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payment_records (
        id TEXT PRIMARY KEY NOT NULL,
        loan_account_id TEXT NOT NULL REFERENCES loan_accounts (id) ON DELETE CASCADE,
        payment_date TEXT NOT NULL,
        principal_paid_cents INTEGER NOT NULL,
        interest_paid_cents INTEGER NOT NULL,
        extra_principal_cents INTEGER NOT NULL DEFAULT 0,
        recorded_amount_cents INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_payments_loan ON payment_records (loan_account_id, payment_date);

      CREATE TABLE IF NOT EXISTS budget_categories (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'savings')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        is_default INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS budget_entries (
        id TEXT PRIMARY KEY NOT NULL,
        category_id TEXT NOT NULL REFERENCES budget_categories (id) ON DELETE CASCADE,
        amount_cents INTEGER NOT NULL,
        entry_date TEXT NOT NULL,
        recurrence_rule TEXT NOT NULL DEFAULT 'none',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_budget_entries_date ON budget_entries (entry_date);

      CREATE TABLE IF NOT EXISTS net_worth_snapshots (
        id TEXT PRIMARY KEY NOT NULL,
        snapshot_date TEXT NOT NULL,
        assets TEXT NOT NULL,
        liabilities TEXT NOT NULL,
        total_assets_cents INTEGER NOT NULL,
        total_liabilities_cents INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_net_worth_date ON net_worth_snapshots (snapshot_date);

      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        schedule TEXT NOT NULL,
        notification_id TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    description: 'Persist the user’s ad-personalization preference',
    sql: `ALTER TABLE user_preferences ADD COLUMN limit_ad_personalization INTEGER NOT NULL DEFAULT 0;`,
  },
  {
    version: 3,
    description: 'Persist the user’s “Share usage analytics” preference',
    sql: `ALTER TABLE user_preferences ADD COLUMN share_analytics INTEGER NOT NULL DEFAULT 1;`,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

export async function getSchemaVersion(db: Db): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Apply pending migrations, each inside its own transaction. */
export async function migrate(db: Db): Promise<{ from: number; to: number }> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const from = await getSchemaVersion(db);
  if (from > LATEST_SCHEMA_VERSION) {
    // A newer app version created this database. Refuse to touch it rather than corrupt data.
    throw new Error(`Database schema v${from} is newer than this app supports (v${LATEST_SCHEMA_VERSION}).`);
  }
  for (const m of MIGRATIONS) {
    if (m.version <= from) continue;
    await db.withTransactionAsync(async () => {
      await db.execAsync(m.sql);
      // PRAGMA does not accept bound parameters; the version is a trusted integer constant.
      await db.execAsync(`PRAGMA user_version = ${Math.trunc(m.version)}`);
    });
  }
  return { from, to: LATEST_SCHEMA_VERSION };
}
