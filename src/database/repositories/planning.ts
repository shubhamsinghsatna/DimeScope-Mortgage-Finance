import { newId } from '@/utils/id';

import { getDb } from '../client';
import { type SqlValue, fromCentsInt, nowIso, toCentsInt } from '../types';

/* --------------------------------------------------------------------------
 * Planning records are the user's ACTUAL tracked data (goals, loans they hold,
 * budgets, net-worth snapshots). They are kept separate from saved calculator
 * scenarios, which are hypothetical.
 * ------------------------------------------------------------------------ */

/* ------------------------------- Goals --------------------------------- */

export type GoalType = 'savings' | 'emergency' | 'debtPayoff' | 'mortgagePayoff' | 'retirement' | 'downPayment' | 'other';

export const GOAL_TYPE_LABEL: Record<GoalType, string> = {
  savings: 'Savings',
  emergency: 'Emergency fund',
  debtPayoff: 'Debt payoff',
  mortgagePayoff: 'Mortgage payoff',
  retirement: 'Retirement',
  downPayment: 'Down payment',
  other: 'Other',
};

export interface FinancialGoal {
  id: string;
  name: string;
  goalType: GoalType;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  monthlyContribution: number;
  createdAt: string;
  updatedAt: string;
}

interface GoalRow {
  id: string;
  name: string;
  goal_type: string;
  target_amount_cents: number;
  current_amount_cents: number;
  target_date: string | null;
  contribution_schedule: string;
  created_at: string;
  updated_at: string;
}

