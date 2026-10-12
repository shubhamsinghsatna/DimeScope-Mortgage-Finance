import { calculateArm, calculateHeloc, calculateInterestOnly } from '@/domain/calculations/advancedMortgage';
import { compareBiweekly, calculateExtraPayments } from '@/domain/calculations/extraPayments';
import {
  calculateAffordability,
  calculateClosingCosts,
  calculateEquity,
  calculateMortgage,
  calculatePoints,
  calculateSaleProceeds,
  compareMortgageOffers,
  planDownPayment,
} from '@/domain/calculations/mortgage';
import { type LoanProduct, calculateMortgageInsurance } from '@/domain/calculations/mortgageInsurance';
import { calculateRefinance } from '@/domain/calculations/refinance';
import { calculateRental, calculateRentVsBuy } from '@/domain/calculations/realEstate';
import { type PaymentFrequency, FREQUENCY_LABEL, PERIODS_PER_YEAR, addMonths, monthsBetween } from '@/domain/math/dates';
import { fixedRateSchedule } from '@/domain/calculations/amortization';

import { FREQUENCY_OPTIONS, MONTH_OPTIONS, amountOrPercent, currency, date, duration, integer, list, number, percent, select, term, text, toggle } from '../fields';
import { $, A, balanceChart, date as fmtDate, dur, metric, nextMonthStart, pct, principalInterestChart, scheduleTables, toneFor, today } from '../present';
import { type AmountOrPercent, type CalcResult, type FieldIssue, type ListItem, defineCalculator } from '../types';
import { resolveAmount } from '../validation';

const PMI_OPTIONS: [string, string][] = [
  ['rate', 'Estimate by rate'],
  ['amount', 'Enter amount'],
  ['none', 'None'],
];

/* -------------------------------------------------------------------------- */
/*                              7.1 Mortgage                                  */
/* -------------------------------------------------------------------------- */

type MortgageValues = {
  homePrice: number;
  downPayment: AmountOrPercent;
  annualRate: number;
  termYears: number;
  firstPaymentDate: string;
  propertyTaxAnnual: number;
  insuranceAnnual: number;
  pmiMode: string;
  pmiRate: number;
  pmiMonthly: number;
  hoaMonthly: number;
  otherMonthly: number;
  extraMonthly: number;
};

export const mortgageCalculator = defineCalculator<MortgageValues>({
  id: 'mortgage',
  title: 'Mortgage Calculator',
  shortTitle: 'Mortgage',
  description: 'Estimate your monthly mortgage payment, including taxes, insurance, PMI, and HOA dues.',
  category: 'mortgage',
  icon: 'house',
  keywords: ['mortgage payment', 'home loan', 'house payment', 'piti', 'monthly payment', 'buy a house', 'morgage', 'mortage'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Home & loan',
      fields: [
        currency('homePrice', 'Home price'),
        amountOrPercent('downPayment', 'Down payment', 'homePrice', 'home price'),
        percent('annualRate', 'Interest rate', { help: 'The annual note rate your lender quotes (not the APR).', max: 30 }),
        term('termYears', 'Loan term'),
        date('firstPaymentDate', 'First payment date'),
      ],
    },
    {
      title: 'Taxes, insurance & fees',
      description: 'These are housing costs paid alongside the loan — they are not loan principal or interest.',
      fields: [
        currency('propertyTaxAnnual', 'Annual property taxes', { optional: true }),
        currency('insuranceAnnual', 'Annual homeowners insurance', { optional: true }),
        select('pmiMode', 'Private mortgage insurance (PMI)', PMI_OPTIONS, {
          display: 'segmented',
          help: 'Conventional lenders usually require PMI when the down payment is under 20%. It applies only while the loan-to-value ratio is above 80%.',
        }),
        percent('pmiRate', 'Annual PMI rate (% of loan)', { visibleIf: (v) => v.pmiMode === 'rate', max: 5, help: 'Annual PMI premiums are often quoted roughly between 0.3% and 1.5% of the loan amount, depending on credit score and down payment. Enter your quote.' }),
        currency('pmiMonthly', 'Monthly PMI', { visibleIf: (v) => v.pmiMode === 'amount' }),
        currency('hoaMonthly', 'HOA dues (monthly)', { optional: true }),
        currency('otherMonthly', 'Other monthly housing costs', { optional: true }),
      ],
    },
    {
      title: 'Explore extra principal',
      collapsed: true,
      fields: [currency('extraMonthly', 'Extra principal per month', { optional: true, help: 'Optional. Adds this amount to principal every month to estimate interest savings.' })],
    },
  ],
  defaults: () => ({
    homePrice: 400000,
    downPayment: { mode: 'amount', value: 80000 },
    annualRate: 6.5,
    termYears: 30,
    firstPaymentDate: nextMonthStart(),
    propertyTaxAnnual: 4800,
    insuranceAnnual: 1800,
    pmiMode: 'rate',
    pmiRate: 0.5,
    pmiMonthly: 0,
    hoaMonthly: 100,
    otherMonthly: 0,
    extraMonthly: 0,
  }),
  validate: (v) => {
    const dp = resolveAmount(v.downPayment, v.homePrice);
    return dp > v.homePrice ? [{ path: 'downPayment', message: 'Down payment cannot exceed the home price.' }] : [];
  },
  compute: (v): CalcResult => {
    const downPayment = resolveAmount(v.downPayment, v.homePrice);
    const r = calculateMortgage({ ...v, downPayment, pmiMode: v.pmiMode as 'rate' | 'amount' | 'none' });
    const insights = [
      `Over ${v.termYears} years you would pay about ${$(r.totalInterest)} in interest — ${pct((r.totalInterest / Math.max(1, r.loanAmount)) * 100, 0)} of the amount borrowed.`,
      `Principal & interest is ${$(r.principalAndInterest)} of your ${$(r.totalMonthly)} estimated monthly housing cost.`,
    ];
    if (r.pmi && r.monthlyPmi > 0) {
      insights.push(
        `PMI of ${$(r.monthlyPmi)}/month is estimated to stop around ${fmtDate(r.pmi.autoDate ?? r.pmi.midpointDate)} when the scheduled balance reaches 78% of the original value (total ≈ ${$(r.totalPmi)}).`,
      );
    }
    if (r.withExtra && r.withExtra.monthsSaved > 0) {
      insights.push(
        `Adding ${$(v.extraMonthly)} per month to principal could reduce your estimated payoff time by ${dur(r.withExtra.monthsSaved)} and save about ${$(r.withExtra.interestSaved)} in interest under the entered assumptions.`,
      );
    }
    const warnings: string[] = [];
    if (r.ltv > 80 && v.pmiMode === 'none') warnings.push('Your down payment is under 20%. Most conventional lenders require mortgage insurance in this case — consider including PMI.');
    if (r.ltv > 97) warnings.push('Loan-to-value above 97% exceeds the maximum many conventional programs allow. Check program eligibility with a lender.');
    const charts: CalcResult['charts'] = [
      {
        kind: 'donut',
        title: 'Monthly cost composition',
        format: 'currency',
        centerLabel: 'per month',
        centerValue: metric('Total', r.totalMonthly),
        slices: [
          { label: 'Principal & interest', value: r.principalAndInterest },
          { label: 'Property taxes', value: r.monthlyTax },
          { label: 'Insurance', value: r.monthlyInsurance },
          { label: 'PMI', value: r.monthlyPmi },
          { label: 'HOA', value: r.monthlyHoa },
          { label: 'Other', value: r.monthlyOther },
        ].filter((s) => s.value > 0),
      },
      balanceChart(
        'Remaining loan balance',
        [
          { name: 'Scheduled', rows: r.schedule.rows, principal: r.loanAmount },
          ...(r.withExtra ? [{ name: `With +${$(v.extraMonthly)}/mo`, rows: r.withExtra.schedule.rows, principal: r.loanAmount, dashed: true }] : []),
        ],
      ),
      principalInterestChart(r.schedule.rows),
    ];
    return {
      primary: metric('Estimated monthly payment', r.totalMonthly, 'currency', {
        caption: `Includes ${$(r.principalAndInterest)} principal & interest plus estimated taxes, insurance${r.monthlyPmi > 0 ? ', PMI' : ''}${r.monthlyHoa > 0 ? ', HOA' : ''}.`,
      }),
      metrics: [
        metric('Principal & interest', r.principalAndInterest, 'currency', { tone: 'primary' }),
        metric('Loan amount', r.loanAmount),
        metric('Total interest', r.totalInterest, 'currency', { tone: 'warning' }),
        metric('Payoff date', r.payoffDate ?? '—', 'monthYear'),
        metric('Loan-to-value', r.ltv, 'percent'),
        metric('Down payment', r.downPaymentPercent, 'percent', { hint: $(downPayment) }),
      ],
      sections: [
        {
          title: 'Monthly payment breakdown',
          rows: [
            metric('Principal & interest (loan payment)', r.principalAndInterest),
            metric('Property taxes', r.monthlyTax),
            metric('Homeowners insurance', r.monthlyInsurance),
            metric('PMI', r.monthlyPmi),
            metric('HOA dues', r.monthlyHoa),
            metric('Other housing costs', r.monthlyOther),
          ],
          total: metric('Estimated monthly housing cost', r.totalMonthly),
          note: 'Only principal & interest is paid toward the loan itself. Taxes, insurance, PMI, and HOA are separate costs, often collected through escrow.',
        },
        {
          title: 'Over the life of the loan',
          rows: [
            metric('Principal repaid', r.totalPrincipal),
            metric('Total interest', r.totalInterest),
            metric('Total principal & interest', r.totalPrincipalAndInterest),
            metric('Estimated PMI paid', r.totalPmi, 'currency', { hint: r.pmiMonths > 0 ? `${r.pmiMonths} payments` : undefined }),
            metric('Taxes, insurance, HOA & other (held constant)', r.totalNonLoanCosts),
            metric('Down payment', downPayment),
          ],
          total: metric('Total estimated outflow', r.totalOutflow),
        },
        ...(r.pmi
          ? [
              {
                title: 'PMI milestones (conventional loans)',
                rows: [
                  metric('Request cancellation (80% of original value)', r.pmi.requestDate ?? '—', 'monthYear'),
                  metric('Automatic termination (78%)', r.pmi.autoDate ?? '—', 'monthYear'),
                  metric('Final termination (loan midpoint)', r.pmi.midpointDate ?? '—', 'monthYear'),
                ],
                note: 'Based on the original amortization schedule. Cancellation also requires a good payment history and other servicer conditions.',
              },
            ]
          : []),
        ...(r.withExtra
          ? [
              {
                title: `With ${$(v.extraMonthly)} extra principal each month`,
                rows: [
                  metric('New payoff date', r.withExtra.payoffDate ?? '—', 'monthYear'),
                  metric('Time saved', r.withExtra.monthsSaved, 'months', { tone: 'positive' as const }),
                  metric('Interest saved', r.withExtra.interestSaved, 'currency', { tone: 'positive' as const }),
                ],
              },
            ]
          : []),
      ],
      charts,
      tables: scheduleTables((r.withExtra ?? { schedule: r.schedule }).schedule.rows, 12),
      insights,
      warnings,
    };
  },
  formula: 'Monthly principal & interest M = P·r / (1 − (1 + r)^−n), where P is the loan amount, r the annual rate ÷ 12, and n the number of monthly payments. When the rate is 0%, M = P ÷ n.',
  assumptions: [A.estimates, A.fixedRate, A.monthlyInterest, A.constantCosts, 'PMI is estimated only while loan-to-value exceeds 80% and stops at the 78% automatic-termination milestone or the loan midpoint.', A.noTaxes, A.userRates],
  glossary: ['principal', 'interest', 'amortization', 'pmi', 'ltv', 'escrow'],
});

/* -------------------------------------------------------------------------- */
/*                         7.2 Amortization schedule                          */
/* -------------------------------------------------------------------------- */

type AmortizationValues = { principal: number; annualRate: number; termYears: number; startDate: string; frequency: string; extraPerPayment: number };

