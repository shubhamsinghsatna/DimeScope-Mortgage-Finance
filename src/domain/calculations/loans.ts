import { ZERO, dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { type PaymentFrequency, PERIODS_PER_YEAR } from '../math/dates';
import { type LoanSimulationResult, fixedRateSchedule } from './amortization';

/**
 * Estimated APR using the actuarial method: the nominal annual rate (periodic rate × periods per year)
 * at which the present value of the scheduled payments equals the amount actually received.
 * Labeled an estimate — Regulation Z disclosures may include other finance charges.
 */
export function estimateApr(amountReceived: number, payments: number[], periodsPerYear: number): number | null {
  if (amountReceived <= 0 || payments.length === 0) return null;
  const total = payments.reduce((s, p) => s + p, 0);
  if (total < amountReceived) return null;
  const pv = (i: number) => payments.reduce((s, p, k) => s + p / (1 + i) ** (k + 1), 0);
  let lo = 0;
  let hi = 1;
  if (pv(lo) < amountReceived) return 0;
  while (pv(hi) > amountReceived && hi < 100) hi *= 2;
  for (let n = 0; n < 200; n++) {
    const mid = (lo + hi) / 2;
    if (pv(mid) > amountReceived) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * periodsPerYear * 100;
}

const periodsFor = (termMonths: number, frequency: PaymentFrequency) => Math.max(1, Math.round((termMonths / 12) * PERIODS_PER_YEAR[frequency]));

/* -------------------------------------------------------------------------- */
/*                    8.1 General loan  /  8.3 Personal loan                  */
/* -------------------------------------------------------------------------- */

export type FeeTreatment = 'deducted' | 'financed' | 'upfront';

export interface LoanInput {
  amount: number;
  annualRate: number;
  termMonths: number;
  frequency: PaymentFrequency;
  fee: number;
  feeTreatment: FeeTreatment;
  firstPaymentDate: string;
}

export interface LoanResult {
  payment: number;
  periods: number;
  principal: number;
  amountReceived: number;
  totalInterest: number;
  totalPayments: number;
  totalBorrowingCost: number;
  estimatedApr: number | null;
  payoffDate: string | null;
  schedule: LoanSimulationResult;
}

export function calculateLoan(input: LoanInput): LoanResult {
  if (input.amount <= 0) throw new CalculationError('Enter a loan amount greater than zero.', 'amount');
  if (input.termMonths <= 0) throw new CalculationError('Enter a loan term greater than zero.', 'termMonths');
  if (input.fee < 0) throw new CalculationError('Fees cannot be negative.', 'fee');
  if (input.feeTreatment === 'deducted' && input.fee >= input.amount) throw new CalculationError('The fee must be smaller than the loan amount.', 'fee');

  const principal = input.feeTreatment === 'financed' ? roundMoney(dec(input.amount).plus(input.fee)) : input.amount;
  const amountReceived = input.feeTreatment === 'deducted' ? roundMoney(dec(input.amount).minus(input.fee)) : input.amount;
  const periods = periodsFor(input.termMonths, input.frequency);
  const schedule = fixedRateSchedule({ principal, annualRate: input.annualRate, termPeriods: periods, frequency: input.frequency, firstPaymentDate: input.firstPaymentDate });
  const ppy = PERIODS_PER_YEAR[input.frequency];
  // Effective cash received net of any fee paid out of pocket at closing.
  const netForApr = input.feeTreatment === 'upfront' ? input.amount - input.fee : amountReceived;
  const apr = input.fee > 0 ? estimateApr(netForApr, schedule.rows.map((r) => r.totalPayment), ppy) : input.annualRate;
  return {
    payment: schedule.scheduledPayment,
    periods,
    principal,
    amountReceived,
    totalInterest: schedule.totalInterest,
    totalPayments: schedule.totalPaid,
    totalBorrowingCost: roundMoney(dec(schedule.totalInterest).plus(input.fee)),
    estimatedApr: apr,
    payoffDate: schedule.payoffDate,
    schedule,
  };
}

/* -------------------------------------------------------------------------- */
/*                              8.2 Auto loan                                 */
/* -------------------------------------------------------------------------- */

export interface AutoLoanInput {
  vehiclePrice: number;
  downPayment: number;
  tradeInValue: number;
  tradeInPayoff: number;
  salesTaxRate: number;
  /** Many states tax only the price after trade-in credit; some do not. */
  taxAfterTradeIn: boolean;
  /** Whether sales tax is computed before manufacturer rebates (common) or after. */
  taxBeforeRebates: boolean;
  dealerFees: number;
  rebates: number;
  financeTaxesAndFees: boolean;
  annualRate: number;
  termMonths: number;
  firstPaymentDate: string;
}

export interface AutoLoanResult {
  salesTax: number;
  taxableAmount: number;
  tradeInEquity: number;
  negativeEquity: number;
  amountFinanced: number;
  monthlyPayment: number;
  totalInterest: number;
  totalLoanPayments: number;
  upfrontCash: number;
  totalCost: number;
  payoffDate: string | null;
  schedule: LoanSimulationResult;
}

export function calculateAutoLoan(input: AutoLoanInput): AutoLoanResult {
  if (input.vehiclePrice <= 0) throw new CalculationError('Enter a vehicle price greater than zero.', 'vehiclePrice');
  if (input.termMonths <= 0) throw new CalculationError('Enter a loan term greater than zero.', 'termMonths');
  const taxable = Math.max(
    0,
    roundMoney(dec(input.vehiclePrice).minus(input.taxAfterTradeIn ? input.tradeInValue : 0).minus(input.taxBeforeRebates ? 0 : input.rebates)),
  );
  const salesTax = roundMoney(dec(taxable).times(input.salesTaxRate).dividedBy(100));
  const equity = roundMoney(dec(input.tradeInValue).minus(input.tradeInPayoff));
  const negativeEquity = equity < 0 ? -equity : 0;
  const taxesAndFees = roundMoney(dec(salesTax).plus(input.dealerFees));
  // Trade-in value is credited and any payoff is added; negative equity is rolled into the new loan.
  const financed = roundMoney(
    dec(input.vehiclePrice)
      .minus(input.rebates)
      .minus(input.downPayment)
      .minus(input.tradeInValue)
      .plus(input.tradeInPayoff)
      .plus(input.financeTaxesAndFees ? taxesAndFees : 0),
  );
  if (financed < 0) {
    throw new CalculationError('Your down payment, trade-in, and rebates exceed the purchase price — no loan is needed.', 'downPayment');
  }
  const schedule = fixedRateSchedule({ principal: financed, annualRate: input.annualRate, termPeriods: input.termMonths, frequency: 'monthly', firstPaymentDate: input.firstPaymentDate });
  const upfront = roundMoney(dec(input.downPayment).plus(input.financeTaxesAndFees ? 0 : taxesAndFees));
  return {
    salesTax,
    taxableAmount: taxable,
    tradeInEquity: equity,
    negativeEquity,
    amountFinanced: financed,
    monthlyPayment: schedule.scheduledPayment,
    totalInterest: schedule.totalInterest,
    totalLoanPayments: schedule.totalPaid,
    upfrontCash: upfront,
    totalCost: roundMoney(dec(upfront).plus(schedule.totalPaid).plus(Math.max(0, equity))),
    payoffDate: schedule.payoffDate,
    schedule,
  };
}

/* -------------------------------------------------------------------------- */
/*                             8.4 Student loan                               */
/* -------------------------------------------------------------------------- */

export interface StudentLoanInput {
  balance: number;
  annualRate: number;
  remainingMonths: number;
  /** 0 = standard amortizing payment over the remaining term. */
  monthlyPayment: number;
  extraMonthly: number;
  nextPaymentDate: string;
}

export interface StudentLoanResult {
  payment: number;
  base: LoanSimulationResult;
  accelerated: LoanSimulationResult | null;
  interestSaved: number;
  monthsSaved: number;
}

export function calculateStudentLoan(input: StudentLoanInput): StudentLoanResult {
  if (input.balance <= 0) throw new CalculationError('Enter a loan balance greater than zero.', 'balance');
  const common = { principal: input.balance, annualRate: input.annualRate, termPeriods: input.remainingMonths, frequency: 'monthly' as const, firstPaymentDate: input.nextPaymentDate };
  if (input.monthlyPayment <= 0 && input.remainingMonths <= 0) throw new CalculationError('Enter a remaining term or a monthly payment.', 'remainingMonths');
  const override = input.monthlyPayment > 0 ? input.monthlyPayment : undefined;
  const base = fixedRateSchedule({ ...common, paymentOverride: override });
  const accelerated = input.extraMonthly > 0 ? fixedRateSchedule({ ...common, paymentOverride: override, extra: { perPeriod: input.extraMonthly } }) : null;
  return {
    payment: base.scheduledPayment,
    base,
    accelerated,
    interestSaved: accelerated ? roundMoney(dec(base.totalInterest).minus(accelerated.totalInterest)) : 0,
    monthsSaved: accelerated ? base.periods - accelerated.periods : 0,
  };
}

/* -------------------------------------------------------------------------- */
/*                        8.11 Debt-to-income ratio                           */
/* -------------------------------------------------------------------------- */

export interface DtiInput {
  grossMonthlyIncome: number;
  housing: number;
  studentLoans: number;
  autoLoans: number;
  creditCardMinimums: number;
  otherDebts: number;
}

export interface DtiResult {
  totalDebts: number;
  dti: number;
  frontEndDti: number;
  remainingIncome: number;
}

export function calculateDti(input: DtiInput): DtiResult {
  if (input.grossMonthlyIncome <= 0) throw new CalculationError('Enter a gross monthly income greater than zero.', 'grossMonthlyIncome');
  const total = roundMoney(dec(input.housing).plus(input.studentLoans).plus(input.autoLoans).plus(input.creditCardMinimums).plus(input.otherDebts));
  return {
    totalDebts: total,
    dti: (total / input.grossMonthlyIncome) * 100,
    frontEndDti: (input.housing / input.grossMonthlyIncome) * 100,
    remainingIncome: roundMoney(dec(input.grossMonthlyIncome).minus(total)),
  };
}

/* -------------------------------------------------------------------------- */
/*                        8.12 Loan offer comparison                          */
/* -------------------------------------------------------------------------- */

export interface LoanOffer {
  name: string;
  principal: number;
  annualRate: number;
  termMonths: number;
  fee: number;
  feeDeducted: boolean;
}

export interface LoanOfferResult {
  name: string;
  payment: number;
  cashReceived: number;
  totalInterest: number;
  totalCost: number;
  totalPayments: number;
  balanceAtPeriod: number;
  estimatedApr: number | null;
}

export function compareLoans(offers: LoanOffer[], comparisonMonths: number): LoanOfferResult[] {
  if (offers.length < 2) throw new CalculationError('Add at least two loan offers to compare.');
  return offers.map((o) => {
    const s = fixedRateSchedule({ principal: o.principal, annualRate: o.annualRate, termPeriods: Math.max(1, Math.round(o.termMonths)), frequency: 'monthly', firstPaymentDate: '2000-01-01' });
    const cash = o.feeDeducted ? roundMoney(dec(o.principal).minus(o.fee)) : o.principal;
    const k = Math.min(Math.max(0, Math.round(comparisonMonths)), s.rows.length);
    const balance = k === 0 ? o.principal : k >= s.rows.length ? 0 : s.rows[k - 1]!.closingBalance;
    return {
      name: o.name,
      payment: s.scheduledPayment,
      cashReceived: cash,
      totalInterest: s.totalInterest,
      totalCost: roundMoney(dec(s.totalInterest).plus(o.fee)),
      totalPayments: s.totalPaid,
      balanceAtPeriod: balance,
      estimatedApr: o.fee > 0 ? estimateApr(o.feeDeducted ? cash : o.principal - o.fee, s.rows.map((r) => r.totalPayment), 12) : o.annualRate,
    };
  });
}

export const sumMoney = (values: number[]): number => values.reduce((s, v) => s.plus(v), ZERO).toDecimalPlaces(2).toNumber();