const goalFromRow = (r: GoalRow): FinancialGoal => {
  let monthly = 0;
  try {
    monthly = Number((JSON.parse(r.contribution_schedule) as { monthly?: number }).monthly ?? 0) || 0;
  } catch {
    monthly = 0;
  }
  return {
    id: r.id,
    name: r.name,
    goalType: (r.goal_type in GOAL_TYPE_LABEL ? r.goal_type : 'other') as GoalType,
    targetAmount: fromCentsInt(r.target_amount_cents),
    currentAmount: fromCentsInt(r.current_amount_cents),
    targetDate: r.target_date,
    monthlyContribution: monthly,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
};

export type GoalInput = Omit<FinancialGoal, 'id' | 'createdAt' | 'updatedAt'>;

export async function listGoals(): Promise<FinancialGoal[]> {
  const db = await getDb();
  return (await db.getAllAsync<GoalRow>('SELECT * FROM financial_goals ORDER BY created_at ASC')).map(goalFromRow);
}

export async function upsertGoal(goal: GoalInput & { id?: string }): Promise<string> {
  const db = await getDb();
  const now = nowIso();
  const id = goal.id ?? newId();
  const params: SqlValue[] = [
    id,
    goal.name.trim().slice(0, 80) || 'Goal',
    goal.goalType,
    toCentsInt(goal.targetAmount),
    toCentsInt(goal.currentAmount),
    goal.targetDate,
    JSON.stringify({ monthly: goal.monthlyContribution }),
    now,
    now,
  ];
  await db.runAsync(
    `INSERT INTO financial_goals (id, name, goal_type, target_amount_cents, current_amount_cents, target_date, contribution_schedule, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, goal_type = excluded.goal_type, target_amount_cents = excluded.target_amount_cents,
       current_amount_cents = excluded.current_amount_cents, target_date = excluded.target_date,
       contribution_schedule = excluded.contribution_schedule, updated_at = excluded.updated_at`,
    params,
  );
  return id;
}

export async function deleteGoal(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM financial_goals WHERE id = ?', [id]);
}

/* --------------------------- Loan accounts ------------------------------ */

export interface LoanAccount {
  id: string;
  name: string;
  initialBalance: number;
  currentBalance: number;
  interestRate: number;
  paymentAmount: number;
  startDate: string;
  termMonths: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRecord {
  id: string;
  loanAccountId: string;
  paymentDate: string;
  principalPaid: number;
  interestPaid: number;
  extraPrincipal: number;
  recordedAmount: number;
}

interface LoanRow {
  id: string;
  name: string;
  initial_balance_cents: number;
  current_balance_cents: number;
  interest_rate: number;
  payment_amount_cents: number;
  start_date: string;
  term_months: number;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
  id: string;
  loan_account_id: string;
  payment_date: string;
  principal_paid_cents: number;
  interest_paid_cents: number;
  extra_principal_cents: number;
  recorded_amount_cents: number;
}

const loanFromRow = (r: LoanRow): LoanAccount => ({
  id: r.id,
  name: r.name,
  initialBalance: fromCentsInt(r.initial_balance_cents),
  currentBalance: fromCentsInt(r.current_balance_cents),
  interestRate: r.interest_rate,
  paymentAmount: fromCentsInt(r.payment_amount_cents),
  startDate: r.start_date,
  termMonths: r.term_months,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const paymentFromRow = (r: PaymentRow): PaymentRecord => ({
  id: r.id,
  loanAccountId: r.loan_account_id,
  paymentDate: r.payment_date,
  principalPaid: fromCentsInt(r.principal_paid_cents),
  interestPaid: fromCentsInt(r.interest_paid_cents),
  extraPrincipal: fromCentsInt(r.extra_principal_cents),
  recordedAmount: fromCentsInt(r.recorded_amount_cents),
});

export async function listLoanAccounts(): Promise<LoanAccount[]> {
  const db = await getDb();
  return (await db.getAllAsync<LoanRow>('SELECT * FROM loan_accounts ORDER BY created_at ASC')).map(loanFromRow);
}

export type LoanAccountInput = Omit<LoanAccount, 'id' | 'createdAt' | 'updatedAt' | 'currentBalance'> & { id?: string };

export async function upsertLoanAccount(input: LoanAccountInput): Promise<string> {
  const db = await getDb();
  const now = nowIso();
  const id = input.id ?? newId();
  const existing = input.id ? await db.getFirstAsync<LoanRow>('SELECT * FROM loan_accounts WHERE id = ?', [input.id]) : null;
  await db.withTransactionAsync(async () => {
    if (existing) {
      await db.runAsync(
        `UPDATE loan_accounts SET name = ?, initial_balance_cents = ?, interest_rate = ?, payment_amount_cents = ?, start_date = ?, term_months = ?, updated_at = ? WHERE id = ?`,
        [input.name.trim().slice(0, 80) || 'Loan', toCentsInt(input.initialBalance), input.interestRate, toCentsInt(input.paymentAmount), input.startDate, Math.round(input.termMonths), now, id],
      );
    } else {
      await db.runAsync(
        `INSERT INTO loan_accounts (id, name, initial_balance_cents, current_balance_cents, interest_rate, payment_amount_cents, start_date, term_months, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, input.name.trim().slice(0, 80) || 'Loan', toCentsInt(input.initialBalance), toCentsInt(input.initialBalance), input.interestRate, toCentsInt(input.paymentAmount), input.startDate, Math.round(input.termMonths), now, now],
      );
    }
    await recomputeLoanBalance(id);
  });
  return id;
}

/** Current balance = initial balance − all recorded principal (scheduled + extra), floored at zero. */
async function recomputeLoanBalance(loanId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE loan_accounts SET current_balance_cents = MAX(0, initial_balance_cents - COALESCE(
       (SELECT SUM(principal_paid_cents + extra_principal_cents) FROM payment_records WHERE loan_account_id = ?), 0)),
       updated_at = ? WHERE id = ?`,
    [loanId, nowIso(), loanId],
  );
}

export async function deleteLoanAccount(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM payment_records WHERE loan_account_id = ?', [id]);
    await db.runAsync('DELETE FROM loan_accounts WHERE id = ?', [id]);
  });
}

export async function listPayments(loanAccountId: string): Promise<PaymentRecord[]> {
  const db = await getDb();
  return (await db.getAllAsync<PaymentRow>('SELECT * FROM payment_records WHERE loan_account_id = ? ORDER BY payment_date DESC', [loanAccountId])).map(paymentFromRow);
}

export async function addPayment(p: Omit<PaymentRecord, 'id' | 'recordedAmount'>): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO payment_records (id, loan_account_id, payment_date, principal_paid_cents, interest_paid_cents, extra_principal_cents, recorded_amount_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        p.loanAccountId,
        p.paymentDate,
        toCentsInt(p.principalPaid),
        toCentsInt(p.interestPaid),
        toCentsInt(p.extraPrincipal),
        toCentsInt(p.principalPaid) + toCentsInt(p.interestPaid) + toCentsInt(p.extraPrincipal),
      ],
    );
    await recomputeLoanBalance(p.loanAccountId);
  });
}

export async function deletePayment(id: string, loanAccountId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM payment_records WHERE id = ?', [id]);
    await recomputeLoanBalance(loanAccountId);
  });
}