export const amortizationCalculator = defineCalculator<AmortizationValues>({
  id: 'amortization',
  title: 'Amortization Schedule',
  shortTitle: 'Amortization',
  description: 'See every payment split into principal and interest, with annual summaries and remaining balance.',
  category: 'mortgage',
  icon: 'chartColumn',
  keywords: ['amortization table', 'payment schedule', 'principal and interest', 'loan schedule', 'amortisation', 'amortization schedule'],
  version: 1,
  popular: true,
  sections: [
    {
      fields: [
        currency('principal', 'Loan amount'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        term('termYears'),
        date('startDate', 'First payment date'),
        select('frequency', 'Payment frequency', FREQUENCY_OPTIONS, { display: 'chips' }),
        currency('extraPerPayment', 'Extra principal per payment', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ principal: 320000, annualRate: 6.5, termYears: 30, startDate: nextMonthStart(), frequency: 'monthly', extraPerPayment: 0 }),
  compute: (v) => {
    const frequency = v.frequency as PaymentFrequency;
    const ppy = PERIODS_PER_YEAR[frequency];
    const s = fixedRateSchedule({
      principal: v.principal,
      annualRate: v.annualRate,
      termPeriods: Math.round(v.termYears * ppy),
      frequency,
      firstPaymentDate: v.startDate,
      extra: v.extraPerPayment > 0 ? { perPeriod: v.extraPerPayment } : undefined,
    });
    const label = `${FREQUENCY_LABEL[frequency]} payment`;
    const insights = [
      `The first payment is ${pct((s.rows[0]!.interest / s.scheduledPayment) * 100, 0)} interest; by the final year, most of each payment goes to principal.`,
    ];
    const half = s.rows.find((r) => r.closingBalance <= v.principal / 2);
    if (half) insights.push(`Half of the balance is repaid by ${fmtDate(half.date)} (payment ${half.period} of ${s.periods}).`);
    return {
      primary: metric(label, s.scheduledPayment, 'currency', { caption: `${s.periods} payments, principal & interest only` }),
      metrics: [
        metric('Total interest', s.totalInterest, 'currency', { tone: 'warning' }),
        metric('Total of payments', s.totalPaid),
        metric('Payoff date', s.payoffDate ?? '—', 'date'),
        metric('Number of payments', s.periods, 'integer'),
      ],
      sections: [
        {
          title: 'Final payment',
          rows: [metric('Final payment amount', s.rows.at(-1)!.totalPayment), metric('Rounding/settlement included', s.finalSettlement)],
          note: 'Each payment is rounded to the cent, so the last payment is adjusted to close the loan at exactly $0.00.',
        },
      ],
      charts: [balanceChart('Remaining balance', [{ name: 'Balance', rows: s.rows, principal: v.principal }], ppy), principalInterestChart(s.rows, ppy)],
      tables: scheduleTables(s.rows, ppy),
      insights,
      warnings: [],
    };
  },
  formula: 'Payment = P·r / (1 − (1 + r)^−n) with r = annual rate ÷ payments per year. Each period: interest = balance × r (rounded to cents); principal = payment − interest.',
  assumptions: [A.estimates, A.fixedRate, 'Interest accrues per payment period at the annual rate divided by the number of payments per year.', A.extraToPrincipal],
  glossary: ['amortization', 'principal', 'interest'],
});

/* -------------------------------------------------------------------------- */
/*                         7.3 Extra payments                                 */
/* -------------------------------------------------------------------------- */

type ExtraValues = {
  balance: number;
  annualRate: number;
  remainingMonths: number;
  regularPayment: number;
  nextPaymentDate: string;
  extraMonthly: number;
  extraStartDate: string;
  extraAnnual: number;
  extraAnnualMonth: string;
  lumpSum: number;
  lumpSumDate: string;
};

export const extraPaymentCalculator = defineCalculator<ExtraValues>({
  id: 'extra-payments',
  title: 'Mortgage Payoff & Extra Payments',
  shortTitle: 'Mortgage Payoff',
  description: 'See how extra monthly, annual, or one-time payments shorten your mortgage and cut interest.',
  category: 'mortgage',
  icon: 'trendingDown',
  keywords: ['pay off mortgage early', 'extra payment', 'prepay', 'mortgage payoff', 'lump sum', 'payoff calculator', 'early payoff'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Current mortgage',
      fields: [
        currency('balance', 'Current balance'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        duration('remainingMonths', 'Remaining term'),
        currency('regularPayment', 'Current principal & interest payment', { optional: true, help: 'Leave at $0 to calculate it from the balance, rate, and remaining term.' }),
        date('nextPaymentDate', 'Next payment date'),
      ],
    },
    {
      title: 'Extra payments',
      fields: [
        currency('extraMonthly', 'Extra each month', { optional: true }),
        date('extraStartDate', 'Extra payments start'),
        currency('extraAnnual', 'Extra once a year', { optional: true }),
        select('extraAnnualMonth', 'Annual payment month', MONTH_OPTIONS, { display: 'picker', visibleIf: (v) => Number(v.extraAnnual) > 0 }),
        currency('lumpSum', 'One-time lump sum', { optional: true }),
        date('lumpSumDate', 'Lump sum date', { visibleIf: (v) => Number(v.lumpSum) > 0 }),
      ],
    },
  ],
  defaults: () => ({
    balance: 320000,
    annualRate: 6.5,
    remainingMonths: 360,
    regularPayment: 0,
    nextPaymentDate: nextMonthStart(),
    extraMonthly: 200,
    extraStartDate: nextMonthStart(),
    extraAnnual: 0,
    extraAnnualMonth: '12',
    lumpSum: 0,
    lumpSumDate: addMonths(nextMonthStart(), 12),
  }),
  compute: (v) => {
    const r = calculateExtraPayments({ ...v, extraAnnualMonth: Number(v.extraAnnualMonth) });
    const insights =
      r.monthsSaved > 0
        ? [
            `Your extra payments could pay off the loan ${dur(r.monthsSaved)} sooner — around ${fmtDate(r.newPayoffDate)} instead of ${fmtDate(r.originalPayoffDate)}.`,
            `Every extra dollar here saves about ${$(r.interestSaved / Math.max(1, r.totalExtraPaid))} in interest on average (${$(r.interestSaved)} total on ${$(r.totalExtraPaid)} extra).`,
          ]
        : ['Add an extra monthly, annual, or one-time payment to see the effect on payoff time and interest.'];
    return {
      primary: metric('Estimated interest saved', r.interestSaved, 'currency', { tone: 'positive', caption: `Payoff ${dur(r.monthsSaved)} sooner` }),
      metrics: [
        metric('New payoff date', r.newPayoffDate ?? '—', 'monthYear', { tone: 'positive' }),
        metric('Original payoff date', r.originalPayoffDate ?? '—', 'monthYear'),
        metric('Time saved', r.monthsSaved, 'months'),
        metric('Regular P&I payment', r.regularPayment),
      ],
      sections: [
        {
          title: 'Interest comparison',
          rows: [metric('Original remaining interest', r.original.totalInterest), metric('New remaining interest', r.accelerated.totalInterest), metric('Total extra principal paid', r.totalExtraPaid)],
          total: metric('Interest saved', r.interestSaved, 'currency', { tone: 'positive' }),
        },
      ],
      charts: [
        balanceChart('Balance: original vs. with extra payments', [
          { name: 'Original', rows: r.original.rows, principal: v.balance },
          { name: 'With extra', rows: r.accelerated.rows, principal: v.balance, dashed: true },
        ]),
        {
          kind: 'bar',
          title: 'Remaining interest',
          format: 'currencyWhole',
          categories: ['Original', 'With extra'],
          series: [{ name: 'Interest', values: [r.original.totalInterest, r.accelerated.totalInterest] }],
        },
      ],
      tables: scheduleTables(r.accelerated.rows, 12, 'extra', 'Payment schedule with extra payments'),
      insights,
      warnings: [],
    };
  },
  assumptions: [A.estimates, A.fixedRate, A.monthlyInterest, A.extraToPrincipal, 'Some loans restrict or charge for prepayment; check your note before prepaying.'],
  glossary: ['principal', 'amortization'],
});

/* -------------------------------------------------------------------------- */
/*                         7.4 Biweekly payments                              */
/* -------------------------------------------------------------------------- */

type BiweeklyValues = { balance: number; annualRate: number; remainingMonths: number; monthlyPayment: number; nextPaymentDate: string };

export const biweeklyCalculator = defineCalculator<BiweeklyValues>({
  id: 'biweekly',
  title: 'Biweekly Mortgage Payments',
  shortTitle: 'Biweekly',
  description: 'Compare monthly payments with biweekly half-payments and an equivalent extra-principal plan.',
  category: 'mortgage',
  icon: 'calendar',
  keywords: ['biweekly mortgage', 'every two weeks', 'half payment', 'bi-weekly', 'accelerated payments'],
  version: 1,
  sections: [
    {
      fields: [
        currency('balance', 'Current balance'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        duration('remainingMonths', 'Remaining term'),
        currency('monthlyPayment', 'Monthly P&I payment', { optional: true, help: 'Leave at $0 to calculate from balance, rate, and remaining term.' }),
        date('nextPaymentDate', 'Next payment date'),
      ],
    },
  ],
  defaults: () => ({ balance: 300000, annualRate: 6, remainingMonths: 360, monthlyPayment: 0, nextPaymentDate: nextMonthStart() }),
  compute: (v) => {
    const r = compareBiweekly(v);
    const bi = r.strategies.find((s) => s.id === 'biweekly')!;
    const held = r.strategies.find((s) => s.id === 'held')!;
    return {
      primary: metric('Interest saved with biweekly', bi.interestSaved, 'currency', { tone: 'positive', caption: `If each half-payment is applied when received; payoff ≈ ${dur(bi.monthsSaved)} sooner` }),
      metrics: r.strategies.map((s) => metric(s.label, s.totalInterest, 'currency', { hint: `Payoff ${fmtDate(s.payoffDate)}` })),
      sections: r.strategies.map((s) => ({
        title: s.label,
        note: s.description,
        rows: [
          metric('Payment', s.paymentAmount),
          metric('Paid per year', s.annualAmountPaid),
          metric('Payoff', s.payoffDate ?? '—', 'monthYear'),
          metric('Total interest', s.totalInterest),
          metric('Interest saved', s.interestSaved, 'currency', { tone: toneFor(s.interestSaved) }),
          metric('Time saved', s.monthsSaved, 'months'),
        ],
      })),
      charts: [
        {
          kind: 'bar',
          title: 'Total interest by strategy',
          format: 'currencyWhole',
          horizontal: true,
          categories: r.strategies.map((s) => s.label),
          series: [{ name: 'Total interest', values: r.strategies.map((s) => s.totalInterest) }],
        },
      ],
      tables: [],
      insights: [
        `Paying half of ${$(r.monthlyPayment)} every two weeks adds up to 26 half-payments — the same as 13 monthly payments a year.`,
        `If your servicer holds half-payments and posts them monthly, savings are about ${$(held.interestSaved)} instead of ${$(bi.interestSaved)}.`,
      ],
      warnings: ['Not every servicer applies biweekly payments immediately to principal, and some third-party biweekly programs charge fees. Confirm how your servicer handles them.'],
    };
  },
  assumptions: [A.estimates, A.fixedRate, 'True biweekly accrual uses annual rate ÷ 26 per two-week period, with each half-payment applied on receipt.', 'The "held" strategy posts 12 regular payments plus one extra full payment to principal each year.', A.extraToPrincipal],
});

/* -------------------------------------------------------------------------- */
/*                              7.5 Refinance                                 */
/* -------------------------------------------------------------------------- */

type RefiValues = {
  currentBalance: number;
  currentRate: number;
  currentRemainingMonths: number;
  currentPayment: number;
  newRate: number;
  newTermYears: number;
  closingCosts: number;
  pointsPercent: number;
  financedCosts: number;
  cashInAtClosing: number;
  yearsInHome: number;
  startDate: string;
};

export const refinanceCalculator = defineCalculator<RefiValues>({
  id: 'refinance',
  title: 'Mortgage Refinance Calculator',
  shortTitle: 'Refinance',
  description: 'Compare your current mortgage with a new loan over the time you expect to stay, including closing costs.',
  category: 'mortgage',
  icon: 'refresh',
  keywords: ['refinance', 'refi', 'break even', 'lower rate', 'rate and term', 'refinancing', 'refinanse'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Current loan',
      fields: [
        currency('currentBalance', 'Current balance'),
        percent('currentRate', 'Current interest rate', { max: 30 }),
        duration('currentRemainingMonths', 'Remaining term'),
        currency('currentPayment', 'Current P&I payment', { optional: true, help: 'Leave at $0 to calculate it.' }),
      ],
    },
    {
      title: 'New loan',
      fields: [
        percent('newRate', 'New interest rate', { max: 30 }),
        term('newTermYears', 'New loan term'),
        currency('closingCosts', 'Closing costs'),
        percent('pointsPercent', 'Discount points (% of loan)', { optional: true, max: 10 }),
        currency('financedCosts', 'Costs rolled into the new loan', { optional: true }),
        currency('cashInAtClosing', 'Cash paid at closing to reduce balance', { optional: true }),
      ],
    },
    { title: 'Your plans', fields: [number('yearsInHome', 'Years you expect to keep the loan', { min: 0.5, max: 40, suffix: 'years' }), date('startDate', 'First new payment date')] },
  ],
  defaults: () => ({
    currentBalance: 300000,
    currentRate: 7.5,
    currentRemainingMonths: 324,
    currentPayment: 0,
    newRate: 6.25,
    newTermYears: 30,
    closingCosts: 6000,
    pointsPercent: 0,
    financedCosts: 0,
    cashInAtClosing: 0,
    yearsInHome: 7,
    startDate: nextMonthStart(),
  }),
  compute: (v) => {
    const r = calculateRefinance(v);
    const insights: string[] = [];
    if (r.monthlyDifference > 0) insights.push(`Your principal & interest payment would drop by ${$(r.monthlyDifference)} per month.`);
    else insights.push(`Your principal & interest payment would rise by ${$(-r.monthlyDifference)} per month.`);
    if (r.simpleBreakEvenMonths !== null) insights.push(`Simple break-even: about ${dur(r.simpleBreakEvenMonths)} to recover ${$(r.totalRefinanceCosts)} in costs from monthly savings.`);
    insights.push(
      r.netBenefitAtHorizon >= 0
        ? `Counting payments, costs, and the remaining balance after ${v.yearsInHome} years, refinancing comes out about ${$(r.netBenefitAtHorizon)} ahead.`
        : `Counting payments, costs, and the remaining balance after ${v.yearsInHome} years, refinancing costs about ${$(-r.netBenefitAtHorizon)} more.`,
    );
    const warnings: string[] = [];
    if (r.termExtensionMonths > 0) {
      warnings.push(
        `The new loan extends your payoff by ${dur(r.termExtensionMonths)}. A lower monthly payment over a longer term can mean more total interest (${$(r.newTotalInterest)} vs. ${$(r.oldRemainingInterest)} remaining).`,
      );
    }
    if (r.horizonBreakEvenMonth === null) warnings.push('Under these assumptions, refinancing does not break even within the life of the loans.');
    return {
      primary: metric(`Net benefit after ${v.yearsInHome} years`, r.netBenefitAtHorizon, 'currency', {
        tone: toneFor(r.netBenefitAtHorizon),
        signed: true,
        caption: 'Positive = refinancing is ahead. Includes payments, upfront cash, and remaining balance.',
      }),
      metrics: [
        metric('New P&I payment', r.newPayment, 'currency', { tone: 'primary' }),
        metric('Current P&I payment', r.oldPayment),
        metric('Monthly difference', r.monthlyDifference, 'currency', { tone: toneFor(r.monthlyDifference), signed: true }),
        metric('Break-even (full comparison)', r.horizonBreakEvenMonth ?? '—', r.horizonBreakEvenMonth ? 'months' : 'text'),
      ],
      sections: [
        {
          title: 'Costs',
          rows: [metric('Closing costs', v.closingCosts), metric('Discount points', r.pointsCost), metric('Rolled into loan', v.financedCosts), metric('Paid in cash at closing', r.upfrontCash), metric('New loan amount', r.newLoanAmount)],
        },
        {
          title: `After ${v.yearsInHome} years`,
          rows: [
            metric('Keep current loan: paid + balance', r.keepCostAtHorizon),
            metric('Refinance: paid + upfront + balance', r.refiCostAtHorizon),
            metric('Remaining balance (current)', r.keepBalanceAtHorizon),
            metric('Remaining balance (new)', r.refiBalanceAtHorizon),
          ],
          total: metric('Net benefit', r.netBenefitAtHorizon, 'currency', { tone: toneFor(r.netBenefitAtHorizon), signed: true }),
        },
        {
          title: 'Full-term comparison',
          rows: [
            metric('Remaining interest (current loan)', r.oldRemainingInterest),
            metric('Total interest (new loan)', r.newTotalInterest),
            metric('Simple break-even', r.simpleBreakEvenMonths ?? '—', r.simpleBreakEvenMonths !== null ? 'months' : 'text'),
            metric('Change in payoff time', r.termExtensionMonths, 'months', { signed: true }),
          ],
        },
      ],
      charts: [
        {
          kind: 'line',
          title: 'Cumulative advantage of refinancing',
          format: 'currencyWhole',
          xTitle: 'Year',
          xLabels: r.yearlyAdvantage.map((y) => String(y.year)),
          series: [{ name: 'Refinance advantage', values: r.yearlyAdvantage.map((y) => y.advantage) }],
        },
        balanceChart('Remaining balance', [
          { name: 'Current loan', rows: r.oldSchedule.rows, principal: v.currentBalance },
          { name: 'New loan', rows: r.newSchedule.rows, principal: r.newLoanAmount, dashed: true },
        ]),
      ],
      tables: scheduleTables(r.newSchedule.rows, 12, 'refi', 'New loan schedule'),
      insights,
      warnings,
    };
  },
  formula: 'Advantage at month m = (current-loan payments to m + current balance at m) − (upfront cash + new-loan payments to m + new balance at m). Simple break-even = total costs ÷ monthly payment savings.',
  assumptions: [A.estimates, A.fixedRate, A.monthlyInterest, 'Points are calculated on the loan amount before financed costs.', 'The comparison ignores investment returns on money saved, taxes, and escrow changes.', A.userRates],
  glossary: ['refinancing', 'closing-costs', 'apr'],
});

/* -------------------------------------------------------------------------- */
/*                           7.6 Affordability                                */
/* -------------------------------------------------------------------------- */

type AffordValues = {
  annualIncome: number;
  monthlyDebts: number;
  downPaymentSavings: number;
  propertyTaxRate: number;
  insuranceAnnual: number;
  hoaMonthly: number;
  annualRate: number;
  termYears: number;
  pmiRate: number;
  frontEndRatio: number;
  backEndRatio: number;
};

export const affordabilityCalculator = defineCalculator<AffordValues>({
  id: 'affordability',
  title: 'Home Affordability Calculator',
  shortTitle: 'Affordability',
  description: 'Estimate a home price that fits your income and debts using debt-to-income assumptions you choose.',
  category: 'mortgage',
  icon: 'key',
  keywords: ['how much house can i afford', 'affordability', 'dti', 'home budget', 'afford', 'house price'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Income & savings',
      fields: [
        currency('annualIncome', 'Annual gross household income', { help: 'Before taxes. Monthly gross income is this ÷ 12.' }),
        currency('monthlyDebts', 'Monthly debt payments', { optional: true, help: 'Car, student, card minimums, and other loan payments. Exclude rent.' }),
        currency('downPaymentSavings', 'Down payment savings'),
      ],
    },
    {
      title: 'Loan & housing costs',
      fields: [
        percent('annualRate', 'Estimated interest rate', { max: 30 }),
        term('termYears'),
        percent('propertyTaxRate', 'Property tax rate (% of value per year)', { max: 10 }),
        currency('insuranceAnnual', 'Annual homeowners insurance', { optional: true }),
        currency('hoaMonthly', 'HOA dues (monthly)', { optional: true }),
        percent('pmiRate', 'PMI rate if under 20% down', { max: 5, optional: true }),
      ],
    },
    {
      title: 'Planning assumptions',
      description: 'These are your planning limits — not universal lender rules. Lenders set their own DTI limits by program.',
      fields: [
        percent('frontEndRatio', 'Max housing cost (% of gross income)', { min: 1, max: 60 }),
        percent('backEndRatio', 'Max total debt (% of gross income)', { min: 1, max: 70 }),
      ],
    },
  ],
  defaults: () => ({
    annualIncome: 120000,
    monthlyDebts: 500,
    downPaymentSavings: 60000,
    propertyTaxRate: 1.1,
    insuranceAnnual: 1800,
    hoaMonthly: 0,
    annualRate: 6.5,
    termYears: 30,
    pmiRate: 0.5,
    frontEndRatio: 28,
    backEndRatio: 36,
  }),
  validate: (v) => (v.backEndRatio < v.frontEndRatio ? [{ path: 'backEndRatio', message: 'Total-debt limit should be at least the housing-cost limit.' }] : []),
  compute: (v) => {
    const r = calculateAffordability(v);
    return {
      primary: metric('Estimated affordable home price', r.homePrice, 'currencyWhole', { caption: `With ${$(r.downPayment)} down and a ${$(r.housingCost)} monthly housing cost` }),
      metrics: [
        metric('Max monthly housing payment', r.maxHousingPayment, 'currency', { tone: 'primary' }),
        metric('Estimated loan amount', r.loanAmount, 'currencyWhole'),
        metric('Housing-cost ratio (front-end)', r.frontEndDti, 'percent', { digits: 1 }),
        metric('Total debt ratio (back-end)', r.backEndDti, 'percent', { digits: 1 }),
      ],
      sections: [
        {
          title: 'Estimated monthly housing cost',
          rows: [
            metric('Principal & interest', r.principalAndInterest),
            metric('Property taxes', r.monthlyTax),
            metric('Insurance', r.monthlyInsurance),
            metric('PMI', r.monthlyPmi),
            metric('HOA', r.monthlyHoa),
          ],
          total: metric('Total', r.housingCost),
        },
        { title: 'Income', rows: [metric('Gross monthly income', r.monthlyIncome), metric('Existing monthly debts', v.monthlyDebts)] },
      ],
      charts: [
        {
          kind: 'donut',
          title: 'Housing cost breakdown',
          format: 'currency',
          slices: [
            { label: 'Principal & interest', value: r.principalAndInterest },
            { label: 'Property taxes', value: r.monthlyTax },
            { label: 'Insurance', value: r.monthlyInsurance },
            { label: 'PMI', value: r.monthlyPmi },
            { label: 'HOA', value: r.monthlyHoa },
          ].filter((s) => s.value > 0),
        },
      ],
      tables: [],
      insights: [
        `The ${r.limitedBy === 'front-end' ? `${v.frontEndRatio}% housing-cost` : `${v.backEndRatio}% total-debt`} limit is the one that caps your budget.`,
        ...(r.limitedBy === 'back-end' && v.monthlyDebts >= 100
          ? [`Paying off $100 of monthly debt would raise this estimate by about ${$(calculateAffordability({ ...v, monthlyDebts: v.monthlyDebts - 100 }).homePrice - r.homePrice)}.`]
          : []),
      ],
      warnings: ['This is a planning estimate, not a pre-approval or a promise of loan approval. Lenders also consider credit, assets, reserves, and program rules.'],
    };
  },
  assumptions: [A.estimates, 'All down-payment savings are applied to the purchase; closing costs and cash reserves are not set aside.', 'PMI applies when the down payment is under 20%.', A.userRates],
  glossary: ['dti', 'ltv', 'pmi'],
});

/* -------------------------------------------------------------------------- */
/*                       7.7 Mortgage offer comparison                        */
/* -------------------------------------------------------------------------- */

type OfferItem = { name: string; loanAmount: number; annualRate: number; termYears: number; originationFees: number; pointsPercent: number; closingCosts: number; monthlyCosts: number };
type OffersValues = { offers: ListItem[]; ownershipYears: number; firstPaymentDate: string };

const offer = (i: number, rate: number, points = 0, termYears = 30): OfferItem => ({
  name: `Offer ${String.fromCharCode(65 + i)}`,
  loanAmount: 320000,
  annualRate: rate,
  termYears,
  originationFees: 1200,
  pointsPercent: points,
  closingCosts: 4500,
  monthlyCosts: 550,
});

export const mortgageComparisonCalculator = defineCalculator<OffersValues>({
  id: 'mortgage-comparison',
  title: 'Compare Mortgage Offers',
  shortTitle: 'Compare Offers',
  description: 'Line up quotes side by side: payments, upfront costs, 5-year cost, and cost over your ownership period.',
  category: 'mortgage',
  icon: 'scale',
  keywords: ['compare mortgages', 'loan estimate', 'mortgage quotes', 'lender comparison', 'offers'],
  version: 1,
  sections: [
    {
      fields: [
        list('offers', 'Offers', {
          itemLabel: 'Offer',
          minItems: 2,
          maxItems: 5,
          newItem: (i) => offer(i, 6.5) as unknown as ListItem,
          fields: [
            text('name', 'Offer name', { maxLength: 30 }),
            currency('loanAmount', 'Loan amount'),
            percent('annualRate', 'Interest rate', { max: 30 }),
            term('termYears'),
            currency('originationFees', 'Origination fees', { optional: true }),
            percent('pointsPercent', 'Discount points (%)', { optional: true, max: 10 }),
            currency('closingCosts', 'Other closing costs', { optional: true }),
            currency('monthlyCosts', 'Est. monthly taxes/insurance/PMI', { optional: true }),
          ],
        }),
      ],
    },
    { fields: [number('ownershipYears', 'Years you expect to keep the loan', { min: 1, max: 40, suffix: 'years' }), date('firstPaymentDate', 'First payment date')] },
  ],
  defaults: () => ({
    offers: [offer(0, 6.75), offer(1, 6.375, 1), offer(2, 5.875, 0, 15)] as unknown as ListItem[],
    ownershipYears: 7,
    firstPaymentDate: nextMonthStart(),
  }),
  compute: (v) => {
    const offers = v.offers as unknown as OfferItem[];
    const rows = compareMortgageOffers(offers, v.ownershipYears, v.firstPaymentDate);
    const minBy = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, b) => (f(b) < f(a) ? b : a));
    const lowPay = minBy((r) => r.monthlyTotal);
    const lowUp = minBy((r) => r.upfrontCosts);
    const lowH = minBy((r) => r.horizonCostOfBorrowing);
    return {
      primary: metric(`Lowest cost over ${v.ownershipYears} years`, lowH.name, 'text', { caption: `${$(lowH.horizonCostOfBorrowing)} in fees, interest, and monthly costs` }),
      metrics: [metric('Lowest monthly payment', lowPay.name, 'text', { hint: $(lowPay.monthlyTotal) }), metric('Lowest upfront cost', lowUp.name, 'text', { hint: $(lowUp.upfrontCosts) })],
      sections: rows.map((r) => ({
        title: r.name,
        rows: [
          metric('Principal & interest', r.principalAndInterest),
          metric('Monthly total', r.monthlyTotal),
          metric('Upfront costs (incl. points)', r.upfrontCosts),
          metric('5-year cost', r.fiveYearCost),
          metric('Balance after 5 years', r.balanceAfterFiveYears),
          metric(`Cost of borrowing over ${v.ownershipYears} yrs`, r.horizonCostOfBorrowing),
          metric(`Balance after ${v.ownershipYears} yrs`, r.horizonBalance),
          metric('Total interest (full term)', r.totalInterest),
        ],
      })),
      charts: [
        { kind: 'bar', title: 'Monthly payment', format: 'currencyWhole', categories: rows.map((r) => r.name), series: [{ name: 'Monthly total', values: rows.map((r) => r.monthlyTotal) }] },
        {
          kind: 'bar',
          title: `Cost over ${v.ownershipYears} years`,
          format: 'currencyWhole',
          stacked: true,
          categories: rows.map((r) => r.name),
          series: [
            { name: 'Upfront', values: rows.map((r) => r.upfrontCosts) },
            { name: 'Interest', values: rows.map((r) => r.horizonInterest) },
            { name: 'Monthly costs', values: rows.map((r) => r.horizonCostOfBorrowing - r.upfrontCosts - r.horizonInterest) },
          ],
        },
      ],
      tables: [
        {
          id: 'offers',
          title: 'Side-by-side',
          columns: [
            { key: 'name', label: 'Offer', format: 'text' },
            { key: 'principalAndInterest', label: 'P&I', format: 'currency' },
            { key: 'upfrontCosts', label: 'Upfront', format: 'currency' },
            { key: 'fiveYearCost', label: '5-yr cost', format: 'currency' },
            { key: 'balanceAfterFiveYears', label: '5-yr balance', format: 'currency' },
            { key: 'horizonCostOfBorrowing', label: 'Horizon cost', format: 'currency' },
            { key: 'totalInterest', label: 'Total interest', format: 'currency' },
          ],
          rows: rows.map((r) => ({ ...r })),
        },
      ],
      insights: [
        lowPay.name === lowH.name
          ? `${lowPay.name} has both the lowest monthly payment and the lowest cost over ${v.ownershipYears} years under these assumptions.`
          : `${lowPay.name} has the lowest monthly payment, but ${lowH.name} costs less over ${v.ownershipYears} years — a tradeoff between cash flow and total cost.`,
        'Offers with different loan amounts or terms build equity at different speeds; compare the remaining balances too.',
      ],
      warnings: [],
    };
  },
  assumptions: [A.estimates, A.fixedRate, 'Cost of borrowing = upfront fees and points + interest paid + entered monthly costs during the horizon. Principal repaid is excluded because it builds equity.', A.userRates],
  glossary: ['apr', 'closing-costs'],
  comparable: false,
});

