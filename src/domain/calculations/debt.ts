import { type Decimal, ZERO, dec, maxDec, minDec, roundMoney, toCents } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { addMonths } from '../math/dates';
import { amortizingPayment, fixedRateSchedule } from './amortization';

/**
 * Revolving-credit convention: interest accrues monthly as balance × APR / 12, rounded to cents,
 * on the balance carried from the prior month (an approximation of the average-daily-balance
 * method issuers actually use). New purchases and fees are added after interest each month.
 */

export const MAX_DEBT_MONTHS = 1200; // 100 years

export interface CardMonth {
  month: number;
  date: string;
  startingBalance: number;
  interest: number;
  charges: number;
  payment: number;
  endingBalance: number;
}

export interface CardSimulation {
  months: CardMonth[];
  paidOff: boolean;
  monthsToPayoff: number | null;
  totalInterest: number;
  totalPaid: number;
  totalCharges: number;
  payoffDate: string | null;
  /** Explains why the balance never reaches zero, when it doesn't. */
  neverPaysOffReason: string | null;
}

export interface CardSimulationInput {
  balance: number;
  apr: number;
  monthlyCharges: number;
  monthlyFee: number;
  startDate: string;
  /** Payment for the month given the balance due after interest and charges. */
  paymentFor: (ctx: { month: number; balanceDue: Decimal; interest: Decimal; startingBalance: Decimal }) => Decimal;
  maxMonths?: number;
}

export function simulateCard(input: CardSimulationInput): CardSimulation {
  const maxMonths = input.maxMonths ?? MAX_DEBT_MONTHS;
  let balance = toCents(input.balance);
  const r = dec(input.apr).dividedBy(1200);
  const months: CardMonth[] = [];
  let totalInterest = ZERO;
  let totalPaid = ZERO;
  let totalCharges = ZERO;
  let neverReason: string | null = null;
  let stagnantMonths = 0;

  for (let m = 1; m <= maxMonths && balance.greaterThan(0); m++) {
    const start = balance;
    const interest = toCents(start.times(r));
    const charges = toCents(dec(input.monthlyCharges).plus(input.monthlyFee));
    const due = start.plus(interest).plus(charges);
    let payment = minDec(toCents(input.paymentFor({ month: m, balanceDue: due, interest, startingBalance: start })), due);
    payment = maxDec(payment, ZERO);
    balance = due.minus(payment);
    totalInterest = totalInterest.plus(interest);
    totalPaid = totalPaid.plus(payment);
    totalCharges = totalCharges.plus(charges);
    months.push({
      month: m,
      date: addMonths(input.startDate, m - 1),
      startingBalance: start.toNumber(),
      interest: interest.toNumber(),
      charges: charges.toNumber(),
      payment: payment.toNumber(),
      endingBalance: balance.toNumber(),
    });
    if (balance.greaterThanOrEqualTo(start)) {
      stagnantMonths += 1;
      if (stagnantMonths >= 3) {
        neverReason = 'The payment does not cover the monthly interest, fees, and new purchases, so the balance never goes down.';
        break;
      }
    } else stagnantMonths = 0;
  }
  const paidOff = balance.lessThanOrEqualTo(0);
  if (!paidOff && !neverReason) neverReason = `The balance is not paid off within ${Math.round(maxMonths / 12)} years at this payment.`;
  return {
    months,
    paidOff,
    monthsToPayoff: paidOff ? months.length : null,
    totalInterest: totalInterest.toNumber(),
    totalPaid: totalPaid.toNumber(),
    totalCharges: totalCharges.toNumber(),
    payoffDate: paidOff ? months.at(-1)?.date ?? null : null,
    neverPaysOffReason: paidOff ? null : neverReason,
  };
}

/* -------------------------------------------------------------------------- */
/*                       8.5 Credit card payoff                               */
/* -------------------------------------------------------------------------- */

export interface CardPayoffInput {
  balance: number;
  apr: number;
  monthlyPayment: number;
  monthlyCharges: number;
  monthlyFee: number;
  targetMonths: number;
  startDate: string;
}

export interface CardPayoffResult extends CardSimulation {
  paymentForTarget: number | null;
  firstMonthInterest: number;
}

