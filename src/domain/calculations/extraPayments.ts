import { dec, roundMoney, toCents } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { monthsBetween, parseISODate } from '../math/dates';
import { type LoanSimulationResult, amortizingPayment, fixedRateSchedule, simulateLoan } from './amortization';

const MAX_MONTHS = 1200;

/* -------------------------------------------------------------------------- */
/*                     7.3  Extra mortgage payments                           */
/* -------------------------------------------------------------------------- */

export interface ExtraPaymentInput {
  balance: number;
  annualRate: number;
  remainingMonths: number;
  /** Current principal & interest payment; 0 means "calculate from balance, rate and remaining term". */
  regularPayment: number;
  nextPaymentDate: string;
  extraMonthly: number;
  extraStartDate: string;
  extraAnnual: number;
  /** Calendar month (1–12) the annual extra is paid. */
  extraAnnualMonth: number;
  lumpSum: number;
  lumpSumDate: string;
}

export interface ExtraPaymentResult {
  regularPayment: number;
  original: LoanSimulationResult;
  accelerated: LoanSimulationResult;
  originalPayoffDate: string | null;
  newPayoffDate: string | null;
  monthsSaved: number;
  interestSaved: number;
  totalExtraPaid: number;
}

/** Map a calendar date to a 1-based payment period relative to the next payment date. */
export const periodForDate = (firstPaymentDate: string, date: string): number => Math.max(1, monthsBetween(firstPaymentDate, date) + 1);

export function resolveRegularPayment(balance: number, annualRate: number, remainingMonths: number, given: number): number {
  if (given > 0) return roundMoney(given);
  if (remainingMonths <= 0) throw new CalculationError('Enter a remaining term greater than zero.', 'remainingMonths');
  return toCents(amortizingPayment(balance, annualRate, 12, remainingMonths)).toNumber();
}

export function calculateExtraPayments(input: ExtraPaymentInput): ExtraPaymentResult {
  if (input.balance <= 0) throw new CalculationError('Enter a mortgage balance greater than zero.', 'balance');
  const payment = resolveRegularPayment(input.balance, input.annualRate, input.remainingMonths, input.regularPayment);
  const firstInterest = roundMoney(dec(input.balance).times(input.annualRate).dividedBy(1200));
  if (payment <= firstInterest) {
    throw new CalculationError('The regular payment must be larger than the monthly interest charge.', 'regularPayment');
  }
  // A user-entered payment may not match the remaining term; a computed one settles exactly at term end.
  const base = {
    principal: input.balance,
    annualRate: input.annualRate,
    termPeriods: input.remainingMonths > 0 ? input.remainingMonths : MAX_MONTHS,
    frequency: 'monthly' as const,
    firstPaymentDate: input.nextPaymentDate,
    paymentOverride: input.regularPayment > 0 ? payment : undefined,
  };
  const original = fixedRateSchedule(base);
  const startPeriod = periodForDate(input.nextPaymentDate, input.extraStartDate);
  const accelerated = fixedRateSchedule({
    ...base,
    extra: {
      perPeriod: input.extraMonthly,
      startPeriod,
      annual: input.extraAnnual,
      annualMonth: input.extraAnnualMonth,
      annualStartYear: parseISODate(input.extraStartDate).year,
      lumpSums: input.lumpSum > 0 ? [{ period: periodForDate(input.nextPaymentDate, input.lumpSumDate), amount: input.lumpSum }] : [],
    },
  });
  return {
    regularPayment: payment,
    original,
    accelerated,
    originalPayoffDate: original.payoffDate,
    newPayoffDate: accelerated.payoffDate,
    monthsSaved: original.periods - accelerated.periods,
    interestSaved: roundMoney(dec(original.totalInterest).minus(accelerated.totalInterest)),
    totalExtraPaid: accelerated.totalExtra,
  };
}

/* -------------------------------------------------------------------------- */
/*                     7.4  Biweekly payment strategies                       */
/* -------------------------------------------------------------------------- */

export interface BiweeklyInput {
  balance: number;
  annualRate: number;
  remainingMonths: number;
  monthlyPayment: number;
  nextPaymentDate: string;
}

export type BiweeklyStrategyId = 'monthly' | 'biweekly' | 'held' | 'extraTwelfth';

