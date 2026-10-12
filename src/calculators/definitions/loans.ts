import { type CardSimulation, type DebtItem, calculateBalanceTransfer, calculateCardPayoff, calculateConsolidation, calculateMinimumPayments, compareDebtStrategies } from '@/domain/calculations/debt';
import { type FeeTreatment, type LoanOffer, calculateAutoLoan, calculateDti, calculateLoan, calculateStudentLoan, compareLoans } from '@/domain/calculations/loans';
import { type PaymentFrequency, FREQUENCY_LABEL, PERIODS_PER_YEAR } from '@/domain/math/dates';

import { FREQUENCY_OPTIONS, currency, date, duration, integer, list, percent, select, text, toggle } from '../fields';
import { $, A, balanceChart, date as fmtDate, dur, metric, nextMonthStart, pct, scheduleTables, toneFor } from '../present';
import { type CalcResult, type LineChartSpec, type ListItem, type TableSpec, defineCalculator } from '../types';

/* -------------------------------------------------------------------------- */
/*                         Shared card helpers                                */
/* -------------------------------------------------------------------------- */

const cardTable = (sim: CardSimulation, id: string, title = 'Month-by-month'): TableSpec => ({
  id,
  title,
  previewRows: 12,
  columns: [
    { key: 'month', label: '#', format: 'integer' },
    { key: 'date', label: 'Date', format: 'monthYear' },
    { key: 'startingBalance', label: 'Starting balance', format: 'currencyCents' },
    { key: 'interest', label: 'Interest', format: 'currencyCents' },
    { key: 'charges', label: 'Purchases & fees', format: 'currencyCents' },
    { key: 'payment', label: 'Payment', format: 'currencyCents' },
    { key: 'endingBalance', label: 'Ending balance', format: 'currencyCents' },
  ],
  rows: sim.months.map((m) => ({ ...m })),
});

const cardBalanceChart = (title: string, sims: { name: string; sim: CardSimulation; dashed?: boolean }[]): LineChartSpec => {
  const months = Math.max(...sims.map((s) => s.sim.months.length));
  const step = months > 120 ? 12 : months > 36 ? 3 : 1;
  const idx: number[] = [];
  for (let m = 0; m <= months; m += step) idx.push(m);
  if (idx[idx.length - 1] !== months) idx.push(months);
  return {
    kind: 'line',
    title,
    format: 'currencyWhole',
    xTitle: 'Month',
    xLabels: idx.map(String),
    series: sims.map((s) => ({
      name: s.name,
      dashed: s.dashed,
      values: idx.map((m) => (m === 0 ? s.sim.months[0]?.startingBalance ?? 0 : s.sim.months[Math.min(m, s.sim.months.length) - 1]?.endingBalance ?? 0)),
    })),
  };
};

/* -------------------------------------------------------------------------- */
/*                   8.1 General loan  /  8.3 Personal loan                   */
/* -------------------------------------------------------------------------- */

type LoanValues = { amount: number; annualRate: number; termMonths: number; frequency: string; fee: number; feeTreatment: string; firstPaymentDate: string };

const FEE_OPTIONS: [string, string][] = [
  ['deducted', 'Deducted from funds'],
  ['financed', 'Added to loan'],
  ['upfront', 'Paid upfront'],
];

const loanResult = (v: LoanValues, opts: { primaryLabel?: string } = {}): CalcResult => {
  const frequency = v.frequency as PaymentFrequency;
  const r = calculateLoan({ ...v, frequency, feeTreatment: v.feeTreatment as FeeTreatment });
  const ppy = PERIODS_PER_YEAR[frequency];
  const insights = [`Interest adds ${$(r.totalInterest)} — ${pct((r.totalInterest / r.principal) * 100, 1)} of the amount borrowed — over ${dur(v.termMonths)}.`];
  if (v.fee > 0 && r.estimatedApr !== null) insights.push(`Including the ${$(v.fee)} fee, the estimated APR is ${pct(r.estimatedApr, 2)} versus a ${pct(v.annualRate, 2)} interest rate.`);
  return {
    primary: metric(opts.primaryLabel ?? `${FREQUENCY_LABEL[frequency]} payment`, r.payment, 'currency', { caption: `${r.periods} payments` }),
    metrics: [
      metric('Total interest', r.totalInterest, 'currency', { tone: 'warning' }),
      metric('Total of payments', r.totalPayments),
      metric('Funds you receive', r.amountReceived),
      metric(v.fee > 0 ? 'Estimated APR' : 'Interest rate', r.estimatedApr ?? '—', r.estimatedApr !== null ? 'percent' : 'text'),
    ],
    sections: [
      {
        title: 'Cost of borrowing',
        rows: [metric('Loan principal', r.principal), metric('Interest', r.totalInterest), metric('Fees', v.fee)],
        total: metric('Total borrowing cost (interest + fees)', r.totalBorrowingCost),
      },
      { title: 'Schedule', rows: [metric('Payoff date', r.payoffDate ?? '—', 'date'), metric('Number of payments', r.periods, 'integer')] },
    ],
    charts: [
      {
        kind: 'donut',
        title: 'Total paid',
        format: 'currencyWhole',
        slices: [
          { label: 'Principal', value: r.principal },
          { label: 'Interest', value: r.totalInterest },
          ...(v.fee > 0 && v.feeTreatment !== 'financed' ? [{ label: 'Fees', value: v.fee }] : []),
        ],
      },
      balanceChart('Remaining balance', [{ name: 'Balance', rows: r.schedule.rows, principal: r.principal }], ppy),
    ],
    tables: scheduleTables(r.schedule.rows, ppy),
    insights,
    warnings: [],
  };
};

