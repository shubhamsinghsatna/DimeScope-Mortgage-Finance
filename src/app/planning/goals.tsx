import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AdBanner } from '@/components/ads/AdBanner';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup, ListRow, SectionHeader } from '@/components/ui/Controls';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { countSaved } from '@/database/repositories/savedCalculations';
import {
  type FinancialGoal,
  GOAL_TYPE_LABEL,
  type GoalType,
  type LoanAccount,
  type NetWorthSnapshot,
  deleteGoal,
  listGoals,
  listLoanAccounts,
  listNetWorthSnapshots,
  upsertGoal,
} from '@/database/repositories/planning';
import { calculateSavingsGoal } from '@/domain/calculations/budgeting';
import { formatDate, formatMonthYear, formatValue } from '@/domain/formatting/format';
import { addMonths, todayISO } from '@/domain/math/dates';
import { DateField, MoneyField, NameField, ProgressBar } from '@/features/planning/PlanningFields';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

type Draft = Omit<FinancialGoal, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

const emptyDraft = (): Draft => ({ name: '', goalType: 'savings', targetAmount: Number.NaN, currentAmount: 0, targetDate: addMonths(todayISO(), 12), monthlyContribution: 0 });

const money = (n: number) => formatValue(n, 'currencyWhole');

export default function GoalsScreen() {
  const { spacing } = useTheme();
  const revision = useAppStore((s) => s.dataRevision);
  const bumpData = useAppStore((s) => s.bumpData);
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [loans, setLoans] = useState<LoanAccount[]>([]);
  const [netWorth, setNetWorth] = useState<NetWorthSnapshot[]>([]);
  const [scenarioCount, setScenarioCount] = useState(0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<FinancialGoal | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      Promise.all([listGoals(), listLoanAccounts(), listNetWorthSnapshots(), countSaved()])
        .then(([g, l, n, c]) => {
          setGoals(g);
          setLoans(l);
          setNetWorth(n);
          setScenarioCount(c);
        })
        .catch(() => toast('Planning data is unavailable right now.', 'error'));
    }, [revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const save = async () => {
    if (!draft) return;
    const e: Record<string, string> = {};
    if (!draft.name.trim()) e.name = 'Enter a goal name.';
    if (!(draft.targetAmount > 0)) e.target = 'Enter a target amount greater than zero.';
    if (!(draft.currentAmount >= 0)) e.current = 'Amount saved cannot be negative.';
    setErrors(e);
    if (Object.keys(e).length) return;
    await upsertGoal({ ...draft, monthlyContribution: Number.isFinite(draft.monthlyContribution) ? draft.monthlyContribution : 0 });
    setDraft(null);
    bumpData();
    toast('Goal saved');
  };

  const latestNw = netWorth[netWorth.length - 1];
  const totalLoanBalance = loans.reduce((s, l) => s + l.currentBalance, 0);
  const totalLoanOriginal = loans.reduce((s, l) => s + l.initialBalance, 0);

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Goal dashboard' }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        Your tracked goals and actual balances. Hypothetical calculator scenarios are kept separate.
      </AppText>

      <SectionHeader title="Goals" actionLabel="Add goal" onAction={() => { setErrors({}); setDraft(emptyDraft()); }} />
      {goals.length === 0 ? (
        <EmptyState icon="target" title="No goals yet" message="Add a savings, emergency fund, or debt payoff goal to track progress." actionLabel="Add a goal" onAction={() => setDraft(emptyDraft())} />
      ) : (
        goals.map((g) => {
          const r = g.targetDate ? calculateSavingsGoal({ targetAmount: g.targetAmount, currentSavings: g.currentAmount, monthlyContribution: g.monthlyContribution, targetDate: g.targetDate, apy: 0, today: todayISO() }) : null;
          const fraction = g.targetAmount > 0 ? g.currentAmount / g.targetAmount : 0;
          return (
            <Card key={g.id} onPress={() => { setErrors({}); setDraft({ ...g }); }} accessibilityLabel={`${g.name}, ${Math.round(fraction * 100)} percent complete`} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="subheading">{g.name}</AppText>
                  <AppText variant="caption" color="muted">
                    {GOAL_TYPE_LABEL[g.goalType]}
                    {g.targetDate ? ` · by ${formatMonthYear(g.targetDate)}` : ''}
                  </AppText>
                </View>
                <AppText variant="subheading" color="primary">
                  {Math.min(100, Math.round(fraction * 100))}%
                </AppText>
              </View>
              <ProgressBar fraction={fraction} tone={fraction >= 1 ? 'success' : 'primary'} label={`${g.name} progress`} />
              <AppText variant="caption" color="secondary">
                {money(g.currentAmount)} of {money(g.targetAmount)}
                {r && fraction < 1 ? ` · ${r.onTrack ? 'On track' : `Needs ${money(r.requiredMonthly)}/mo`}${r.estimatedCompletionDate ? ` · est. ${formatMonthYear(r.estimatedCompletionDate)}` : ''}` : ''}
              </AppText>
            </Card>
          );
        })
      )}

      <SectionHeader title="Actual records" />
      <Card padded={false}>
        <ListRow
          icon="creditCard"
          title="Loans you track"
          subtitle={loans.length ? `${money(totalLoanBalance)} remaining across ${loans.length} loan${loans.length === 1 ? '' : 's'} (${totalLoanOriginal > 0 ? Math.round((1 - totalLoanBalance / totalLoanOriginal) * 100) : 0}% repaid)` : 'Record loan payments to see payoff progress'}
          onPress={() => router.push('/planning/loans')}
        />
        <ListRow
          icon="scale"
          title="Net worth"
          subtitle={latestNw ? `${money(latestNw.netWorth)} as of ${formatDate(latestNw.snapshotDate)}` : 'Save dated snapshots to track over time'}
          onPress={() => router.push('/planning/net-worth')}
        />
        <ListRow icon="wallet" title="Budget tracker" subtitle="This month's income and spending" onPress={() => router.push('/planning/budget')} />
      </Card>

      <SectionHeader title="Hypothetical plans" />
      <Card padded={false}>
        <ListRow icon="bookmark" title="Saved calculator scenarios" subtitle={`${scenarioCount} saved — estimates, not account balances`} onPress={() => router.navigate('/saved')} />
        <ListRow icon="sun" title="Retirement planner" subtitle="Project savings against your spending goal" onPress={() => router.push({ pathname: '/calculator/[id]', params: { id: 'retirement' } })} />
        <ListRow icon="layers" title="Debt payoff plan" subtitle="Snowball or avalanche" onPress={() => router.push({ pathname: '/calculator/[id]', params: { id: 'debt-avalanche' } })} />
      </Card>

      <AdBanner placement="goals" />

      <Dialog
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit goal' : 'New goal'}
        actions={
          <>
            {draft?.id ? <Button label="Delete" variant="danger" compact onPress={() => { const g = goals.find((x) => x.id === draft.id); setDraft(null); if (g) setDeleting(g); }} /> : null}
            <Button label="Cancel" variant="ghost" compact onPress={() => setDraft(null)} />
            <Button label="Save" compact onPress={() => void save()} />
          </>
        }
      >
        {draft ? (
          <View style={{ gap: spacing.md }}>
            <NameField label="Goal name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} error={errors.name} />
            <ChipGroup label="Goal type" value={draft.goalType} onChange={(v) => setDraft({ ...draft, goalType: v as GoalType })} options={(Object.keys(GOAL_TYPE_LABEL) as GoalType[]).map((k) => ({ value: k, label: GOAL_TYPE_LABEL[k] }))} />
            <MoneyField label="Target amount" value={draft.targetAmount} onChange={(targetAmount) => setDraft({ ...draft, targetAmount })} error={errors.target} />
            <MoneyField label="Saved or paid so far" value={draft.currentAmount} onChange={(currentAmount) => setDraft({ ...draft, currentAmount })} error={errors.current} />
            <MoneyField label="Monthly contribution" value={draft.monthlyContribution} onChange={(monthlyContribution) => setDraft({ ...draft, monthlyContribution })} />
            <DateField label="Target date" value={draft.targetDate ?? addMonths(todayISO(), 12)} onChange={(targetDate) => setDraft({ ...draft, targetDate })} />
          </View>
        ) : null}
      </Dialog>
      <ConfirmDialog
        visible={!!deleting}
        title="Delete goal?"
        message={`“${deleting?.name ?? ''}” will be removed from this device.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteGoal(deleting.id);
          setDeleting(null);
          bumpData();
        }}
      />
    </Screen>
  );
}