export interface BiweeklyStrategyResult {
  id: BiweeklyStrategyId;
  label: string;
  description: string;
  paymentAmount: number;
  annualAmountPaid: number;
  payoffMonths: number;
  payoffDate: string | null;
  totalInterest: number;
  interestSaved: number;
  monthsSaved: number;
  schedule: LoanSimulationResult;
}

export function compareBiweekly(input: BiweeklyInput): { monthlyPayment: number; strategies: BiweeklyStrategyResult[] } {
  if (input.balance <= 0) throw new CalculationError('Enter a mortgage balance greater than zero.', 'balance');
  const monthly = resolveRegularPayment(input.balance, input.annualRate, input.remainingMonths, input.monthlyPayment);
  const half = roundMoney(dec(monthly).dividedBy(2));
  const twelfth = roundMoney(dec(monthly).dividedBy(12));
  const common = { principal: input.balance, annualRate: input.annualRate, firstPaymentDate: input.nextPaymentDate };

  const givenPayment = input.monthlyPayment > 0;
  const monthlyTerm = givenPayment ? MAX_MONTHS : input.remainingMonths;
  const monthlySchedule = fixedRateSchedule({ ...common, termPeriods: monthlyTerm, frequency: 'monthly', paymentOverride: givenPayment ? monthly : undefined });
  // Each half-payment is applied on receipt; interest accrues at annualRate / 26 per two-week period.
  const biweeklySchedule = simulateLoan({
    principal: input.balance,
    frequency: 'biweekly',
    firstPaymentDate: input.nextPaymentDate,
    termPeriods: Math.ceil((MAX_MONTHS * 26) / 12),
    rateForPeriod: () => input.annualRate,
    scheduledPayment: () => half,
  });
  // Servicer holds half-payments and posts full monthly payments; the 13th payment each year arrives as extra principal.
  const heldSchedule = simulateLoan({
    principal: input.balance,
    frequency: 'monthly',
    firstPaymentDate: input.nextPaymentDate,
    termPeriods: monthlyTerm,
    rateForPeriod: () => input.annualRate,
    scheduledPayment: () => monthly,
    extraForPeriod: (period) => (period % 12 === 0 ? monthly : 0),
  });
  const extraSchedule = fixedRateSchedule({ ...common, termPeriods: monthlyTerm, frequency: 'monthly', paymentOverride: givenPayment ? monthly : undefined, extra: { perPeriod: twelfth } });

  const baseInterest = monthlySchedule.totalInterest;
  const baseMonths = monthlySchedule.periods;
  const toMonths = (s: LoanSimulationResult, perYear: number) => Math.ceil((s.periods * 12) / perYear);

  const make = (
    id: BiweeklyStrategyId,
    label: string,
    description: string,
    paymentAmount: number,
    annual: number,
    s: LoanSimulationResult,
    perYear: number,
  ): BiweeklyStrategyResult => {
    const months = toMonths(s, perYear);
    return {
      id,
      label,
      description,
      paymentAmount,
      annualAmountPaid: annual,
      payoffMonths: months,
      payoffDate: s.payoffDate,
      totalInterest: s.totalInterest,
      interestSaved: roundMoney(dec(baseInterest).minus(s.totalInterest)),
      monthsSaved: baseMonths - months,
      schedule: s,
    };
  };

  return {
    monthlyPayment: monthly,
    strategies: [
      make('monthly', 'Standard monthly', '12 monthly payments per year.', monthly, roundMoney(dec(monthly).times(12)), monthlySchedule, 12),
      make('biweekly', 'Biweekly, applied on receipt', 'Half the monthly payment every two weeks (26 per year), each applied to the loan when received.', half, roundMoney(dec(half).times(26)), biweeklySchedule, 26),
      make('held', 'Biweekly, held by servicer', 'Half-payments are held and posted monthly; the extra full payment each year is applied to principal.', half, roundMoney(dec(monthly).times(13)), heldSchedule, 12),
      make('extraTwelfth', 'Monthly + 1/12 extra principal', 'Regular monthly payment plus one-twelfth of a payment as extra principal each month.', roundMoney(dec(monthly).plus(twelfth)), roundMoney(dec(monthly).plus(twelfth).times(12)), extraSchedule, 12),
    ],
  };
}