/* -------------------------------------------------------------------------- */
/*                           7.8 Mortgage points                              */
/* -------------------------------------------------------------------------- */

type PointsValues = { loanAmount: number; rateWithoutPoints: number; rateWithPoints: number; points: number; otherFees: number; termYears: number; ownershipYears: number };

export const pointsCalculator = defineCalculator<PointsValues>({
  id: 'points',
  title: 'Mortgage Points Calculator',
  shortTitle: 'Points',
  description: 'Decide whether paying discount points for a lower rate pays off over the time you keep the loan.',
  category: 'mortgage',
  icon: 'percent',
  keywords: ['discount points', 'buy down rate', 'mortgage points', 'buydown', 'points break even'],
  version: 1,
  sections: [
    {
      fields: [
        currency('loanAmount', 'Loan amount'),
        percent('rateWithoutPoints', 'Quoted rate without points', { max: 30 }),
        percent('rateWithPoints', 'Quoted rate with points', { max: 30 }),
        number('points', 'Points charged', { max: 10, help: 'One point = 1% of the loan amount. Use the actual quote — there is no universal rate reduction per point.' }),
        currency('otherFees', 'Other fees for the points option', { optional: true }),
        term('termYears'),
        number('ownershipYears', 'Years you expect to keep the loan', { min: 0.5, max: 40, suffix: 'years' }),
      ],
    },
  ],
  defaults: () => ({ loanAmount: 320000, rateWithoutPoints: 6.5, rateWithPoints: 6.25, points: 1, otherFees: 0, termYears: 30, ownershipYears: 7 }),
  validate: (v): FieldIssue[] => (v.rateWithPoints > v.rateWithoutPoints ? [{ path: 'rateWithPoints', message: 'The rate with points is usually lower than the rate without points.' }] : []),
  compute: (v) => {
    const r = calculatePoints(v);
    return {
      primary: metric('Break-even', r.breakEvenMonths ?? '—', r.breakEvenMonths !== null ? 'months' : 'text', { caption: `Months of payment savings needed to recover ${$(r.upfrontCost)}` }),
      metrics: [
        metric('Upfront cost', r.upfrontCost),
        metric('Monthly savings', r.monthlySavings, 'currency', { tone: toneFor(r.monthlySavings) }),
        metric(`Net savings after ${v.ownershipYears} years`, r.horizonNetSavings, 'currency', { tone: toneFor(r.horizonNetSavings), signed: true }),
        metric('Interest saved (full term)', r.interestWithout - r.interestWith),
      ],
      sections: [
        { title: 'Without points', rows: [metric('Monthly P&I', r.paymentWithout), metric(`Paid + balance after ${v.ownershipYears} yrs`, r.horizonCostWithout), metric('Total interest', r.interestWithout)] },
        { title: 'With points', rows: [metric('Monthly P&I', r.paymentWith), metric('Points cost', r.pointsCost), metric(`Upfront + paid + balance after ${v.ownershipYears} yrs`, r.horizonCostWith), metric('Total interest', r.interestWith)] },
      ],
      charts: [
        { kind: 'bar', title: `Total cost after ${v.ownershipYears} years`, format: 'currencyWhole', categories: ['No points', 'With points'], series: [{ name: 'Cost', values: [r.horizonCostWithout, r.horizonCostWith] }] },
      ],
      tables: [],
      insights: [
        r.breakEvenMonths !== null
          ? r.breakEvenMonths <= r.horizonMonths
            ? `You would recover the cost of points in about ${dur(r.breakEvenMonths)}, before your ${v.ownershipYears}-year horizon.`
            : `Breaking even takes about ${dur(r.breakEvenMonths)} — longer than you expect to keep the loan.`
          : 'The points option does not lower your payment, so it never breaks even.',
      ],
      warnings: [],
    };
  },
  assumptions: [A.estimates, A.fixedRate, 'Simple break-even ignores the time value of money and faster principal paydown at the lower rate; the horizon comparison includes both payments and remaining balance.', A.userRates],
  glossary: ['apr', 'closing-costs'],
});

