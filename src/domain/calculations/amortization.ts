import { type Decimal, type DecimalInput, ONE, ZERO, dec, minDec, periodicRate, toCents } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { type PaymentFrequency, PERIODS_PER_YEAR, parseISODate, paymentDate } from '../math/dates';

/**
 * Shared amortization engine.
 *
 * Interest convention: each period accrues `balance × (annualRate / periodsPerYear)`,
 * rounded to cents (half-up) — the convention used by most US fixed-rate
 * mortgage servicers for monthly loans. Scheduled payments are rounded to cents.
 * Any residual balance at the final scheduled period is added to the final
 * payment so the loan always closes at exactly $0.00.
 */

export interface ScheduleRow {
  period: number;
  date: string;
  /** Annual nominal rate (percent) in effect for this period. */
  rate: number;
  openingBalance: number;
  /** Scheduled payment applied this period (interest + scheduled principal), excluding extra principal. */
  payment: number;
  interest: number;
  principal: number;
  extra: number;
  totalPayment: number;
  closingBalance: number;
  cumulativeInterest: number;
  cumulativePrincipal: number;
}

export interface PaymentContext {
  period: number;
  balance: Decimal;
  periodicRate: Decimal;
  annualRate: number;
  remainingPeriods: number;
  rateChanged: boolean;
  previousPayment: Decimal | null;
}

export interface LoanSimulationInput {
  principal: DecimalInput;
  frequency: PaymentFrequency;
  firstPaymentDate: string;
  /** Number of scheduled periods. The simulation never runs longer than this. */
  termPeriods: number;
  rateForPeriod: (period: number) => number;
  scheduledPayment: (ctx: PaymentContext) => DecimalInput;
  extraForPeriod?: (period: number, date: string) => number;
  /**
   * Pay off any remaining balance with the final scheduled payment.
   * Default true. Set false to stop at `termPeriods` and report the remaining balance
   * (e.g. to inspect a balance at a horizon).
   */
  settleAtEnd?: boolean;
}

export interface LoanSimulationResult {
  rows: ScheduleRow[];
  periods: number;
  totalInterest: number;
  totalPrincipal: number;
  totalExtra: number;
  totalPaid: number;
  payoffDate: string | null;
  /** Amount added to the last payment to settle the loan (rounding residual or balloon). */
  finalSettlement: number;
  /** Balance remaining when `settleAtEnd` is false and the loan is not yet paid. */
  remainingBalance: number;
}

const MAX_PERIODS = 52 * 100; // 100 years of weekly payments — hard safety cap

/**
 * Level payment for a fully amortizing loan:  M = P·r / (1 − (1 + r)^−n), and M = P / n when r = 0.
 * Returned unrounded; callers round to cents when posting.
 */
export function amortizingPayment(principal: DecimalInput, annualRatePercent: DecimalInput, periodsPerYear: number, periods: number): Decimal {
  const p = dec(principal);
  if (periods <= 0 || !Number.isFinite(periods)) {
    throw new CalculationError('Enter a loan term greater than zero.');
  }
  if (p.isZero()) return ZERO;
  const r = periodicRate(annualRatePercent, periodsPerYear);
  if (r.isZero()) return p.dividedBy(periods);
  if (r.lessThan(0)) throw new CalculationError('Interest rate cannot be negative.');
  // (1 + r)^-n computed with 34-digit precision avoids cancellation for tiny rates.
  const discount = ONE.plus(r).pow(-periods);
  return p.times(r).dividedBy(ONE.minus(discount));
}

/** Present value of a level payment stream (inverse of amortizingPayment). */
export function loanAmountForPayment(payment: DecimalInput, annualRatePercent: DecimalInput, periodsPerYear: number, periods: number): Decimal {
  const m = dec(payment);
  if (periods <= 0) return ZERO;
  const r = periodicRate(annualRatePercent, periodsPerYear);
  if (r.isZero()) return m.times(periods);
  return m.times(ONE.minus(ONE.plus(r).pow(-periods))).dividedBy(r);
}

