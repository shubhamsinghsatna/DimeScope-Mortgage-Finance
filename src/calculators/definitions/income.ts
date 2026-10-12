import { FILING_STATUS_LABEL, type FilingStatus, LATEST_TAX_YEAR, STATES, SUPPORTED_TAX_YEARS, TAX_RULES_LAST_UPDATED, TAX_RULES_VERSION, getFederalRules } from '@/domain/assumptions/taxRules';
import { type PayPeriod, calculateOvertime, calculateRaise, calculateStateTax, calculateTakeHome, convertSalary, projectIncome } from '@/domain/calculations/income';
import { calculateFederalTax, calculateSelfEmployment } from '@/domain/calculations/tax';
import { formatDate } from '@/domain/formatting/format';

import { currency, integer, number, percent, select, toggle } from '../fields';
import { $, A, metric, pct, toneFor } from '../present';
import { defineCalculator } from '../types';

const FILING_OPTIONS = (Object.keys(FILING_STATUS_LABEL) as FilingStatus[]).map((k) => [k, FILING_STATUS_LABEL[k]] as [string, string]);
const YEAR_OPTIONS = SUPPORTED_TAX_YEARS.map((y) => [String(y), String(y)] as [string, string]);
const rulesNote = `Federal rule data v${TAX_RULES_VERSION}, last updated ${formatDate(TAX_RULES_LAST_UPDATED)}.`;

/* -------------------------------------------------------------------------- */
/*                          10.1 Salary ↔ hourly                              */
/* -------------------------------------------------------------------------- */

type SalaryValues = { amount: number; period: string; hoursPerWeek: number; paidWeeksPerYear: number };

export const salaryCalculator = defineCalculator<SalaryValues>({
  id: 'salary-hourly',
  title: 'Salary to Hourly',
  shortTitle: 'Salary ↔ Hourly',
  description: 'Convert between annual salary, monthly, biweekly, weekly, and hourly pay.',
  category: 'income',
  icon: 'clock',
  keywords: ['salary to hourly', 'hourly to salary', 'wage', 'pay rate', 'annual salary', 'paycheck'],
  version: 1,
  popular: true,
  sections: [
    {
      fields: [
        currency('amount', 'Pay amount'),
        select('period', 'Per', [['annual', 'Year'], ['monthly', 'Month'], ['semimonthly', 'Semi-month'], ['biweekly', '2 weeks'], ['weekly', 'Week'], ['hourly', 'Hour']], { display: 'chips' }),
        number('hoursPerWeek', 'Hours per week', { min: 1, max: 168 }),
        number('paidWeeksPerYear', 'Paid weeks per year', { min: 1, max: 52, help: 'Use 52 if vacation and holidays are paid. Reduce it for unpaid time off.' }),
      ],
    },
  ],
  defaults: () => ({ amount: 75000, period: 'annual', hoursPerWeek: 40, paidWeeksPerYear: 52 }),
  compute: (v) => {
    const r = convertSalary({ ...v, period: v.period as PayPeriod });
    return {
      primary: v.period === 'hourly' ? metric('Annual equivalent', r.annual) : metric('Hourly equivalent', r.hourly, 'currencyCents'),
      metrics: [metric('Annual', r.annual), metric('Monthly', r.monthly), metric('Semi-monthly', r.semimonthly), metric('Biweekly', r.biweekly), metric('Weekly', r.weekly), metric('Daily (5-day week)', r.daily), metric('Hourly', r.hourly, 'currencyCents')],
      sections: [],
      charts: [],
      tables: [],
      insights: [`Based on ${r.paidHoursPerYear.toLocaleString('en-US')} paid hours per year (${v.hoursPerWeek} hours × ${v.paidWeeksPerYear} weeks).`],
      warnings: [],
    };
  },
  assumptions: ['Gross pay before taxes and deductions.', 'Monthly = annual ÷ 12; biweekly = annual ÷ 26; semi-monthly = annual ÷ 24.'],
});

/* -------------------------------------------------------------------------- */
/*                              10.2 Overtime                                 */
/* -------------------------------------------------------------------------- */

