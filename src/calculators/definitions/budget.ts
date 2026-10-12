import {
  type BillingFrequency,
  type BudgetLine,
  type Subscription,
  calculateBudget,
  calculateEmergencyBudget,
  calculateFiftyThirtyTwenty,
  calculateNetWorth,
  calculateSavingsGoal,
  calculateSubscriptions,
} from '@/domain/calculations/budgeting';
import { addMonths } from '@/domain/math/dates';

import { currency, date, list, percent, select, text } from '../fields';
import { $, date as fmtDate, dur, metric, pct, toneFor, today } from '../present';
import { type ListItem, defineCalculator } from '../types';

/* -------------------------------------------------------------------------- */
/*                         11.1 Monthly budget                                */
/* -------------------------------------------------------------------------- */

const EXPENSE_KEYS: [string, string][] = [
  ['housing', 'Housing'],
  ['utilities', 'Utilities'],
  ['transportation', 'Transportation'],
  ['insurance', 'Insurance'],
  ['groceries', 'Groceries'],
  ['healthcare', 'Healthcare'],
  ['education', 'Education'],
  ['debtPayments', 'Debt payments'],
  ['entertainment', 'Entertainment'],
  ['savings', 'Savings & investing'],
];

type BudgetValues = { income: ListItem[]; custom: ListItem[] } & Record<string, number | ListItem[]>;

export const budgetCalculator = defineCalculator<BudgetValues>({
  id: 'monthly-budget',
  title: 'Monthly Budget Planner',
  shortTitle: 'Budget',
  description: 'Plan income and spending by category to see what is left and your savings rate.',
  category: 'budget',
  icon: 'wallet',
  keywords: ['budget', 'monthly budget', 'spending plan', 'expenses', 'budgeting', 'budjet'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Monthly income (take-home)',
      fields: [list('income', 'Income sources', { itemLabel: 'Income source', minItems: 1, maxItems: 10, newItem: (i) => ({ label: `Income ${i + 1}`, amount: 0 }), fields: [text('label', 'Source', { maxLength: 30 }), currency('amount', 'Monthly amount')] })],
    },
    { title: 'Monthly expenses', fields: EXPENSE_KEYS.map(([k, l]) => currency(k, l, { optional: true })) },
    {
      title: 'Custom categories',
      fields: [list('custom', 'Custom', { itemLabel: 'Category', minItems: 0, maxItems: 20, newItem: () => ({ label: 'Other', amount: 0 }), fields: [text('label', 'Category', { maxLength: 30 }), currency('amount', 'Monthly amount')] })],
    },
  ],
  defaults: () => ({
    income: [
      { label: 'Paycheck', amount: 5400 },
      { label: 'Side income', amount: 400 },
    ],
    housing: 1850,
    utilities: 260,
    transportation: 420,
    insurance: 180,
    groceries: 650,
    healthcare: 150,
    education: 0,
    debtPayments: 350,
    entertainment: 250,
    savings: 600,
    custom: [{ label: 'Pets', amount: 90 }],
  }),
  compute: (v) => {
    const income: BudgetLine[] = v.income.map((i) => ({ label: String(i.label), amount: Number(i.amount) }));
    const expenses: BudgetLine[] = [
      ...EXPENSE_KEYS.map(([k, l]) => ({ label: l, amount: Number(v[k] ?? 0), isSavings: k === 'savings' })),
      ...v.custom.map((c) => ({ label: String(c.label), amount: Number(c.amount) })),
    ];
    const r = calculateBudget(income, expenses);
    return {
      primary: metric(r.remaining >= 0 ? 'Left over each month' : 'Monthly shortfall', Math.abs(r.remaining), 'currency', { tone: r.remaining >= 0 ? 'positive' : 'negative', caption: `${$(r.totalIncome)} income − ${$(r.totalExpenses)} planned spending` }),
      metrics: [metric('Total income', r.totalIncome), metric('Total expenses', r.totalExpenses), metric('Savings rate', r.savingsRate, 'percent', { digits: 1, tone: 'primary' })],
      sections: [{ title: 'Spending by category', rows: r.categories.map((c) => metric(c.label, c.amount, 'currency', { hint: pct(c.percentOfIncome, 1) })) }],
      charts: [{ kind: 'donut', title: 'Where your money goes', format: 'currencyWhole', slices: r.categories.map((c) => ({ label: c.label, value: c.amount })) }],
      tables: [],
      insights: r.categories[0] ? [`${r.categories[0].label} is your largest category at ${pct(r.categories[0].percentOfIncome, 1)} of income.`] : [],
      warnings: r.remaining < 0 ? ['Planned spending exceeds income.'] : [],
    };
  },
  assumptions: ['Amounts are monthly. Savings rate counts planned savings plus any unallocated surplus.', 'To track actual spending month by month, use the Budget Tracker.'],
  comparable: true,
});