/* -------------------------------------------------------------------------- */
/*                                7.9 ARM                                     */
/* -------------------------------------------------------------------------- */

type ArmValues = {
  loanAmount: number;
  termYears: number;
  initialRate: number;
  fixedYears: number;
  adjustmentMonths: string;
  indexRate: number;
  margin: number;
  initialCap: number;
  periodicCap: number;
  lifetimeCap: number;
  rateFloor: number;
  roundToEighth: boolean;
  scenarioStep: number;
  firstPaymentDate: string;
};

export const armCalculator = defineCalculator<ArmValues>({
  id: 'arm',
  title: 'Adjustable-Rate Mortgage (ARM)',
  shortTitle: 'ARM',
  description: 'Model payment changes on an ARM using caps, margin, and hypothetical index scenarios you choose.',
  category: 'mortgage',
  icon: 'arrowDownUp',
  keywords: ['arm', 'adjustable rate', 'variable rate mortgage', '5/1 arm', '7/6 arm', 'rate caps', 'sofr'],
  version: 1,
  sections: [
    {
      title: 'Loan',
      fields: [
        currency('loanAmount', 'Loan amount'),
        term('termYears'),
        percent('initialRate', 'Initial interest rate', { max: 30 }),
        integer('fixedYears', 'Initial fixed period', { min: 1, max: 15, suffix: 'years' }),
        select('adjustmentMonths', 'Adjusts every', [['6', '6 months'], ['12', '12 months']], { display: 'segmented' }),
        date('firstPaymentDate', 'First payment date'),
      ],
    },
    {
      title: 'Rate structure',
      description: 'Use the values from your Loan Estimate or note.',
      fields: [
        percent('margin', 'Margin', { max: 10 }),
        percent('initialCap', 'Initial adjustment cap', { max: 10 }),
        percent('periodicCap', 'Subsequent adjustment cap', { max: 10 }),
        percent('lifetimeCap', 'Lifetime cap (max increase over initial rate)', { max: 15 }),
        percent('rateFloor', 'Rate floor', { max: 15, optional: true }),
        toggle('roundToEighth', 'Round fully indexed rate to nearest 0.125%'),
      ],
    },
    {
      title: 'Hypothetical index scenarios',
      description: 'Future index values are hypothetical assumptions you enter — not forecasts.',
      fields: [percent('indexRate', 'Index value at first adjustment', { max: 20 }), percent('scenarioStep', 'Rise/fall per adjustment (rising & falling scenarios)', { max: 5 })],
    },
  ],
  defaults: () => ({
    loanAmount: 320000,
    termYears: 30,
    initialRate: 5.75,
    fixedYears: 5,
    adjustmentMonths: '6',
    indexRate: 4,
    margin: 2.75,
    initialCap: 2,
    periodicCap: 1,
    lifetimeCap: 5,
    rateFloor: 2.75,
    roundToEighth: true,
    scenarioStep: 0.5,
    firstPaymentDate: nextMonthStart(),
  }),
  compute: (v) => {
    const r = calculateArm({ ...v, fixedMonths: v.fixedYears * 12, adjustmentMonths: Number(v.adjustmentMonths) });
    const worst = r.scenarios.find((s) => s.id === 'worst')!;
    const base = r.scenarios.find((s) => s.id === 'base')!;
    const firstAdj = base.adjustments[0];
    const years = Math.ceil(v.termYears);
    return {
      primary: metric('Initial monthly payment', base.initialPayment, 'currency', { caption: `Fixed for ${v.fixedYears} years at ${pct(v.initialRate, 3)}` }),
      metrics: [
        metric('Payment after first adjustment (base)', firstAdj?.payment ?? base.initialPayment, 'currency', { tone: 'warning' }),
        metric('Worst-case max payment', worst.maxPayment, 'currency', { tone: 'negative' }),
        metric('Worst-case max rate', worst.maxRate, 'percent', { digits: 3 }),
        metric(`Balance at first adjustment`, base.balanceAtFirstAdjustment),
      ],
      sections: r.scenarios.map((s) => ({
        title: `${s.label} scenario`,
        note: s.description,
        rows: [
          metric('Initial payment', s.initialPayment),
          metric('Highest payment', s.maxPayment),
          metric('Highest rate', s.maxRate, 'percent', { digits: 3 }),
          metric('Change at first adjustment', s.paymentIncreaseAtFirstAdjustment, 'currency', { signed: true, tone: toneFor(s.paymentIncreaseAtFirstAdjustment, false) }),
          metric('Total interest', s.totalInterest),
        ],
      })),
      charts: [
        {
          kind: 'line',
          title: 'Monthly payment by scenario',
          format: 'currencyWhole',
          xTitle: 'Year',
          xLabels: Array.from({ length: years }, (_, i) => String(i + 1)),
          series: r.scenarios.map((s) => ({ name: s.label, dashed: s.id === 'worst', values: Array.from({ length: years }, (_, i) => s.schedule.rows[Math.min(i * 12, s.schedule.rows.length - 1)]?.payment ?? 0) })),
        },
      ],
      tables: [
        {
          id: 'arm-adjustments',
          title: 'Rate adjustments (base scenario)',
          previewRows: 8,
          columns: [
            { key: 'date', label: 'Date', format: 'monthYear' },
            { key: 'index', label: 'Index', format: 'percent' },
            { key: 'fullyIndexedRate', label: 'Index + margin', format: 'percent' },
            { key: 'rate', label: 'New rate', format: 'percent' },
            { key: 'payment', label: 'Payment', format: 'currency' },
            { key: 'capApplied', label: 'Cap applied', format: 'text' },
          ],
          rows: base.adjustments.map((a) => ({ ...a })),
        },
        ...scheduleTables(base.schedule.rows, 12, 'arm', 'Payment schedule (base scenario)'),
      ],
      insights: [
        `Under the caps you entered, the payment could rise from ${$(base.initialPayment)} to as much as ${$(worst.maxPayment)} — ${pct(((worst.maxPayment - base.initialPayment) / base.initialPayment) * 100, 0)} higher.`,
        `A comparable fixed-rate loan at the initial rate would be ${$(r.fixedComparisonPayment)}; fixed-rate loans are usually priced higher than an ARM's start rate.`,
      ],
      warnings: ['Payment-reset risk: when the fixed period ends, your rate and payment can increase. Budget for the worst-case payment, not just the starting payment.'],
    };
  },
  formula: 'At each adjustment: fully indexed rate = index + margin (optionally rounded to 0.125%), limited to ± the initial/subsequent cap from the prior rate, then to [floor, initial rate + lifetime cap]. The payment is recalculated to fully amortize the remaining balance over the remaining term.',
  assumptions: [A.estimates, 'Index paths are hypothetical scenarios, not predictions.', 'Payments recast at each adjustment to amortize the remaining balance over the remaining term.', 'Negative amortization and payment caps (rare in modern ARMs) are not modeled.'],
  glossary: ['apr', 'amortization'],
});