type OvertimeValues = { hourlyRate: number; regularHours: number; overtimeHours: number; overtimeMultiplier: number; doubleTimeHours: number; doubleTimeMultiplier: number };

export const overtimeCalculator = defineCalculator<OvertimeValues>({
  id: 'overtime',
  title: 'Overtime Pay',
  shortTitle: 'Overtime',
  description: 'Calculate regular, overtime, and double-time pay using the multipliers that apply to you.',
  category: 'income',
  icon: 'timer',
  keywords: ['overtime', 'time and a half', 'double time', 'ot pay'],
  version: 1,
  sections: [
    {
      fields: [
        currency('hourlyRate', 'Regular hourly rate'),
        number('regularHours', 'Regular hours', { max: 168 }),
        number('overtimeHours', 'Overtime hours', { max: 168, optional: true }),
        number('overtimeMultiplier', 'Overtime multiplier', { min: 1, max: 5, help: 'Overtime rules differ by job, state, and exemption status. Enter the multiplier that applies to you.' }),
        number('doubleTimeHours', 'Double-time hours', { max: 168, optional: true }),
        number('doubleTimeMultiplier', 'Double-time multiplier', { min: 1, max: 5, visibleIf: (v) => Number(v.doubleTimeHours) > 0 }),
      ],
    },
  ],
  defaults: () => ({ hourlyRate: 24, regularHours: 40, overtimeHours: 6, overtimeMultiplier: 1.5, doubleTimeHours: 0, doubleTimeMultiplier: 2 }),
  compute: (v) => {
    const r = calculateOvertime(v);
    return {
      primary: metric('Total gross pay', r.totalPay, 'currencyCents', { caption: `${r.totalHours} hours` }),
      metrics: [metric('Regular pay', r.regularPay, 'currencyCents'), metric('Overtime pay', r.overtimePay, 'currencyCents', { hint: `${$(r.overtimeRate)}/hr` }), metric('Double-time pay', r.doubleTimePay, 'currencyCents'), metric('Effective hourly rate', r.effectiveHourly, 'currencyCents')],
      sections: [],
      charts: [{ kind: 'donut', title: 'Gross pay', format: 'currency', slices: [{ label: 'Regular', value: r.regularPay }, { label: 'Overtime', value: r.overtimePay }, { label: 'Double time', value: r.doubleTimePay }].filter((s) => s.value > 0) }],
      tables: [],
      insights: [],
      warnings: [],
    };
  },
  assumptions: ['Gross pay before taxes and deductions.'],
});

/* -------------------------------------------------------------------------- */
/*                        10.3 Take-home pay                                  */
/* -------------------------------------------------------------------------- */

type TakeHomeValues = {
  mode: string;
  grossPay: number;
  payPeriodsPerYear: string;
  preTaxRetirement: number;
  preTaxHealth: number;
  postTaxDeductions: number;
  federalWithholding: number;
  stateWithholding: number;
  localWithholding: number;
  calculateFica: boolean;
  socialSecurityManual: number;
  medicareManual: number;
  taxYear: string;
  filingStatus: string;
  stateRate: number;
  localRate: number;
};

const manual = (v: Record<string, unknown>) => v.mode === 'manual';