/** Generic period-by-period loan simulation. */
export function simulateLoan(input: LoanSimulationInput): LoanSimulationResult {
  const ppy = PERIODS_PER_YEAR[input.frequency];
  const termPeriods = Math.round(input.termPeriods);
  if (!Number.isFinite(termPeriods) || termPeriods <= 0) {
    throw new CalculationError('Enter a loan term greater than zero.');
  }
  if (termPeriods > MAX_PERIODS) {
    throw new CalculationError('The loan term is too long to schedule. Enter a shorter term.');
  }
  parseISODate(input.firstPaymentDate); // validates
  const settle = input.settleAtEnd ?? true;

  let balance = toCents(input.principal);
  if (balance.lessThan(0)) throw new CalculationError('Loan amount cannot be negative.');

  const rows: ScheduleRow[] = [];
  let cumInterest = ZERO;
  let cumPrincipal = ZERO;
  let totalExtra = ZERO;
  let totalPaid = ZERO;
  let previousRate: number | null = null;
  let previousPayment: Decimal | null = null;
  let finalSettlement = ZERO;

  for (let period = 1; period <= termPeriods && balance.greaterThan(0); period++) {
    const annualRate = input.rateForPeriod(period);
    if (!Number.isFinite(annualRate) || annualRate < 0) {
      throw new CalculationError('Interest rate must be zero or greater.');
    }
    const r = periodicRate(annualRate, ppy);
    const date = paymentDate(input.firstPaymentDate, period - 1, input.frequency);
    const opening = balance;
    const interest = toCents(opening.times(r));

    const ctx: PaymentContext = {
      period,
      balance: opening,
      periodicRate: r,
      annualRate,
      remainingPeriods: termPeriods - period + 1,
      rateChanged: previousRate === null || previousRate !== annualRate,
      previousPayment,
    };
    const scheduled = toCents(input.scheduledPayment(ctx));
    if (scheduled.lessThan(interest)) {
      throw new CalculationError(
        'The payment is lower than the interest charged each period, so the balance would grow. Increase the payment or shorten the term.',
      );
    }
    let principal = minDec(scheduled.minus(interest), opening);
    let payment = interest.plus(principal);
    const afterScheduled = opening.minus(principal);

    const extraRequested = input.extraForPeriod ? toCents(Math.max(0, input.extraForPeriod(period, date))) : ZERO;
    const extra = minDec(extraRequested, afterScheduled);
    let closing = afterScheduled.minus(extra);

    if (period === termPeriods && closing.greaterThan(0) && settle) {
      finalSettlement = closing;
      principal = principal.plus(closing);
      payment = payment.plus(closing);
      closing = ZERO;
    }

    cumInterest = cumInterest.plus(interest);
    cumPrincipal = cumPrincipal.plus(principal).plus(extra);
    totalExtra = totalExtra.plus(extra);
    totalPaid = totalPaid.plus(payment).plus(extra);

    rows.push({
      period,
      date,
      rate: annualRate,
      openingBalance: opening.toNumber(),
      payment: payment.toNumber(),
      interest: interest.toNumber(),
      principal: principal.toNumber(),
      extra: extra.toNumber(),
      totalPayment: payment.plus(extra).toNumber(),
      closingBalance: closing.toNumber(),
      cumulativeInterest: cumInterest.toNumber(),
      cumulativePrincipal: cumPrincipal.toNumber(),
    });

    balance = closing;
    previousRate = annualRate;
    previousPayment = scheduled;
  }

  const last = rows[rows.length - 1];
  const paidOff = balance.lessThanOrEqualTo(0);
  return {
    rows,
    periods: rows.length,
    totalInterest: cumInterest.toNumber(),
    totalPrincipal: cumPrincipal.toNumber(),
    totalExtra: totalExtra.toNumber(),
    totalPaid: totalPaid.toNumber(),
    payoffDate: paidOff && last ? last.date : null,
    finalSettlement: finalSettlement.toNumber(),
    remainingBalance: balance.toNumber(),
  };
}

export interface ExtraPaymentPlan {
  /** Extra principal added to every payment starting at `startPeriod`. */
  perPeriod?: number;
  startPeriod?: number;
  /** Extra principal paid once per year in `annualMonth` (calendar month, 1–12). */
  annual?: number;
  annualMonth?: number;
  /** First calendar year (inclusive) in which the annual extra applies. */
  annualStartYear?: number;
  /** One-time payments applied in the given period. */
  lumpSums?: { period: number; amount: number }[];
}

