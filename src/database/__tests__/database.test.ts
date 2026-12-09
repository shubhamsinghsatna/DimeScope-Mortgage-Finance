// Runs in jest-expo's default environment like every other suite. A `@jest-environment node`
// override breaks under pnpm (@babel/runtime is not resolvable from src/, and Expo's lazy
// globals get required after teardown). node:sqlite loads fine in the default environment.
import { setDbForTesting } from '../client';
import { LATEST_SCHEMA_VERSION, MIGRATIONS, getSchemaVersion, migrate } from '../migrations';
import { BackupError, clearLocalData, exportBackup, parseBackup, restoreBackup } from '../repositories/dataManagement';
import {
  addBudgetCategory,
  addNetWorthSnapshot,
  addPayment,
  deleteLoanAccount,
  listBudgetCategories,
  listBudgetEntriesForMonth,
  listGoals,
  listLoanAccounts,
  listNetWorthSnapshots,
  listPayments,
  upsertBudgetEntry,
  upsertGoal,
  upsertLoanAccount,
} from '../repositories/planning';
import { countSaved, createSaved, deleteSaved, duplicateSaved, getSaved, listSaved, setPinned, updateSaved } from '../repositories/savedCalculations';
import { DEFAULT_PREFERENCES, addFavorite, getPreferences, listFavorites, recentCalculators, recordUsage, removeFavorite, savePreferences } from '../repositories/usage';
import { createNodeSqliteDb } from '../testing/nodeSqlite';

let db: ReturnType<typeof createNodeSqliteDb>;

beforeEach(async () => {
  db = createNodeSqliteDb();
  await migrate(db);
  setDbForTesting(db);
});

afterEach(() => {
  setDbForTesting(null);
  db.close();
});

const sample = (name = 'My First House') => ({
  calculatorId: 'mortgage',
  name,
  schemaVersion: 1,
  inputs: { homePrice: 400000, annualRate: 6.5 },
  assumptions: ['Taxes held constant'],
  resultSnapshot: { primary: { label: 'Estimated monthly payment', value: 2672.62, format: 'currency' } },
});