const loanSections = (withFee: boolean) => [
  {
    fields: [
      currency('amount', 'Loan amount'),
      percent('annualRate', 'Interest rate (nominal)', { max: 50, help: 'The note rate, not the APR. Fees are entered separately.' }),
      duration('termMonths', 'Loan term'),
      select('frequency', 'Payment frequency', FREQUENCY_OPTIONS, { display: 'chips' }),
      ...(withFee
        ? [currency('fee', 'Origination fee', { optional: true }), select('feeTreatment', 'Fee is…', FEE_OPTIONS, { display: 'chips', visibleIf: (v: Record<string, unknown>) => Number(v.fee) > 0 })]
        : []),
      date('firstPaymentDate', 'First payment date'),
    ],
  },
];

export const loanCalculator = defineCalculator<LoanValues>({
  id: 'loan',
  title: 'Loan Calculator',
  shortTitle: 'Loan',
  description: 'Payment, total interest, and a full amortization schedule for any fixed-rate loan.',
  category: 'loans',
  icon: 'banknote',
  keywords: ['loan payment', 'installment loan', 'amortizing loan', 'loan calculator', 'borrow', 'lone'],
  version: 1,
  popular: true,
  sections: loanSections(true),
  defaults: () => ({ amount: 25000, annualRate: 8.5, termMonths: 60, frequency: 'monthly', fee: 0, feeTreatment: 'deducted', firstPaymentDate: nextMonthStart() }),
  compute: (v) => loanResult(v),
  formula: 'Payment = P·r / (1 − (1 + r)^−n). Estimated APR solves for the rate at which the present value of all payments equals the funds you actually receive.',
  assumptions: [A.estimates, A.fixedRate, 'Interest accrues per payment period at the annual rate ÷ payments per year.', 'APR is an estimate; official Truth in Lending disclosures may include other charges.'],
  glossary: ['principal', 'interest', 'apr', 'amortization'],
});