/* -------------------------------------------------------------------------- */
/*                            11.2 50/30/20                                   */
/* -------------------------------------------------------------------------- */

type FtValues = { monthlyIncome: number; needsPercent: number; wantsPercent: number; savingsPercent: number; actualNeeds: number; actualWants: number; actualSavings: number };

export const fiftyThirtyTwentyCalculator = defineCalculator<FtValues>({
  id: '50-30-20',
  title: '50/30/20 Budget',
  shortTitle: '50/30/20',
  description: 'Split take-home pay into needs, wants, and savings — and compare with your actual spending.',
  category: 'budget',
  icon: 'chartPie',
  keywords: ['50/30/20', '50 30 20', 'budget rule', 'needs wants savings'],
  version: 1,
  sections: [
    { fields: [currency('monthlyIncome', 'Monthly take-home income')] },
    { title: 'Targets', description: 'An optional framework — adjust it to your household.', fields: [percent('needsPercent', 'Needs'), percent('wantsPercent', 'Wants'), percent('savingsPercent', 'Savings & debt payoff')] },
    { title: 'Your actual spending (optional)', fields: [currency('actualNeeds', 'Needs', { optional: true }), currency('actualWants', 'Wants', { optional: true }), currency('actualSavings', 'Savings & debt payoff', { optional: true })] },
  ],
  defaults: () => ({ monthlyIncome: 5800, needsPercent: 50, wantsPercent: 30, savingsPercent: 20, actualNeeds: 3300, actualWants: 1500, actualSavings: 700 }),
  validate: (v) => (Math.abs(v.needsPercent + v.wantsPercent + v.savingsPercent - 100) > 0.001 ? [{ path: 'savingsPercent', message: `Percentages total ${v.needsPercent + v.wantsPercent + v.savingsPercent}%. Adjust them to 100%.` }] : []),
  compute: (v) => {
    const r = calculateFiftyThirtyTwenty(v);
    return {
      primary: metric('Needs budget', r.buckets[0]!.target, 'currency', { caption: `Wants ${$(r.buckets[1]!.target)} · Savings ${$(r.buckets[2]!.target)}` }),
      metrics: r.buckets.map((b) => metric(`${b.label} target`, b.target, 'currency', { hint: pct(b.targetPercent, 0) })),
      sections: r.hasActuals ? [{ title: 'Actual vs. target', rows: r.buckets.map((b) => metric(b.label, b.difference, 'currency', { signed: true, tone: b.label.startsWith('Savings') ? toneFor(b.difference) : toneFor(-b.difference), hint: `${pct(b.actualPercent, 0)} actual` })), note: 'Positive = above target.' }] : [],
      charts: [
        {
          kind: 'bar',
          title: r.hasActuals ? 'Target vs. actual' : 'Targets',
          format: 'currencyWhole',
          categories: r.buckets.map((b) => b.label),
          series: [{ name: 'Target', values: r.buckets.map((b) => b.target) }, ...(r.hasActuals ? [{ name: 'Actual', values: r.buckets.map((b) => b.actual) }] : [])],
        },
      ],
      tables: [],
      insights: [],
      warnings: [],
    };
  },
  assumptions: ['50/30/20 is a simple guideline, not a rule that fits every household or cost of living.'],
});

/* -------------------------------------------------------------------------- */
/*                            11.3 Net worth                                  */
/* -------------------------------------------------------------------------- */