export const takeHomeCalculator = defineCalculator<TakeHomeValues>({
  id: 'take-home',
  title: 'Take-Home Pay Estimator',
  shortTitle: 'Take-Home Pay',
  description: 'Estimate net pay per paycheck from your withholding, or with a federal bracket-based estimate.',
  category: 'income',
  icon: 'wallet',
  keywords: ['take home pay', 'net pay', 'paycheck calculator', 'after tax income', 'withholding', 'fica'],
  version: 1,
  popular: true,
  sections: [
    {
      title: 'Paycheck',
      fields: [
        select('mode', 'Mode', [['manual', 'My withholding'], ['estimate', 'Estimate taxes']], { display: 'segmented', help: '"My withholding" uses amounts from your pay stub. "Estimate taxes" uses verified federal brackets and your state/local rate.' }),
        currency('grossPay', 'Gross pay per paycheck'),
        select('payPeriodsPerYear', 'Pay frequency', [['52', 'Weekly'], ['26', 'Biweekly'], ['24', 'Semi-monthly'], ['12', 'Monthly']], { display: 'chips' }),
      ],
    },
    {
      title: 'Deductions per paycheck',
      fields: [
        currency('preTaxRetirement', '401(k)/403(b) pre-tax', { optional: true, help: 'Reduces income tax but not Social Security/Medicare.' }),
        currency('preTaxHealth', 'Health, FSA, HSA (Section 125)', { optional: true, help: 'Usually reduces income tax and Social Security/Medicare.' }),
        currency('postTaxDeductions', 'After-tax deductions', { optional: true }),
      ],
    },
    {
      title: 'Taxes per paycheck',
      fields: [
        currency('federalWithholding', 'Federal income tax withheld', { optional: true, visibleIf: manual }),
        currency('stateWithholding', 'State income tax withheld', { optional: true, visibleIf: manual }),
        currency('localWithholding', 'Local income tax withheld', { optional: true, visibleIf: manual }),
        toggle('calculateFica', 'Calculate Social Security & Medicare', { visibleIf: manual }),
        currency('socialSecurityManual', 'Social Security withheld', { optional: true, visibleIf: (v) => manual(v) && !v.calculateFica }),
        currency('medicareManual', 'Medicare withheld', { optional: true, visibleIf: (v) => manual(v) && !v.calculateFica }),
        select('taxYear', 'Tax year', YEAR_OPTIONS, { display: 'segmented' }),
        select('filingStatus', 'Filing status', FILING_OPTIONS, { display: 'chips', visibleIf: (v) => !manual(v) }),
        percent('stateRate', 'State income tax rate (effective)', { optional: true, max: 20, visibleIf: (v) => !manual(v), help: 'Enter your estimated effective state rate. State brackets are not modeled.' }),
        percent('localRate', 'Local income tax rate (effective)', { optional: true, max: 10, visibleIf: (v) => !manual(v) }),
      ],
    },
  ],
  defaults: () => ({
    mode: 'estimate',
    grossPay: 3200,
    payPeriodsPerYear: '26',
    preTaxRetirement: 192,
    preTaxHealth: 85,
    postTaxDeductions: 0,
    federalWithholding: 280,
    stateWithholding: 120,
    localWithholding: 0,
    calculateFica: true,
    socialSecurityManual: 0,
    medicareManual: 0,
    taxYear: String(LATEST_TAX_YEAR),
    filingStatus: 'single',
    stateRate: 4,
    localRate: 0,
  }),
  compute: (v) => {
    const r = calculateTakeHome({ ...v, mode: v.mode as 'manual' | 'estimate', payPeriodsPerYear: Number(v.payPeriodsPerYear), taxYear: Number(v.taxYear), filingStatus: v.filingStatus as FilingStatus });
    return {
      primary: metric('Estimated take-home pay', r.netPay, 'currency', { caption: `Per paycheck · ${$(r.annualNet)} per year` }),
      metrics: [metric('Gross pay', r.gross), metric('Total deductions', r.totalDeductions), metric('Take-home share', r.netPercent, 'percent', { digits: 1 })],
      sections: [
        {
          title: 'Paycheck breakdown',
          rows: [
            metric('Gross pay', r.gross),
            metric('Federal income tax', -r.federal),
            metric('State income tax', -r.state),
            metric('Local income tax', -r.local),
            metric('Social Security', -r.socialSecurity),
            metric('Medicare', -r.medicare),
            metric('Pre-tax deductions', -r.preTax),
            metric('After-tax deductions', -r.postTax),
          ],
          total: metric('Net pay', r.netPay),
        },
      ],
      charts: [
        {
          kind: 'donut',
          title: 'Where your paycheck goes',
          format: 'currency',
          slices: [
            { label: 'Take-home', value: r.netPay },
            { label: 'Federal tax', value: r.federal },
            { label: 'State & local', value: r.state + r.local },
            { label: 'Social Security & Medicare', value: r.socialSecurity + r.medicare },
            { label: 'Deductions', value: r.preTax + r.postTax },
          ].filter((s) => s.value > 0),
        },
      ],
      tables: [],
      insights: [],
      warnings:
        r.mode === 'estimate'
          ? ['This is an annualized bracket estimate using the standard deduction — not your employer’s actual withholding, which depends on your W-4, credits, and payroll method. State and local amounts use the effective rates you entered.']
          : ['Manual mode reflects the withholding amounts you entered.'],
    };
  },
  assumptions: [A.estimates, 'Social Security applies to wages up to the annual wage base; Additional Medicare Tax withholding applies above $200,000 of annual wages.', rulesNote],
  glossary: ['taxable-income', 'marginal-tax-rate'],
});