export function calculateCardPayoff(input: CardPayoffInput): CardPayoffResult {
  if (input.balance <= 0) throw new CalculationError('Enter a card balance greater than zero.', 'balance');
  if (input.monthlyPayment <= 0) throw new CalculationError('Enter a planned monthly payment.', 'monthlyPayment');
  const sim = simulateCard({
    balance: input.balance,
    apr: input.apr,
    monthlyCharges: input.monthlyCharges,
    monthlyFee: input.monthlyFee,
    startDate: input.startDate,
    paymentFor: () => dec(input.monthlyPayment),
  });
  const target = Math.round(input.targetMonths);
  const paymentForTarget =
    target > 0 ? toCents(amortizingPayment(input.balance, input.apr, 12, target).plus(input.monthlyCharges).plus(input.monthlyFee)).toNumber() : null;
  return { ...sim, paymentForTarget, firstMonthInterest: roundMoney(dec(input.balance).times(input.apr).dividedBy(1200)) };
}

/* -------------------------------------------------------------------------- */
/*                    8.6 Credit card minimum payments                        */
/* -------------------------------------------------------------------------- */

export interface MinimumPaymentInput {
  balance: number;
  apr: number;
  /** Percent of the balance due each month. */
  minimumPercent: number;
  /** If true the minimum is percent-of-balance PLUS that month's interest (a common issuer formula). */
  addInterestToMinimum: boolean;
  minimumFloor: number;
  monthlyCharges: number;
  comparisonPayment: number;
  startDate: string;
}

export interface MinimumPaymentResult {
  minimum: CardSimulation;
  fixed: CardSimulation | null;
  firstMinimumPayment: number;
  interestSavedWithFixed: number | null;
}

export function calculateMinimumPayments(input: MinimumPaymentInput): MinimumPaymentResult {
  if (input.balance <= 0) throw new CalculationError('Enter a card balance greater than zero.', 'balance');
  if (input.minimumPercent <= 0 && input.minimumFloor <= 0) throw new CalculationError('Enter the card’s minimum-payment percentage or dollar floor.', 'minimumPercent');
  const minimum = simulateCard({
    balance: input.balance,
    apr: input.apr,
    monthlyCharges: input.monthlyCharges,
    monthlyFee: 0,
    startDate: input.startDate,
    paymentFor: ({ balanceDue, interest }) => {
      const pct = balanceDue.times(input.minimumPercent).dividedBy(100);
      const formula = input.addInterestToMinimum ? pct.plus(interest) : pct;
      return maxDec(toCents(formula), dec(input.minimumFloor));
    },
  });
  const fixed =
    input.comparisonPayment > 0
      ? simulateCard({
          balance: input.balance,
          apr: input.apr,
          monthlyCharges: input.monthlyCharges,
          monthlyFee: 0,
          startDate: input.startDate,
          paymentFor: () => dec(input.comparisonPayment),
        })
      : null;
  return {
    minimum,
    fixed,
    firstMinimumPayment: minimum.months[0]?.payment ?? 0,
    interestSavedWithFixed: fixed && fixed.paidOff && minimum.paidOff ? roundMoney(dec(minimum.totalInterest).minus(fixed.totalInterest)) : null,
  };
}

/* -------------------------------------------------------------------------- */
/*                 8.7 / 8.8  Debt snowball and avalanche                     */
/* -------------------------------------------------------------------------- */

export interface DebtItem {
  name: string;
  balance: number;
  apr: number;
  minPayment: number;
}

export type DebtStrategy = 'snowball' | 'avalanche' | 'minimums';

export interface DebtPlanMonth {
  month: number;
  date: string;
  payments: number[];
  balances: number[];
  totalBalance: number;
  interest: number;
}

export interface DebtPlanResult {
  strategy: DebtStrategy;
  order: number[];
  monthsToDebtFree: number | null;
  debtFreeDate: string | null;
  totalInterest: number;
  totalPaid: number;
  monthlyBudget: number;
  payoffMonthByDebt: (number | null)[];
  interestByDebt: number[];
  months: DebtPlanMonth[];
  neverPaysOffReason: string | null;
}

export function orderDebts(debts: DebtItem[], strategy: DebtStrategy): number[] {
  const idx = debts.map((_, i) => i);
  if (strategy === 'snowball') {
    return idx.sort((a, b) => debts[a]!.balance - debts[b]!.balance || debts[b]!.apr - debts[a]!.apr || a - b);
  }
  if (strategy === 'avalanche') {
    return idx.sort((a, b) => debts[b]!.apr - debts[a]!.apr || debts[a]!.balance - debts[b]!.balance || a - b);
  }
  return idx;
}