describe('migrations', () => {
  it('migrates an empty database to the latest version and is idempotent', async () => {
    expect(await getSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION);
    const again = await migrate(db);
    expect(again.from).toBe(LATEST_SCHEMA_VERSION);
  });
  it('upgrades an existing v1 database without losing preferences', async () => {
    const old = createNodeSqliteDb();
    await old.withTransactionAsync(async () => {
      await old.execAsync(MIGRATIONS[0]!.sql);
      await old.execAsync('PRAGMA user_version = 1');
    });
    await old.runAsync("INSERT INTO user_preferences (id, theme, created_at, updated_at) VALUES (1, 'dark', 'x', 'x')");
    const r = await migrate(old);
    expect(r).toEqual({ from: 1, to: LATEST_SCHEMA_VERSION });
    const row = await old.getFirstAsync<{ theme: string; limit_ad_personalization: number; share_analytics: number }>('SELECT * FROM user_preferences');
    // Upgraded users keep analytics on by default and can turn it off in Settings.
    expect(row).toEqual(expect.objectContaining({ theme: 'dark', limit_ad_personalization: 0, share_analytics: 1 }));
    old.close();
  });
  it('refuses a database created by a newer app version', async () => {
    await db.execAsync(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow(/newer/);
  });
});

describe('saved calculations', () => {
  it('save, rename, open, duplicate, pin and delete', async () => {
    const s = await createSaved(sample());
    expect((await getSaved(s.id))!.inputs).toEqual({ homePrice: 400000, annualRate: 6.5 });
    await updateSaved(s.id, { name: 'Renamed', inputs: { homePrice: 410000, annualRate: 5.75 } });
    expect((await getSaved(s.id))!.name).toBe('Renamed');
    const copy = await duplicateSaved(s.id);
    expect(copy!.name).toBe('Renamed (copy)');
    await setPinned(copy!.id, true);
    expect((await listSaved())[0]!.id).toBe(copy!.id);
    await deleteSaved(s.id);
    expect(await getSaved(s.id)).toBeNull();
  });
  it('handles thousands of saved scenarios and LIKE-escapes search input', async () => {
    for (let i = 0; i < 2000; i++) await createSaved(sample(`Scenario ${i}`));
    await createSaved(sample('100% down_payment'));
    expect(await countSaved()).toBe(2001);
    expect(await listSaved({ limit: 50 })).toHaveLength(50);
    expect(await listSaved({ search: '100%' })).toHaveLength(1);
    expect(await listSaved({ search: '_' })).toHaveLength(1);
  });
  it('treats SQL in names as plain text', async () => {
    const s = await createSaved(sample("x'); DROP TABLE saved_calculations; --"));
    expect((await getSaved(s.id))!.name).toContain('DROP TABLE');
    expect(await countSaved()).toBe(1);
  });
});

describe('favorites, history, preferences', () => {
  it('persists favorites', async () => {
    await addFavorite('mortgage');
    await addFavorite('mortgage');
    await addFavorite('refinance');
    expect((await listFavorites()).sort()).toEqual(['mortgage', 'refinance']);
    await removeFavorite('mortgage');
    expect(await listFavorites()).toEqual(['refinance']);
  });
  it('records recently used calculators (ids only)', async () => {
    await recordUsage('a');
    await recordUsage('b');
    await recordUsage('a');
    const recent = await recentCalculators();
    expect(new Set(recent)).toEqual(new Set(['a', 'b']));
  });
  it('round-trips preferences, defaulting on first launch', async () => {
    expect(await getPreferences()).toEqual(DEFAULT_PREFERENCES);
    await savePreferences({ ...DEFAULT_PREFERENCES, theme: 'dark', decimalPreference: 'whole', shareAnalytics: false });
    const p = await getPreferences();
    expect(p.theme).toBe('dark');
    expect(p.decimalPreference).toBe('whole');
    expect(p.shareAnalytics).toBe(false);
  });
});

describe('planning records', () => {
  it('goals store cents exactly', async () => {
    await upsertGoal({ name: 'Emergency', goalType: 'emergency', targetAmount: 18000.1, currentAmount: 0.3, targetDate: '2027-10-01', monthlyContribution: 500 });
    const [g] = await listGoals();
    expect(g!.targetAmount).toBe(18000.1);
    expect(g!.currentAmount).toBe(0.3);
    expect(g!.monthlyContribution).toBe(500);
  });
  it('loan balance updates from recorded payments and cascades on delete', async () => {
    const id = await upsertLoanAccount({ name: 'Car', initialBalance: 20000, interestRate: 6, paymentAmount: 400, startDate: '2026-01-01', termMonths: 60 });
    await addPayment({ loanAccountId: id, paymentDate: '2026-02-01', principalPaid: 300, interestPaid: 100, extraPrincipal: 50 });
    expect((await listLoanAccounts())[0]!.currentBalance).toBe(19650);
    expect((await listPayments(id))[0]!.recordedAmount).toBe(450);
    await deleteLoanAccount(id);
    expect(await listPayments(id)).toHaveLength(0);
  });
  it('budget seeds default categories and applies monthly recurrence', async () => {
    const cats = await listBudgetCategories();
    expect(cats.length).toBeGreaterThan(5);
    const custom = await addBudgetCategory('Pets', 'expense');
    await upsertBudgetEntry({ categoryId: custom, amount: 75, entryDate: '2026-09-05', recurrence: 'monthly', note: '' });
    await upsertBudgetEntry({ categoryId: custom, amount: 20, entryDate: '2026-10-02', recurrence: 'none', note: 'Toy' });
    expect(await listBudgetEntriesForMonth('2026-08')).toHaveLength(0);
    expect(await listBudgetEntriesForMonth('2026-09')).toHaveLength(1);
    expect(await listBudgetEntriesForMonth('2026-10')).toHaveLength(2);
    expect(await listBudgetEntriesForMonth('2027-03')).toHaveLength(1);
  });
  it('net worth snapshots compute totals', async () => {
    await addNetWorthSnapshot('2026-10-08', [{ label: 'Cash', amount: 5000.55 }], [{ label: 'Card', amount: 1000.25 }]);
    const [s] = await listNetWorthSnapshots();
    expect(s!.netWorth).toBe(4000.3);
  });
});

describe('backup & restore', () => {
  it('round-trips all user data', async () => {
    await createSaved(sample());
    await addFavorite('mortgage');
    await upsertGoal({ name: 'Trip', goalType: 'savings', targetAmount: 3000, currentAmount: 500, targetDate: null, monthlyContribution: 100 });
    const backup = await exportBackup();
    const json = JSON.stringify(backup);
    await clearLocalData('all');
    expect(await countSaved()).toBe(0);
    const { restoredRows } = await restoreBackup(parseBackup(json));
    expect(restoredRows).toBeGreaterThanOrEqual(3);
    expect(await countSaved()).toBe(1);
    expect(await listFavorites()).toEqual(['mortgage']);
    expect((await listGoals())[0]!.name).toBe('Trip');
  });
  it('rejects corrupted or foreign files without touching data', async () => {
    await createSaved(sample());
    expect(() => parseBackup('{not json')).toThrow(BackupError);
    expect(() => parseBackup(JSON.stringify({ app: 'Other' }))).toThrow(/not a DimeScope backup/);
    const bad = await exportBackup();
    (bad.tables.saved_calculations[0] as Record<string, unknown>).schema_version = 'oops';
    expect(() => parseBackup(JSON.stringify(bad))).toThrow(/damaged/);
    expect(await countSaved()).toBe(1);
  });
  it('rejects backups from a newer schema', async () => {
    const doc = await exportBackup();
    expect(() => parseBackup(JSON.stringify({ ...doc, schemaVersion: LATEST_SCHEMA_VERSION + 5 }))).toThrow(/newer version/);
  });
});