/* -------------------------------------------------------------------------- */
/*                          7.10 Interest-only                                */
/* -------------------------------------------------------------------------- */

type IoValues = { principal: number; annualRate: number; interestOnlyYears: number; structure: string; amortizationYears: number; firstPaymentDate: string };

export const interestOnlyCalculator = defineCalculator<IoValues>({
  id: 'interest-only',
  title: 'Interest-Only Mortgage',
  shortTitle: 'Interest-Only',
  description: 'See the interest-only payment, what happens when it resets, and any balloon payment.',
  category: 'mortgage',
  icon: 'timer',
  keywords: ['interest only', 'io loan', 'balloon payment', 'payment reset'],
  version: 1,
  sections: [
    {
      fields: [
        currency('principal', 'Loan amount'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        integer('interestOnlyYears', 'Interest-only period', { min: 1, max: 15, suffix: 'years' }),
        select('structure', 'After the interest-only period', [['amortize', 'Amortize'], ['balloon', 'Balloon payment']], { display: 'segmented' }),
        integer('amortizationYears', 'Remaining amortization period', { min: 1, max: 40, suffix: 'years', visibleIf: (v) => v.structure === 'amortize' }),
        date('firstPaymentDate', 'First payment date'),
      ],
    },
  ],
  defaults: () => ({ principal: 400000, annualRate: 6.5, interestOnlyYears: 10, structure: 'amortize', amortizationYears: 20, firstPaymentDate: nextMonthStart() }),
  compute: (v) => {
    const r = calculateInterestOnly({ ...v, structure: v.structure as 'amortize' | 'balloon' });
    const amortize = v.structure === 'amortize';
    return {
      primary: metric('Interest-only payment', r.interestOnlyPayment, 'currency', { caption: `For the first ${v.interestOnlyYears} years — no principal is repaid` }),
      metrics: amortize
        ? [
            metric('Payment after reset', r.paymentAfterInterestOnly, 'currency', { tone: 'negative' }),
            metric('Increase at reset', r.paymentIncrease, 'currency', { hint: pct(r.paymentIncreasePercent, 0) }),
            metric('Total interest', r.totalInterest),
            metric('Balance when IO ends', r.balanceAtInterestOnlyEnd),
          ]
        : [metric('Balloon payment due', r.balloonAmount, 'currency', { tone: 'negative', hint: fmtDate(r.balloonDate) }), metric('Total interest', r.totalInterest), metric('Balance when IO ends', r.balanceAtInterestOnlyEnd)],
      sections: [
        {
          title: 'Compared with a fully amortizing loan',
          rows: [metric('Amortizing payment (same total term)', r.comparisonAmortizingPayment), metric('Amortizing total interest', r.comparisonAmortizingInterest), metric('Interest-only total interest', r.totalInterest)],
        },
      ],
      charts: [balanceChart('Loan balance', [{ name: 'Balance', rows: r.schedule.rows, principal: v.principal }])],
      tables: scheduleTables(r.schedule.rows, 12, 'io'),
      insights: amortize
        ? [`When the interest-only period ends, the payment jumps by ${$(r.paymentIncrease)} (${pct(r.paymentIncreasePercent, 0)}) because the full balance must be repaid over ${v.amortizationYears} years.`]
        : [`A balloon payment of ${$(r.balloonAmount)} is due on ${fmtDate(r.balloonDate)}. You would need to pay it, refinance, or sell.`],
      warnings: ['Payment-reset risk: interest-only loans build no equity from payments during the interest-only period, and the later payment can be much higher.'],
    };
  },
  assumptions: [A.estimates, A.fixedRate, A.monthlyInterest, 'Refinancing to cover a balloon payment may not be available on acceptable terms.'],
});

/* -------------------------------------------------------------------------- */
/*                       7.11 PMI & mortgage insurance                        */
/* -------------------------------------------------------------------------- */

type MiValues = {
  loanType: string;
  purchasePrice: number;
  downPayment: AmountOrPercent;
  annualRate: number;
  termYears: number;
  firstPaymentDate: string;
  premiumMode: string;
  annualPremiumRate: number;
  monthlyPremium: number;
  currentBalance: number;
  currentValue: number;
  fhaUpfrontPercent: number;
  vaFundingFeePercent: number;
  financeUpfrontFee: boolean;
};

export const pmiCalculator = defineCalculator<MiValues>({
  id: 'pmi',
  title: 'PMI & Mortgage Insurance',
  shortTitle: 'PMI',
  description: 'Estimate mortgage insurance and when it may end — with separate rules for conventional, FHA, and VA loans.',
  category: 'mortgage',
  icon: 'shield',
  keywords: ['pmi', 'mortgage insurance', 'fha mip', 'va funding fee', 'remove pmi', 'cancel pmi', 'private mortgage insurance'],
  version: 1,
  sections: [
    {
      fields: [
        select('loanType', 'Loan type', [['conventional', 'Conventional'], ['fha', 'FHA'], ['va', 'VA']], { display: 'segmented' }),
        currency('purchasePrice', 'Purchase price / original value'),
        amountOrPercent('downPayment', 'Down payment', 'purchasePrice', 'price'),
        percent('annualRate', 'Interest rate', { max: 30 }),
        term('termYears'),
        date('firstPaymentDate', 'First payment date'),
      ],
    },
    {
      title: 'Premium',
      fields: [
        select('premiumMode', 'Premium entry', [['rate', 'Annual rate'], ['amount', 'Monthly amount']], { display: 'segmented', visibleIf: (v) => v.loanType === 'conventional' }),
        percent('annualPremiumRate', 'Annual premium rate (% of loan)', { max: 5, visibleIf: (v) => (v.loanType === 'conventional' && v.premiumMode === 'rate') || v.loanType === 'fha', help: 'Enter the rate from your quote. FHA annual MIP rates depend on loan amount, term, and LTV.' }),
        currency('monthlyPremium', 'Monthly premium', { visibleIf: (v) => v.loanType === 'conventional' && v.premiumMode === 'amount' }),
        percent('fhaUpfrontPercent', 'FHA upfront MIP (%)', { max: 5, visibleIf: (v) => v.loanType === 'fha', help: 'Confirm the current upfront MIP with your lender.' }),
        percent('vaFundingFeePercent', 'VA funding fee (%)', { max: 5, visibleIf: (v) => v.loanType === 'va', help: 'Depends on service, first or subsequent use, and down payment. Exempt borrowers pay 0%.' }),
        toggle('financeUpfrontFee', 'Finance the upfront fee into the loan', { visibleIf: (v) => v.loanType !== 'conventional' }),
      ],
    },
    {
      title: 'Today (optional)',
      collapsed: true,
      fields: [
        currency('currentBalance', 'Current balance', { optional: true, help: 'Leave at $0 to use the scheduled balance.' }),
        currency('currentValue', 'Current estimated value', { optional: true, help: 'Leave at $0 to use the purchase price.' }),
      ],
    },
  ],
  defaults: () => ({
    loanType: 'conventional',
    purchasePrice: 400000,
    downPayment: { mode: 'percent', value: 5 },
    annualRate: 6.5,
    termYears: 30,
    firstPaymentDate: nextMonthStart(),
    premiumMode: 'rate',
    annualPremiumRate: 0.55,
    monthlyPremium: 0,
    currentBalance: 0,
    currentValue: 0,
    fhaUpfrontPercent: 1.75,
    vaFundingFeePercent: 2.15,
    financeUpfrontFee: true,
  }),
  compute: (v) => {
    const loanType = v.loanType as LoanProduct;
    const r = calculateMortgageInsurance({ ...v, loanType, downPayment: resolveAmount(v.downPayment, v.purchasePrice), asOfDate: today(), premiumMode: v.premiumMode as 'rate' | 'amount' });
    const insights: string[] = [];
    const warnings: string[] = [];
    if (loanType === 'conventional') {
      if (r.notApplicable) insights.push('With at least 20% down (LTV ≤ 80%), conventional loans typically do not require PMI.');
      else if (r.milestones) {
        insights.push(`You may request PMI cancellation around ${fmtDate(r.milestones.requestDate)} when the scheduled balance reaches 80% of the original value.`);
        insights.push(`PMI should end automatically around ${fmtDate(r.milestones.autoDate)} (78%) if you are current on payments.`);
        if (r.currentLtv <= 80 && r.currentValue !== v.purchasePrice) {
          insights.push(`Your current estimated LTV is ${pct(r.currentLtv, 1)}. Some servicers allow removal based on a new appraisal after a seasoning period — ask your servicer about their requirements.`);
        }
      }
    } else if (loanType === 'fha') {
      insights.push(
        r.fhaDurationRule === '11-years'
          ? 'With an original LTV of 90% or less, FHA annual MIP is generally charged for 11 years.'
          : 'With an original LTV above 90%, FHA annual MIP is generally charged for the life of the loan. Refinancing into a conventional loan is a common way to end it.',
      );
      warnings.push('FHA rules apply to case numbers assigned on or after June 3, 2013. Conventional PMI cancellation rules do not apply to FHA loans.');
    } else {
      insights.push('VA loans do not charge monthly mortgage insurance. The funding fee is a one-time charge that may be financed or waived for eligible borrowers.');
    }
    return {
      primary:
        loanType === 'va'
          ? metric('VA funding fee', r.upfrontFee, 'currency', { caption: v.financeUpfrontFee ? 'Financed into the loan' : 'Paid at closing' })
          : metric('Monthly mortgage insurance', r.initialMonthlyPremium, 'currency', { caption: r.notApplicable ? 'Not required at this LTV' : loanType === 'fha' ? 'Annual MIP, first year' : 'Conventional PMI' }),
      metrics: [
        metric('Original LTV', r.originalLtv, 'percent', { digits: 1 }),
        metric('Current estimated LTV', r.currentLtv, 'percent', { digits: 1 }),
        metric('Estimated total premiums', r.totalPremiums),
        metric('Months charged', r.lifeOfLoan ? 'Life of loan' : r.monthsCharged ?? 0, r.lifeOfLoan ? 'text' : 'integer'),
        ...(loanType !== 'conventional' ? [metric(loanType === 'fha' ? 'Upfront MIP' : 'Funding fee', r.upfrontFee)] : []),
        metric('Loan amount', r.loanAmount),
      ],
      sections: r.milestones
        ? [
            {
              title: 'Conventional PMI milestones',
              rows: [
                metric('Borrower may request (80%)', r.milestones.requestDate ?? '—', 'monthYear'),
                metric('Automatic termination (78%)', r.milestones.autoDate ?? '—', 'monthYear'),
                metric('Final termination (midpoint)', r.milestones.midpointDate ?? '—', 'monthYear'),
              ],
              note: 'Requires a good payment history, no subordinate liens, and possibly proof the value has not declined. Your servicer makes the final determination.',
            },
          ]
        : [],
      charts:
        r.premiumByYear.length > 1
          ? [{ kind: 'bar', title: 'Monthly MIP by loan year', format: 'currency', categories: r.premiumByYear.map((p) => String(p.year)), series: [{ name: 'Monthly MIP', values: r.premiumByYear.map((p) => p.monthly) }] }]
          : [],
      tables: [],
      insights,
      warnings,
    };
  },
  assumptions: [A.estimates, 'Conventional milestones follow the Homeowners Protection Act and use the original amortization schedule.', 'FHA annual MIP is recalculated each loan year on the average scheduled balance.', 'Premium rates are user-entered; DimeScope does not publish current premium tables.'],
  glossary: ['pmi', 'ltv'],
});

/* -------------------------------------------------------------------------- */
/*                            7.12 Rent vs. buy                               */
/* -------------------------------------------------------------------------- */

type RvbValues = {
  monthlyRent: number;
  rentIncrease: number;
  rentersInsuranceMonthly: number;
  homePrice: number;
  downPayment: AmountOrPercent;
  annualRate: number;
  termYears: number;
  propertyTaxRate: number;
  insuranceAnnual: number;
  hoaMonthly: number;
  maintenanceRate: number;
  pmiRate: number;
  appreciation: number;
  costInflation: number;
  investmentReturn: number;
  buyingClosingCostPercent: number;
  sellingCostPercent: number;
  years: number;
};

export const rentVsBuyCalculator = defineCalculator<RvbValues>({
  id: 'rent-vs-buy',
  title: 'Rent vs. Buy',
  shortTitle: 'Rent vs. Buy',
  description: 'Compare the full cost of owning — including opportunity cost and selling costs — with renting.',
  category: 'mortgage',
  icon: 'arrowLeftRight',
  keywords: ['rent or buy', 'renting vs buying', 'should i buy a house', 'rent versus buy'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Renting',
      fields: [currency('monthlyRent', 'Monthly rent'), percent('rentIncrease', 'Annual rent increase', { max: 20 }), currency('rentersInsuranceMonthly', "Renter's insurance (monthly)", { optional: true })],
    },
    {
      title: 'Buying',
      fields: [
        currency('homePrice', 'Home price'),
        amountOrPercent('downPayment', 'Down payment', 'homePrice', 'home price'),
        percent('annualRate', 'Mortgage rate', { max: 30 }),
        term('termYears'),
        percent('propertyTaxRate', 'Property tax rate (% of value)', { max: 10 }),
        currency('insuranceAnnual', 'Annual homeowners insurance', { optional: true }),
        currency('hoaMonthly', 'HOA dues (monthly)', { optional: true }),
        percent('maintenanceRate', 'Maintenance (% of value per year)', { max: 10 }),
        percent('pmiRate', 'PMI rate if under 20% down', { max: 5, optional: true }),
        percent('buyingClosingCostPercent', 'Buying closing costs (% of price)', { max: 15 }),
        percent('sellingCostPercent', 'Selling costs (% of sale price)', { max: 15 }),
      ],
    },
    {
      title: 'Assumptions',
      description: 'Hypothetical rates — results are sensitive to these.',
      fields: [
        percent('appreciation', 'Home appreciation per year', { min: -20, max: 20 }),
        percent('investmentReturn', 'Investment return per year', { min: -20, max: 25 }),
        percent('costInflation', 'Cost inflation (insurance, HOA)', { max: 20 }),
        number('years', 'Years you expect to stay', { min: 1, max: 40, suffix: 'years' }),
      ],
    },
  ],
  defaults: () => ({
    monthlyRent: 2400,
    rentIncrease: 3,
    rentersInsuranceMonthly: 15,
    homePrice: 400000,
    downPayment: { mode: 'percent', value: 20 },
    annualRate: 6.5,
    termYears: 30,
    propertyTaxRate: 1.1,
    insuranceAnnual: 1800,
    hoaMonthly: 0,
    maintenanceRate: 1,
    pmiRate: 0.5,
    appreciation: 3,
    costInflation: 2.5,
    investmentReturn: 6,
    buyingClosingCostPercent: 3,
    sellingCostPercent: 6,
    years: 7,
  }),
  compute: (v) => {
    const r = calculateRentVsBuy({ ...v, downPayment: resolveAmount(v.downPayment, v.homePrice), startDate: nextMonthStart() });
    const buyAhead = r.netPosition >= 0;
    return {
      primary: metric(buyAhead ? `Buying ahead after ${v.years} years` : `Renting ahead after ${v.years} years`, Math.abs(r.netPosition), 'currency', {
        tone: 'primary',
        caption: 'Difference in estimated net worth, including home equity after selling costs and invested savings',
      }),
      metrics: [
        metric('Break-even year', r.breakEvenYear ?? 'Not within horizon', r.breakEvenYear ? 'integer' : 'text'),
        metric('Owner cost, first month', r.firstMonthOwnerCost),
        metric('Rent, first month', r.firstMonthRent),
        metric('Buyer net worth', r.buyerNetWorth),
        metric('Renter net worth', r.renterNetWorth),
      ],
      sections: [
        { title: 'Renting', rows: [metric('Total rent & renter’s insurance', r.totalRentPaid), metric('Invested portfolio at end', r.renterNetWorth)] },
        {
          title: 'Buying',
          rows: [
            metric('Upfront (down payment + closing)', r.upfrontCost),
            metric('Total owner cash outflow', r.ownerCashOutflow),
            metric('Home value at end', r.homeValueAtEnd),
            metric('Remaining mortgage', r.remainingBalance),
            metric('Equity before selling costs', r.equity),
            metric('Net sale proceeds after costs & payoff', r.saleProceedsAfterCosts),
            metric('Opportunity cost of upfront cash', r.opportunityCostOfDownPayment),
          ],
        },
        { title: 'Sensitivity (net position, + = buying ahead)', rows: r.sensitivity.map((s) => metric(s.label, s.netPosition, 'currency', { signed: true, tone: toneFor(s.netPosition) })) },
      ],
      charts: [
        {
          kind: 'line',
          title: 'Estimated net worth',
          format: 'currencyWhole',
          xTitle: 'Year',
          xLabels: r.years.map((y) => String(y.year)),
          series: [
            { name: 'Buy', values: r.years.map((y) => y.buyerNetWorth) },
            { name: 'Rent & invest', values: r.years.map((y) => y.renterNetWorth), dashed: true },
          ],
        },
      ],
      tables: [
        {
          id: 'rvb-years',
          title: 'Year by year',
          columns: [
            { key: 'year', label: 'Year', format: 'integer' },
            { key: 'rentPaidCumulative', label: 'Rent paid', format: 'currencyWhole' },
            { key: 'ownerOutflowCumulative', label: 'Owner outflow', format: 'currencyWhole' },
            { key: 'homeValue', label: 'Home value', format: 'currencyWhole' },
            { key: 'mortgageBalance', label: 'Mortgage', format: 'currencyWhole' },
            { key: 'buyerNetWorth', label: 'Buyer NW', format: 'currencyWhole' },
            { key: 'renterNetWorth', label: 'Renter NW', format: 'currencyWhole' },
          ],
          rows: r.years.map((y) => ({ ...y })),
        },
      ],
      insights: [
        r.breakEvenYear ? `Buying overtakes renting in year ${r.breakEvenYear} under these assumptions.` : `Buying does not overtake renting within ${v.years} years under these assumptions.`,
        `The renter is assumed to invest the ${$(r.upfrontCost)} down payment and closing costs, plus any monthly savings, at ${pct(v.investmentReturn, 1)} per year.`,
      ],
      warnings: [],
    };
  },
  formula: 'Each month, whoever spends less (owner vs. renter) invests the difference at the assumed return. Buyer net worth = home value × (1 − selling cost %) − mortgage balance + buyer’s invested savings. Renter net worth = renter’s invested portfolio.',
  assumptions: [A.estimates, 'Owner costs include P&I, PMI (until 78% LTV), property tax, insurance, HOA, and maintenance.', A.noTaxes + ' Capital-gains exclusions and investment taxes are also ignored.', 'Appreciation, rent growth, and returns are hypothetical and held constant.'],
  glossary: ['equity', 'closing-costs', 'inflation'],
});