export function simulateDebtPlan(debts: DebtItem[], extraMonthly: number, strategy: DebtStrategy, startDate: string): DebtPlanResult {
  if (debts.length === 0) throw new CalculationError('Add at least one debt.');
  for (const d of debts) {
    if (d.balance < 0 || d.apr < 0 || d.minPayment < 0) throw new CalculationError('Balances, APRs, and minimum payments cannot be negative.');
  }
  const order = orderDebts(debts, strategy);
  const balances = debts.map((d) => toCents(d.balance));
  const mins = debts.map((d) => toCents(d.minPayment));
  const rates = debts.map((d) => dec(d.apr).dividedBy(1200));
  const fullBudget = mins.reduce((s, m) => s.plus(m), ZERO).plus(strategy === 'minimums' ? 0 : extraMonthly);
  const payoffMonth: (number | null)[] = debts.map((d) => (d.balance <= 0 ? 0 : null));
  const interestByDebt = debts.map(() => ZERO);
  const months: DebtPlanMonth[] = [];
  let totalInterest = ZERO;
  let totalPaid = ZERO;
  let neverReason: string | null = null;
  let prevTotal = balances.reduce((s, b) => s.plus(b), ZERO);
  let stagnant = 0;

  for (let m = 1; m <= MAX_DEBT_MONTHS; m++) {
    if (balances.every((b) => b.lessThanOrEqualTo(0))) break;
    let monthInterest = ZERO;
    for (let i = 0; i < debts.length; i++) {
      if (balances[i]!.greaterThan(0)) {
        const interest = toCents(balances[i]!.times(rates[i]!));
        balances[i] = balances[i]!.plus(interest);
        interestByDebt[i] = interestByDebt[i]!.plus(interest);
        monthInterest = monthInterest.plus(interest);
      }
    }
    // Minimums-only: freed-up minimums are NOT redirected. Snowball/avalanche: the full budget is kept.
    let available = strategy === 'minimums' ? mins.reduce((s, mn, i) => (balances[i]!.greaterThan(0) ? s.plus(mn) : s), ZERO) : fullBudget;
    const payments = debts.map(() => ZERO);
    for (let i = 0; i < debts.length; i++) {
      if (balances[i]!.lessThanOrEqualTo(0)) continue;
      const pay = minDec(minDec(mins[i]!, balances[i]!), available);
      payments[i] = pay;
      balances[i] = balances[i]!.minus(pay);
      available = available.minus(pay);
    }
    if (strategy !== 'minimums') {
      for (const i of order) {
        if (available.lessThanOrEqualTo(0)) break;
        if (balances[i]!.lessThanOrEqualTo(0)) continue;
        const pay = minDec(available, balances[i]!);
        payments[i] = payments[i]!.plus(pay);
        balances[i] = balances[i]!.minus(pay);
        available = available.minus(pay);
      }
    }
    const paidThisMonth = payments.reduce((s, p) => s.plus(p), ZERO);
    totalPaid = totalPaid.plus(paidThisMonth);
    totalInterest = totalInterest.plus(monthInterest);
    for (let i = 0; i < debts.length; i++) {
      if (payoffMonth[i] === null && balances[i]!.lessThanOrEqualTo(0)) payoffMonth[i] = m;
    }
    const total = balances.reduce((s, b) => s.plus(b), ZERO);
    months.push({
      month: m,
      date: addMonths(startDate, m - 1),
      payments: payments.map((p) => p.toNumber()),
      balances: balances.map((b) => b.toNumber()),
      totalBalance: total.toNumber(),
      interest: monthInterest.toNumber(),
    });
    if (total.greaterThanOrEqualTo(prevTotal)) {
      stagnant += 1;
      if (stagnant >= 3) {
        neverReason = 'Your monthly budget does not cover the interest on these debts, so the total balance never goes down. Increase the budget or minimum payments.';
        break;
      }
    } else stagnant = 0;
    prevTotal = total;
  }

  const allPaid = balances.every((b) => b.lessThanOrEqualTo(0));
  if (!allPaid && !neverReason) neverReason = 'These debts are not paid off within 100 years at the current budget.';
  return {
    strategy,
    order,
    monthsToDebtFree: allPaid ? months.length : null,
    debtFreeDate: allPaid ? months.at(-1)?.date ?? startDate : null,
    totalInterest: totalInterest.toNumber(),
    totalPaid: totalPaid.toNumber(),
    monthlyBudget: fullBudget.toNumber(),
    payoffMonthByDebt: payoffMonth,
    interestByDebt: interestByDebt.map((x) => x.toNumber()),
    months,
    neverPaysOffReason: allPaid ? null : neverReason,
  };
}