/* -------------------------------- Budget -------------------------------- */

export type BudgetCategoryType = 'income' | 'expense' | 'savings';

export interface BudgetCategory {
  id: string;
  name: string;
  type: BudgetCategoryType;
  sortOrder: number;
  isDefault: boolean;
}

export interface BudgetEntry {
  id: string;
  categoryId: string;
  amount: number;
  entryDate: string;
  recurrence: 'none' | 'monthly';
  note: string;
}

const DEFAULT_CATEGORIES: [string, BudgetCategoryType][] = [
  ['Salary & wages', 'income'],
  ['Other income', 'income'],
  ['Housing', 'expense'],
  ['Utilities', 'expense'],
  ['Transportation', 'expense'],
  ['Insurance', 'expense'],
  ['Groceries', 'expense'],
  ['Healthcare', 'expense'],
  ['Education', 'expense'],
  ['Debt payments', 'expense'],
  ['Entertainment', 'expense'],
  ['Dining out', 'expense'],
  ['Personal & household', 'expense'],
  ['Savings & investing', 'savings'],
];

export async function listBudgetCategories(): Promise<BudgetCategory[]> {
  const db = await getDb();
  let rows = await db.getAllAsync<{ id: string; name: string; type: BudgetCategoryType; sort_order: number; is_default: number }>(
    'SELECT * FROM budget_categories ORDER BY sort_order ASC, name ASC',
  );
  if (rows.length === 0) {
    await db.withTransactionAsync(async () => {
      for (let i = 0; i < DEFAULT_CATEGORIES.length; i++) {
        const [name, type] = DEFAULT_CATEGORIES[i]!;
        await db.runAsync('INSERT INTO budget_categories (id, name, type, sort_order, is_default) VALUES (?, ?, ?, ?, 1)', [newId(), name, type, i]);
      }
    });
    rows = await db.getAllAsync('SELECT * FROM budget_categories ORDER BY sort_order ASC, name ASC');
  }
  return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, sortOrder: r.sort_order, isDefault: r.is_default === 1 }));
}

export async function addBudgetCategory(name: string, type: BudgetCategoryType): Promise<string> {
  const db = await getDb();
  const id = newId();
  const max = await db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM budget_categories');
  await db.runAsync('INSERT INTO budget_categories (id, name, type, sort_order, is_default) VALUES (?, ?, ?, ?, 0)', [id, name.trim().slice(0, 40) || 'Category', type, (max?.m ?? 0) + 1]);
  return id;
}

export async function deleteBudgetCategory(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM budget_entries WHERE category_id = ?', [id]);
    await db.runAsync('DELETE FROM budget_categories WHERE id = ?', [id]);
  });
}

interface EntryRow {
  id: string;
  category_id: string;
  amount_cents: number;
  entry_date: string;
  recurrence_rule: string;
  note: string;
}

const entryFromRow = (r: EntryRow): BudgetEntry => ({
  id: r.id,
  categoryId: r.category_id,
  amount: fromCentsInt(r.amount_cents),
  entryDate: r.entry_date,
  recurrence: r.recurrence_rule === 'monthly' ? 'monthly' : 'none',
  note: r.note,
});

/**
 * Entries that apply to a calendar month (YYYY-MM): one-time entries dated in that month,
 * plus monthly recurring entries that started in or before it.
 */