const ASSETS: [string, string][] = [
  ['cash', 'Cash'],
  ['bank', 'Checking & savings'],
  ['investments', 'Brokerage investments'],
  ['retirement', 'Retirement accounts'],
  ['homeValue', 'Home value'],
  ['vehicles', 'Vehicles'],
  ['otherAssets', 'Other assets'],
];
const LIABILITIES: [string, string][] = [
  ['mortgage', 'Mortgage'],
  ['autoLoans', 'Auto loans'],
  ['studentLoans', 'Student loans'],
  ['personalLoans', 'Personal loans'],
  ['creditCards', 'Credit cards'],
  ['otherLiabilities', 'Other liabilities'],
];

type NwValues = Record<string, number>;

export const netWorthLines = (v: Record<string, unknown>) => ({
  assets: ASSETS.map(([k, l]) => ({ label: l, amount: Number(v[k] ?? 0) })),
  liabilities: LIABILITIES.map(([k, l]) => ({ label: l, amount: Number(v[k] ?? 0) })),
});

export const netWorthCalculator = defineCalculator<NwValues>({
  id: 'net-worth',
  title: 'Net Worth Calculator',
  shortTitle: 'Net Worth',
  description: 'Add up what you own and owe. Save dated snapshots to track your net worth over time.',
  category: 'budget',
  icon: 'scale',
  keywords: ['net worth', 'assets and liabilities', 'wealth', 'balance sheet'],
  version: 1,
  popular: true,
  actions: ['netWorthSnapshot'],
  sections: [
    { title: 'Assets', fields: ASSETS.map(([k, l]) => currency(k, l, { optional: true })) },
    { title: 'Liabilities', fields: LIABILITIES.map(([k, l]) => currency(k, l, { optional: true })) },
  ],
  defaults: () => ({ cash: 1500, bank: 18000, investments: 35000, retirement: 92000, homeValue: 420000, vehicles: 22000, otherAssets: 0, mortgage: 305000, autoLoans: 14000, studentLoans: 18000, personalLoans: 0, creditCards: 2400, otherLiabilities: 0 }),
  compute: (v) => {
    const { assets, liabilities } = netWorthLines(v);
    const r = calculateNetWorth(assets, liabilities);
    return {
      primary: metric('Net worth', r.netWorth, 'currency', { tone: toneFor(r.netWorth) }),
      metrics: [metric('Total assets', r.totalAssets), metric('Total liabilities', r.totalLiabilities), metric('Debt-to-asset ratio', r.debtToAssetRatio ?? '—', r.debtToAssetRatio !== null ? 'percent' : 'text', { digits: 1 })],
      sections: [
        { title: 'Assets', rows: r.assets.map((a) => metric(a.label, a.amount)), total: metric('Total assets', r.totalAssets) },
        { title: 'Liabilities', rows: r.liabilities.map((l) => metric(l.label, l.amount)), total: metric('Total liabilities', r.totalLiabilities) },
      ],
      charts: [
        { kind: 'donut', title: 'Assets', format: 'currencyWhole', slices: r.assets.map((a) => ({ label: a.label, value: a.amount })) },
        ...(r.liabilities.length ? [{ kind: 'donut' as const, title: 'Liabilities', format: 'currencyWhole' as const, slices: r.liabilities.map((l) => ({ label: l.label, value: l.amount })) }] : []),
      ],
      tables: [],
      insights: ['Save a snapshot to compare your net worth over time on the Net Worth Tracker.'],
      warnings: [],
    };
  },
  assumptions: ['Values are your own estimates at a point in time.'],
  glossary: ['equity'],
});

/* -------------------------------------------------------------------------- */
/*                          11.4 Savings goal                                 */
/* -------------------------------------------------------------------------- */

type GoalValues = { goalName: string; targetAmount: number; currentSavings: number; monthlyContribution: number; targetDate: string; apy: number };