export interface DebtPlanComparison {
  primary: DebtPlanResult;
  alternative: DebtPlanResult;
  minimumsOnly: DebtPlanResult;
  interestSavedVsAlternative: number;
  interestSavedVsMinimums: number | null;
  monthsSavedVsMinimums: number | null;
}

export function compareDebtStrategies(debts: DebtItem[], extraMonthly: number, strategy: 'snowball' | 'avalanche', startDate: string): DebtPlanComparison {
  const primary = simulateDebtPlan(debts, extraMonthly, strategy, startDate);
  const alternative = simulateDebtPlan(debts, extraMonthly, strategy === 'snowball' ? 'avalanche' : 'snowball', startDate);
  const minimumsOnly = simulateDebtPlan(debts, 0, 'minimums', startDate);
  const bothPaid = primary.monthsToDebtFree !== null && minimumsOnly.monthsToDebtFree !== null;
  return {
    primary,
    alternative,
    minimumsOnly,
    interestSavedVsAlternative: roundMoney(dec(alternative.totalInterest).minus(primary.totalInterest)),
    interestSavedVsMinimums: bothPaid ? roundMoney(dec(minimumsOnly.totalInterest).minus(primary.totalInterest)) : null,
    monthsSavedVsMinimums: bothPaid ? minimumsOnly.monthsToDebtFree! - primary.monthsToDebtFree! : null,
  };
}

/* -------------------------------------------------------------------------- */
/*                       8.9 Debt consolidation                               */
/* -------------------------------------------------------------------------- */

export interface ConsolidationInput {
  debts: DebtItem[];
  newRate: number;
  newTermMonths: number;
  feePercent: number;
  feeFinanced: boolean;
  startDate: string;
}

export interface ConsolidationResult {
  existingMonthlyPayment: number;
  existingInterest: number;
  existingMonths: number | null;
  existingTotalPaid: number;
  newLoanAmount: number;
  fee: number;
  newMonthlyPayment: number;
  newInterest: number;
  newTotalCost: number;
  newTotalPaid: number;
  monthlyDifference: number;
  totalCostDifference: number | null;
  existingNeverPaysOff: boolean;
}

export function calculateConsolidation(input: ConsolidationInput): ConsolidationResult {
  if (input.debts.length === 0) throw new CalculationError('Add the debts you want to consolidate.');
  if (input.newTermMonths <= 0) throw new CalculationError('Enter a new loan term greater than zero.', 'newTermMonths');
  // Existing debts: each repaid with its own payment, no rollover (status quo).
  const existing = simulateDebtPlan(input.debts, 0, 'minimums', input.startDate);
  const totalBalance = input.debts.reduce((s, d) => s.plus(d.balance), ZERO);
  const fee = roundMoney(totalBalance.times(input.feePercent).dividedBy(100));
  const loanAmount = roundMoney(totalBalance.plus(input.feeFinanced ? fee : 0));
  const s = fixedRateSchedule({ principal: loanAmount, annualRate: input.newRate, termPeriods: input.newTermMonths, frequency: 'monthly', firstPaymentDate: input.startDate });
  const newTotalPaid = roundMoney(dec(s.totalPaid).plus(input.feeFinanced ? 0 : fee));
  const existingPayment = input.debts.reduce((sum, d) => sum.plus(d.minPayment), ZERO).toNumber();
  return {
    existingMonthlyPayment: existingPayment,
    existingInterest: existing.totalInterest,
    existingMonths: existing.monthsToDebtFree,
    existingTotalPaid: existing.totalPaid,
    newLoanAmount: loanAmount,
    fee,
    newMonthlyPayment: s.scheduledPayment,
    newInterest: s.totalInterest,
    newTotalCost: roundMoney(dec(s.totalInterest).plus(fee)),
    newTotalPaid,
    monthlyDifference: roundMoney(dec(existingPayment).minus(s.scheduledPayment)),
    totalCostDifference: existing.monthsToDebtFree !== null ? roundMoney(dec(existing.totalPaid).minus(newTotalPaid)) : null,
    existingNeverPaysOff: existing.monthsToDebtFree === null,
  };
}