export const personalLoanCalculator = defineCalculator<LoanValues>({
  id: 'personal-loan',
  title: 'Personal Loan Calculator',
  shortTitle: 'Personal Loan',
  description: 'See the payment, net funds after origination fees, and the true cost of a personal loan.',
  category: 'loans',
  icon: 'wallet',
  keywords: ['personal loan', 'origination fee', 'unsecured loan', 'apr'],
  version: 1,
  sections: loanSections(true),
  defaults: () => ({ amount: 15000, annualRate: 11.5, termMonths: 36, frequency: 'monthly', fee: 750, feeTreatment: 'deducted', firstPaymentDate: nextMonthStart() }),
  compute: (v) => loanResult(v, { primaryLabel: 'Monthly payment' }),
  assumptions: [A.estimates, A.fixedRate, 'When the fee is deducted, you receive less than the loan amount but repay the full amount.', 'APR is an estimate calculated from the cash flows; it is labeled separately from the nominal interest rate.'],
  glossary: ['apr', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                              8.2 Auto loan                                 */
/* -------------------------------------------------------------------------- */

type AutoValues = {
  vehiclePrice: number;
  downPayment: number;
  tradeInValue: number;
  tradeInPayoff: number;
  salesTaxRate: number;
  taxAfterTradeIn: boolean;
  taxBeforeRebates: boolean;
  dealerFees: number;
  rebates: number;
  financeTaxesAndFees: boolean;
  annualRate: number;
  termMonths: number;
  firstPaymentDate: string;
};

export const autoLoanCalculator = defineCalculator<AutoValues>({
  id: 'auto-loan',
  title: 'Auto Loan Calculator',
  shortTitle: 'Auto Loan',
  description: 'Estimate your car payment with trade-in, rebates, sales tax, dealer fees, and negative equity.',
  category: 'loans',
  icon: 'car',
  keywords: ['car loan', 'auto loan', 'car payment', 'vehicle loan', 'trade in', 'negative equity', 'truck'],
  version: 1,
  popular: true,
  sections: [
    { title: 'Vehicle', fields: [currency('vehiclePrice', 'Vehicle price'), currency('rebates', 'Rebates & incentives', { optional: true }), currency('downPayment', 'Down payment', { optional: true })] },
    { title: 'Trade-in', fields: [currency('tradeInValue', 'Trade-in value', { optional: true }), currency('tradeInPayoff', 'Amount owed on trade-in', { optional: true })] },
    {
      title: 'Taxes & fees',
      description: 'Sales tax rules vary by state. Choose the options that match yours.',
      fields: [
        percent('salesTaxRate', 'Sales tax rate', { max: 20, optional: true }),
        toggle('taxAfterTradeIn', 'Tax only the price after trade-in credit'),
        toggle('taxBeforeRebates', 'Tax the price before rebates'),
        currency('dealerFees', 'Dealer & registration fees', { optional: true }),
        toggle('financeTaxesAndFees', 'Finance taxes and fees'),
      ],
    },
    { title: 'Loan', fields: [percent('annualRate', 'Interest rate', { max: 40 }), duration('termMonths', 'Loan term'), date('firstPaymentDate', 'First payment date')] },
  ],
  defaults: () => ({
    vehiclePrice: 35000,
    downPayment: 3000,
    tradeInValue: 8000,
    tradeInPayoff: 5000,
    salesTaxRate: 7,
    taxAfterTradeIn: true,
    taxBeforeRebates: true,
    dealerFees: 600,
    rebates: 1000,
    financeTaxesAndFees: true,
    annualRate: 6.9,
    termMonths: 60,
    firstPaymentDate: nextMonthStart(),
  }),
  compute: (v) => {
    const r = calculateAutoLoan(v);
    const warnings: string[] = [];
    if (r.negativeEquity > 0) warnings.push(`You owe ${$(r.negativeEquity)} more than the trade-in is worth. That negative equity is added to the new loan.`);
    if (v.termMonths > 72) warnings.push('Terms over 72 months lower the payment but increase total interest and the risk of owing more than the car is worth.');
    return {
      primary: metric('Monthly payment', r.monthlyPayment, 'currency', { caption: `${v.termMonths} payments at ${pct(v.annualRate)}` }),
      metrics: [metric('Amount financed', r.amountFinanced), metric('Total interest', r.totalInterest, 'currency', { tone: 'warning' }), metric('Cash due at signing', r.upfrontCash), metric('Sales tax', r.salesTax)],
      sections: [
        {
          title: 'Amount financed',
          rows: [
            metric('Vehicle price', v.vehiclePrice),
            metric('Rebates', -v.rebates),
            metric('Down payment', -v.downPayment),
            metric('Trade-in value', -v.tradeInValue),
            metric('Trade-in payoff', v.tradeInPayoff),
            ...(v.financeTaxesAndFees ? [metric('Sales tax', r.salesTax), metric('Dealer fees', v.dealerFees)] : []),
          ],
          total: metric('Amount financed', r.amountFinanced),
        },
        { title: 'Totals', rows: [metric('Taxable amount', r.taxableAmount), metric('Total loan payments', r.totalLoanPayments), metric('Trade-in equity', r.tradeInEquity, 'currency', { signed: true })], total: metric('Total cost of purchase', r.totalCost) },
      ],
      charts: [{ kind: 'donut', title: 'Loan cost', format: 'currencyWhole', slices: [{ label: 'Amount financed', value: r.amountFinanced }, { label: 'Interest', value: r.totalInterest }] }],
      tables: scheduleTables(r.schedule.rows, 12),
      insights: [`Over ${dur(v.termMonths)} you would pay ${$(r.totalInterest)} in interest on top of the ${$(r.amountFinanced)} financed.`],
      warnings,
    };
  },
  assumptions: [A.estimates, A.fixedRate, 'Sales tax treatment of trade-ins and rebates varies by state; confirm with your dealer or state DMV.'],
  glossary: ['apr', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                             8.4 Student loan                               */
/* -------------------------------------------------------------------------- */

type StudentValues = { balance: number; annualRate: number; remainingMonths: number; monthlyPayment: number; extraMonthly: number; nextPaymentDate: string };

export const studentLoanCalculator = defineCalculator<StudentValues>({
  id: 'student-loan',
  title: 'Student Loan Payoff',
  shortTitle: 'Student Loan',
  description: 'Estimate your payoff date and how extra payments reduce interest on a student loan.',
  category: 'loans',
  icon: 'graduation',
  keywords: ['student loan', 'student debt', 'college loan', 'pay off student loans'],
  version: 1,
  sections: [
    {
      fields: [
        currency('balance', 'Loan balance'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        duration('remainingMonths', 'Remaining term'),
        currency('monthlyPayment', 'Monthly payment', { optional: true, help: 'Leave at $0 to use the standard payment for the remaining term.' }),
        currency('extraMonthly', 'Extra principal per month', { optional: true }),
        date('nextPaymentDate', 'Next payment date'),
      ],
    },
  ],
  defaults: () => ({ balance: 30000, annualRate: 5.5, remainingMonths: 120, monthlyPayment: 0, extraMonthly: 100, nextPaymentDate: nextMonthStart() }),
  compute: (v) => {
    const r = calculateStudentLoan(v);
    const final = r.accelerated ?? r.base;
    return {
      primary: metric('Payoff date', final.payoffDate ?? '—', 'monthYear', { caption: r.accelerated ? `${dur(r.monthsSaved)} sooner with extra payments` : `Standard payment ${$(r.payment)}/month` }),
      metrics: [
        metric('Monthly payment', r.payment),
        metric('Total interest', final.totalInterest, 'currency', { tone: 'warning' }),
        metric('Interest saved', r.interestSaved, 'currency', { tone: 'positive' }),
        metric('Time saved', r.monthsSaved, 'months'),
      ],
      sections: [
        { title: 'Without extra payments', rows: [metric('Payoff', r.base.payoffDate ?? '—', 'monthYear'), metric('Total interest', r.base.totalInterest)] },
        ...(r.accelerated ? [{ title: `With ${$(v.extraMonthly)} extra/month`, rows: [metric('Payoff', r.accelerated.payoffDate ?? '—', 'monthYear'), metric('Total interest', r.accelerated.totalInterest)] }] : []),
      ],
      charts: [
        balanceChart('Remaining balance', [
          { name: 'Standard', rows: r.base.rows, principal: v.balance },
          ...(r.accelerated ? [{ name: 'With extra', rows: r.accelerated.rows, principal: v.balance, dashed: true }] : []),
        ]),
      ],
      tables: scheduleTables(final.rows, 12),
      insights: r.accelerated ? [`Paying ${$(v.extraMonthly)} more each month could save about ${$(r.interestSaved)} and finish ${dur(r.monthsSaved)} early.`] : [],
      warnings: [],
    };
  },
  assumptions: [
    A.estimates,
    A.fixedRate,
    'Uses conventional amortization only. Income-driven repayment plans, forgiveness programs, deferment, and subsidized-interest rules are NOT modeled.',
    A.extraToPrincipal,
  ],
  glossary: ['amortization', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                     8.5 Credit card payoff  /  8.6 Minimums                */
/* -------------------------------------------------------------------------- */

type CardValues = { balance: number; apr: number; monthlyPayment: number; monthlyCharges: number; monthlyFee: number; targetMonths: number };

export const creditCardPayoffCalculator = defineCalculator<CardValues>({
  id: 'credit-card-payoff',
  title: 'Credit Card Payoff',
  shortTitle: 'Card Payoff',
  description: 'Find your debt-free date, total interest, and the payment needed to pay off a card by a target date.',
  category: 'loans',
  icon: 'creditCard',
  keywords: ['credit card payoff', 'credit card debt', 'pay off card', 'debt free', 'credit card interest'],
  version: 1,
  popular: true,
  sections: [
    {
      fields: [
        currency('balance', 'Current balance'),
        percent('apr', 'APR', { max: 40 }),
        currency('monthlyPayment', 'Planned monthly payment'),
        currency('monthlyCharges', 'New purchases per month', { optional: true }),
        currency('monthlyFee', 'Monthly fees', { optional: true }),
        duration('targetMonths', 'Target payoff time (optional)', { optional: true, min: 0 }),
      ],
    },
  ],
  defaults: () => ({ balance: 6500, apr: 22.99, monthlyPayment: 250, monthlyCharges: 0, monthlyFee: 0, targetMonths: 24 }),
  compute: (v) => {
    const r = calculateCardPayoff({ ...v, startDate: nextMonthStart() });
    const warnings: string[] = [];
    if (!r.paidOff) warnings.push(r.neverPaysOffReason ?? 'The balance is not paid off.');
    return {
      primary: r.paidOff
        ? metric('Debt-free in', r.monthsToPayoff!, 'months', { caption: `Around ${fmtDate(r.payoffDate)}` })
        : metric('Debt-free date', 'Never at this payment', 'text', { tone: 'negative', caption: `First month's interest alone is ${$(r.firstMonthInterest)}` }),
      metrics: [
        metric('Total interest', r.totalInterest, 'currency', { tone: 'warning' }),
        metric('Total paid', r.totalPaid),
        metric('First month interest', r.firstMonthInterest),
        ...(r.paymentForTarget !== null ? [metric(`Payment to finish in ${dur(v.targetMonths)}`, r.paymentForTarget, 'currency', { tone: 'primary' })] : []),
      ],
      sections: [],
      charts: r.months.length > 0 ? [cardBalanceChart('Balance over time', [{ name: 'Balance', sim: r }])] : [],
      tables: [cardTable(r, 'card')],
      insights: r.paidOff ? [`At ${$(v.monthlyPayment)} per month, interest adds ${$(r.totalInterest)} — ${pct((r.totalInterest / v.balance) * 100, 0)} of today’s balance.`] : [],
      warnings,
    };
  },
  assumptions: [A.estimates, A.revolving, 'The APR stays constant; promotional or penalty rates are not modeled.'],
  glossary: ['apr', 'interest'],
});

type MinValues = { balance: number; apr: number; minimumPercent: number; addInterestToMinimum: boolean; minimumFloor: number; monthlyCharges: number; comparisonPayment: number };

export const creditCardMinimumCalculator = defineCalculator<MinValues>({
  id: 'credit-card-minimum',
  title: 'Credit Card Minimum Payment',
  shortTitle: 'Minimum Payment',
  description: "See how long minimum payments take using your card's actual minimum-payment formula.",
  category: 'loans',
  icon: 'hourglass',
  keywords: ['minimum payment', 'credit card minimum', 'only pay minimum'],
  version: 1,
  sections: [
    {
      title: 'Your card',
      fields: [currency('balance', 'Current balance'), percent('apr', 'APR', { max: 40 }), currency('monthlyCharges', 'New purchases per month', { optional: true })],
    },
    {
      title: 'Minimum-payment rule',
      description: 'Formulas vary by issuer — check your statement or cardholder agreement.',
      fields: [
        percent('minimumPercent', 'Percent of statement balance', { max: 10 }),
        toggle('addInterestToMinimum', 'Plus that month’s interest'),
        currency('minimumFloor', 'Minimum dollar amount', { optional: true }),
      ],
    },
    { title: 'Compare with', fields: [currency('comparisonPayment', 'A fixed monthly payment', { optional: true })] },
  ],
  defaults: () => ({ balance: 5000, apr: 22.99, minimumPercent: 1, addInterestToMinimum: true, minimumFloor: 35, monthlyCharges: 0, comparisonPayment: 250 }),
  compute: (v) => {
    const r = calculateMinimumPayments({ ...v, startDate: nextMonthStart() });
    const m = r.minimum;
    return {
      primary: m.paidOff ? metric('Payoff with minimums', m.monthsToPayoff!, 'months', { tone: 'warning', caption: `Debt-free around ${fmtDate(m.payoffDate)}` }) : metric('Payoff with minimums', 'Not within 100 years', 'text', { tone: 'negative' }),
      metrics: [
        metric('First minimum payment', r.firstMinimumPayment),
        metric('Interest with minimums', m.totalInterest, 'currency', { tone: 'negative' }),
        ...(r.fixed
          ? [
              metric(`Payoff at ${$(v.comparisonPayment)}/month`, r.fixed.monthsToPayoff ?? 'Never', r.fixed.monthsToPayoff ? 'months' : 'text', { tone: 'positive' }),
              metric('Interest saved with fixed payment', r.interestSavedWithFixed ?? '—', r.interestSavedWithFixed !== null ? 'currency' : 'text', { tone: 'positive' }),
            ]
          : []),
      ],
      sections: [],
      charts: [cardBalanceChart('Balance over time', [{ name: 'Minimums', sim: m }, ...(r.fixed ? [{ name: 'Fixed payment', sim: r.fixed, dashed: true }] : [])])],
      tables: [cardTable(m, 'minimums', 'Minimum-payment schedule')],
      insights: m.paidOff && r.fixed?.paidOff ? [`Paying ${$(v.comparisonPayment)} instead of the minimum finishes ${dur(m.monthsToPayoff! - r.fixed.monthsToPayoff!)} sooner.`] : [],
      warnings: m.paidOff ? [] : [m.neverPaysOffReason ?? 'Minimum payments do not pay off this balance.'],
    };
  },
  assumptions: [A.estimates, A.revolving, 'The minimum is calculated on the statement balance after interest and new purchases are added.'],
  glossary: ['apr'],
});

/* -------------------------------------------------------------------------- */
/*                   8.7 Snowball  /  8.8 Avalanche                           */
/* -------------------------------------------------------------------------- */

type DebtListValues = { debts: ListItem[]; extraMonthly: number };

const debtFields = [
  text('name', 'Debt name', { maxLength: 30 }),
  currency('balance', 'Balance'),
  percent('apr', 'APR', { max: 50 }),
  currency('minPayment', 'Minimum payment'),
];

const defaultDebts = (): ListItem[] => [
  { name: 'Store card', balance: 800, apr: 26.99, minPayment: 30 },
  { name: 'Visa', balance: 4200, apr: 22.99, minPayment: 120 },
  { name: 'Car loan', balance: 12000, apr: 6.9, minPayment: 310 },
  { name: 'Personal loan', balance: 6000, apr: 11.5, minPayment: 180 },
];

const debtPlan = (strategy: 'snowball' | 'avalanche') => (v: DebtListValues): CalcResult => {
  const debts = v.debts as unknown as DebtItem[];
  const c = compareDebtStrategies(debts, v.extraMonthly, strategy, nextMonthStart());
  const p = c.primary;
  const name = strategy === 'snowball' ? 'Snowball' : 'Avalanche';
  const other = strategy === 'snowball' ? 'Avalanche' : 'Snowball';
  const step = p.months.length > 120 ? 12 : p.months.length > 36 ? 3 : 1;
  const sampled = p.months.filter((_, i) => i % step === 0 || i === p.months.length - 1);
  const warnings = p.neverPaysOffReason ? [p.neverPaysOffReason] : [];
  return {
    primary: p.monthsToDebtFree !== null ? metric('Debt-free in', p.monthsToDebtFree, 'months', { caption: `Around ${fmtDate(p.debtFreeDate)} with a ${$(p.monthlyBudget)} monthly budget` }) : metric('Debt-free date', 'Not reached', 'text', { tone: 'negative' }),
    metrics: [
      metric('Total interest', p.totalInterest, 'currency', { tone: 'warning' }),
      metric(`${other} interest`, c.alternative.totalInterest, 'currency'),
      metric(`Saved vs. ${other.toLowerCase()}`, c.interestSavedVsAlternative, 'currency', { tone: toneFor(c.interestSavedVsAlternative), signed: true }),
      metric('Saved vs. minimums only', c.interestSavedVsMinimums ?? '—', c.interestSavedVsMinimums !== null ? 'currency' : 'text', { tone: 'positive' }),
    ],
    sections: [
      {
        title: `Payoff order (${strategy === 'snowball' ? 'smallest balance first' : 'highest APR first'})`,
        rows: p.order.map((i, rank) => metric(`${rank + 1}. ${debts[i]!.name}`, p.payoffMonthByDebt[i] ?? 'Not paid off', p.payoffMonthByDebt[i] !== null ? 'months' : 'text', { hint: `Interest ${$(p.interestByDebt[i] ?? 0)}` })),
      },
      {
        title: 'Strategy comparison',
        rows: [
          metric(`${name}: months`, p.monthsToDebtFree ?? '—', p.monthsToDebtFree !== null ? 'months' : 'text'),
          metric(`${other}: months`, c.alternative.monthsToDebtFree ?? '—', c.alternative.monthsToDebtFree !== null ? 'months' : 'text'),
          metric('Minimums only: months', c.minimumsOnly.monthsToDebtFree ?? 'Not reached', c.minimumsOnly.monthsToDebtFree !== null ? 'months' : 'text'),
          metric('Minimums only: interest', c.minimumsOnly.totalInterest),
        ],
      },
    ],
    charts: [
      {
        kind: 'line',
        title: 'Total debt remaining',
        format: 'currencyWhole',
        xTitle: 'Month',
        xLabels: sampled.map((m) => String(m.month)),
        series: [{ name: 'Total balance', values: sampled.map((m) => m.totalBalance) }],
        area: true,
      },
      {
        kind: 'bar',
        title: 'Total interest by strategy',
        format: 'currencyWhole',
        categories: [name, other, 'Minimums'],
        series: [{ name: 'Interest', values: [p.totalInterest, c.alternative.totalInterest, c.minimumsOnly.totalInterest] }],
      },
    ],
    tables: [
      {
        id: `${strategy}-allocation`,
        title: 'Monthly payment allocation',
        previewRows: 12,
        columns: [
          { key: 'month', label: '#', format: 'integer' },
          { key: 'date', label: 'Date', format: 'monthYear' },
          ...debts.map((d, i) => ({ key: `p${i}`, label: d.name, format: 'currency' as const })),
          { key: 'totalBalance', label: 'Remaining', format: 'currency' },
        ],
        rows: p.months.map((m) => ({ month: m.month, date: m.date, totalBalance: m.totalBalance, ...Object.fromEntries(m.payments.map((x, i) => [`p${i}`, x])) })),
      },
    ],
    insights:
      p.monthsToDebtFree !== null
        ? [
            `As each debt is paid off, its payment rolls into the next one, keeping your total at ${$(p.monthlyBudget)} per month.`,
            c.interestSavedVsAlternative >= 0
              ? `${name} saves ${$(c.interestSavedVsAlternative)} compared with ${other.toLowerCase()} for these debts.`
              : `${other} would save ${$(-c.interestSavedVsAlternative)} more in interest; ${name.toLowerCase()} pays off individual debts sooner, which some people find motivating.`,
          ]
        : [],
    warnings,
  };
};

const debtSections = [
  { fields: [list('debts', 'Debts', { itemLabel: 'Debt', minItems: 1, maxItems: 30, newItem: (i) => ({ name: `Debt ${i + 1}`, balance: 1000, apr: 18, minPayment: 35 }), fields: debtFields })] },
  { fields: [currency('extraMonthly', 'Extra monthly budget beyond minimums', { optional: true })] },
];

export const snowballCalculator = defineCalculator<DebtListValues>({
  id: 'debt-snowball',
  title: 'Debt Snowball',
  shortTitle: 'Snowball',
  description: 'Pay off the smallest balance first and roll each payment into the next debt.',
  category: 'loans',
  icon: 'layers',
  keywords: ['debt snowball', 'pay off debt', 'smallest balance first', 'dave ramsey', 'debt payoff plan', 'snow ball'],
  version: 1,
  popular: true,
  sections: debtSections,
  defaults: () => ({ debts: defaultDebts(), extraMonthly: 300 }),
  compute: debtPlan('snowball'),
  assumptions: [A.estimates, A.revolving, 'Your total monthly budget (minimums + extra) stays constant; freed-up payments roll to the next debt.', 'Interest rates and minimum payments stay constant.'],
  glossary: ['apr', 'interest'],
});

export const avalancheCalculator = defineCalculator<DebtListValues>({
  id: 'debt-avalanche',
  title: 'Debt Avalanche',
  shortTitle: 'Avalanche',
  description: 'Target the highest-APR debt first to minimize total interest.',
  category: 'loans',
  icon: 'trendingDown',
  keywords: ['debt avalanche', 'highest interest first', 'pay off debt', 'debt payoff plan'],
  version: 1,
  sections: debtSections,
  defaults: () => ({ debts: defaultDebts(), extraMonthly: 300 }),
  compute: debtPlan('avalanche'),
  assumptions: [A.estimates, A.revolving, 'Your total monthly budget (minimums + extra) stays constant; freed-up payments roll to the next debt.', 'Interest rates and minimum payments stay constant.'],
  glossary: ['apr', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                         8.9 Debt consolidation                             */
/* -------------------------------------------------------------------------- */

type ConsolidationValues = { debts: ListItem[]; newRate: number; newTermMonths: number; feePercent: number; feeFinanced: boolean };

export const consolidationCalculator = defineCalculator<ConsolidationValues>({
  id: 'debt-consolidation',
  title: 'Debt Consolidation',
  shortTitle: 'Consolidation',
  description: 'Compare your current debts with a single consolidation loan, including fees and term length.',
  category: 'loans',
  icon: 'split',
  keywords: ['debt consolidation', 'consolidate', 'consolidation loan', 'combine debts'],
  version: 1,
  sections: [
    {
      title: 'Current debts',
      fields: [
        list('debts', 'Debts', {
          itemLabel: 'Debt',
          minItems: 1,
          maxItems: 20,
          newItem: (i) => ({ name: `Debt ${i + 1}`, balance: 2000, apr: 22, minPayment: 75 }),
          fields: [text('name', 'Debt name', { maxLength: 30 }), currency('balance', 'Balance'), percent('apr', 'APR', { max: 50 }), currency('minPayment', 'Current monthly payment')],
        }),
      ],
    },
    { title: 'Consolidation loan', fields: [percent('newRate', 'Interest rate', { max: 40 }), duration('newTermMonths', 'Loan term'), percent('feePercent', 'Origination fee (%)', { max: 15, optional: true }), toggle('feeFinanced', 'Add the fee to the loan')] },
  ],
  defaults: () => ({
    debts: [
      { name: 'Visa', balance: 8000, apr: 23.99, minPayment: 250 },
      { name: 'Mastercard', balance: 4500, apr: 21.49, minPayment: 150 },
      { name: 'Store card', balance: 1500, apr: 28.99, minPayment: 60 },
    ],
    newRate: 11.5,
    newTermMonths: 48,
    feePercent: 5,
    feeFinanced: true,
  }),
  compute: (v) => {
    const r = calculateConsolidation({ ...v, debts: v.debts as unknown as DebtItem[], startDate: nextMonthStart() });
    const warnings: string[] = [];
    if (r.existingNeverPaysOff) warnings.push('At current payments, at least one existing debt never pays off, so a total-cost comparison is not possible.');
    if (r.existingMonths !== null && v.newTermMonths > r.existingMonths) warnings.push(`The new loan lasts ${dur(v.newTermMonths - r.existingMonths)} longer than your current payoff — a lower payment can still cost more overall.`);
    return {
      primary: metric('Total cost difference', r.totalCostDifference ?? '—', r.totalCostDifference !== null ? 'currency' : 'text', {
        tone: r.totalCostDifference !== null ? toneFor(r.totalCostDifference) : 'neutral',
        signed: true,
        caption: 'Positive = consolidation costs less in total, including the fee',
      }),
      metrics: [
        metric('New monthly payment', r.newMonthlyPayment, 'currency', { tone: 'primary' }),
        metric('Current monthly payments', r.existingMonthlyPayment),
        metric('Monthly difference', r.monthlyDifference, 'currency', { signed: true, tone: toneFor(r.monthlyDifference) }),
        metric('Fee', r.fee),
      ],
      sections: [
        { title: 'Keep current debts', rows: [metric('Payoff time', r.existingMonths ?? 'Never', r.existingMonths !== null ? 'months' : 'text'), metric('Total interest', r.existingInterest), metric('Total paid', r.existingTotalPaid)] },
        { title: 'Consolidation loan', rows: [metric('Loan amount', r.newLoanAmount), metric('Payoff time', v.newTermMonths, 'months'), metric('Total interest', r.newInterest), metric('Interest + fee', r.newTotalCost), metric('Total paid', r.newTotalPaid)] },
      ],
      charts: [
        { kind: 'bar', title: 'Total paid', format: 'currencyWhole', categories: ['Current debts', 'Consolidation'], series: [{ name: 'Total paid', values: [r.existingTotalPaid, r.newTotalPaid] }] },
      ],
      tables: [],
      insights: r.totalCostDifference !== null ? [r.totalCostDifference >= 0 ? `Consolidating saves about ${$(r.totalCostDifference)} overall under these terms.` : `Consolidating costs about ${$(-r.totalCostDifference)} more overall, even though the monthly payment changes by ${$(r.monthlyDifference)}.`] : [],
      warnings,
    };
  },
  assumptions: [A.estimates, A.revolving, 'Existing debts are each repaid with their current payment until paid off.', A.fixedRate],
  glossary: ['apr', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                         8.10 Balance transfer                              */
/* -------------------------------------------------------------------------- */

type BtValues = { balance: number; currentApr: number; transferFeePercent: number; promoApr: number; promoMonths: number; postPromoApr: number; monthlyPayment: number };

export const balanceTransferCalculator = defineCalculator<BtValues>({
  id: 'balance-transfer',
  title: 'Balance Transfer',
  shortTitle: 'Balance Transfer',
  description: 'See whether a 0% or low-APR balance transfer saves money after the transfer fee.',
  category: 'loans',
  icon: 'arrowLeftRight',
  keywords: ['balance transfer', '0% apr', 'transfer fee', 'promo apr'],
  version: 1,
  sections: [
    {
      fields: [
        currency('balance', 'Balance to transfer'),
        percent('currentApr', 'Current card APR', { max: 40 }),
        percent('transferFeePercent', 'Transfer fee (%)', { max: 10, optional: true }),
        percent('promoApr', 'Promotional APR', { max: 40, optional: true }),
        integer('promoMonths', 'Promotional period', { min: 0, max: 60, suffix: 'months' }),
        percent('postPromoApr', 'APR after promotion', { max: 40 }),
        currency('monthlyPayment', 'Planned monthly payment'),
      ],
    },
  ],
  defaults: () => ({ balance: 6000, currentApr: 23.99, transferFeePercent: 3, promoApr: 0, promoMonths: 18, postPromoApr: 25.99, monthlyPayment: 300 }),
  compute: (v) => {
    const r = calculateBalanceTransfer({ ...v, startDate: nextMonthStart() });
    return {
      primary: metric('Estimated savings', r.estimatedSavings ?? '—', r.estimatedSavings !== null ? 'currency' : 'text', { tone: r.estimatedSavings !== null ? toneFor(r.estimatedSavings) : 'neutral', signed: true, caption: 'Total paid on current card − total paid after transfer (fee included)' }),
      metrics: [
        metric('Transfer fee', r.transferFee),
        metric('Balance left when promo ends', r.balanceAfterPromo, 'currency', { tone: r.balanceAfterPromo > 0 ? 'warning' : 'positive' }),
        metric('Payment to clear during promo', r.paymentToClearInPromo, 'currency', { tone: 'primary' }),
      ],
      sections: [
        { title: 'Keep current card', rows: [metric('Payoff', r.keep.monthsToPayoff ?? 'Never', r.keep.monthsToPayoff ? 'months' : 'text'), metric('Interest', r.keep.totalInterest), metric('Total paid', r.keep.totalPaid)] },
        { title: 'Transfer', rows: [metric('Transferred balance (incl. fee)', r.transferredBalance), metric('Payoff', r.transfer.monthsToPayoff ?? 'Never', r.transfer.monthsToPayoff ? 'months' : 'text'), metric('Interest', r.transfer.totalInterest), metric('Total paid', r.transfer.totalPaid)] },
      ],
      charts: [cardBalanceChart('Balance over time', [{ name: 'Current card', sim: r.keep }, { name: 'After transfer', sim: r.transfer, dashed: true }])],
      tables: [cardTable(r.transfer, 'transfer', 'Transfer card schedule')],
      insights: [r.balanceAfterPromo > 0 ? `${$(r.balanceAfterPromo)} would remain when the promotion ends and start accruing ${pct(v.postPromoApr)} APR. Paying ${$(r.paymentToClearInPromo)}/month clears it in time.` : 'At this payment the balance is cleared before the promotional rate ends.'],
      warnings: ['Promotional terms can end early after a late payment. New purchases may accrue interest at a different rate.'],
    };
  },
  assumptions: [A.estimates, A.revolving, 'The transfer fee is added to the transferred balance.'],
  glossary: ['apr'],
});

/* -------------------------------------------------------------------------- */
/*                              8.11 DTI                                      */
/* -------------------------------------------------------------------------- */

type DtiValues = { grossMonthlyIncome: number; housing: number; studentLoans: number; autoLoans: number; creditCardMinimums: number; otherDebts: number };

export const dtiCalculator = defineCalculator<DtiValues>({
  id: 'dti',
  title: 'Debt-to-Income Ratio',
  shortTitle: 'DTI',
  description: 'Calculate the share of gross monthly income that goes to debt payments.',
  category: 'loans',
  icon: 'gauge',
  keywords: ['dti', 'debt to income', 'debt ratio', 'qualify for mortgage'],
  version: 1,
  sections: [
    {
      fields: [
        currency('grossMonthlyIncome', 'Gross monthly household income'),
        currency('housing', 'Mortgage or rent payment', { optional: true }),
        currency('studentLoans', 'Student loan payments', { optional: true }),
        currency('autoLoans', 'Auto loan payments', { optional: true }),
        currency('creditCardMinimums', 'Credit card minimum payments', { optional: true }),
        currency('otherDebts', 'Other monthly debt payments', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ grossMonthlyIncome: 8000, housing: 2000, studentLoans: 300, autoLoans: 450, creditCardMinimums: 120, otherDebts: 0 }),
  compute: (v) => {
    const r = calculateDti(v);
    return {
      primary: metric('Debt-to-income ratio', r.dti, 'percent', { digits: 1, caption: `${$(r.totalDebts)} of ${$(v.grossMonthlyIncome)} gross monthly income` }),
      metrics: [metric('Housing ratio (front-end)', r.frontEndDti, 'percent', { digits: 1 }), metric('Monthly debt payments', r.totalDebts), metric('Remaining gross income', r.remainingIncome)],
      sections: [],
      charts: [
        {
          kind: 'donut',
          title: 'Gross monthly income',
          format: 'currencyWhole',
          slices: [
            { label: 'Housing', value: v.housing },
            { label: 'Student loans', value: v.studentLoans },
            { label: 'Auto loans', value: v.autoLoans },
            { label: 'Card minimums', value: v.creditCardMinimums },
            { label: 'Other debt', value: v.otherDebts },
            { label: 'Remaining', value: Math.max(0, r.remainingIncome) },
          ].filter((s) => s.value > 0),
        },
      ],
      tables: [],
      insights: [`Debt payments use ${pct(r.dti, 1)} of gross income; housing alone is ${pct(r.frontEndDti, 1)}.`],
      warnings: ['Lenders calculate DTI differently by loan program — for example, how they count student loans, child support, or rental income.'],
    };
  },
  assumptions: [A.estimates, 'Uses gross (pre-tax) income and the payments you entered.'],
  glossary: ['dti'],
});

/* -------------------------------------------------------------------------- */
/*                         8.12 Loan comparison                               */
/* -------------------------------------------------------------------------- */

type LoanCompareValues = { offers: ListItem[]; comparisonMonths: number };

export const loanComparisonCalculator = defineCalculator<LoanCompareValues>({
  id: 'loan-comparison',
  title: 'Compare Loan Offers',
  shortTitle: 'Compare Loans',
  description: 'Compare fixed-rate loan offers by payment, cash received, total cost, and estimated APR.',
  category: 'loans',
  icon: 'scale',
  keywords: ['compare loans', 'loan offers', 'best loan', 'loan comparison'],
  version: 1,
  comparable: false,
  sections: [
    {
      fields: [
        list('offers', 'Offers', {
          itemLabel: 'Offer',
          minItems: 2,
          maxItems: 5,
          newItem: (i) => ({ name: `Offer ${String.fromCharCode(65 + i)}`, principal: 10000, annualRate: 10, termMonths: 36, fee: 0, feeDeducted: true }),
          fields: [text('name', 'Offer name', { maxLength: 30 }), currency('principal', 'Loan amount'), percent('annualRate', 'Interest rate', { max: 50 }), duration('termMonths', 'Term'), currency('fee', 'Fees', { optional: true }), toggle('feeDeducted', 'Fee deducted from funds')],
        }),
      ],
    },
    { fields: [duration('comparisonMonths', 'Compare balances after')] },
  ],
  defaults: () => ({
    offers: [
      { name: 'Credit union', principal: 15000, annualRate: 9.25, termMonths: 48, fee: 0, feeDeducted: true },
      { name: 'Online lender', principal: 15000, annualRate: 8.49, termMonths: 48, fee: 600, feeDeducted: true },
      { name: 'Bank', principal: 15000, annualRate: 10.5, termMonths: 60, fee: 0, feeDeducted: true },
    ],
    comparisonMonths: 24,
  }),
  compute: (v) => {
    const rows = compareLoans(v.offers as unknown as LoanOffer[], v.comparisonMonths);
    const cheapest = rows.reduce((a, b) => (b.totalCost < a.totalCost ? b : a));
    const lowPay = rows.reduce((a, b) => (b.payment < a.payment ? b : a));
    return {
      primary: metric('Lowest total cost', cheapest.name, 'text', { caption: `${$(cheapest.totalCost)} in interest and fees` }),
      metrics: [metric('Lowest monthly payment', lowPay.name, 'text', { hint: $(lowPay.payment) })],
      sections: rows.map((r) => ({
        title: r.name,
        rows: [
          metric('Monthly payment', r.payment),
          metric('Cash received', r.cashReceived),
          metric('Total interest', r.totalInterest),
          metric('Total cost (interest + fees)', r.totalCost),
          metric(`Balance after ${dur(v.comparisonMonths)}`, r.balanceAtPeriod),
          metric('Estimated APR', r.estimatedApr ?? '—', r.estimatedApr !== null ? 'percent' : 'text'),
        ],
      })),
      charts: [{ kind: 'bar', title: 'Total cost of borrowing', format: 'currencyWhole', categories: rows.map((r) => r.name), series: [{ name: 'Interest + fees', values: rows.map((r) => r.totalCost) }] }],
      tables: [
        {
          id: 'loan-offers',
          title: 'Side-by-side',
          columns: [
            { key: 'name', label: 'Offer', format: 'text' },
            { key: 'payment', label: 'Payment', format: 'currency' },
            { key: 'cashReceived', label: 'Cash received', format: 'currency' },
            { key: 'totalInterest', label: 'Interest', format: 'currency' },
            { key: 'totalCost', label: 'Total cost', format: 'currency' },
            { key: 'estimatedApr', label: 'Est. APR', format: 'percent' },
          ],
          rows: rows.map((r) => ({ ...r, estimatedApr: r.estimatedApr ?? 0 })),
        },
      ],
      insights: lowPay.name !== cheapest.name ? [`${lowPay.name} has the lowest payment, but ${cheapest.name} costs the least overall — longer terms lower payments but add interest.`] : [`${cheapest.name} has both the lowest payment and the lowest total cost.`],
      warnings: [],
    };
  },
  assumptions: [A.estimates, A.fixedRate, 'Estimated APR is calculated from each offer’s cash flows.'],
  glossary: ['apr'],
});


export const loanCalculators = [
  loanCalculator,
  autoLoanCalculator,
  personalLoanCalculator,
  studentLoanCalculator,
  creditCardPayoffCalculator,
  creditCardMinimumCalculator,
  snowballCalculator,
  avalancheCalculator,
  consolidationCalculator,
  balanceTransferCalculator,
  dtiCalculator,
  loanComparisonCalculator,
];