export const savingsGoalCalculator = defineCalculator<GoalValues>({
  id: 'savings-goal',
  title: 'Savings Goal Planner',
  shortTitle: 'Savings Goal',
  description: 'See how close you are to a goal, what you need to save monthly, and when you will get there.',
  category: 'budget',
  icon: 'target',
  keywords: ['savings goal', 'save for', 'goal tracker', 'vacation fund', 'sinking fund'],
  version: 1,
  actions: ['trackGoal'],
  sections: [
    {
      fields: [
        text('goalName', 'Goal name', { maxLength: 40 }),
        currency('targetAmount', 'Target amount'),
        currency('currentSavings', 'Saved so far', { optional: true }),
        currency('monthlyContribution', 'Monthly contribution', { optional: true }),
        date('targetDate', 'Target date'),
        percent('apy', 'Savings APY', { max: 20, optional: true }),
      ],
    },
  ],
  defaults: () => ({ goalName: 'Vacation', targetAmount: 6000, currentSavings: 1200, monthlyContribution: 350, targetDate: addMonths(today(), 12), apy: 4 }),
  compute: (v) => {
    const r = calculateSavingsGoal({ ...v, today: today() });
    return {
      primary: metric('Goal progress', r.completionPercent, 'percent', { digits: 1, caption: `${$(v.currentSavings)} of ${$(v.targetAmount)} for ${v.goalName}` }),
      metrics: [
        metric('Needed per month', r.requiredMonthly, 'currency', { tone: 'primary' }),
        metric('Funding gap', r.fundingGap),
        metric('Estimated completion', r.estimatedCompletionDate ?? 'Not reached', r.estimatedCompletionDate ? 'monthYear' : 'text', { tone: r.onTrack ? 'positive' : 'warning' }),
        metric('Months remaining', r.monthsRemaining, 'integer'),
      ],
      sections: [],
      charts: [],
      tables: [],
      insights: [r.onTrack ? `You are on track to reach ${v.goalName} by ${fmtDate(v.targetDate)}.` : `At ${$(v.monthlyContribution)} per month you would reach the goal ${r.estimatedCompletionMonths !== null ? `in ${dur(r.estimatedCompletionMonths)}` : 'much later'}; ${$(r.requiredMonthly)} per month meets your date.`],
      warnings: [],
    };
  },
  assumptions: ['Contributions are made at month end and earn the APY you entered.'],
  glossary: ['apy'],
});

/* -------------------------------------------------------------------------- */
/*                          11.5 Subscriptions                                */
/* -------------------------------------------------------------------------- */

type SubValues = { items: ListItem[] };

export const subscriptionCalculator = defineCalculator<SubValues>({
  id: 'subscriptions',
  title: 'Subscription Cost Calculator',
  shortTitle: 'Subscriptions',
  description: 'Total your subscriptions per month and per year, with optional renewal reminders.',
  category: 'budget',
  icon: 'repeat',
  keywords: ['subscriptions', 'streaming', 'recurring charges', 'memberships', 'subscription tracker'],
  version: 1,
  actions: ['subscriptionReminders'],
  sections: [
    {
      fields: [
        list('items', 'Subscriptions', {
          itemLabel: 'Subscription',
          minItems: 1,
          maxItems: 50,
          newItem: () => ({ name: 'New subscription', amount: 9.99, frequency: 'monthly', renewalDate: addMonths(today(), 1) }),
          fields: [
            text('name', 'Name', { maxLength: 30 }),
            currency('amount', 'Billing amount'),
            select('frequency', 'Billed', [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['semiannual', 'Every 6 months'], ['annual', 'Yearly']], { display: 'chips' }),
            date('renewalDate', 'Next renewal'),
          ],
        }),
      ],
    },
  ],
  defaults: () => ({
    items: [
      { name: 'Streaming', amount: 15.49, frequency: 'monthly', renewalDate: addMonths(today(), 1) },
      { name: 'Music', amount: 10.99, frequency: 'monthly', renewalDate: addMonths(today(), 1) },
      { name: 'Cloud storage', amount: 99.99, frequency: 'annual', renewalDate: addMonths(today(), 5) },
      { name: 'Gym', amount: 45, frequency: 'monthly', renewalDate: addMonths(today(), 1) },
    ],
  }),
  compute: (v) => {
    const subs = v.items.map((i) => ({ name: String(i.name), amount: Number(i.amount), frequency: i.frequency as BillingFrequency, renewalDate: String(i.renewalDate) })) as Subscription[];
    const r = calculateSubscriptions(subs);
    return {
      primary: metric('Monthly subscription cost', r.totalMonthly, 'currency', { caption: `${r.count} subscriptions` }),
      metrics: [metric('Per year', r.totalAnnual), metric('Over 5 years', r.fiveYearCost)],
      sections: [{ title: 'By subscription (annual cost)', rows: r.rows.map((x) => metric(x.name, x.annual, 'currency', { hint: `${$(x.monthly)}/mo · renews ${fmtDate(x.renewalDate)}` })) }],
      charts: [{ kind: 'donut', title: 'Annual cost', format: 'currencyWhole', slices: r.rows.map((x) => ({ label: x.name, value: x.annual })) }],
      tables: [],
      insights: r.rows[0] ? [`${r.rows[0].name} is your most expensive subscription at ${$(r.rows[0].annual)} per year.`] : [],
      warnings: [],
    };
  },
  assumptions: ['Monthly equivalent = annual cost ÷ 12. Prices are held constant.'],
});