/* -------------------------------------------------------------------------- */
/*                       8.10 Balance transfer                                */
/* -------------------------------------------------------------------------- */

export interface BalanceTransferInput {
  balance: number;
  currentApr: number;
  transferFeePercent: number;
  promoApr: number;
  promoMonths: number;
  postPromoApr: number;
  monthlyPayment: number;
  startDate: string;
}

export interface BalanceTransferResult {
  transferFee: number;
  transferredBalance: number;
  balanceAfterPromo: number;
  paymentToClearInPromo: number;
  keep: CardSimulation;
  transfer: CardSimulation;
  estimatedSavings: number | null;
}

export function calculateBalanceTransfer(input: BalanceTransferInput): BalanceTransferResult {
  if (input.balance <= 0) throw new CalculationError('Enter a card balance greater than zero.', 'balance');
  if (input.monthlyPayment <= 0) throw new CalculationError('Enter a planned monthly payment.', 'monthlyPayment');
  const fee = roundMoney(dec(input.balance).times(input.transferFeePercent).dividedBy(100));
  const transferred = roundMoney(dec(input.balance).plus(fee));
  const keep = simulateCard({ balance: input.balance, apr: input.currentApr, monthlyCharges: 0, monthlyFee: 0, startDate: input.startDate, paymentFor: () => dec(input.monthlyPayment) });

  // Transfer card: promo APR for promoMonths, then the go-to APR.
  let balance = toCents(transferred);
  const months: CardMonth[] = [];
  let totalInterest = ZERO;
  let totalPaid = ZERO;
  let balanceAfterPromo = 0;
  let neverReason: string | null = null;
  for (let m = 1; m <= MAX_DEBT_MONTHS && balance.greaterThan(0); m++) {
    const apr = m <= input.promoMonths ? input.promoApr : input.postPromoApr;
    const start = balance;
    const interest = toCents(start.times(apr).dividedBy(1200));
    const due = start.plus(interest);
    const payment = minDec(toCents(input.monthlyPayment), due);
    balance = due.minus(payment);
    totalInterest = totalInterest.plus(interest);
    totalPaid = totalPaid.plus(payment);
    months.push({ month: m, date: addMonths(input.startDate, m - 1), startingBalance: start.toNumber(), interest: interest.toNumber(), charges: 0, payment: payment.toNumber(), endingBalance: balance.toNumber() });
    if (m === input.promoMonths) balanceAfterPromo = balance.toNumber();
    if (m > input.promoMonths && balance.greaterThanOrEqualTo(start)) {
      neverReason = 'After the promotion ends, the payment does not cover the interest.';
      break;
    }
  }
  const paidOff = balance.lessThanOrEqualTo(0);
  const transfer: CardSimulation = {
    months,
    paidOff,
    monthsToPayoff: paidOff ? months.length : null,
    totalInterest: totalInterest.toNumber(),
    totalPaid: totalPaid.plus(0).toNumber(),
    totalCharges: 0,
    payoffDate: paidOff ? months.at(-1)?.date ?? null : null,
    neverPaysOffReason: paidOff ? null : neverReason ?? 'Not paid off within 100 years.',
  };
  if (input.promoMonths > 0 && months.length < input.promoMonths) balanceAfterPromo = 0;
  const paymentToClear =
    input.promoMonths > 0 ? toCents(amortizingPayment(transferred, input.promoApr, 12, Math.round(input.promoMonths))).toNumber() : 0;
  // Savings compares total out-of-pocket: the fee is already inside the transferred balance.
  const estimatedSavings = keep.paidOff && transfer.paidOff ? roundMoney(dec(keep.totalPaid).minus(transfer.totalPaid)) : null;
  return { transferFee: fee, transferredBalance: transferred, balanceAfterPromo, paymentToClearInPromo: paymentToClear, keep, transfer, estimatedSavings };
}
