import { LATEST_TAX_YEAR, getRetirementLimits } from '@/domain/assumptions/taxRules';
import {
  type CompoundingFrequency,
  type ContributionFrequency,
  type GrowthResult,
  type InvestmentGoalInput,
  calculateCagr,
  calculateCd,
  calculateCollege,
  calculateCompoundInterest,
  calculateDca,
  calculateDividends,
  calculateEmergencyFund,
  calculateInflation,
  calculateInvestmentGoal,
  calculateLumpSum,
  calculateRecurringInvestment,
  calculateRoi,
  calculateSavings,
  realReturn,
  ruleOf72,
} from '@/domain/calculations/investments';
import { calculate401k, calculateFire, calculateIra, calculateRetirement } from '@/domain/calculations/retirement';

import { currency, duration, integer, list, number, percent, select, toggle } from '../fields';
import { $, A, date as fmtDate, dur, metric, pct, toneFor, today } from '../present';
import { type BarChartSpec, type CalcResult, type ListItem, type TableSpec, defineCalculator } from '../types';

const COMPOUNDING: [string, string][] = [
  ['annually', 'Annually'],
  ['semiannually', 'Semiannually'],
  ['quarterly', 'Quarterly'],
  ['monthly', 'Monthly'],
  ['daily', 'Daily'],
  ['continuously', 'Continuously'],
];

const growthChart = (r: GrowthResult, title = 'Contributions vs. growth'): BarChartSpec => ({
  kind: 'bar',
  title,
  stacked: true,
  format: 'currencyWhole',
  categories: r.years.map((y) => String(y.year)),
  series: [
    { name: 'Contributions', values: r.years.map((y) => y.totalContributions) },
    { name: 'Growth', values: r.years.map((y) => Math.max(0, y.endBalance - y.totalContributions)) },
  ],
});

const growthTable = (r: GrowthResult, id: string): TableSpec => ({
  id,
  title: 'Year by year',
  previewRows: 10,
  columns: [
    { key: 'year', label: 'Year', format: 'integer' },
    { key: 'startBalance', label: 'Start', format: 'currency' },
    { key: 'contributions', label: 'Contributions', format: 'currency' },
    { key: 'growth', label: 'Growth', format: 'currency' },
    { key: 'endBalance', label: 'End balance', format: 'currency' },
  ],
  rows: r.years.map((y) => ({ ...y })),
});

const growthResult = (r: GrowthResult, primaryLabel: string, caption: string, extra: Partial<CalcResult> = {}): CalcResult => ({
  primary: metric(primaryLabel, r.futureValue, 'currency', { caption }),
  metrics: [
    metric('Total contributions', r.totalContributions),
    metric(r.totalGrowth >= 0 ? 'Total growth' : 'Total loss', r.totalGrowth, 'currency', { tone: toneFor(r.totalGrowth) }),
    metric('Effective annual rate', r.effectiveAnnualRate, 'percent', { digits: 3 }),
  ],
  sections: [],
  charts: [growthChart(r)],
  tables: [growthTable(r, 'growth')],
  insights: r.futureValue > 0 && r.totalContributions > 0 ? [`Growth makes up ${pct((Math.max(0, r.totalGrowth) / r.futureValue) * 100, 0)} of the ending balance.`] : [],
  warnings: [],
  ...extra,
});

/* -------------------------------------------------------------------------- */
/*                          9.1 Compound interest                             */
/* -------------------------------------------------------------------------- */

type CompoundValues = { principal: number; annualRate: number; years: number; compounding: string; contribution: number; contributionFrequency: string; contributionTiming: string };

export const compoundInterestCalculator = defineCalculator<CompoundValues>({
  id: 'compound-interest',
  title: 'Compound Interest Calculator',
  shortTitle: 'Compound Interest',
  description: 'Project savings growth with any compounding frequency and regular contributions.',
  category: 'savings',
  icon: 'trendingUp',
  keywords: ['compound interest', 'interest calculator', 'savings growth', 'future value', 'compounding', 'compund'],
  version: 1,
  popular: true,
  sections: [
    {
      fields: [
        currency('principal', 'Initial deposit', { optional: true }),
        percent('annualRate', 'Annual interest rate', { min: -50, max: 50, help: 'A nominal rate, compounded at the frequency you choose.' }),
        number('years', 'Time period', { min: 0.1, max: 100, suffix: 'years' }),
        select('compounding', 'Compounding', COMPOUNDING, { display: 'chips' }),
        currency('contribution', 'Regular contribution', { optional: true }),
        select('contributionFrequency', 'Contribution frequency', [['none', 'None'], ['weekly', 'Weekly'], ['biweekly', 'Biweekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annually', 'Annually']], { display: 'chips' }),
        select('contributionTiming', 'Contribution timing', [['end', 'End of period'], ['beginning', 'Beginning']], { display: 'segmented', visibleIf: (v) => v.contributionFrequency !== 'none' }),
      ],
    },
  ],
  defaults: () => ({ principal: 10000, annualRate: 5, years: 10, compounding: 'monthly', contribution: 200, contributionFrequency: 'monthly', contributionTiming: 'end' }),
  compute: (v) => {
    const r = calculateCompoundInterest({ ...v, compounding: v.compounding as CompoundingFrequency, contributionFrequency: v.contributionFrequency as ContributionFrequency, contributionTiming: v.contributionTiming as 'beginning' | 'end' });
    return growthResult(r, 'Future value', `After ${v.years} years at ${pct(v.annualRate)} compounded ${v.compounding}`);
  },
  formula: 'Effective annual rate = (1 + r/m)^m − 1 (or e^r − 1 when continuous). Contributions grow at the equivalent rate per contribution period: (1 + EAR)^(1/f) − 1.',
  assumptions: [A.estimates, 'The rate stays constant for the whole period.', 'Taxes and account fees are not included.'],
  glossary: ['compound-interest', 'apy'],
});

/* -------------------------------------------------------------------------- */
/*                   9.2 Recurring investment / 9.3 Lump sum                  */
/* -------------------------------------------------------------------------- */

type RecurringValues = { startingAmount: number; contribution: number; frequency: string; annualReturn: number; years: number; annualIncrease: number };

export const recurringInvestmentCalculator = defineCalculator<RecurringValues>({
  id: 'recurring-investment',
  title: 'Recurring Investment',
  shortTitle: 'Recurring Investing',
  description: 'Project a weekly, biweekly, or monthly investing plan, including annual contribution increases.',
  category: 'savings',
  icon: 'repeat',
  keywords: ['recurring investment', 'automatic investing', 'monthly investing', 'sip', 'investment calculator', 'brokerage'],
  version: 1,
  sections: [
    {
      fields: [
        currency('startingAmount', 'Starting investment', { optional: true }),
        currency('contribution', 'Contribution'),
        select('frequency', 'Frequency', [['weekly', 'Weekly'], ['biweekly', 'Biweekly'], ['monthly', 'Monthly']], { display: 'segmented' }),
        percent('annualReturn', 'Assumed annual return', { min: -50, max: 50 }),
        number('years', 'Years', { min: 1, max: 100, suffix: 'years' }),
        percent('annualIncrease', 'Increase contributions each year by', { min: 0, max: 50, optional: true }),
      ],
    },
  ],
  defaults: () => ({ startingAmount: 5000, contribution: 500, frequency: 'monthly', annualReturn: 7, years: 20, annualIncrease: 2 }),
  compute: (v) => {
    const r = calculateRecurringInvestment({ ...v, frequency: v.frequency as 'weekly' | 'biweekly' | 'monthly' });
    return growthResult(r, 'Projected value', `Hypothetical ${pct(v.annualReturn, 1)} annual return — not guaranteed`, {
      warnings: v.annualReturn < 0 ? ['A negative return means the projected value is lower than what you contribute.'] : [],
    });
  },
  assumptions: [A.estimates, A.projections, 'Contributions are made at the end of each period.', 'Taxes, fees, and inflation are not included.'],
  glossary: ['compound-interest', 'roi'],
});