/* -------------------------------------------------------------------------- */
/*                       11.6 Emergency budget                                */
/* -------------------------------------------------------------------------- */

type EbValues = { currentCash: number; essentialExpenses: number; reducedIncome: number; oneTimeExpenses: number };

export const emergencyBudgetCalculator = defineCalculator<EbValues>({
  id: 'emergency-budget',
  title: 'Emergency Budget Planner',
  shortTitle: 'Emergency Budget',
  description: 'If income drops, see your monthly shortfall and how long your cash could last.',
  category: 'budget',
  icon: 'alert',
  keywords: ['emergency budget', 'job loss', 'cash runway', 'layoff', 'reduced income'],
  version: 1,
  sections: [
    {
      fields: [
        currency('currentCash', 'Available cash & savings'),
        currency('essentialExpenses', 'Essential monthly expenses'),
        currency('reducedIncome', 'Expected monthly income (reduced)', { optional: true, help: 'For example, unemployment benefits or a partner’s income.' }),
        currency('oneTimeExpenses', 'Upcoming one-time expenses', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ currentCash: 15000, essentialExpenses: 3800, reducedIncome: 1600, oneTimeExpenses: 1200 }),
  compute: (v) => {
    const r = calculateEmergencyBudget(v);
    return {
      primary: r.runwayMonths === null ? metric('Cash runway', 'Income covers expenses', 'text', { tone: 'positive' }) : metric('Estimated cash runway', r.runwayMonths, 'number', { digits: 1, caption: 'months at current essential spending', tone: r.runwayMonths < 3 ? 'negative' : 'primary' }),
      metrics: [metric('Monthly shortfall', r.monthlyShortfall, 'currency', { tone: 'warning' }), metric('Cash after one-time expenses', r.availableCash)],
      sections: [{ title: 'Spending reduction scenarios', rows: r.scenarios.map((s) => metric(`Cut ${s.reductionPercent}% → ${$(s.expenses)}/mo`, s.runwayMonths ?? 'Covered', s.runwayMonths !== null ? 'number' : 'text', { digits: 1, hint: 'months' })) }],
      charts: [{ kind: 'bar', title: 'Runway by spending cut (months)', format: 'number', categories: r.scenarios.map((s) => `${s.reductionPercent}%`), series: [{ name: 'Months', values: r.scenarios.map((s) => s.runwayMonths ?? 0) }] }],
      tables: [],
      insights: r.runwayMonths !== null ? [`Cutting essential spending by 20% would stretch your runway to ${(r.scenarios[2]!.runwayMonths ?? 0).toFixed(1)} months.`] : [],
      warnings: [],
    };
  },
  assumptions: ['Runway = available cash ÷ (expenses − reduced income). Interest on savings is ignored.'],
});


export const budgetCalculators = [budgetCalculator, fiftyThirtyTwentyCalculator, netWorthCalculator, savingsGoalCalculator, subscriptionCalculator, emergencyBudgetCalculator];