/* -------------------------------------------------------------------------- */
/*                          7.13 Home equity & LTV                            */
/* -------------------------------------------------------------------------- */

type EquityValues = { propertyValue: number; firstMortgage: number; otherLiens: number; helocBalance: number; maxCltv: number };

export const homeEquityCalculator = defineCalculator<EquityValues>({
  id: 'home-equity',
  title: 'Home Equity & LTV',
  shortTitle: 'Home Equity',
  description: 'Calculate your equity, loan-to-value, and combined LTV, plus illustrative borrowing room.',
  category: 'mortgage',
  icon: 'building',
  keywords: ['home equity', 'ltv', 'cltv', 'loan to value', 'equity', 'borrow against home'],
  version: 1,
  sections: [
    {
      fields: [
        currency('propertyValue', 'Estimated current property value'),
        currency('firstMortgage', 'First mortgage balance', { optional: true }),
        currency('otherLiens', 'Other secured loans', { optional: true }),
        currency('helocBalance', 'HELOC balance', { optional: true }),
        percent('maxCltv', 'Combined LTV limit to test', { min: 1, max: 100, help: 'Lenders set their own limits. This is an illustration, not a credit offer.' }),
      ],
    },
  ],
  defaults: () => ({ propertyValue: 500000, firstMortgage: 300000, otherLiens: 0, helocBalance: 25000, maxCltv: 85 }),
  compute: (v) => {
    const r = calculateEquity(v);
    return {
      primary: metric('Home equity', r.equity, 'currency', { tone: toneFor(r.equity), caption: `${pct(r.equityPercent, 1)} of the home's estimated value` }),
      metrics: [metric('Loan-to-value (first mortgage)', r.ltv, 'percent', { digits: 1 }), metric('Combined LTV', r.cltv, 'percent', { digits: 1 }), metric(`Illustrative room at ${pct(v.maxCltv, 0)} CLTV`, r.borrowingCapacity)],
      sections: [{ title: 'Secured debt', rows: [metric('First mortgage', v.firstMortgage), metric('Other secured loans', v.otherLiens), metric('HELOC', v.helocBalance)], total: metric('Total secured debt', r.totalDebt) }],
      charts: [{ kind: 'donut', title: 'Home value', format: 'currencyWhole', slices: [{ label: 'Equity', value: Math.max(0, r.equity) }, { label: 'Debt', value: r.totalDebt }] }],
      tables: [],
      insights: [r.borrowingCapacity > 0 ? `At a ${pct(v.maxCltv, 0)} combined-LTV limit, total secured debt could reach ${$(r.maxTotalDebt)} — about ${$(r.borrowingCapacity)} more than today.` : `Your secured debt already meets or exceeds a ${pct(v.maxCltv, 0)} combined-LTV limit.`],
      warnings: r.equity < 0 ? ['Your secured debt exceeds the estimated value (negative equity).'] : ['Borrowing capacity is illustrative only and is not a credit offer. Lenders also review credit, income, and an appraisal.'],
    };
  },
  assumptions: [A.estimates, 'Property value is your estimate; an appraisal may differ.'],
  glossary: ['equity', 'ltv', 'heloc'],
});

/* -------------------------------------------------------------------------- */
/*                               7.14 HELOC                                   */
/* -------------------------------------------------------------------------- */

type HelocValues = {
  creditLimit: number;
  currentBalance: number;
  annualRate: number;
  drawYears: number;
  repayYears: number;
  drawPaymentType: string;
  monthlyDraw: number;
  monthlyExtraRepayment: number;
  annualRateChange: number;
  maxRate: number;
};