/* -------------------------------------------------------------------------- */
/*                       10.4 Federal income tax                              */
/* -------------------------------------------------------------------------- */

type FedValues = {
  taxYear: string;
  filingStatus: string;
  grossIncome: number;
  adjustments: number;
  deductionType: string;
  itemizedDeductions: number;
  additionalDeductionBoxes: number;
  nonrefundableCredits: number;
  withholdingAndPayments: number;
};

export const federalTaxCalculator = defineCalculator<FedValues>({
  id: 'federal-tax',
  title: 'Federal Income Tax Estimator',
  shortTitle: 'Federal Tax',
  description: 'Estimate federal income tax, marginal rate, and effective rate using IRS bracket tables.',
  category: 'income',
  icon: 'landmark',
  keywords: ['federal income tax', 'tax bracket', 'irs', 'tax estimate', 'marginal tax rate', 'effective tax rate', 'tax refund'],
  version: 1,
  popular: true,
  sections: [
    {
      fields: [
        select('taxYear', 'Tax year', YEAR_OPTIONS, { display: 'segmented' }),
        select('filingStatus', 'Filing status', FILING_OPTIONS, { display: 'chips' }),
        currency('grossIncome', 'Total income (wages, interest, etc.)'),
        currency('adjustments', 'Adjustments to income', { optional: true, help: 'Above-the-line items such as traditional IRA or HSA contributions and student loan interest.' }),
      ],
    },
    {
      title: 'Deductions & credits',
      fields: [
        select('deductionType', 'Deduction', [['standard', 'Standard'], ['itemized', 'Itemized']], { display: 'segmented' }),
        currency('itemizedDeductions', 'Total itemized deductions', { visibleIf: (v) => v.deductionType === 'itemized' }),
        integer('additionalDeductionBoxes', 'Age 65+ or blind (count of boxes)', { max: 4, optional: true, visibleIf: (v) => v.deductionType === 'standard' }),
        currency('nonrefundableCredits', 'Nonrefundable credits', { optional: true }),
        currency('withholdingAndPayments', 'Tax withheld & estimated payments', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ taxYear: String(LATEST_TAX_YEAR), filingStatus: 'single', grossIncome: 85000, adjustments: 0, deductionType: 'standard', itemizedDeductions: 0, additionalDeductionBoxes: 0, nonrefundableCredits: 0, withholdingAndPayments: 9000 }),
  compute: (v) => {
    const r = calculateFederalTax({ ...v, taxYear: Number(v.taxYear), filingStatus: v.filingStatus as FilingStatus, deductionType: v.deductionType as 'standard' | 'itemized' });
    const rules = getFederalRules(r.taxYear)!;
    return {
      primary: metric(`Estimated ${r.taxYear} federal income tax`, r.totalTax, 'currency', { caption: `${FILING_STATUS_LABEL[v.filingStatus as FilingStatus]} · taxable income ${$(r.taxableIncome)}` }),
      metrics: [
        metric('Marginal tax rate', r.marginalRate, 'percent', { digits: 0 }),
        metric('Effective rate (on total income)', r.effectiveRate, 'percent'),
        metric(r.refundOrOwed >= 0 ? 'Estimated refund' : 'Estimated amount owed', Math.abs(r.refundOrOwed), 'currency', { tone: r.refundOrOwed >= 0 ? 'positive' : 'negative' }),
        metric('Taxable income', r.taxableIncome),
      ],
      sections: [
        {
          title: 'From income to tax',
          rows: [
            metric('Total income', v.grossIncome),
            metric('Adjustments', -v.adjustments),
            metric('Adjusted gross income', r.agi),
            metric(`${r.deductionType === 'standard' ? 'Standard' : 'Itemized'} deduction`, -r.deductionUsed),
            metric('Taxable income', r.taxableIncome),
            metric('Tax before credits', r.taxBeforeCredits),
            metric('Credits', -r.creditsApplied),
          ],
          total: metric('Total income tax', r.totalTax),
        },
        {
          title: 'Tax by bracket',
          rows: r.slices.map((s) => metric(`${s.rate}% on ${$(s.taxableInBracket)}`, s.tax)),
          note: `Standard deduction for this status: ${$(rules.standardDeduction[v.filingStatus as FilingStatus])}. Source: ${r.rulesSource}`,
        },
      ],
      charts: [{ kind: 'bar', title: 'Tax by bracket', format: 'currencyWhole', categories: r.slices.map((s) => `${s.rate}%`), series: [{ name: 'Tax', values: r.slices.map((s) => s.tax) }] }],
      tables: [],
      insights: [
        `Your top dollar of taxable income is taxed at ${pct(r.marginalRate, 0)}, but your overall rate on total income is ${pct(r.effectiveRate, 1)}.`,
        r.deductionType === 'itemized' && v.itemizedDeductions < r.standardDeduction ? `Your itemized deductions are lower than the ${$(r.standardDeduction)} standard deduction.` : '',
      ].filter(Boolean),
      warnings: [
        'Ordinary-income estimate only. Long-term capital gains and qualified dividend rates, AMT, net investment income tax, self-employment tax, the senior and other new deductions, and refundable credits are not included.',
      ],
    };
  },
  assumptions: [A.notAdvice, rulesNote, 'Brackets and standard deductions come from the IRS Revenue Procedures cited in the results.'],
  glossary: ['taxable-income', 'marginal-tax-rate', 'effective-tax-rate'],
});

/* -------------------------------------------------------------------------- */
/*                         10.5 State income tax                              */
/* -------------------------------------------------------------------------- */

type StateValues = { stateCode: string; taxableIncome: number; manualRate: number };

export const stateTaxCalculator = defineCalculator<StateValues>({
  id: 'state-tax',
  title: 'State Income Tax Estimator',
  shortTitle: 'State Tax',
  description: 'Verified results for states without a wage income tax; a clearly labeled manual-rate estimate for others.',
  category: 'income',
  icon: 'building',
  keywords: ['state income tax', 'state tax', 'california tax', 'new york tax', 'no income tax states'],
  version: 1,
  sections: [
    {
      fields: [
        select('stateCode', 'State', STATES.map((s) => [s.code, s.name]), { display: 'picker' }),
        currency('taxableIncome', 'State taxable income'),
        percent('manualRate', 'Effective state rate (manual)', { max: 20, optional: true, visibleIf: (v) => STATES.find((s) => s.code === v.stateCode)?.wageTaxModel !== 'none' }),
      ],
    },
  ],
  defaults: () => ({ stateCode: 'TX', taxableIncome: 85000, manualRate: 4.5 }),
  compute: (v) => {
    const r = calculateStateTax(v);
    return {
      primary: metric(`Estimated ${r.stateName} income tax`, r.tax, 'currency', { caption: r.model === 'none' ? 'No state tax on wage income' : 'Manual-rate estimate' }),
      metrics: [metric('Effective rate', r.effectiveRate, 'percent'), metric('Per month', r.monthly)],
      sections: [],
      charts: [],
      tables: [],
      insights: [],
      warnings: [r.note ?? '', ...(r.model === 'manual' ? ['State brackets, deductions, credits, and local taxes for this state are not yet implemented. This is not a verified state tax calculation.'] : [])].filter(Boolean),
    };
  },
  assumptions: ['Only states with no broad-based tax on wages are modeled as verified. All other states use the effective rate you enter.', 'Local (city/county) income taxes are not included.'],
});

/* -------------------------------------------------------------------------- */
/*                       10.6 Self-employment tax                             */
/* -------------------------------------------------------------------------- */

type SeValues = { taxYear: string; filingStatus: string; revenue: number; expenses: number; w2Wages: number; incomeTaxRate: number; estimatedPaymentsMade: number };

export const selfEmploymentCalculator = defineCalculator<SeValues>({
  id: 'self-employment',
  title: 'Self-Employment Tax Planner',
  shortTitle: 'Self-Employment Tax',
  description: 'Estimate self-employment tax and a tax reserve, with monthly and quarterly set-aside targets.',
  category: 'income',
  icon: 'briefcase',
  keywords: ['self employment tax', '1099', 'freelance taxes', 'quarterly estimated taxes', 'side hustle', 'se tax'],
  version: 1,
  sections: [
    {
      fields: [
        select('taxYear', 'Tax year', YEAR_OPTIONS, { display: 'segmented' }),
        select('filingStatus', 'Filing status', FILING_OPTIONS, { display: 'chips' }),
        currency('revenue', 'Business revenue'),
        currency('expenses', 'Deductible business expenses', { optional: true }),
        currency('w2Wages', 'W-2 wages (if any)', { optional: true, help: 'Wages count toward the Social Security wage base.' }),
        percent('incomeTaxRate', 'Your estimated income-tax rate on profit', { max: 60, help: 'Your own assumption for federal + state income tax.' }),
        currency('estimatedPaymentsMade', 'Estimated payments already made', { optional: true }),
      ],
    },
  ],
  defaults: () => ({ taxYear: String(LATEST_TAX_YEAR), filingStatus: 'single', revenue: 90000, expenses: 15000, w2Wages: 0, incomeTaxRate: 18, estimatedPaymentsMade: 0 }),
  compute: (v) => {
    const r = calculateSelfEmployment({ ...v, taxYear: Number(v.taxYear), filingStatus: v.filingStatus as FilingStatus });
    return {
      primary: metric('Estimated tax reserve', r.totalReserve, 'currency', { caption: `${pct(r.effectiveReserveRate, 1)} of ${$(r.profit)} profit` }),
      metrics: [metric('Self-employment tax', r.selfEmploymentTax), metric('Quarterly set-aside', r.quarterlyReserve, 'currency', { tone: 'primary' }), metric('Monthly set-aside', r.monthlyReserve), metric('Remaining after payments', r.remainingAfterPayments)],
      sections: [
        {
          title: 'Self-employment tax',
          rows: [metric('Net profit', r.profit), metric('Net earnings (92.35%)', r.netEarnings), metric('Social Security (12.4%)', r.socialSecurityTax), metric('Medicare (2.9%)', r.medicareTax), metric('Additional Medicare (0.9%)', r.additionalMedicareTax)],
          total: metric('SE tax + Additional Medicare', r.selfEmploymentTax + r.additionalMedicareTax),
        },
        { title: 'Income tax (your rate)', rows: [metric('Deduction for half of SE tax', r.halfSeDeduction), metric(`Income tax at ${pct(v.incomeTaxRate, 1)}`, r.incomeTaxEstimate)] },
      ],
      charts: [{ kind: 'donut', title: 'Reserve breakdown', format: 'currencyWhole', slices: [{ label: 'Social Security', value: r.socialSecurityTax }, { label: 'Medicare', value: r.medicareTax + r.additionalMedicareTax }, { label: 'Income tax', value: r.incomeTaxEstimate }].filter((s) => s.value > 0) }],
      tables: [],
      insights: [`Setting aside ${$(r.monthlyReserve)} each month covers this estimate.`],
      warnings: ['Planning estimate only. The QBI deduction, credits, state rules, entity structures (S-corp, partnership), and estimated-tax safe-harbor rules are not modeled.'],
    };
  },
  assumptions: [A.notAdvice, 'SE tax uses statutory rates and the year’s Social Security wage base; income tax uses the rate you entered.', rulesNote],
  glossary: ['taxable-income'],
});

/* -------------------------------------------------------------------------- */
/*                    10.7 Raise  /  10.8 Income growth                       */
/* -------------------------------------------------------------------------- */

type RaiseValues = { currentSalary: number; mode: string; raisePercent: number; newSalary: number; inflation: number };

export const raiseCalculator = defineCalculator<RaiseValues>({
  id: 'raise',
  title: 'Raise Calculator',
  shortTitle: 'Raise',
  description: 'See a raise in dollars and percent, and what it is worth after inflation.',
  category: 'income',
  icon: 'trendingUp',
  keywords: ['raise', 'pay raise', 'salary increase', 'cost of living adjustment', 'cola'],
  version: 1,
  sections: [
    {
      fields: [
        currency('currentSalary', 'Current salary'),
        select('mode', 'Enter raise as', [['percent', 'Percent'], ['newSalary', 'New salary']], { display: 'segmented' }),
        percent('raisePercent', 'Raise', { min: -100, max: 500, visibleIf: (v) => v.mode === 'percent' }),
        currency('newSalary', 'New salary', { visibleIf: (v) => v.mode === 'newSalary' }),
        percent('inflation', 'Inflation assumption', { min: -20, max: 50, optional: true }),
      ],
    },
  ],
  defaults: () => ({ currentSalary: 72000, mode: 'percent', raisePercent: 4, newSalary: 75000, inflation: 3 }),
  compute: (v) => {
    const r = calculateRaise({ ...v, mode: v.mode as 'percent' | 'newSalary' });
    return {
      primary: metric('New annual salary', r.newSalary, 'currency', { caption: `${$(r.dollarRaise)} (${pct(r.percentRaise)}) raise` }),
      metrics: [metric('New monthly pay', r.newMonthly), metric('Monthly increase', r.monthlyIncrease, 'currency', { signed: true }), metric('Inflation-adjusted raise', r.realRaisePercent, 'percent', { tone: toneFor(r.realRaisePercent), signed: true })],
      sections: [],
      charts: [],
      tables: [],
      insights: [r.realRaisePercent >= 0 ? `After ${pct(v.inflation, 1)} inflation, your purchasing power rises about ${pct(r.realRaisePercent)}.` : `With ${pct(v.inflation, 1)} inflation, this raise does not keep up — real pay falls about ${pct(-r.realRaisePercent)}.`],
      warnings: [],
    };
  },
  assumptions: ['Gross pay before taxes.', 'Inflation-adjusted raise = (1 + raise) ÷ (1 + inflation) − 1.'],
  glossary: ['inflation'],
});

type GrowthValues = { startingIncome: number; annualRaise: number; years: number };

export const incomeGrowthCalculator = defineCalculator<GrowthValues>({
  id: 'income-growth',
  title: 'Income Growth Projection',
  shortTitle: 'Income Growth',
  description: 'Project annual income and cumulative earnings with a steady raise assumption.',
  category: 'income',
  icon: 'chartLine',
  keywords: ['income growth', 'career earnings', 'salary projection', 'lifetime earnings'],
  version: 1,
  sections: [{ fields: [currency('startingIncome', 'Starting annual income'), percent('annualRaise', 'Annual raise assumption', { min: -20, max: 50 }), integer('years', 'Years', { min: 1, max: 60 })] }],
  defaults: () => ({ startingIncome: 60000, annualRaise: 3, years: 20 }),
  compute: (v) => {
    const r = projectIncome(v);
    return {
      primary: metric(`Projected income in year ${v.years}`, r.finalIncome),
      metrics: [metric('Cumulative gross earnings', r.cumulative)],
      sections: [],
      charts: [{ kind: 'bar', title: 'Annual income', format: 'currencyWhole', categories: r.years.map((y) => String(y.year)), series: [{ name: 'Income', values: r.years.map((y) => y.income) }] }],
      tables: [{ id: 'income', title: 'Year by year', previewRows: 10, columns: [{ key: 'year', label: 'Year', format: 'integer' }, { key: 'income', label: 'Income', format: 'currency' }, { key: 'cumulative', label: 'Cumulative', format: 'currency' }], rows: r.years.map((y) => ({ ...y })) }],
      insights: [],
      warnings: [],
    };
  },
  assumptions: ['Gross income; the raise rate is a hypothetical constant.'],
});

export const incomeCalculators = [salaryCalculator, overtimeCalculator, takeHomeCalculator, federalTaxCalculator, stateTaxCalculator, selfEmploymentCalculator, raiseCalculator, incomeGrowthCalculator];
