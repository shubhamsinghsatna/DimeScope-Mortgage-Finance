import { ZERO, dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { addMonths, monthsBetween } from '../math/dates';
import { ratePerPeriod, requiredPayment } from './investments';

const sum = (values: number[]) => values.reduce((s, v) => s.plus(v || 0), ZERO).toDecimalPlaces(2).toNumber();

/* -------------------------------------------------------------------------- */
/*                       11.1 Monthly budget planner                          */
/* -------------------------------------------------------------------------- */

export interface BudgetLine {
  label: string;
  amount: number;
  /** For expenses: whether the category counts as savings (e.g. "Savings & investing"). */
  isSavings?: boolean;
}

export interface BudgetResult {
  totalIncome: number;
  totalExpenses: number;
  totalSavings: number;
  remaining: number;
  savingsRate: number;
  categories: { label: string; amount: number; percentOfIncome: number }[];
}

export function calculateBudget(income: BudgetLine[], expenses: BudgetLine[]): BudgetResult {
  const totalIncome = sum(income.map((i) => i.amount));
  const totalExpenses = sum(expenses.map((e) => e.amount));
  const totalSavings = sum(expenses.filter((e) => e.isSavings).map((e) => e.amount));
  const remaining = roundMoney(dec(totalIncome).minus(totalExpenses));
  return {
    totalIncome,
    totalExpenses,
    totalSavings,
    remaining,
    // Savings rate counts planned savings plus any unallocated surplus.
    savingsRate: totalIncome > 0 ? ((totalSavings + Math.max(0, remaining)) / totalIncome) * 100 : 0,
    categories: expenses
      .filter((e) => e.amount > 0)
      .map((e) => ({ label: e.label, amount: roundMoney(e.amount), percentOfIncome: totalIncome > 0 ? (e.amount / totalIncome) * 100 : 0 }))
      .sort((a, b) => b.amount - a.amount),
  };
}

/* -------------------------------------------------------------------------- */
/*                       11.2 50/30/20 framework                              */
/* -------------------------------------------------------------------------- */

export interface FiftyThirtyTwentyInput {
  monthlyIncome: number;
  needsPercent: number;
  wantsPercent: number;
  savingsPercent: number;
  actualNeeds: number;
  actualWants: number;
  actualSavings: number;
}

export interface BucketResult {
  label: string;
  targetPercent: number;
  target: number;
  actual: number;
  actualPercent: number;
  difference: number;
}

export function calculateFiftyThirtyTwenty(input: FiftyThirtyTwentyInput): { buckets: BucketResult[]; hasActuals: boolean; unallocated: number } {
  if (input.monthlyIncome <= 0) throw new CalculationError('Enter your monthly take-home income.', 'monthlyIncome');
  const totalPct = input.needsPercent + input.wantsPercent + input.savingsPercent;
  if (Math.abs(totalPct - 100) > 0.001) throw new CalculationError(`Your percentages add up to ${totalPct}%. Adjust them to total 100%.`, 'needsPercent');
  const hasActuals = input.actualNeeds + input.actualWants + input.actualSavings > 0;
  const make = (label: string, pct: number, actual: number): BucketResult => {
    const target = roundMoney(dec(input.monthlyIncome).times(pct).dividedBy(100));
    return { label, targetPercent: pct, target, actual, actualPercent: (actual / input.monthlyIncome) * 100, difference: roundMoney(dec(actual).minus(target)) };
  };
  return {
    buckets: [make('Needs', input.needsPercent, input.actualNeeds), make('Wants', input.wantsPercent, input.actualWants), make('Savings & debt payoff', input.savingsPercent, input.actualSavings)],
    hasActuals,
    unallocated: roundMoney(dec(input.monthlyIncome).minus(input.actualNeeds).minus(input.actualWants).minus(input.actualSavings)),
  };
}

/* -------------------------------------------------------------------------- */
/*                           11.3 Net worth                                   */
/* -------------------------------------------------------------------------- */

export function calculateNetWorth(assets: BudgetLine[], liabilities: BudgetLine[]) {
  const totalAssets = sum(assets.map((a) => a.amount));
  const totalLiabilities = sum(liabilities.map((l) => l.amount));
  return {
    totalAssets,
    totalLiabilities,
    netWorth: roundMoney(dec(totalAssets).minus(totalLiabilities)),
    debtToAssetRatio: totalAssets > 0 ? (totalLiabilities / totalAssets) * 100 : null,
    assets: assets.filter((a) => a.amount > 0).map((a) => ({ label: a.label, amount: roundMoney(a.amount) })),
    liabilities: liabilities.filter((l) => l.amount > 0).map((l) => ({ label: l.label, amount: roundMoney(l.amount) })),
  };
}

/* -------------------------------------------------------------------------- */
/*                         11.4 Savings goal                                  */
/* -------------------------------------------------------------------------- */

export interface SavingsGoalInput {
  targetAmount: number;
  currentSavings: number;
  monthlyContribution: number;
  targetDate: string;
  apy: number;
  today: string;
}

export interface SavingsGoalResult {
  completionPercent: number;
  fundingGap: number;
  monthsRemaining: number;
  requiredMonthly: number;
  estimatedCompletionMonths: number | null;
  estimatedCompletionDate: string | null;
  onTrack: boolean;
}

export function calculateSavingsGoal(input: SavingsGoalInput): SavingsGoalResult {
  if (input.targetAmount <= 0) throw new CalculationError('Enter a goal amount greater than zero.', 'targetAmount');
  const monthsRemaining = Math.max(0, monthsBetween(input.today, input.targetDate));
  const i = ratePerPeriod(Math.max(0, input.apy) / 100, 12);
  const gap = Math.max(0, roundMoney(input.targetAmount - input.currentSavings));
  let months: number | null = gap <= 0 ? 0 : null;
  let balance = input.currentSavings;
  for (let m = 1; m <= 1200 && months === null; m++) {
    balance = balance * (1 + i) + input.monthlyContribution;
    if (balance >= input.targetAmount - 0.005) months = m;
    if (input.monthlyContribution <= 0 && i === 0) break;
  }
  return {
    completionPercent: Math.min(100, (input.currentSavings / input.targetAmount) * 100),
    fundingGap: gap,
    monthsRemaining,
    requiredMonthly: roundMoney(requiredPayment(input.targetAmount, input.currentSavings, i, monthsRemaining)),
    estimatedCompletionMonths: months,
    estimatedCompletionDate: months !== null ? addMonths(input.today, months) : null,
    onTrack: months !== null && months <= monthsRemaining,
  };
}

/* -------------------------------------------------------------------------- */
/*                         11.5 Subscriptions                                 */
/* -------------------------------------------------------------------------- */

export type BillingFrequency = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'annual';

export const BILLS_PER_YEAR: Record<BillingFrequency, number> = { weekly: 52, monthly: 12, quarterly: 4, semiannual: 2, annual: 1 };

export interface Subscription {
  name: string;
  amount: number;
  frequency: BillingFrequency;
  renewalDate: string;
}

export function calculateSubscriptions(items: Subscription[]) {
  const rows = items.map((s) => {
    const annual = roundMoney(dec(s.amount).times(BILLS_PER_YEAR[s.frequency]));
    return { name: s.name, annual, monthly: roundMoney(dec(annual).dividedBy(12)), frequency: s.frequency, renewalDate: s.renewalDate };
  });
  const annual = sum(rows.map((r) => r.annual));
  return {
    rows: rows.sort((a, b) => b.annual - a.annual),
    totalAnnual: annual,
    totalMonthly: roundMoney(dec(annual).dividedBy(12)),
    fiveYearCost: roundMoney(dec(annual).times(5)),
    count: items.length,
  };
}

/* -------------------------------------------------------------------------- */
/*                      11.6 Emergency budget planner                         */
/* -------------------------------------------------------------------------- */

export interface EmergencyBudgetInput {
  currentCash: number;
  essentialExpenses: number;
  reducedIncome: number;
  oneTimeExpenses: number;
}

export interface EmergencyBudgetResult {
  monthlyShortfall: number;
  availableCash: number;
  runwayMonths: number | null;
  scenarios: { reductionPercent: number; expenses: number; shortfall: number; runwayMonths: number | null }[];
}

export function calculateEmergencyBudget(input: EmergencyBudgetInput): EmergencyBudgetResult {
  const available = roundMoney(dec(input.currentCash).minus(input.oneTimeExpenses));
  const runway = (expenses: number) => {
    const shortfall = expenses - input.reducedIncome;
    if (shortfall <= 0) return null; // income covers expenses — no depletion
    return Math.max(0, available) / shortfall;
  };
  return {
    monthlyShortfall: roundMoney(Math.max(0, input.essentialExpenses - input.reducedIncome)),
    availableCash: available,
    runwayMonths: runway(input.essentialExpenses),
    scenarios: [0, 10, 20, 30].map((pct) => {
      const expenses = roundMoney(input.essentialExpenses * (1 - pct / 100));
      return { reductionPercent: pct, expenses, shortfall: roundMoney(Math.max(0, expenses - input.reducedIncome)), runwayMonths: runway(expenses) };
    }),
  };
}