export async function listBudgetEntriesForMonth(month: string): Promise<BudgetEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT * FROM budget_entries
     WHERE (recurrence_rule = 'none' AND substr(entry_date, 1, 7) = ?)
        OR (recurrence_rule = 'monthly' AND substr(entry_date, 1, 7) <= ?)
     ORDER BY entry_date ASC`,
    [month, month],
  );
  return rows.map(entryFromRow);
}

export async function upsertBudgetEntry(entry: Omit<BudgetEntry, 'id'> & { id?: string }): Promise<string> {
  const db = await getDb();
  const id = entry.id ?? newId();
  await db.runAsync(
    `INSERT INTO budget_entries (id, category_id, amount_cents, entry_date, recurrence_rule, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, amount_cents = excluded.amount_cents, entry_date = excluded.entry_date,
       recurrence_rule = excluded.recurrence_rule, note = excluded.note`,
    [id, entry.categoryId, toCentsInt(entry.amount), entry.entryDate, entry.recurrence, entry.note.slice(0, 120), nowIso()],
  );
  return id;
}

export async function deleteBudgetEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM budget_entries WHERE id = ?', [id]);
}

/* ------------------------------ Net worth ------------------------------- */

export interface NetWorthLine {
  label: string;
  amount: number;
}

export interface NetWorthSnapshot {
  id: string;
  snapshotDate: string;
  assets: NetWorthLine[];
  liabilities: NetWorthLine[];
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

interface SnapshotRow {
  id: string;
  snapshot_date: string;
  assets: string;
  liabilities: string;
  total_assets_cents: number;
  total_liabilities_cents: number;
}

const parseLines = (json: string): NetWorthLine[] => {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((x): x is NetWorthLine => typeof x === 'object' && x !== null && typeof (x as NetWorthLine).label === 'string' && typeof (x as NetWorthLine).amount === 'number') : [];
  } catch {
    return [];
  }
};

export async function listNetWorthSnapshots(): Promise<NetWorthSnapshot[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SnapshotRow>('SELECT * FROM net_worth_snapshots ORDER BY snapshot_date ASC, created_at ASC');
  return rows.map((r) => ({
    id: r.id,
    snapshotDate: r.snapshot_date,
    assets: parseLines(r.assets),
    liabilities: parseLines(r.liabilities),
    totalAssets: fromCentsInt(r.total_assets_cents),
    totalLiabilities: fromCentsInt(r.total_liabilities_cents),
    netWorth: fromCentsInt(r.total_assets_cents - r.total_liabilities_cents),
  }));
}

export async function addNetWorthSnapshot(snapshotDate: string, assets: NetWorthLine[], liabilities: NetWorthLine[]): Promise<string> {
  const db = await getDb();
  const id = newId();
  const ta = assets.reduce((s, a) => s + toCentsInt(a.amount), 0);
  const tl = liabilities.reduce((s, l) => s + toCentsInt(l.amount), 0);
  await db.runAsync(
    'INSERT INTO net_worth_snapshots (id, snapshot_date, assets, liabilities, total_assets_cents, total_liabilities_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, snapshotDate, JSON.stringify(assets), JSON.stringify(liabilities), ta, tl, nowIso()],
  );
  return id;
}

export async function deleteNetWorthSnapshot(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM net_worth_snapshots WHERE id = ?', [id]);
}

/* ------------------------------ Reminders ------------------------------- */

export type ReminderKind = 'savingsGoal' | 'budgetReview' | 'debtReview' | 'bill';

export interface ReminderSchedule {
  /** 'monthly' on a day of month, or 'once' on a date. */
  type: 'monthly' | 'once';
  day?: number;
  date?: string;
  hour: number;
  minute: number;
}

export interface Reminder {
  id: string;
  kind: ReminderKind;
  title: string;
  schedule: ReminderSchedule;
  notificationId: string | null;
  enabled: boolean;
}

export async function listReminders(): Promise<Reminder[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string; kind: ReminderKind; title: string; schedule: string; notification_id: string | null; enabled: number }>(
    'SELECT * FROM reminders ORDER BY created_at ASC',
  );
  return rows.map((r) => {
    let schedule: ReminderSchedule = { type: 'monthly', day: 1, hour: 9, minute: 0 };
    try {
      schedule = JSON.parse(r.schedule) as ReminderSchedule;
    } catch {
      // keep default
    }
    return { id: r.id, kind: r.kind, title: r.title, schedule, notificationId: r.notification_id, enabled: r.enabled === 1 };
  });
}

export async function upsertReminder(r: Omit<Reminder, 'id'> & { id?: string }): Promise<string> {
  const db = await getDb();
  const id = r.id ?? newId();
  await db.runAsync(
    `INSERT INTO reminders (id, kind, title, schedule, notification_id, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, title = excluded.title, schedule = excluded.schedule,
       notification_id = excluded.notification_id, enabled = excluded.enabled`,
    [id, r.kind, r.title.slice(0, 80), JSON.stringify(r.schedule), r.notificationId, r.enabled ? 1 : 0, nowIso()],
  );
  return id;
}

export async function deleteReminder(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM reminders WHERE id = ?', [id]);
}
