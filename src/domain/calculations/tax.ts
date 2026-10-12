import { ZERO, dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { type Bracket, type FilingStatus, PAYROLL_RULES, getFederalRules } from '../assumptions/taxRules';

export interface BracketSlice {
  rate: number;
  from: number;
  to: number | null;
  taxableInBracket: number;
  tax: number;
}

export interface BracketTaxResult {
  tax: number;
  marginalRate: number;
  slices: BracketSlice[];
}

/** Progressive tax on `taxableIncome` using bracket floors. */
export function taxFromBrackets(taxableIncome: number, brackets: Bracket[]): BracketTaxResult {
  const income = Math.max(0, taxableIncome);
  let tax = ZERO;
  let marginal = brackets[0]?.rate ?? 0;
  const slices: BracketSlice[] = [];
  for (let i = 0; i < brackets.length; i++) {
    const br = brackets[i]!;
    const next = brackets[i + 1];
    if (income <= br.over) break;
    const upper = next ? Math.min(income, next.over) : income;
    const amount = dec(upper).minus(br.over);
    const t = amount.times(br.rate).dividedBy(100);
    tax = tax.plus(t);
    marginal = br.rate;
    slices.push({ rate: br.rate, from: br.over, to: next ? next.over : null, taxableInBracket: roundMoney(amount), tax: roundMoney(t) });
  }
  return { tax: roundMoney(tax), marginalRate: marginal, slices };
}

/* -------------------------------------------------------------------------- */
/*                     10.4 Federal income tax estimator                      */
/* -------------------------------------------------------------------------- */

export interface FederalTaxInput {
  taxYear: number;
  filingStatus: FilingStatus;
  grossIncome: number;
  adjustments: number;
  deductionType: 'standard' | 'itemized';
  itemizedDeductions: number;
  /** Number of age-65+/blind boxes checked (0–4). */
  additionalDeductionBoxes: number;
  nonrefundableCredits: number;
  withholdingAndPayments: number;
}

export interface FederalTaxResult {
  taxYear: number;
  agi: number;
  standardDeduction: number;
  deductionUsed: number;
  deductionType: 'standard' | 'itemized';
  taxableIncome: number;
  taxBeforeCredits: number;
  creditsApplied: number;
  totalTax: number;
  marginalRate: number;
  effectiveRate: number;
  effectiveRateOnTaxable: number;
  slices: BracketSlice[];
  refundOrOwed: number;
  rulesSource: string;
}

export function calculateFederalTax(input: FederalTaxInput): FederalTaxResult {
  const rules = getFederalRules(input.taxYear);
  if (!rules) {
    throw new CalculationError(`Verified federal tax data for ${input.taxYear} is not available in this version. Choose a supported tax year, or use the manual-rate take-home estimator.`, 'taxYear');
  }
  if (input.grossIncome < 0) throw new CalculationError('Income cannot be negative.', 'grossIncome');
  const agi = Math.max(0, roundMoney(dec(input.grossIncome).minus(input.adjustments)));
  const married = input.filingStatus === 'mfj' || input.filingStatus === 'mfs';
  const extraPerBox = married ? rules.additionalStandardDeduction.married : rules.additionalStandardDeduction.unmarried;
  const boxes = Math.max(0, Math.min(input.filingStatus === 'mfj' ? 4 : 2, Math.round(input.additionalDeductionBoxes)));
  const standard = rules.standardDeduction[input.filingStatus] + boxes * extraPerBox;
  const deduction = input.deductionType === 'itemized' ? Math.max(0, input.itemizedDeductions) : standard;
  const taxable = Math.max(0, roundMoney(dec(agi).minus(deduction)));
  const bracketTax = taxFromBrackets(taxable, rules.brackets[input.filingStatus]);
  const credits = Math.min(bracketTax.tax, Math.max(0, input.nonrefundableCredits));
  const total = roundMoney(dec(bracketTax.tax).minus(credits));
  return {
    taxYear: input.taxYear,
    agi,
    standardDeduction: standard,
    deductionUsed: deduction,
    deductionType: input.deductionType,
    taxableIncome: taxable,
    taxBeforeCredits: bracketTax.tax,
    creditsApplied: roundMoney(credits),
    totalTax: total,
    marginalRate: taxable > 0 ? bracketTax.marginalRate : 0,
    effectiveRate: input.grossIncome > 0 ? (total / input.grossIncome) * 100 : 0,
    effectiveRateOnTaxable: taxable > 0 ? (total / taxable) * 100 : 0,
    slices: bracketTax.slices,
    refundOrOwed: roundMoney(dec(input.withholdingAndPayments).minus(total)),
    rulesSource: rules.source,
  };
}

/* -------------------------------------------------------------------------- */
/*                 Payroll (FICA) tax — employee share                        */
/* -------------------------------------------------------------------------- */

export interface FicaResult {
  socialSecurity: number;
  medicare: number;
  additionalMedicare: number;
  total: number;
}

/** Annual employee FICA on wages subject to FICA. */
export function employeeFica(annualFicaWages: number, taxYear: number): FicaResult {
  const rules = getFederalRules(taxYear);
  if (!rules) throw new CalculationError(`Verified payroll tax data for ${taxYear} is not available.`, 'taxYear');
  const wages = Math.max(0, annualFicaWages);
  const ss = dec(Math.min(wages, rules.socialSecurityWageBase)).times(PAYROLL_RULES.socialSecurityEmployeeRate).dividedBy(100);
  const med = dec(wages).times(PAYROLL_RULES.medicareEmployeeRate).dividedBy(100);
  const addl = dec(Math.max(0, wages - PAYROLL_RULES.additionalMedicareWithholdingThreshold)).times(PAYROLL_RULES.additionalMedicareRate).dividedBy(100);
  return { socialSecurity: roundMoney(ss), medicare: roundMoney(med), additionalMedicare: roundMoney(addl), total: roundMoney(ss.plus(med).plus(addl)) };
}

/* -------------------------------------------------------------------------- */
/*                 10.6 Self-employment tax planning                          */
/* -------------------------------------------------------------------------- */

export interface SelfEmploymentInput {
  taxYear: number;
  filingStatus: FilingStatus;
  revenue: number;
  expenses: number;
  w2Wages: number;
  /** User-supplied estimate of the effective federal + state income tax rate on business profit. */
  incomeTaxRate: number;
  estimatedPaymentsMade: number;
}

export interface SelfEmploymentResult {
  profit: number;
  netEarnings: number;
  socialSecurityTax: number;
  medicareTax: number;
  additionalMedicareTax: number;
  selfEmploymentTax: number;
  halfSeDeduction: number;
  incomeTaxEstimate: number;
  totalReserve: number;
  remainingAfterPayments: number;
  monthlyReserve: number;
  quarterlyReserve: number;
  effectiveReserveRate: number;
}

export function calculateSelfEmployment(input: SelfEmploymentInput): SelfEmploymentResult {
  const rules = getFederalRules(input.taxYear);
  if (!rules) throw new CalculationError(`Verified self-employment tax data for ${input.taxYear} is not available.`, 'taxYear');
  const profit = roundMoney(dec(input.revenue).minus(input.expenses));
  const netEarnings = profit > 0 ? roundMoney(dec(profit).times(PAYROLL_RULES.netEarningsFactor)) : 0;
  // Self-employment tax does not apply when net earnings are under $400 (IRC §1402(b)(2)).
  const subject = netEarnings >= 400 ? netEarnings : 0;
  const ssRoom = Math.max(0, rules.socialSecurityWageBase - Math.max(0, input.w2Wages));
  const ss = roundMoney(dec(Math.min(subject, ssRoom)).times(PAYROLL_RULES.selfEmploymentSocialSecurityRate).dividedBy(100));
  const med = roundMoney(dec(subject).times(PAYROLL_RULES.selfEmploymentMedicareRate).dividedBy(100));
  const threshold = PAYROLL_RULES.additionalMedicareThreshold[input.filingStatus];
  // Threshold is reduced (not below zero) by W-2 wages (Form 8959).
  const addlBase = Math.max(0, subject - Math.max(0, threshold - Math.max(0, input.w2Wages)));
  const addl = roundMoney(dec(addlBase).times(PAYROLL_RULES.additionalMedicareRate).dividedBy(100));
  const seTax = roundMoney(dec(ss).plus(med));
  const half = roundMoney(dec(seTax).dividedBy(2));
  const incomeTax = roundMoney(dec(Math.max(0, profit - half)).times(input.incomeTaxRate).dividedBy(100));
  const total = roundMoney(dec(seTax).plus(addl).plus(incomeTax));
  const remaining = Math.max(0, roundMoney(dec(total).minus(input.estimatedPaymentsMade)));
  return {
    profit,
    netEarnings,
    socialSecurityTax: ss,
    medicareTax: med,
    additionalMedicareTax: addl,
    selfEmploymentTax: seTax,
    halfSeDeduction: half,
    incomeTaxEstimate: incomeTax,
    totalReserve: total,
    remainingAfterPayments: remaining,
    monthlyReserve: roundMoney(dec(total).dividedBy(12)),
    quarterlyReserve: roundMoney(dec(total).dividedBy(4)),
    effectiveReserveRate: profit > 0 ? (total / profit) * 100 : 0,
  };
}