type LumpValues = { amount: number; annualReturn: number; years: number; compounding: string };

export const lumpSumCalculator = defineCalculator<LumpValues>({
  id: 'lump-sum',
  title: 'Lump Sum Investment',
  shortTitle: 'Lump Sum',
  description: 'Project what a one-time investment could grow to under an assumed return.',
  category: 'savings',
  icon: 'coins',
  keywords: ['lump sum', 'one time investment', 'future value', 'investment growth'],
  version: 1,
  sections: [{ fields: [currency('amount', 'Investment amount'), percent('annualReturn', 'Assumed annual return', { min: -50, max: 50 }), number('years', 'Time horizon', { min: 0.1, max: 100, suffix: 'years' }), select('compounding', 'Compounding', COMPOUNDING, { display: 'chips' })] }],
  defaults: () => ({ amount: 25000, annualReturn: 6, years: 15, compounding: 'annually' }),
  compute: (v) => {
    const r = calculateLumpSum({ ...v, compounding: v.compounding as CompoundingFrequency });
    return growthResult(r, 'Projected value', `${$(v.amount)} after ${v.years} years`, {
      metrics: [metric(r.totalGrowth >= 0 ? 'Projected gain' : 'Projected loss', r.totalGrowth, 'currency', { tone: toneFor(r.totalGrowth) }), metric('Growth multiple', r.futureValue / v.amount, 'ratio')],
      charts: [{ kind: 'line', title: 'Projected value', format: 'currencyWhole', area: true, xTitle: 'Year', xLabels: ['0', ...r.years.map((y) => String(y.year))], series: [{ name: 'Value', values: [v.amount, ...r.years.map((y) => y.endBalance)] }] }],
    });
  },
  assumptions: [A.estimates, A.projections, 'Taxes, fees, and inflation are not included.'],
  glossary: ['compound-interest'],
});

/* -------------------------------------------------------------------------- */
/*                         9.4 Investment goal                                */
/* -------------------------------------------------------------------------- */

type GoalValues = { targetAmount: number; currentInvestments: number; years: number; annualReturn: number; frequency: string };