/** Build an `extraForPeriod` callback from a declarative plan. */
export function extraFromPlan(plan: ExtraPaymentPlan | undefined): ((period: number, date: string) => number) | undefined {
  if (!plan) return undefined;
  const perPeriod = plan.perPeriod ?? 0;
  const start = plan.startPeriod ?? 1;
  const annual = plan.annual ?? 0;
  const annualMonth = plan.annualMonth ?? 0;
  const lumps = new Map<number, number>();
  for (const l of plan.lumpSums ?? []) {
    if (l.amount > 0 && l.period >= 1) lumps.set(l.period, (lumps.get(l.period) ?? 0) + l.amount);
  }
  if (perPeriod <= 0 && annual <= 0 && lumps.size === 0) return undefined;
  const appliedYears = new Set<number>();
  return (period, date) => {
    let extra = 0;
    if (perPeriod > 0 && period >= start) extra += perPeriod;
    if (annual > 0 && annualMonth >= 1) {
      const { year, month } = parseISODate(date);
      if (month === annualMonth && !appliedYears.has(year) && year >= (plan.annualStartYear ?? 0) && period >= start) {
        appliedYears.add(year);
        extra += annual;
      }
    }
    extra += lumps.get(period) ?? 0;
    return extra;
  };
}

export interface FixedLoanInput {
  principal: number;
  annualRate: number;
  termPeriods: number;
  frequency: PaymentFrequency;
  firstPaymentDate: string;
  extra?: ExtraPaymentPlan;
  /** Override the scheduled payment (e.g. a known existing payment). */
  paymentOverride?: number;
}

/** Fixed-rate, level-payment schedule. */
export function fixedRateSchedule(input: FixedLoanInput): LoanSimulationResult & { scheduledPayment: number } {
  const ppy = PERIODS_PER_YEAR[input.frequency];
  const level = input.paymentOverride && input.paymentOverride > 0 ? toCents(input.paymentOverride) : toCents(amortizingPayment(input.principal, input.annualRate, ppy, input.termPeriods));
  // When the caller supplies a payment, the loan may run longer or shorter than the nominal term.
  const termPeriods = input.paymentOverride && input.paymentOverride > 0 ? MAX_PERIODS : input.termPeriods;
  const result = simulateLoan({
    principal: input.principal,
    frequency: input.frequency,
    firstPaymentDate: input.firstPaymentDate,
    termPeriods,
    rateForPeriod: () => input.annualRate,
    scheduledPayment: () => level,
    extraForPeriod: extraFromPlan(input.extra),
  });
  return { ...result, scheduledPayment: level.toNumber() };
}

export interface AnnualSummaryRow {
  year: number;
  /** Calendar year of the last payment in this loan year. */
  calendarYear: number;
  payments: number;
  interest: number;
  principal: number;
  extra: number;
  endingBalance: number;
  cumulativeInterest: number;
}

/** Group a schedule into loan years (every `periodsPerYear` payments). */
export function summarizeByYear(rows: ScheduleRow[], periodsPerYear: number): AnnualSummaryRow[] {
  const out: AnnualSummaryRow[] = [];
  for (let i = 0; i < rows.length; i += periodsPerYear) {
    const chunk = rows.slice(i, i + periodsPerYear);
    const last = chunk[chunk.length - 1];
    if (!last) continue;
    let payments = ZERO;
    let interest = ZERO;
    let principal = ZERO;
    let extra = ZERO;
    for (const r of chunk) {
      payments = payments.plus(r.totalPayment);
      interest = interest.plus(r.interest);
      principal = principal.plus(r.principal);
      extra = extra.plus(r.extra);
    }
    out.push({
      year: out.length + 1,
      calendarYear: parseISODate(last.date).year,
      payments: payments.toNumber(),
      interest: interest.toNumber(),
      principal: principal.toNumber(),
      extra: extra.toNumber(),
      endingBalance: last.closingBalance,
      cumulativeInterest: last.cumulativeInterest,
    });
  }
  return out;
}

/** Balance after `k` payments (0 ≤ k), using the schedule; returns the original principal for k = 0. */
export function balanceAfter(result: LoanSimulationResult, principal: number, k: number): number {
  if (k <= 0) return principal;
  const row = result.rows[Math.min(k, result.rows.length) - 1];
  return row ? row.closingBalance : principal;
}

/** Interest paid in the first `k` payments. */
export function interestThrough(result: LoanSimulationResult, k: number): number {
  if (k <= 0) return 0;
  const row = result.rows[Math.min(k, result.rows.length) - 1];
  return row ? row.cumulativeInterest : 0;
}

/** Total of payments (scheduled + extra) in the first `k` periods. */
export function paidThrough(result: LoanSimulationResult, k: number): number {
  let total = ZERO;
  const n = Math.min(k, result.rows.length);
  for (let i = 0; i < n; i++) total = total.plus(result.rows[i]!.totalPayment);
  return total.toNumber();
}