export const helocCalculator = defineCalculator<HelocValues>({
  id: 'heloc',
  title: 'HELOC Calculator',
  shortTitle: 'HELOC',
  description: 'Estimate draw-period and repayment-period payments on a home equity line of credit.',
  category: 'mortgage',
  icon: 'handCoins',
  keywords: ['heloc', 'home equity line of credit', 'draw period', 'credit line', 'home equity loan'],
  version: 1,
  sections: [
    {
      fields: [
        currency('creditLimit', 'Credit line'),
        currency('currentBalance', 'Drawn balance'),
        percent('annualRate', 'Current variable rate', { max: 30 }),
        integer('drawYears', 'Remaining draw period', { min: 0, max: 30, suffix: 'years' }),
        integer('repayYears', 'Repayment period', { min: 1, max: 30, suffix: 'years' }),
        select('drawPaymentType', 'Draw-period payments', [['interestOnly', 'Interest-only'], ['amortizing', 'Amortizing']], { display: 'segmented' }),
      ],
    },
    {
      title: 'Plans & rate scenario',
      fields: [
        currency('monthlyDraw', 'Planned new draws per month', { optional: true }),
        currency('monthlyExtraRepayment', 'Extra repayment per month (draw period)', { optional: true }),
        percent('annualRateChange', 'Rate change per year (hypothetical)', { min: -5, max: 5, optional: true }),
        percent('maxRate', 'Lifetime rate cap (0 = none)', { max: 30, optional: true }),
      ],
    },
  ],
  defaults: () => ({ creditLimit: 100000, currentBalance: 50000, annualRate: 8.5, drawYears: 10, repayYears: 20, drawPaymentType: 'interestOnly', monthlyDraw: 0, monthlyExtraRepayment: 0, annualRateChange: 0, maxRate: 18 }),
  compute: (v) => {
    const r = calculateHeloc({ ...v, drawPaymentType: v.drawPaymentType as 'interestOnly' | 'amortizing', startDate: nextMonthStart() });
    const byYear = r.months.filter((m, i) => i % 12 === 0 || i === r.months.length - 1);
    return {
      primary: metric('Current interest-only payment', r.currentInterestOnlyPayment, 'currency', { caption: `On ${$(v.currentBalance)} at ${pct(v.annualRate)}` }),
      metrics: [
        metric('First repayment-period payment', r.firstRepaymentPayment, 'currency', { tone: 'warning' }),
        metric('Payment increase at reset', r.paymentReset, 'currency', { tone: 'negative', signed: true }),
        metric('Highest payment', r.maxPayment),
        metric('Total interest', r.totalInterest),
      ],
      sections: [{ title: 'Totals', rows: [metric('Balance when repayment begins', r.balanceAtRepaymentStart), metric('Total new draws', r.totalDrawn), metric('Total paid', r.totalPaid), metric('Payoff', r.payoffDate ?? '—', 'monthYear')] }],
      charts: [
        { kind: 'line', title: 'Balance trajectory', format: 'currencyWhole', area: true, xTitle: 'Year', xLabels: byYear.map((m) => String(Math.ceil(m.month / 12))), series: [{ name: 'Balance', values: byYear.map((m) => m.balance) }] },
        { kind: 'line', title: 'Monthly payment', format: 'currencyWhole', xTitle: 'Year', xLabels: byYear.map((m) => String(Math.ceil(m.month / 12))), series: [{ name: 'Payment', values: byYear.map((m) => m.payment) }] },
      ],
      tables: [
        {
          id: 'heloc-months',
          title: 'Monthly schedule',
          previewRows: 12,
          columns: [
            { key: 'month', label: '#', format: 'integer' },
            { key: 'date', label: 'Date', format: 'date' },
            { key: 'phase', label: 'Phase', format: 'text' },
            { key: 'rate', label: 'Rate', format: 'percent' },
            { key: 'draw', label: 'Draw', format: 'currencyCents' },
            { key: 'interest', label: 'Interest', format: 'currencyCents' },
            { key: 'payment', label: 'Payment', format: 'currencyCents' },
            { key: 'balance', label: 'Balance', format: 'currencyCents' },
          ],
          rows: r.months.map((m) => ({ ...m })),
        },
      ],
      insights: [`When the draw period ends, the payment changes by about ${$(r.paymentReset)} as the balance begins to amortize over ${v.repayYears} years.`],
      warnings: ['HELOC rates are variable. Future rates in this tool are hypothetical scenarios you entered, not forecasts.'],
    };
  },
  assumptions: [A.estimates, 'Draws are taken at the start of each month and cannot exceed the credit line.', 'Repayment-period payments are recalculated monthly to amortize the balance over the remaining months.', 'Annual and lender fees are not included.'],
  glossary: ['heloc', 'equity'],
});

/* -------------------------------------------------------------------------- */
/*                        7.15 Down payment planner                           */
/* -------------------------------------------------------------------------- */

type DpValues = { targetPrice: number; downPaymentPercent: number; closingCostPercent: number; existingSavings: number; monthlySavings: number; savingsApy: number; targetDate: string };

export const downPaymentCalculator = defineCalculator<DpValues>({
  id: 'down-payment',
  title: 'Down Payment Savings Planner',
  shortTitle: 'Down Payment',
  description: 'Plan how much to save each month for a down payment and closing costs by your target date.',
  category: 'mortgage',
  icon: 'piggyBank',
  keywords: ['save for a house', 'down payment savings', 'house fund', 'first home'],
  version: 1,
  sections: [
    {
      fields: [
        currency('targetPrice', 'Target home price'),
        percent('downPaymentPercent', 'Target down payment (%)', { max: 100 }),
        percent('closingCostPercent', 'Estimated closing costs (% of price)', { max: 15, optional: true }),
        currency('existingSavings', 'Current savings', { optional: true }),
        currency('monthlySavings', 'Monthly savings', { optional: true }),
        percent('savingsApy', 'Savings APY', { max: 20, optional: true }),
        date('targetDate', 'Target purchase date'),
      ],
    },
  ],
  defaults: () => ({ targetPrice: 400000, downPaymentPercent: 10, closingCostPercent: 3, existingSavings: 15000, monthlySavings: 1500, savingsApy: 4, targetDate: addMonths(today(), 36) }),
  validate: (v) => (monthsBetween(today(), v.targetDate) < 1 ? [{ path: 'targetDate', message: 'Choose a target date at least one month from today.' }] : []),
  compute: (v) => {
    const months = Math.max(0, monthsBetween(today(), v.targetDate));
    const r = planDownPayment({ ...v, monthsToTarget: months, startDate: today() });
    const onTrack = r.monthsToGoal !== null && r.monthsToGoal <= months;
    return {
      primary: metric('Monthly savings needed', r.requiredMonthly, 'currency', { caption: `To reach ${$(r.totalNeeded)} by ${fmtDate(v.targetDate)}` }),
      metrics: [
        metric('Down payment target', r.requiredDownPayment),
        metric('Savings gap', r.savingsGap),
        metric('Projected at target date', r.projectedAtTarget, 'currency', { tone: onTrack ? 'positive' : 'warning' }),
        metric('Goal reached at current pace', r.completionDate ?? 'Not within 100 years', r.completionDate ? 'monthYear' : 'text'),
      ],
      sections: [{ title: 'What you need', rows: [metric('Down payment', r.requiredDownPayment), metric('Closing costs', r.closingCosts)], total: metric('Total needed', r.totalNeeded) }],
      charts: [
        {
          kind: 'line',
          title: 'Savings progress',
          format: 'currencyWhole',
          xTitle: 'Month',
          xLabels: r.progress.map((p) => String(p.month)),
          series: [
            { name: 'Projected savings', values: r.progress.map((p) => p.balance) },
            { name: 'Goal', values: r.progress.map(() => r.totalNeeded), dashed: true },
          ],
        },
      ],
      tables: [],
      insights: [
        onTrack ? `At ${$(v.monthlySavings)} per month you are on track, reaching the goal around ${fmtDate(r.completionDate)}.` : `At ${$(v.monthlySavings)} per month you would reach the goal ${r.completionDate ? `around ${fmtDate(r.completionDate)}` : 'much later'} — about ${$(Math.max(0, r.requiredMonthly - v.monthlySavings))} more per month keeps your target date.`,
      ],
      warnings: v.downPaymentPercent < 20 ? ['With less than 20% down on a conventional loan, expect to pay PMI.'] : [],
    };
  },
  assumptions: [A.estimates, 'Savings earn the APY you entered, compounded monthly; deposits are made at month end.', 'Home prices and closing costs may change before you buy.'],
  glossary: ['apy', 'closing-costs', 'pmi'],
});

/* -------------------------------------------------------------------------- */
/*                          7.16 Closing costs                                */
/* -------------------------------------------------------------------------- */

type ClosingValues = {
  homePrice: number;
  loanAmount: number;
  originationCharges: number;
  pointsPercent: number;
  appraisal: number;
  titleAndSettlement: number;
  recordingAndTransfer: number;
  otherCharges: number;
  prepaidInsurance: number;
  prepaidInterest: number;
  initialEscrow: number;
  lenderCredits: number;
  sellerCredits: number;
  earnestMoney: number;
  financedCosts: number;
};

export const closingCostCalculator = defineCalculator<ClosingValues>({
  id: 'closing-costs',
  title: 'Closing Cost & Cash to Close',
  shortTitle: 'Closing Costs',
  description: 'Add up lender fees, third-party charges, prepaids, and escrow to estimate your cash to close.',
  category: 'mortgage',
  icon: 'receipt',
  keywords: ['closing costs', 'cash to close', 'settlement costs', 'escrow', 'prepaids', 'title fees'],
  version: 1,
  sections: [
    { title: 'Purchase', fields: [currency('homePrice', 'Home price'), currency('loanAmount', 'Loan amount')] },
    {
      title: 'Loan & third-party costs',
      description: 'Costs vary by lender, location, and transaction. Edit every category to match your Loan Estimate.',
      fields: [
        currency('originationCharges', 'Origination charges', { optional: true }),
        percent('pointsPercent', 'Discount points (% of loan)', { optional: true, max: 10 }),
        currency('appraisal', 'Appraisal', { optional: true }),
        currency('titleAndSettlement', 'Title & settlement', { optional: true }),
        currency('recordingAndTransfer', 'Recording & transfer taxes', { optional: true }),
        currency('otherCharges', 'Other charges', { optional: true }),
      ],
    },
    { title: 'Prepaids & escrow', fields: [currency('prepaidInsurance', 'Prepaid homeowners insurance', { optional: true }), currency('prepaidInterest', 'Prepaid interest', { optional: true }), currency('initialEscrow', 'Initial escrow deposit', { optional: true })] },
    {
      title: 'Credits & amounts already paid',
      fields: [
        currency('lenderCredits', 'Lender credits', { optional: true }),
        currency('sellerCredits', 'Seller credits', { optional: true }),
        currency('earnestMoney', 'Earnest money deposit already paid', { optional: true }),
        currency('financedCosts', 'Costs financed into the loan', { optional: true }),
      ],
    },
  ],
  defaults: () => ({
    homePrice: 400000,
    loanAmount: 320000,
    originationCharges: 1500,
    pointsPercent: 0,
    appraisal: 650,
    titleAndSettlement: 2800,
    recordingAndTransfer: 500,
    otherCharges: 300,
    prepaidInsurance: 1800,
    prepaidInterest: 550,
    initialEscrow: 1600,
    lenderCredits: 0,
    sellerCredits: 0,
    earnestMoney: 5000,
    financedCosts: 0,
  }),
  validate: (v) => (v.loanAmount > v.homePrice ? [{ path: 'loanAmount', message: 'Loan amount cannot exceed the home price here.' }] : []),
  compute: (v) => {
    const r = calculateClosingCosts(v);
    return {
      primary: metric('Estimated cash to close', r.cashToClose, 'currency', { caption: 'Down payment + net closing costs − earnest money − financed costs' }),
      metrics: [metric('Total closing costs', r.totalClosingCosts), metric('Credits', r.totalCredits, 'currency', { tone: 'positive' }), metric('Net closing costs', r.netClosingCosts), metric('Closing costs vs. price', r.closingCostPercentOfPrice, 'percent', { digits: 1 })],
      sections: [
        { title: 'Loan costs', rows: [metric('Origination', v.originationCharges), metric('Discount points', r.pointsCost), metric('Appraisal', v.appraisal)], total: metric('Subtotal', r.loanCosts) },
        { title: 'Other costs', rows: [metric('Title & settlement', v.titleAndSettlement), metric('Recording & transfer', v.recordingAndTransfer), metric('Other', v.otherCharges)], total: metric('Subtotal', r.otherCosts) },
        { title: 'Prepaids & escrow', rows: [metric('Prepaid insurance', v.prepaidInsurance), metric('Prepaid interest', v.prepaidInterest), metric('Initial escrow', r.initialEscrow)], total: metric('Subtotal', r.prepaids + r.initialEscrow) },
        {
          title: 'Cash to close',
          rows: [metric('Down payment', r.downPayment), metric('Net closing costs', r.netClosingCosts), metric('Less earnest money', -v.earnestMoney), metric('Less financed costs', -v.financedCosts)],
          total: metric('Cash to close', r.cashToClose),
        },
      ],
      charts: [
        {
          kind: 'donut',
          title: 'Closing cost breakdown',
          format: 'currencyWhole',
          slices: [
            { label: 'Loan costs', value: r.loanCosts },
            { label: 'Other costs', value: r.otherCosts },
            { label: 'Prepaids', value: r.prepaids },
            { label: 'Escrow', value: r.initialEscrow },
          ].filter((s) => s.value > 0),
        },
      ],
      tables: [],
      insights: [`Prepaids and the escrow deposit (${$(r.prepaids + r.initialEscrow)}) fund your own future bills — they are not lender fees.`],
      warnings: [],
    };
  },
  assumptions: [A.estimates, 'Down payment is the home price minus the base loan amount, counted once.', 'Your official Loan Estimate and Closing Disclosure are the authoritative figures.'],
  glossary: ['closing-costs', 'escrow'],
});