export const investmentGoalCalculator = defineCalculator<GoalValues>({
  id: 'investment-goal',
  title: 'Investment Goal',
  shortTitle: 'Investment Goal',
  description: 'Find the regular investment needed to reach a target amount by a target date.',
  category: 'savings',
  icon: 'target',
  keywords: ['investment goal', 'how much to invest', 'reach a goal', 'savings target', 'required contribution'],
  version: 1,
  sections: [
    {
      fields: [
        currency('targetAmount', 'Target amount'),
        currency('currentInvestments', 'Current investments', { optional: true }),
        number('years', 'Years to target', { min: 0.25, max: 80, suffix: 'years' }),
        percent('annualReturn', 'Expected annual return', { min: -50, max: 50 }),
        select('frequency', 'Contribution frequency', [['weekly', 'Weekly'], ['biweekly', 'Biweekly'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annually', 'Annually']], { display: 'chips' }),
      ],
    },
  ],
  defaults: () => ({ targetAmount: 250000, currentInvestments: 20000, years: 15, annualReturn: 6, frequency: 'monthly' }),
  compute: (v) => {
    const r = calculateInvestmentGoal({ ...v, frequency: v.frequency as InvestmentGoalInput['frequency'] });
    const label = { weekly: 'Weekly', biweekly: 'Biweekly', monthly: 'Monthly', quarterly: 'Quarterly', annually: 'Annual' }[v.frequency] ?? 'Periodic';
    return {
      primary: metric(`${label} investment needed`, r.requiredContribution, 'currency', { caption: `To reach ${$(v.targetAmount)} in ${v.years} years at ${pct(v.annualReturn, 1)}` }),
      metrics: [metric('Total you contribute', r.totalContributions), metric('Current investments grow to', r.growthOfCurrent), metric('Progress today', r.progressPercent, 'percent', { digits: 1 }), metric('Savings gap', r.savingsGap)],
      sections: [{ title: 'Return scenarios', rows: r.scenarios.map((s) => metric(s.label, s.requiredContribution, 'currency', { hint: label.toLowerCase() })) }],
      charts: [{ kind: 'bar', title: 'Required contribution by return', format: 'currencyWhole', categories: r.scenarios.map((s) => s.label), series: [{ name: label, values: r.scenarios.map((s) => s.requiredContribution) }] }],
      tables: [],
      insights: r.requiredContribution === 0 ? ['Your current investments are projected to reach the target on their own at this return.'] : [],
      warnings: [],
    };
  },
  assumptions: [A.estimates, A.projections, 'Contributions are made at the end of each period.'],
  glossary: ['compound-interest'],
});

/* -------------------------------------------------------------------------- */
/*                     9.9 Inflation / 9.19 Real return                       */
/* -------------------------------------------------------------------------- */

type InflationValues = { amount: number; inflationRate: number; years: number };

export const inflationCalculator = defineCalculator<InflationValues>({
  id: 'inflation',
  title: 'Inflation Calculator',
  shortTitle: 'Inflation',
  description: 'See what today’s dollars could be worth in the future under an assumed inflation rate.',
  category: 'savings',
  icon: 'flame',
  keywords: ['inflation', 'purchasing power', 'cost of living', 'future dollars', 'cpi'],
  version: 1,
  sections: [{ fields: [currency('amount', 'Amount today'), percent('inflationRate', 'Assumed annual inflation', { min: -20, max: 50 }), number('years', 'Years', { min: 1, max: 200, suffix: 'years' })] }],
  defaults: () => ({ amount: 1000, inflationRate: 3, years: 20 }),
  compute: (v) => {
    const r = calculateInflation(v);
    return {
      primary: metric('Future cost of the same goods', r.futureEquivalent, 'currency', { caption: `What ${$(v.amount)} of purchases may cost in ${v.years} years` }),
      metrics: [metric('Purchasing power of today’s amount', r.purchasingPower, 'currency', { tone: 'warning' }), metric('Cumulative inflation', r.cumulativeInflation, 'percent', { digits: 1 }), metric('Purchasing power lost', r.purchasingPowerLoss, 'percent', { digits: 1 })],
      sections: [],
      charts: [
        {
          kind: 'line',
          title: 'Inflation over time',
          format: 'currencyWhole',
          xTitle: 'Year',
          xLabels: ['0', ...r.years.map((y) => String(y.year))],
          series: [
            { name: 'Future equivalent', values: [v.amount, ...r.years.map((y) => y.futureEquivalent)] },
            { name: 'Purchasing power', values: [v.amount, ...r.years.map((y) => y.purchasingPower)], dashed: true },
          ],
        },
      ],
      tables: [{ id: 'inflation', title: 'Year by year', previewRows: 10, columns: [{ key: 'year', label: 'Year', format: 'integer' }, { key: 'futureEquivalent', label: 'Future equivalent', format: 'currency' }, { key: 'purchasingPower', label: 'Purchasing power', format: 'currency' }], rows: r.years.map((y) => ({ ...y })) }],
      insights: [`At ${pct(v.inflationRate, 1)} per year, prices roughly double every ${(72 / Math.max(0.01, v.inflationRate)).toFixed(1)} years (Rule of 72 approximation).`],
      warnings: [],
    };
  },
  assumptions: [A.estimates, 'Inflation is an assumption you entered and is held constant; actual inflation varies year to year.'],
  glossary: ['inflation'],
});

type RealValues = { nominalReturn: number; inflationRate: number };

export const realReturnCalculator = defineCalculator<RealValues>({
  id: 'real-return',
  title: 'Real Return Calculator',
  shortTitle: 'Real Return',
  description: 'Convert a nominal return into an inflation-adjusted (real) return.',
  category: 'savings',
  icon: 'equal',
  keywords: ['real return', 'inflation adjusted return', 'fisher equation'],
  version: 1,
  sections: [{ fields: [percent('nominalReturn', 'Nominal return', { min: -99, max: 100 }), percent('inflationRate', 'Inflation rate', { min: -50, max: 100 })] }],
  defaults: () => ({ nominalReturn: 7, inflationRate: 3 }),
  compute: (v) => {
    const real = realReturn(v.nominalReturn, v.inflationRate);
    const simple = v.nominalReturn - v.inflationRate;
    return {
      primary: metric('Real (inflation-adjusted) return', real, 'percent', { digits: 3, tone: toneFor(real) }),
      metrics: [metric('Simple subtraction (approximation)', simple, 'percent', { digits: 3 }), metric('Difference', simple - real, 'percent', { digits: 3 })],
      sections: [],
      charts: [],
      tables: [],
      insights: [`Using (1 + ${pct(v.nominalReturn)}) ÷ (1 + ${pct(v.inflationRate)}) − 1 gives ${pct(real, 3)}; simply subtracting overstates it by ${pct(simple - real, 3)}.`],
      warnings: [],
    };
  },
  formula: 'Real return = (1 + nominal) ÷ (1 + inflation) − 1.',
  assumptions: ['Both rates are annual and compound annually.'],
  glossary: ['inflation'],
});

/* -------------------------------------------------------------------------- */
/*                         9.10 ROI / 9.11 CAGR / 9.18 Rule of 72             */
/* -------------------------------------------------------------------------- */

type RoiValues = { initialInvestment: number; finalValue: number; additionalContributions: number; withdrawals: number; costs: number; years: number };

export const roiCalculator = defineCalculator<RoiValues>({
  id: 'roi',
  title: 'ROI Calculator',
  shortTitle: 'ROI',
  description: 'Calculate the gain or loss and simple return on investment, accounting for contributions and costs.',
  category: 'savings',
  icon: 'chartLine',
  keywords: ['roi', 'return on investment', 'investment return', 'profit'],
  version: 1,
  sections: [
    {
      fields: [
        currency('initialInvestment', 'Initial investment'),
        currency('finalValue', 'Final value'),
        currency('additionalContributions', 'Additional contributions', { optional: true }),
        currency('withdrawals', 'Withdrawals received', { optional: true }),
        currency('costs', 'Costs & fees', { optional: true }),
        number('years', 'Holding period (optional)', { optional: true, max: 100, suffix: 'years' }),
      ],
    },
  ],
  defaults: () => ({ initialInvestment: 10000, finalValue: 14500, additionalContributions: 0, withdrawals: 0, costs: 100, years: 4 }),
  compute: (v) => {
    const r = calculateRoi(v);
    return {
      primary: metric('Simple ROI', r.roi, 'percent', { tone: toneFor(r.roi), signed: true, caption: `${r.gain >= 0 ? 'Gain' : 'Loss'} of ${$(Math.abs(r.gain))} on ${$(r.totalInvested)} invested` }),
      metrics: [
        metric(r.gain >= 0 ? 'Gain' : 'Loss', r.gain, 'currency', { tone: toneFor(r.gain), signed: true }),
        metric('Total invested', r.totalInvested),
        metric('Annualized return', r.annualized ?? '—', r.annualized !== null ? 'percent' : 'text'),
      ],
      sections: [],
      charts: [],
      tables: [],
      insights: [],
      warnings: r.annualizedUnavailableReason ? [r.annualizedUnavailableReason] : [],
    };
  },
  formula: 'ROI = (final value + withdrawals − initial − contributions − costs) ÷ (initial + contributions + costs).',
  assumptions: ['Simple ROI ignores when cash flows occurred, so it is not an annualized return when there are contributions or withdrawals.'],
  glossary: ['roi', 'cagr'],
});

type CagrValues = { beginValue: number; endValue: number; years: number };

export const cagrCalculator = defineCalculator<CagrValues>({
  id: 'cagr',
  title: 'CAGR Calculator',
  shortTitle: 'CAGR',
  description: 'Find the compound annual growth rate between a beginning and ending value.',
  category: 'savings',
  icon: 'chartLine',
  keywords: ['cagr', 'compound annual growth rate', 'annualized return', 'growth rate'],
  version: 1,
  sections: [{ fields: [currency('beginValue', 'Beginning value'), currency('endValue', 'Ending value'), number('years', 'Number of years', { min: 0.01, max: 200, suffix: 'years' })] }],
  defaults: () => ({ beginValue: 10000, endValue: 18000, years: 6 }),
  validate: (v) => (v.beginValue <= 0 ? [{ path: 'beginValue', message: 'CAGR needs a beginning value greater than zero.' }] : []),
  compute: (v) => {
    const c = calculateCagr(v.beginValue, v.endValue, v.years);
    return {
      primary: metric('Compound annual growth rate', c, 'percent', { tone: toneFor(c), digits: 3 }),
      metrics: [metric('Total growth', ((v.endValue - v.beginValue) / v.beginValue) * 100, 'percent', { digits: 1 }), metric('Growth multiple', v.endValue / v.beginValue, 'ratio')],
      sections: [],
      charts: [],
      tables: [],
      insights: [`Growing ${pct(c, 2)} per year, compounded, turns ${$(v.beginValue)} into ${$(v.endValue)} over ${v.years} years.`],
      warnings: [],
    };
  },
  formula: 'CAGR = (ending ÷ beginning)^(1 ÷ years) − 1.',
  assumptions: ['CAGR smooths the path between two values; it does not describe year-to-year volatility or account for contributions.'],
  glossary: ['cagr'],
});

type R72Values = { rate: number };

export const ruleOf72Calculator = defineCalculator<R72Values>({
  id: 'rule-of-72',
  title: 'Rule of 72',
  shortTitle: 'Rule of 72',
  description: 'Estimate how long it takes money to double at a given growth rate.',
  category: 'savings',
  icon: 'hash',
  keywords: ['rule of 72', 'doubling time', 'double my money'],
  version: 1,
  sections: [{ fields: [percent('rate', 'Annual growth rate', { min: 0.01, max: 100 })] }],
  defaults: () => ({ rate: 8 }),
  compute: (v) => {
    const r = ruleOf72(v.rate);
    return {
      primary: metric('Approximate years to double', r.approximateYears, 'years', { caption: `72 ÷ ${v.rate}` }),
      metrics: [metric('Exact doubling time', r.exactYears, 'years'), metric('Approximation error', r.differenceYears, 'years')],
      sections: [],
      charts: [],
      tables: [],
      insights: ['The Rule of 72 is a quick approximation that works best for rates between about 6% and 10%.'],
      warnings: [],
    };
  },
  formula: 'Approximate doubling time = 72 ÷ rate. Exact = ln 2 ÷ ln(1 + rate).',
  assumptions: ['Assumes annual compounding at a constant rate.'],
  glossary: ['compound-interest'],
});

/* -------------------------------------------------------------------------- */
/*                         9.12 Dollar-cost averaging                         */
/* -------------------------------------------------------------------------- */

type DcaValues = { amountPerPeriod: number; prices: ListItem[]; endingPrice: number };

export const dcaCalculator = defineCalculator<DcaValues>({
  id: 'dca',
  title: 'Dollar-Cost Averaging',
  shortTitle: 'Dollar-Cost Avg.',
  description: 'See your average cost per share when investing a fixed amount at the prices you enter.',
  category: 'savings',
  icon: 'chartColumn',
  keywords: ['dollar cost averaging', 'dca', 'average cost', 'cost basis'],
  version: 1,
  sections: [
    { fields: [currency('amountPerPeriod', 'Amount invested each period')] },
    {
      title: 'Prices',
      description: 'Enter actual or hypothetical prices. DimeScope never supplies market data.',
      fields: [list('prices', 'Prices', { itemLabel: 'Price', minItems: 1, maxItems: 120, newItem: () => ({ price: 50 }), fields: [currency('price', 'Price per share')] })],
    },
    { fields: [currency('endingPrice', 'Ending price (optional)', { optional: true, help: 'Leave at $0 to use the last price entered.' })] },
  ],
  defaults: () => ({ amountPerPeriod: 500, prices: [{ price: 50 }, { price: 45 }, { price: 40 }, { price: 48 }, { price: 55 }, { price: 52 }], endingPrice: 0 }),
  compute: (v) => {
    const r = calculateDca({ amountPerPeriod: v.amountPerPeriod, prices: v.prices.map((p) => Number(p.price)), endingPrice: v.endingPrice });
    return {
      primary: metric('Average cost per share', r.averageCost, 'currencyCents', { caption: `Average of the prices: ${$(r.averagePrice)}` }),
      metrics: [metric('Total invested', r.totalInvested), metric('Shares acquired', r.unitsAcquired, 'number', { digits: 4 }), metric('Ending value', r.endingValue), metric(r.gain >= 0 ? 'Gain' : 'Loss', r.gain, 'currency', { tone: toneFor(r.gain), signed: true })],
      sections: [{ title: 'Compared with investing it all at the first price', rows: [metric('Shares', r.lumpSumUnits, 'number', { digits: 4 }), metric('Ending value', r.lumpSumEndingValue)] }],
      charts: [{ kind: 'bar', title: 'Shares bought each period', format: 'number', categories: r.periods.map((p) => String(p.period)), series: [{ name: 'Shares', values: r.periods.map((p) => p.units) }] }],
      tables: [
        {
          id: 'dca',
          title: 'Purchases',
          columns: [
            { key: 'period', label: '#', format: 'integer' },
            { key: 'price', label: 'Price', format: 'currencyCents' },
            { key: 'units', label: 'Shares', format: 'number', digits: 4 },
            { key: 'cumulativeUnits', label: 'Total shares', format: 'number', digits: 4 },
            { key: 'cumulativeInvested', label: 'Invested', format: 'currency' },
            { key: 'value', label: 'Value', format: 'currency' },
          ],
          rows: r.periods.map((p) => ({ ...p })),
        },
      ],
      insights: [`Fixed purchases buy more shares when prices are low, so your average cost (${$(r.averageCost)}) is at or below the average price (${$(r.averagePrice)}).`],
      warnings: [],
    };
  },
  assumptions: ['Fractional shares are allowed; commissions and taxes are not included.', 'Prices are entered by you; no historical market data is provided.'],
  glossary: ['roi'],
});

/* -------------------------------------------------------------------------- */
/*                          9.13 Dividend income                              */
/* -------------------------------------------------------------------------- */

type DividendValues = { shares: number; annualDividendPerShare: number; paymentsPerYear: string; sharePrice: number; years: number; reinvest: boolean; dividendGrowth: number; priceGrowth: number };

export const dividendCalculator = defineCalculator<DividendValues>({
  id: 'dividend',
  title: 'Dividend Income',
  shortTitle: 'Dividends',
  description: 'Estimate dividend income now and over time, with optional reinvestment.',
  category: 'savings',
  icon: 'gift',
  keywords: ['dividend', 'dividend income', 'drip', 'dividend yield', 'passive income'],
  version: 1,
  sections: [
    {
      fields: [
        number('shares', 'Shares owned', { max: 1e9 }),
        currency('annualDividendPerShare', 'Annual dividend per share'),
        select('paymentsPerYear', 'Paid', [['12', 'Monthly'], ['4', 'Quarterly'], ['2', 'Semiannually'], ['1', 'Annually']], { display: 'segmented' }),
        currency('sharePrice', 'Share price', { optional: true }),
      ],
    },
    {
      title: 'Projection (assumptions)',
      fields: [
        integer('years', 'Years', { min: 1, max: 60, suffix: 'years' }),
        toggle('reinvest', 'Reinvest dividends'),
        percent('dividendGrowth', 'Assumed dividend growth per year', { min: -50, max: 50, optional: true }),
        percent('priceGrowth', 'Assumed share price growth per year', { min: -50, max: 50, optional: true }),
      ],
    },
  ],
  defaults: () => ({ shares: 200, annualDividendPerShare: 3.2, paymentsPerYear: '4', sharePrice: 80, years: 10, reinvest: true, dividendGrowth: 4, priceGrowth: 3 }),
  compute: (v) => {
    const r = calculateDividends({ ...v, paymentsPerYear: Number(v.paymentsPerYear) });
    return {
      primary: metric('Annual dividend income', r.annualIncome, 'currency', { caption: `${$(r.monthlyEquivalent)} per month on average` }),
      metrics: [
        metric('Per payment', r.perPayment),
        metric('Dividend yield', r.yieldOnPrice ?? '—', r.yieldOnPrice !== null ? 'percent' : 'text'),
        metric(`Projected income in year ${v.years}`, r.finalAnnualIncome, 'currency', { tone: 'primary' }),
        metric('Total dividends (projection)', r.totalDividends),
      ],
      sections: [{ title: 'Projection', rows: [metric('Ending shares', r.finalShares, 'number', { digits: 2 }), metric('Ending position value', r.finalValue ?? '—', r.finalValue !== null ? 'currency' : 'text')] }],
      charts: [{ kind: 'bar', title: 'Dividends by year', format: 'currencyWhole', categories: r.years.map((y) => String(y.year)), series: [{ name: 'Dividends', values: r.years.map((y) => y.dividends) }] }],
      tables: [],
      insights: [],
      warnings: ['Dividends are not guaranteed. Companies can cut or suspend them, and growth rates here are your assumptions.'],
    };
  },
  assumptions: ['Current income uses the dividend you entered; projections apply your assumed growth rates.', 'Taxes on dividends are not included.'],
});

/* -------------------------------------------------------------------------- */
/*                                9.14 CD                                     */
/* -------------------------------------------------------------------------- */

type CdValues = { deposit: number; rateType: string; rate: number; termMonths: number; compounding: string; withdrawalMonth: number; penaltyMonths: number };

export const cdCalculator = defineCalculator<CdValues>({
  id: 'cd',
  title: 'CD Calculator',
  shortTitle: 'CD',
  description: 'Calculate CD maturity value and interest, with the APY/APR difference handled correctly.',
  category: 'savings',
  icon: 'lock',
  keywords: ['cd', 'certificate of deposit', 'cd rates', 'apy', 'early withdrawal penalty'],
  version: 1,
  sections: [
    {
      fields: [
        currency('deposit', 'Deposit'),
        select('rateType', 'Rate entered is', [['apy', 'APY'], ['apr', 'Interest rate (APR)']], { display: 'segmented', help: 'APY already includes compounding. Banks usually advertise APY for CDs.' }),
        percent('rate', 'Rate', { max: 30 }),
        duration('termMonths', 'Term'),
        select('compounding', 'Compounding', COMPOUNDING.filter(([k]) => k !== 'continuously'), { display: 'chips' }),
      ],
    },
    {
      title: 'Early withdrawal (optional)',
      collapsed: true,
      fields: [integer('withdrawalMonth', 'Withdraw after month', { optional: true, max: 600 }), number('penaltyMonths', 'Penalty (months of interest)', { optional: true, max: 60, help: 'Issuer-specific. Check your account agreement.' })],
    },
  ],
  defaults: () => ({ deposit: 10000, rateType: 'apy', rate: 4.25, termMonths: 12, compounding: 'daily', withdrawalMonth: 0, penaltyMonths: 3 }),
  compute: (v) => {
    const r = calculateCd({ ...v, rateType: v.rateType as 'apy' | 'apr', compounding: v.compounding as 'daily' });
    return {
      primary: metric('Value at maturity', r.maturityValue, 'currency', { caption: `After ${dur(v.termMonths)}` }),
      metrics: [metric('Interest earned', r.interestEarned, 'currency', { tone: 'positive' }), metric('APY', r.apy, 'percent', { digits: 3 }), metric('Equivalent interest rate (APR)', r.nominalRate, 'percent', { digits: 3 })],
      sections: r.earlyWithdrawal
        ? [
            {
              title: `Withdraw after month ${v.withdrawalMonth}`,
              rows: [metric('Value before penalty', r.earlyWithdrawal.valueBeforePenalty), metric('Estimated penalty', -r.earlyWithdrawal.penalty)],
              total: metric('Net value', r.earlyWithdrawal.netValue),
              note: r.earlyWithdrawal.netGain < 0 ? 'The penalty would reduce your original deposit.' : undefined,
            },
          ]
        : [],
      charts: [],
      tables: [],
      insights: [`${v.rateType === 'apy' ? 'An APY' : 'An interest rate'} of ${pct(v.rate, 3)} with ${v.compounding} compounding is ${v.rateType === 'apy' ? `an interest rate of ${pct(r.nominalRate, 3)}` : `an APY of ${pct(r.apy, 3)}`}.`],
      warnings: [],
    };
  },
  formula: 'Maturity = deposit × (1 + APY)^(months ÷ 12). APY = (1 + APR ÷ m)^m − 1.',
  assumptions: ['Interest stays in the CD until maturity.', 'Penalty is modeled as simple interest on the deposit for the number of months you enter.'],
  glossary: ['apy', 'apr'],
});

/* -------------------------------------------------------------------------- */
/*              9.15 High-yield savings / 9.16 Emergency fund                 */
/* -------------------------------------------------------------------------- */

type SavingsValues = { openingBalance: number; apy: number; monthlyDeposit: number; monthlyWithdrawal: number; months: number };

export const savingsCalculator = defineCalculator<SavingsValues>({
  id: 'high-yield-savings',
  title: 'High-Yield Savings',
  shortTitle: 'Savings Account',
  description: 'Project a savings account balance with monthly deposits, withdrawals, and APY.',
  category: 'savings',
  icon: 'piggyBank',
  keywords: ['high yield savings', 'hysa', 'savings account', 'apy', 'savings calculator'],
  version: 1,
  popular: true,
  sections: [{ fields: [currency('openingBalance', 'Opening balance', { optional: true }), percent('apy', 'APY', { max: 30 }), currency('monthlyDeposit', 'Monthly deposit', { optional: true }), currency('monthlyWithdrawal', 'Monthly withdrawal', { optional: true }), duration('months', 'Time period')] }],
  defaults: () => ({ openingBalance: 5000, apy: 4, monthlyDeposit: 300, monthlyWithdrawal: 0, months: 36 }),
  compute: (v) => {
    const r = calculateSavings(v);
    const step = r.months.length > 60 ? 12 : 1;
    const pts = r.months.filter((m, i) => (i + 1) % step === 0 || i === r.months.length - 1);
    return {
      primary: metric('Projected balance', r.endingBalance, 'currency', { caption: `After ${dur(v.months)} at a constant ${pct(v.apy)} APY` }),
      metrics: [metric('Interest earned', r.interestEarned, 'currency', { tone: 'positive' }), metric('Total deposits', r.totalDeposits), metric('Total withdrawals', r.totalWithdrawals)],
      sections: [],
      charts: [{ kind: 'line', title: 'Balance', format: 'currencyWhole', area: true, xTitle: 'Month', xLabels: ['0', ...pts.map((m) => String(m.month))], series: [{ name: 'Balance', values: [v.openingBalance, ...pts.map((m) => m.balance)] }] }],
      tables: [],
      insights: [],
      warnings: r.depletedMonth ? [`Withdrawals empty the account in month ${r.depletedMonth}.`] : ['Savings APYs are variable and can change at any time.'],
    };
  },
  assumptions: ['APY is held constant and converted to a monthly rate: (1 + APY)^(1/12) − 1.', 'Deposits and withdrawals happen at month end.'],
  glossary: ['apy'],
});

type EmergencyValues = { monthlyExpenses: number; coverageMonths: number; currentSavings: number; monthlySavings: number; apy: number; targetMonths: number };

export const emergencyFundCalculator = defineCalculator<EmergencyValues>({
  id: 'emergency-fund',
  title: 'Emergency Fund',
  shortTitle: 'Emergency Fund',
  description: 'Set an emergency fund target based on your expenses and see how long it will take to build.',
  category: 'savings',
  icon: 'umbrella',
  keywords: ['emergency fund', 'rainy day fund', 'safety net', 'how many months'],
  version: 1,
  actions: ['trackGoal'],
  sections: [
    {
      fields: [
        currency('monthlyExpenses', 'Essential monthly expenses'),
        integer('coverageMonths', 'Months of expenses to cover', { min: 1, max: 36 }),
        currency('currentSavings', 'Current emergency savings', { optional: true }),
        currency('monthlySavings', 'Amount you can save monthly', { optional: true }),
        percent('apy', 'Savings APY', { max: 20, optional: true }),
        duration('targetMonths', 'Reach the goal within'),
      ],
    },
  ],
  defaults: () => ({ monthlyExpenses: 3500, coverageMonths: 6, currentSavings: 4000, monthlySavings: 500, apy: 4, targetMonths: 24 }),
  compute: (v) => {
    const r = calculateEmergencyFund({ ...v, startDate: today() });
    return {
      primary: metric('Emergency fund target', r.target, 'currency', { caption: `${v.coverageMonths} months of essential expenses` }),
      metrics: [
        metric('Shortfall', r.shortfall, 'currency', { tone: r.shortfall > 0 ? 'warning' : 'positive' }),
        metric('Months until target', r.monthsUntilTarget ?? 'Not reached', r.monthsUntilTarget !== null ? 'months' : 'text'),
        metric(`Needed per month (${dur(v.targetMonths)})`, r.requiredMonthly ?? 0),
        metric('Coverage today', r.coverageNow, 'number', { digits: 1, hint: 'months' }),
      ],
      sections: [],
      charts: [],
      tables: [],
      insights: [r.targetDate ? `Saving ${$(v.monthlySavings)} per month reaches the target around ${fmtDate(r.targetDate)}.` : 'Increase monthly savings to reach the target.'],
      warnings: [],
    };
  },
  assumptions: ['The number of months is your choice; there is no single correct target for every household.', 'Expenses and APY are held constant.'],
  glossary: ['apy'],
});

/* -------------------------------------------------------------------------- */
/*                         9.17 College savings                               */
/* -------------------------------------------------------------------------- */

type CollegeValues = { childAge: number; collegeAge: number; yearsInCollege: number; currentSavings: number; annualCostToday: number; costInflation: number; monthlyContribution: number; expectedReturn: number; coveragePercent: number; use529Label: boolean };

export const collegeCalculator = defineCalculator<CollegeValues>({
  id: 'college-savings',
  title: 'College Savings Planner',
  shortTitle: 'College Savings',
  description: 'Estimate future college costs and the monthly savings needed to cover them.',
  category: 'savings',
  icon: 'graduation',
  keywords: ['college savings', '529', 'education savings', 'tuition', 'save for college'],
  version: 1,
  sections: [
    { title: 'Child', fields: [integer('childAge', "Child's current age", { max: 25 }), integer('collegeAge', 'Age when college starts', { min: 1, max: 30 }), integer('yearsInCollege', 'Years of college', { min: 1, max: 8 })] },
    { title: 'Costs', fields: [currency('annualCostToday', 'Annual cost in today’s dollars'), percent('costInflation', 'Education cost inflation', { max: 15 }), percent('coveragePercent', 'Share of cost you plan to cover', { min: 1, max: 100 })] },
    {
      title: 'Savings',
      fields: [
        currency('currentSavings', 'Current savings', { optional: true }),
        currency('monthlyContribution', 'Monthly contribution', { optional: true }),
        percent('expectedReturn', 'Expected annual return', { min: -20, max: 20 }),
        toggle('use529Label', 'Label this plan as a 529 account', { description: 'For your own organization only.' }),
      ],
    },
  ],
  defaults: () => ({ childAge: 5, collegeAge: 18, yearsInCollege: 4, currentSavings: 10000, annualCostToday: 28000, costInflation: 4, monthlyContribution: 300, expectedReturn: 6, coveragePercent: 100, use529Label: true }),
  validate: (v) => (v.collegeAge < v.childAge ? [{ path: 'collegeAge', message: "College starting age must be at or after the child's current age." }] : []),
  compute: (v) => {
    const r = calculateCollege(v);
    return {
      primary: metric('Funding target at college start', r.fundingTarget, 'currency', { caption: `${v.yearsInCollege} years of college in ${r.yearsUntilCollege} years` }),
      metrics: [
        metric('Projected savings', r.projectedSavings, 'currency', { tone: 'primary' }),
        metric('Funding gap', r.fundingGap, 'currency', { tone: r.fundingGap > 0 ? 'warning' : 'positive' }),
        metric('Monthly contribution needed', r.requiredMonthly),
        metric('Total cost (future dollars)', r.totalNominalCost),
      ],
      sections: [{ title: 'Estimated cost by year', rows: r.costByYear.map((c) => metric(`Year ${c.year} (age ${c.age})`, c.cost)) }],
      charts: [{ kind: 'line', title: v.use529Label ? '529 plan balance (projected)' : 'Savings balance (projected)', format: 'currencyWhole', area: true, xTitle: 'Age', xLabels: r.savingsByYear.map((s) => String(s.age)), series: [{ name: 'Savings', values: r.savingsByYear.map((s) => s.balance) }] }],
      tables: [],
      insights: [r.fundingGap > 0 ? `Contributing ${$(r.requiredMonthly)} per month (vs. ${$(v.monthlyContribution)} today) would close the gap.` : 'Your plan is projected to cover the target.'],
      warnings: v.use529Label ? ['The 529 label is for organization only. DimeScope does not model 529 tax treatment, qualified-expense rules, or financial-aid effects.'] : [],
    };
  },
  assumptions: [A.projections, 'The target is the value at college start of each year’s inflated cost, assuming remaining savings keep earning the return during college.', 'Financial aid, scholarships, and taxes are not included.'],
});

/* -------------------------------------------------------------------------- */
/*                       9.5 – 9.8 Retirement                                 */
/* -------------------------------------------------------------------------- */

type RetirementValues = {
  currentAge: number;
  retirementAge: number;
  planToAge: number;
  currentSavings: number;
  monthlyContribution: number;
  contributionGrowth: number;
  preRetirementReturn: number;
  postRetirementReturn: number;
  inflation: number;
  desiredAnnualSpending: number;
  otherAnnualIncome: number;
};

export const retirementCalculator = defineCalculator<RetirementValues>({
  id: 'retirement',
  title: 'Retirement Planner',
  shortTitle: 'Retirement',
  description: 'Project retirement savings and compare them with the nest egg your spending goal may require.',
  category: 'retirement',
  icon: 'sun',
  keywords: ['retirement', 'retire', 'nest egg', 'retirement savings', 'retirement calculator', 'pension', 'retirment'],
  version: 1,
  popular: true,
  sections: [
    { title: 'Timeline', fields: [integer('currentAge', 'Current age', { min: 14, max: 100 }), integer('retirementAge', 'Retirement age', { min: 30, max: 100 }), integer('planToAge', 'Plan income through age', { min: 40, max: 120 })] },
    {
      title: 'Savings',
      fields: [
        currency('currentSavings', 'Current retirement savings', { optional: true }),
        currency('monthlyContribution', 'Monthly contribution', { optional: true }),
        percent('contributionGrowth', 'Increase contributions each year', { max: 20, optional: true }),
        percent('preRetirementReturn', 'Return before retirement', { min: -20, max: 20 }),
        percent('postRetirementReturn', 'Return during retirement', { min: -20, max: 20 }),
      ],
    },
    {
      title: 'Spending goal (today’s dollars)',
      fields: [currency('desiredAnnualSpending', 'Desired annual spending'), currency('otherAnnualIncome', 'Other annual income (e.g. Social Security estimate)', { optional: true }), percent('inflation', 'Assumed inflation', { max: 15 })],
    },
  ],
  defaults: () => ({ currentAge: 35, retirementAge: 67, planToAge: 92, currentSavings: 75000, monthlyContribution: 800, contributionGrowth: 2, preRetirementReturn: 6, postRetirementReturn: 4.5, inflation: 2.5, desiredAnnualSpending: 60000, otherAnnualIncome: 24000 }),
  validate: (v) => [
    ...(v.retirementAge < v.currentAge ? [{ path: 'retirementAge', message: 'Retirement age must be at or after your current age.' }] : []),
    ...(v.planToAge <= v.retirementAge ? [{ path: 'planToAge', message: 'Plan-through age must be after retirement age.' }] : []),
  ],
  compute: (v) => {
    const r = calculateRetirement(v);
    const ok = r.gap <= 0;
    return {
      primary: metric('Projected savings at retirement', r.projectedSavings, 'currency', { caption: `${$(r.projectedSavingsTodaysDollars)} in today’s dollars at age ${v.retirementAge}` }),
      metrics: [
        metric('Estimated amount needed', r.requiredSavings),
        metric(ok ? 'Projected surplus' : 'Projected gap', ok ? r.surplus : r.gap, 'currency', { tone: ok ? 'positive' : 'negative' }),
        metric('Monthly contribution needed', r.requiredMonthlyContribution, 'currency', { tone: 'primary' }),
        metric('Savings last until', r.depletionAge ? `Age ${r.depletionAge}` : `Age ${v.planToAge}+`, 'text', { tone: r.depletionAge ? 'warning' : 'positive' }),
      ],
      sections: [
        {
          title: 'Retirement income need',
          rows: [
            metric('Desired spending (today’s $)', v.desiredAnnualSpending),
            metric('Less other income (today’s $)', -v.otherAnnualIncome),
            metric(`First-year withdrawal at ${v.retirementAge} (future $)`, r.firstYearWithdrawalNominal),
            metric('Years of retirement income', r.retirementYears, 'integer'),
          ],
        },
        { title: 'Contributions', rows: [metric('Total future contributions', r.totalContributions), metric('Years until retirement', r.yearsToRetirement, 'integer')] },
      ],
      charts: [
        {
          kind: 'line',
          title: 'Projected balance by age',
          format: 'currencyWhole',
          area: true,
          xTitle: 'Age',
          xLabels: [String(v.currentAge), ...r.timeline.map((t) => String(t.age))],
          series: [
            { name: 'Balance (future $)', values: [v.currentSavings, ...r.timeline.map((t) => t.balance)] },
            { name: 'Balance (today’s $)', values: [v.currentSavings, ...r.timeline.map((t) => t.balanceTodaysDollars)], dashed: true },
          ],
        },
      ],
      tables: [
        {
          id: 'retirement',
          title: 'Retirement timeline',
          previewRows: 10,
          columns: [
            { key: 'age', label: 'Age', format: 'integer' },
            { key: 'phase', label: 'Phase', format: 'text' },
            { key: 'contributions', label: 'Contributions', format: 'currencyWhole' },
            { key: 'withdrawals', label: 'Withdrawals', format: 'currencyWhole' },
            { key: 'balance', label: 'Balance', format: 'currencyWhole' },
            { key: 'balanceTodaysDollars', label: 'Today’s $', format: 'currencyWhole' },
          ],
          rows: r.timeline.map((t) => ({ ...t })),
        },
      ],
      insights: [
        ok
          ? `Under these assumptions your savings are projected to fund withdrawals through age ${v.planToAge}.`
          : `To close the projected gap, contributions of about ${$(r.requiredMonthlyContribution)} per month would be needed (vs. ${$(v.monthlyContribution)} today), or you could adjust retirement age or spending.`,
      ],
      warnings: ['Projections are hypothetical and not guaranteed. Investment returns, inflation, taxes, and Social Security benefits will differ from these assumptions.'],
    };
  },
  formula: 'Needed at retirement = Σ withdrawal × (1 + inflation)^t ÷ (1 + return)^t over each retirement year, with withdrawals at the start of each year.',
  assumptions: [A.projections, 'Spending and other income are entered in today’s dollars and grow with inflation.', 'Taxes on withdrawals, required minimum distributions, and fees are not modeled.'],
  glossary: ['inflation', 'compound-interest'],
});

type FourOneKValues = { annualSalary: number; employeePercent: number; matchPercent: number; matchLimitPercent: number; employerNonElectivePercent: number; currentBalance: number; years: number; annualReturn: number; salaryGrowth: number; age: number };

export const fourOhOneKCalculator = defineCalculator<FourOneKValues>({
  id: '401k',
  title: '401(k) Contribution Calculator',
  shortTitle: '401(k)',
  description: 'Project your 401(k) with your contributions, your employer match, and salary growth.',
  category: 'retirement',
  icon: 'briefcase',
  keywords: ['401k', '401(k)', 'employer match', '403b', 'retirement plan', 'company match', '401 k'],
  version: 1,
  popular: true,
  sections: [
    { title: 'You', fields: [currency('annualSalary', 'Annual salary'), percent('employeePercent', 'Your contribution (% of salary)', { max: 100 }), integer('age', 'Your age', { min: 14, max: 100 })] },
    {
      title: 'Employer',
      description: 'Example: "50% match on the first 6% of pay" → match 50%, up to 6%.',
      fields: [percent('matchPercent', 'Employer match rate', { max: 200, optional: true }), percent('matchLimitPercent', 'Matched up to (% of salary)', { max: 100, optional: true }), percent('employerNonElectivePercent', 'Other employer contribution (% of salary)', { max: 25, optional: true })],
    },
    { title: 'Projection', fields: [currency('currentBalance', 'Current balance', { optional: true }), integer('years', 'Years until retirement', { min: 1, max: 60 }), percent('annualReturn', 'Assumed annual return', { min: -20, max: 20 }), percent('salaryGrowth', 'Annual salary growth', { max: 20, optional: true })] },
  ],
  defaults: () => ({ annualSalary: 85000, employeePercent: 8, matchPercent: 50, matchLimitPercent: 6, employerNonElectivePercent: 0, currentBalance: 40000, years: 30, annualReturn: 6, salaryGrowth: 3, age: 35 }),
  compute: (v) => {
    const r = calculate401k(v);
    const limits = getRetirementLimits(LATEST_TAX_YEAR);
    const warnings: string[] = [];
    if (limits) {
      const catchUp = v.age >= 60 && v.age <= 63 ? limits.catchUp60to63 : v.age >= 50 ? limits.catchUp50 : 0;
      const cap = limits.electiveDeferral + catchUp;
      if (r.employeeAnnual > cap) warnings.push(`Your planned ${$(r.employeeAnnual)} exceeds the ${limits.taxYear} employee deferral limit of ${$(cap)}${catchUp ? ' including catch-up' : ''} (${limits.source}). Projections are not capped.`);
    }
    return {
      primary: metric('Projected balance', r.projectedBalance, 'currency', { caption: `In ${v.years} years at a hypothetical ${pct(v.annualReturn, 1)} return` }),
      metrics: [
        metric('Your annual contribution', r.employeeAnnual),
        metric('Employer match (year 1)', r.employerMatchAnnual, 'currency', { tone: 'positive' }),
        metric('Total annual contribution', r.totalAnnual),
        metric('Match left on the table', r.matchLeftOnTable, 'currency', { tone: r.matchLeftOnTable > 0 ? 'warning' : 'neutral' }),
      ],
      sections: [
        { title: 'Over the projection', rows: [metric('Your contributions', r.totalEmployee), metric('Employer contributions', r.totalEmployer), metric('Investment growth', r.totalGrowth)], total: metric('Projected balance', r.projectedBalance) },
        ...(limits ? [{ title: `${limits.taxYear} IRS limits (reference)`, note: `Source: ${limits.source}. Limits are indexed and change each year.`, rows: [metric('Employee elective deferral', limits.electiveDeferral), metric('Catch-up, age 50+', limits.catchUp50), metric('Catch-up, ages 60–63', limits.catchUp60to63)] }] : []),
      ],
      charts: [{ kind: 'line', title: 'Projected balance', format: 'currencyWhole', area: true, xTitle: 'Year', xLabels: r.years.map((y) => String(y.year)), series: [{ name: 'Balance', values: r.years.map((y) => y.balance) }] }],
      tables: [],
      insights: r.matchLeftOnTable > 0 ? [`Raising your contribution to ${pct(v.matchLimitPercent, 0)} would capture an extra ${$(r.matchLeftOnTable)} per year in employer match.`] : ['You are contributing enough to receive the full employer match.'],
      warnings,
    };
  },
  assumptions: [A.projections, 'Contributions are spread evenly across the year.', 'Vesting schedules, fees, taxes, and plan-specific rules are not modeled.'],
});

type IraValues = { accountType: string; initialBalance: number; annualContribution: number; contributionTiming: string; years: number; annualReturn: number };

export const iraCalculator = defineCalculator<IraValues>({
  id: 'ira',
  title: 'IRA & Roth IRA Growth',
  shortTitle: 'IRA / Roth',
  description: 'Project Traditional or Roth IRA growth from annual contributions.',
  category: 'retirement',
  icon: 'landmark',
  keywords: ['ira', 'roth ira', 'traditional ira', 'individual retirement account', 'backdoor roth'],
  version: 1,
  sections: [
    {
      fields: [
        select('accountType', 'Account type (label)', [['roth', 'Roth IRA'], ['traditional', 'Traditional IRA']], { display: 'segmented' }),
        currency('initialBalance', 'Current balance', { optional: true }),
        currency('annualContribution', 'Annual contribution', { optional: true }),
        select('contributionTiming', 'Contribute at', [['beginning', 'Start of year'], ['end', 'End of year']], { display: 'segmented' }),
        integer('years', 'Years', { min: 1, max: 80 }),
        percent('annualReturn', 'Assumed annual return', { min: -20, max: 20 }),
      ],
    },
  ],
  defaults: () => ({ accountType: 'roth', initialBalance: 10000, annualContribution: 7000, contributionTiming: 'beginning', years: 25, annualReturn: 6 }),
  compute: (v) => {
    const r = calculateIra({ ...v, contributionTiming: v.contributionTiming as 'beginning' | 'end' });
    const limits = getRetirementLimits(LATEST_TAX_YEAR);
    return {
      primary: metric(`Projected ${v.accountType === 'roth' ? 'Roth IRA' : 'Traditional IRA'} value`, r.projectedValue, 'currency', { caption: `After ${v.years} years at a hypothetical ${pct(v.annualReturn, 1)}` }),
      metrics: [metric('Total contributions', r.totalContributions), metric('Total growth', r.totalGrowth, 'currency', { tone: toneFor(r.totalGrowth) })],
      sections: limits ? [{ title: `${limits.taxYear} contribution limit (reference)`, note: `${limits.source}. Eligibility and deductibility depend on income, filing status, and workplace plan coverage.`, rows: [metric('IRA limit', limits.iraLimit), metric('Catch-up, age 50+', limits.iraCatchUp50)] }] : [],
      charts: [{ kind: 'line', title: 'Projected value', format: 'currencyWhole', area: true, xTitle: 'Year', xLabels: r.years.map((y) => String(y.year)), series: [{ name: 'Value', values: r.years.map((y) => y.balance) }, { name: 'Contributions', values: r.years.map((y) => y.contributions), dashed: true }] }],
      tables: [],
      insights: [],
      warnings: ['Growth projections do not determine whether you are eligible to contribute or deduct contributions. Roth income limits and withdrawal rules depend on current law and your circumstances.'],
    };
  },
  assumptions: [A.projections, 'Account type is a label only: the projection is the same before taxes. Taxes on contributions or withdrawals are not modeled.'],
});

type FireValues = { annualExpenses: number; currentInvestments: number; annualContributions: number; nominalReturn: number; inflation: number; withdrawalRate: number };

export const fireCalculator = defineCalculator<FireValues>({
  id: 'fire',
  title: 'FIRE Calculator',
  shortTitle: 'FIRE',
  description: 'Financial Independence, Retire Early: estimate your FI number and years to reach it.',
  category: 'retirement',
  icon: 'flame',
  keywords: ['fire', 'financial independence', 'retire early', 'fi number', '4% rule', 'lean fire', 'fat fire'],
  version: 1,
  sections: [
    {
      fields: [
        currency('annualExpenses', 'Annual expenses'),
        currency('currentInvestments', 'Current investments', { optional: true }),
        currency('annualContributions', 'Annual contributions', { optional: true }),
        percent('nominalReturn', 'Expected return (nominal)', { min: -20, max: 20 }),
        percent('inflation', 'Inflation', { max: 15 }),
        percent('withdrawalRate', 'Withdrawal rate you choose', { min: 0.5, max: 10, help: 'There is no universally safe withdrawal rate. Lower rates are more conservative.' }),
      ],
    },
  ],
  defaults: () => ({ annualExpenses: 50000, currentInvestments: 150000, annualContributions: 30000, nominalReturn: 7, inflation: 2.5, withdrawalRate: 4 }),
  compute: (v) => {
    const r = calculateFire(v);
    return {
      primary: metric('Financial independence target', r.targetAmount, 'currency', { caption: `${$(v.annualExpenses)} ÷ ${pct(v.withdrawalRate, 1)} (today’s dollars)` }),
      metrics: [
        metric('Years to target', r.yearsToTarget ?? 'Not within 100 years', r.yearsToTarget !== null ? 'integer' : 'text', { tone: 'primary' }),
        metric('Progress', r.progressPercent, 'percent', { digits: 1 }),
        metric('Savings rate', r.savingsRate, 'percent', { digits: 1 }),
        metric('Real return used', r.realReturn, 'percent', { digits: 2 }),
      ],
      sections: [
        { title: 'Withdrawal-rate sensitivity', rows: r.sensitivity.map((s) => metric(`${pct(s.withdrawalRate, 1)} → ${$(s.target)}`, s.yearsToTarget ?? 'Not reached', s.yearsToTarget !== null ? 'integer' : 'text', { hint: 'years' })) },
        { title: 'Return sensitivity', rows: r.returnSensitivity.map((s) => metric(`${pct(s.nominalReturn, 1)} nominal return`, s.yearsToTarget ?? 'Not reached', s.yearsToTarget !== null ? 'integer' : 'text', { hint: 'years' })) },
      ],
      charts: [
        {
          kind: 'line',
          title: 'Progress toward FI (today’s dollars)',
          format: 'currencyWhole',
          xTitle: 'Year',
          xLabels: r.years.map((y) => String(y.year)),
          series: [
            { name: 'Investments', values: r.years.map((y) => y.balance) },
            { name: 'FI target', values: r.years.map((y) => y.target), dashed: true },
          ],
        },
      ],
      tables: [],
      insights: r.yearsToTarget !== null ? [`At a ${pct(r.savingsRate, 0)} savings rate you could reach your FI target in about ${r.yearsToTarget} years under these assumptions.`] : [],
      warnings: ['Withdrawal rates are your assumption, not a guarantee. Market sequence risk, taxes, and healthcare costs can change outcomes.'],
    };
  },
  formula: 'FI target = annual expenses ÷ withdrawal rate. Growth uses the real return (1 + nominal) ÷ (1 + inflation) − 1, so all values are in today’s dollars.',
  assumptions: [A.projections, 'Contributions are made at the end of each year and held constant in today’s dollars.'],
  glossary: ['inflation', 'compound-interest'],
});

export const savingsCalculators = [
  compoundInterestCalculator,
  recurringInvestmentCalculator,
  lumpSumCalculator,
  investmentGoalCalculator,
  savingsCalculator,
  cdCalculator,
  emergencyFundCalculator,
  collegeCalculator,
  inflationCalculator,
  realReturnCalculator,
  roiCalculator,
  cagrCalculator,
  dcaCalculator,
  dividendCalculator,
  ruleOf72Calculator,
];

export const retirementCalculators = [retirementCalculator, fourOhOneKCalculator, iraCalculator, fireCalculator];

