import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdBanner } from '@/components/ads/AdBanner';
import { FinancialChart } from '@/components/charts/FinancialChart';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup, ListRow, SectionHeader, ToggleRow } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import {
  type BudgetCategory,
  type BudgetCategoryType,
  type BudgetEntry,
  addBudgetCategory,
  deleteBudgetEntry,
  listBudgetCategories,
  listBudgetEntriesForMonth,
  upsertBudgetEntry,
} from '@/database/repositories/planning';
import { calculateBudget } from '@/domain/calculations/budgeting';
import { formatMonthYear, formatValue } from '@/domain/formatting/format';
import { addMonths, todayISO } from '@/domain/math/dates';
import { DateField, MoneyField, NameField } from '@/features/planning/PlanningFields';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

type EntryDraft = Omit<BudgetEntry, 'id'> & { id?: string };

export default function BudgetTracker() {
  const { spacing } = useTheme();
  const revision = useAppStore((s) => s.dataRevision);
  const bumpData = useAppStore((s) => s.bumpData);
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [categories, setCategories] = useState<BudgetCategory[]>([]);
  const [entries, setEntries] = useState<BudgetEntry[]>([]);
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [newCat, setNewCat] = useState<{ name: string; type: BudgetCategoryType } | null>(null);
  const [error, setError] = useState<string | undefined>();

  useFocusEffect(
    useCallback(() => {
      Promise.all([listBudgetCategories(), listBudgetEntriesForMonth(month)])
        .then(([c, e]) => {
          setCategories(c);
          setEntries(e);
        })
        .catch(() => toast('Budget data is unavailable right now.', 'error'));
    }, [month, revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const summary = useMemo(() => {
    const income = entries.filter((e) => catById.get(e.categoryId)?.type === 'income').map((e) => ({ label: catById.get(e.categoryId)!.name, amount: e.amount }));
    const spending = entries
      .filter((e) => catById.get(e.categoryId)?.type !== 'income')
      .map((e) => ({ label: catById.get(e.categoryId)?.name ?? 'Other', amount: e.amount, isSavings: catById.get(e.categoryId)?.type === 'savings' }));
    // Merge duplicate category labels for the breakdown.
    const merged = new Map<string, { label: string; amount: number; isSavings?: boolean }>();
    for (const s of spending) merged.set(s.label, { ...s, amount: (merged.get(s.label)?.amount ?? 0) + s.amount });
    return calculateBudget(income, [...merged.values()]);
  }, [entries, catById]);

  const startEntry = (type: BudgetCategoryType) => {
    const first = categories.find((c) => c.type === type);
    if (!first) return;
    setError(undefined);
    setDraft({ categoryId: first.id, amount: Number.NaN, entryDate: month === todayISO().slice(0, 7) ? todayISO() : `${month}-01`, recurrence: 'none', note: '' });
  };

  const save = async () => {
    if (!draft) return;
    if (!(draft.amount > 0)) {
      setError('Enter an amount greater than zero.');
      return;
    }
    await upsertBudgetEntry(draft);
    setDraft(null);
    bumpData();
  };

  const draftType = draft ? catById.get(draft.categoryId)?.type : undefined;

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Budget tracker' }} />
      <View style={[styles.monthRow, { paddingTop: spacing.lg }]}>
        <IconButton icon="chevronLeft" label="Previous month" onPress={() => setMonth(addMonths(`${month}-01`, -1).slice(0, 7))} />
        <AppText variant="heading" style={styles.flexCenter} accessibilityLiveRegion="polite">
          {formatMonthYear(`${month}-01`)}
        </AppText>
        <IconButton icon="chevronRight" label="Next month" onPress={() => setMonth(addMonths(`${month}-01`, 1).slice(0, 7))} />
      </View>

      <Card tone="soft" style={{ gap: spacing.sm }}>
        <View style={styles.row}>
          <AppText color="secondary" style={styles.flex}>
            Income
          </AppText>
          <AppText variant="bodyStrong">{formatValue(summary.totalIncome, 'currency')}</AppText>
        </View>
        <View style={styles.row}>
          <AppText color="secondary" style={styles.flex}>
            Spending & savings
          </AppText>
          <AppText variant="bodyStrong">{formatValue(summary.totalExpenses, 'currency')}</AppText>
        </View>
        <View style={styles.row}>
          <AppText variant="subheading" style={styles.flex}>
            {summary.remaining >= 0 ? 'Left over' : 'Over budget'}
          </AppText>
          <AppText variant="subheading" color={summary.remaining >= 0 ? 'success' : 'error'}>
            {formatValue(Math.abs(summary.remaining), 'currency')}
          </AppText>
        </View>
        <AppText variant="caption" color="muted">
          Savings rate {formatValue(summary.savingsRate, 'percent', { digits: 1 })}
        </AppText>
      </Card>

      <View style={[styles.row, { gap: spacing.sm }]}>
        <Button label="Add income" icon="plus" variant="secondary" compact style={styles.flex} onPress={() => startEntry('income')} />
        <Button label="Add expense" icon="plus" compact style={styles.flex} onPress={() => startEntry('expense')} />
      </View>

      {summary.categories.length ? <FinancialChart spec={{ kind: 'donut', title: 'Spending by category', format: 'currencyWhole', slices: summary.categories.map((c) => ({ label: c.label, value: c.amount })) }} /> : null}

      <SectionHeader title="Entries" actionLabel="New category" onAction={() => setNewCat({ name: '', type: 'expense' })} />
      {entries.length === 0 ? (
        <EmptyState icon="wallet" title="No entries this month" message="Add income and expenses. Mark regular items as monthly so they repeat automatically." />
      ) : (
        <Card padded={false}>
          {entries.map((e) => {
            const c = catById.get(e.categoryId);
            return (
              <ListRow
                key={e.id}
                icon={c?.type === 'income' ? 'trendingUp' : c?.type === 'savings' ? 'piggyBank' : 'receipt'}
                title={`${c?.name ?? 'Category'}${e.recurrence === 'monthly' ? ' · monthly' : ''}`}
                subtitle={e.note || (e.recurrence === 'monthly' ? `Since ${formatMonthYear(e.entryDate)}` : e.entryDate)}
                right={<AppText variant="bodyStrong" color={c?.type === 'income' ? 'success' : 'default'}>{formatValue(e.amount, 'currency')}</AppText>}
                onPress={() => {
                  setError(undefined);
                  setDraft({ ...e });
                }}
              />
            );
          })}
        </Card>
      )}
      {entries.length > 0 ? <AdBanner placement="budget" /> : null}

      <Dialog
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit entry' : draftType === 'income' ? 'Add income' : 'Add expense'}
        actions={
          <>
            {draft?.id ? (
              <Button
                label="Delete"
                variant="danger"
                compact
                onPress={async () => {
                  if (draft.id) await deleteBudgetEntry(draft.id);
                  setDraft(null);
                  bumpData();
                }}
              />
            ) : null}
            <Button label="Cancel" variant="ghost" compact onPress={() => setDraft(null)} />
            <Button label="Save" compact onPress={() => void save()} />
          </>
        }
      >
        {draft ? (
          <View style={{ gap: spacing.md }}>
            <ChipGroup
              label="Category"
              value={draft.categoryId}
              onChange={(categoryId) => setDraft({ ...draft, categoryId })}
              options={categories.filter((c) => (draftType === 'income' ? c.type === 'income' : c.type !== 'income')).map((c) => ({ value: c.id, label: c.name }))}
            />
            <MoneyField label="Amount" value={draft.amount} onChange={(amount) => setDraft({ ...draft, amount })} error={error} />
            <DateField label="Date" value={draft.entryDate} onChange={(entryDate) => setDraft({ ...draft, entryDate })} />
            <ToggleRow label="Repeats monthly" description="Included in every month from this date onward" value={draft.recurrence === 'monthly'} onChange={(on) => setDraft({ ...draft, recurrence: on ? 'monthly' : 'none' })} />
            <NameField label="Note (optional)" value={draft.note} onChange={(note) => setDraft({ ...draft, note })} maxLength={120} />
          </View>
        ) : null}
      </Dialog>

      <Dialog
        visible={!!newCat}
        onClose={() => setNewCat(null)}
        title="New category"
        actions={
          <>
            <Button label="Cancel" variant="ghost" compact onPress={() => setNewCat(null)} />
            <Button
              label="Add"
              compact
              disabled={!newCat?.name.trim()}
              onPress={async () => {
                if (newCat) await addBudgetCategory(newCat.name, newCat.type);
                setNewCat(null);
                bumpData();
              }}
            />
          </>
        }
      >
        {newCat ? (
          <View style={{ gap: spacing.md }}>
            <NameField label="Name" value={newCat.name} onChange={(name) => setNewCat({ ...newCat, name })} />
            <ChipGroup label="Type" value={newCat.type} onChange={(v) => setNewCat({ ...newCat, type: v as BudgetCategoryType })} options={[{ value: 'expense', label: 'Expense' }, { value: 'savings', label: 'Savings' }, { value: 'income', label: 'Income' }]} />
          </View>
        ) : null}
      </Dialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexCenter: { flex: 1, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
});