/* -------------------------------------------------------------------------- */
/*                          7.17 Home sale proceeds                           */
/* -------------------------------------------------------------------------- */

type SaleValues = { salePrice: number; mortgageBalance: number; commissionPercent: number; sellerClosingCosts: number; repairsConcessions: number; otherLiens: number; otherFees: number };

export const saleProceedsCalculator = defineCalculator<SaleValues>({
  id: 'sale-proceeds',
  title: 'Home Sale Proceeds',
  shortTitle: 'Sale Proceeds',
  description: 'Estimate what you walk away with after commissions, closing costs, and paying off the mortgage.',
  category: 'mortgage',
  icon: 'tag',
  keywords: ['sell my house', 'net proceeds', 'home sale', 'seller net sheet', 'selling costs'],
  version: 1,
  sections: [
    {
      fields: [
        currency('salePrice', 'Expected sale price'),
        currency('mortgageBalance', 'Remaining mortgage balance', { optional: true }),
        percent('commissionPercent', 'Agent commissions (%)', { max: 10, optional: true }),
        currency('sellerClosingCosts', 'Seller closing costs', { optional: true }),
        currency('repairsConcessions', 'Repairs & concessions', { optional: true }),
        currency('otherLiens', 'Other liens to pay off', { optional: true }),
        currency('otherFees', 'Other fees', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ salePrice: 500000, mortgageBalance: 250000, commissionPercent: 5, sellerClosingCosts: 3500, repairsConcessions: 2000, otherLiens: 0, otherFees: 500 }),
  compute: (v) => {
    const r = calculateSaleProceeds(v);
    return {
      primary: metric('Estimated net proceeds', r.netProceeds, 'currency', { tone: toneFor(r.netProceeds) }),
      metrics: [metric('Selling costs', r.sellingCosts), metric('Payoffs', r.payoffs), metric('Selling costs vs. price', r.sellingCostPercent, 'percent', { digits: 1 })],
      sections: [
        {
          title: 'Breakdown',
          rows: [metric('Sale price', r.grossProceeds), metric('Commissions', -r.commission), metric('Seller closing costs', -v.sellerClosingCosts), metric('Repairs & concessions', -v.repairsConcessions), metric('Other fees', -v.otherFees), metric('Mortgage payoff', -v.mortgageBalance), metric('Other liens', -v.otherLiens)],
          total: metric('Net proceeds', r.netProceeds),
        },
      ],
      charts: [{ kind: 'donut', title: 'Where the sale price goes', format: 'currencyWhole', slices: [{ label: 'Net proceeds', value: Math.max(0, r.netProceeds) }, { label: 'Selling costs', value: r.sellingCosts }, { label: 'Payoffs', value: r.payoffs }] }],
      tables: [],
      insights: [`Selling costs take about ${pct(r.sellingCostPercent, 1)} of the sale price.`],
      warnings: r.netProceeds < 0 ? ['Costs and payoffs exceed the sale price — you may need to bring money to closing.'] : ['Net proceeds are not the same as a taxable capital gain. Consult a tax professional about any tax on the sale.'],
    };
  },
  assumptions: [A.estimates, 'The mortgage payoff may include accrued interest and fees beyond the principal balance.'],
  glossary: ['equity', 'closing-costs'],
});

/* -------------------------------------------------------------------------- */
/*                        7.18 Rental property                                */
/* -------------------------------------------------------------------------- */

type RentalValues = {
  purchasePrice: number;
  downPayment: AmountOrPercent;
  closingCosts: number;
  annualRate: number;
  termYears: number;
  monthlyRent: number;
  otherMonthlyIncome: number;
  vacancyRate: number;
  propertyTaxAnnual: number;
  insuranceAnnual: number;
  maintenanceRate: number;
  managementRate: number;
  capexRate: number;
  hoaMonthly: number;
  otherMonthlyExpenses: number;
  appreciation: number;
  rentGrowth: number;
  expenseGrowth: number;
  holdYears: number;
  sellingCostPercent: number;
};

export const rentalPropertyCalculator = defineCalculator<RentalValues>({
  id: 'rental-property',
  title: 'Rental Property Analysis',
  shortTitle: 'Rental Property',
  description: 'Analyze cash flow, NOI, cap rate, cash-on-cash return, and a simplified projected return.',
  category: 'mortgage',
  icon: 'building',
  keywords: ['rental property', 'cap rate', 'cash on cash', 'noi', 'investment property', 'landlord', 'real estate investing'],
  version: 1,
  sections: [
    {
      title: 'Purchase & financing',
      fields: [
        currency('purchasePrice', 'Purchase price'),
        amountOrPercent('downPayment', 'Down payment', 'purchasePrice', 'price'),
        currency('closingCosts', 'Closing costs', { optional: true }),
        percent('annualRate', 'Mortgage rate', { max: 30 }),
        term('termYears'),
      ],
    },
    { title: 'Income', fields: [currency('monthlyRent', 'Monthly rent'), currency('otherMonthlyIncome', 'Other monthly income', { optional: true }), percent('vacancyRate', 'Vacancy allowance', { max: 100 })] },
    {
      title: 'Operating expenses',
      fields: [
        currency('propertyTaxAnnual', 'Annual property taxes', { optional: true }),
        currency('insuranceAnnual', 'Annual insurance', { optional: true }),
        percent('maintenanceRate', 'Maintenance (% of rent)', { optional: true }),
        percent('managementRate', 'Property management (% of collected rent)', { optional: true }),
        percent('capexRate', 'Capital expenditure reserve (% of rent)', { optional: true }),
        currency('hoaMonthly', 'HOA (monthly)', { optional: true }),
        currency('otherMonthlyExpenses', 'Other monthly expenses', { optional: true }),
      ],
    },
    {
      title: 'Projection assumptions',
      collapsed: true,
      fields: [
        percent('appreciation', 'Appreciation per year', { min: -20, max: 20 }),
        percent('rentGrowth', 'Rent growth per year', { min: -20, max: 20 }),
        percent('expenseGrowth', 'Expense growth per year', { min: -20, max: 20 }),
        integer('holdYears', 'Holding period', { min: 1, max: 40, suffix: 'years' }),
        percent('sellingCostPercent', 'Selling costs (% of sale)', { max: 15 }),
      ],
    },
  ],
  defaults: () => ({
    purchasePrice: 300000,
    downPayment: { mode: 'percent', value: 25 },
    closingCosts: 6000,
    annualRate: 7,
    termYears: 30,
    monthlyRent: 2500,
    otherMonthlyIncome: 0,
    vacancyRate: 5,
    propertyTaxAnnual: 3600,
    insuranceAnnual: 1500,
    maintenanceRate: 5,
    managementRate: 8,
    capexRate: 5,
    hoaMonthly: 0,
    otherMonthlyExpenses: 0,
    appreciation: 3,
    rentGrowth: 3,
    expenseGrowth: 3,
    holdYears: 10,
    sellingCostPercent: 6,
  }),
  compute: (v) => {
    const r = calculateRental({ ...v, downPayment: resolveAmount(v.downPayment, v.purchasePrice), startDate: nextMonthStart() });
    return {
      primary: metric('Monthly cash flow (year 1)', r.monthlyCashFlow, 'currency', { tone: toneFor(r.monthlyCashFlow), signed: true, caption: 'After operating expenses and mortgage payments, before income taxes' }),
      metrics: [
        metric('Cap rate', r.capRate, 'percent', { digits: 2 }),
        metric('Cash-on-cash return', r.cashOnCash ?? '—', r.cashOnCash !== null ? 'percent' : 'text', { tone: r.cashOnCash !== null ? toneFor(r.cashOnCash) : 'neutral' }),
        metric('NOI (annual)', r.noi),
        metric('Debt service coverage', r.dscr ?? '—', r.dscr !== null ? 'ratio' : 'text'),
      ],
      sections: [
        {
          title: 'Operating results (year 1)',
          rows: [metric('Gross scheduled income', r.grossScheduledIncome), metric('Vacancy allowance', -(r.grossScheduledIncome - r.effectiveGrossIncome)), metric('Effective gross income', r.effectiveGrossIncome), ...r.expenseBreakdown.map((e) => metric(e.label, -e.value))],
          total: metric('Net operating income', r.noi),
        },
        { title: 'Financing (year 1)', rows: [metric('Loan amount', r.loanAmount), metric('Monthly mortgage payment', r.monthlyPayment), metric('Annual debt service', -r.debtService)], total: metric('Annual cash flow', r.annualCashFlow) },
        {
          title: `Simplified ${v.holdYears}-year projection`,
          note: 'Unrealized appreciation is shown separately from operating cash flow.',
          rows: [
            metric('Initial cash invested', r.initialInvestment),
            metric('Cumulative cash flow', r.totalCashFlow),
            metric('Equity from loan paydown', r.equityGrowthFromPaydown),
            metric('Equity from appreciation (unrealized)', r.equityGrowthFromAppreciation),
            metric('Net sale proceeds (projected)', r.saleProceeds),
            metric('Total projected return', r.totalReturn, 'currency', { signed: true }),
            metric('Projected IRR (pre-tax)', r.irr !== null ? r.irr * 100 : '—', r.irr !== null ? 'percent' : 'text'),
          ],
        },
      ],
      charts: [
        { kind: 'donut', title: 'Year-1 operating expenses', format: 'currencyWhole', slices: r.expenseBreakdown.filter((e) => e.value > 0).map((e) => ({ label: e.label, value: e.value })) },
        {
          kind: 'bar',
          title: 'Annual cash flow',
          format: 'currencyWhole',
          categories: r.years.map((y) => String(y.year)),
          series: [{ name: 'Cash flow', values: r.years.map((y) => y.cashFlow) }],
        },
      ],
      tables: [
        {
          id: 'rental-years',
          title: 'Year by year',
          columns: [
            { key: 'year', label: 'Year', format: 'integer' },
            { key: 'grossIncome', label: 'Gross income', format: 'currencyWhole' },
            { key: 'operatingExpenses', label: 'OpEx', format: 'currencyWhole' },
            { key: 'noi', label: 'NOI', format: 'currencyWhole' },
            { key: 'debtService', label: 'Debt service', format: 'currencyWhole' },
            { key: 'cashFlow', label: 'Cash flow', format: 'currencyWhole' },
            { key: 'propertyValue', label: 'Value', format: 'currencyWhole' },
            { key: 'loanBalance', label: 'Loan', format: 'currencyWhole' },
            { key: 'equity', label: 'Equity', format: 'currencyWhole' },
          ],
          rows: r.years.map((y) => ({ ...y })),
        },
      ],
      insights: [
        `NOI of ${$(r.noi)} on a ${$(v.purchasePrice)} price is a ${pct(r.capRate)} cap rate (financing excluded).`,
        r.dscr !== null ? `NOI covers the mortgage payments ${r.dscr.toFixed(2)}×.` : 'There is no mortgage payment to cover.',
      ],
      warnings: r.monthlyCashFlow < 0 ? ['Projected cash flow is negative: you would need to cover the shortfall each month.'] : [],
    };
  },
  assumptions: [A.estimates, 'Pre-tax: depreciation, income taxes, and capital-gains taxes are not modeled.', 'Growth rates are hypothetical and constant.', A.monthlyInterest],
  glossary: ['equity', 'roi'],
});

export const mortgageCalculators = [
  mortgageCalculator,
  amortizationCalculator,
  extraPaymentCalculator,
  biweeklyCalculator,
  refinanceCalculator,
  affordabilityCalculator,
  mortgageComparisonCalculator,
  pointsCalculator,
  armCalculator,
  interestOnlyCalculator,
  pmiCalculator,
  rentVsBuyCalculator,
  homeEquityCalculator,
  helocCalculator,
  downPaymentCalculator,
  closingCostCalculator,
  saleProceedsCalculator,
  rentalPropertyCalculator,
];
