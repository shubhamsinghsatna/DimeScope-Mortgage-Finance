import { ZERO, dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { type LoanSimulationResult, fixedRateSchedule } from './amortization';
import { resolveRegularPayment } from './extraPayments';

export interface RefinanceInput {
  currentBalance: number;
  currentRate: number;
  currentRemainingMonths: number;
  /** 0 = calculate from balance, rate and remaining term. */
  currentPayment: number;
  newRate: number;
  newTermYears: number;
  closingCosts: number;
  pointsPercent: number;
  /** Portion of closing costs and points rolled into the new loan. */
  financedCosts: number;
  /** Optional cash paid at closing to reduce the new loan balance (cash-in refinance). */
  cashInAtClosing: number;
  yearsInHome: number;
  startDate: string;
}

export interface RefinanceResult {
  oldPayment: number;
  newPayment: number;
  monthlyDifference: number;
  newLoanAmount: number;
  pointsCost: number;
  totalRefinanceCosts: number;
  upfrontCash: number;
  simpleBreakEvenMonths: number | null;
  /** First month where refinancing is ahead on payments + remaining balance + upfront cash. */
  horizonBreakEvenMonth: number | null;
  horizonMonths: number;
  keepCostAtHorizon: number;
  refiCostAtHorizon: number;
  netBenefitAtHorizon: number;
  keepBalanceAtHorizon: number;
  refiBalanceAtHorizon: number;
  oldRemainingInterest: number;
  newTotalInterest: number;
  oldRemainingPayments: number;
  newTotalPayments: number;
  termExtensionMonths: number;
  oldSchedule: LoanSimulationResult;
  newSchedule: LoanSimulationResult;
  /** Cumulative cost difference by year: positive = refinancing ahead. */
  yearlyAdvantage: { year: number; advantage: number }[];
}

const cumulative = (s: LoanSimulationResult) => {
  const paid: number[] = [0];
  let total = ZERO;
  for (const r of s.rows) {
    total = total.plus(r.totalPayment);
    paid.push(total.toNumber());
  }
  return paid;
};

export function calculateRefinance(input: RefinanceInput): RefinanceResult {
  if (input.currentBalance <= 0) throw new CalculationError('Enter the current mortgage balance.', 'currentBalance');
  if (input.newTermYears <= 0) throw new CalculationError('Enter a new loan term greater than zero.', 'newTermYears');
  if (input.cashInAtClosing > input.currentBalance) throw new CalculationError('Cash paid at closing cannot exceed the current balance.', 'cashInAtClosing');

  const oldPayment = resolveRegularPayment(input.currentBalance, input.currentRate, input.currentRemainingMonths, input.currentPayment);
  const oldSchedule = fixedRateSchedule({
    principal: input.currentBalance,
    annualRate: input.currentRate,
    termPeriods: input.currentRemainingMonths,
    frequency: 'monthly',
    firstPaymentDate: input.startDate,
    paymentOverride: input.currentPayment > 0 ? oldPayment : undefined,
  });

  const baseLoan = dec(input.currentBalance).minus(input.cashInAtClosing);
  const pointsCost = roundMoney(baseLoan.times(input.pointsPercent).dividedBy(100));
  const totalCosts = roundMoney(dec(input.closingCosts).plus(pointsCost));
  if (input.financedCosts > totalCosts) {
    throw new CalculationError('Financed costs cannot exceed closing costs plus points.', 'financedCosts');
  }
  const newLoanAmount = roundMoney(baseLoan.plus(input.financedCosts));
  const upfrontCash = roundMoney(dec(totalCosts).minus(input.financedCosts).plus(input.cashInAtClosing));
  const newTermMonths = Math.round(input.newTermYears * 12);
  const newSchedule = fixedRateSchedule({
    principal: newLoanAmount,
    annualRate: input.newRate,
    termPeriods: newTermMonths,
    frequency: 'monthly',
    firstPaymentDate: input.startDate,
  });
  const newPayment = newSchedule.scheduledPayment;
  const monthlyDifference = roundMoney(dec(oldPayment).minus(newPayment));

  const oldPaid = cumulative(oldSchedule);
  const newPaid = cumulative(newSchedule);
  const balanceAt = (s: LoanSimulationResult, principal: number, m: number) =>
    m <= 0 ? principal : m >= s.rows.length ? 0 : s.rows[m - 1]!.closingBalance;
  const paidAt = (paid: number[], m: number) => paid[Math.min(m, paid.length - 1)] ?? 0;

  const keepCost = (m: number) => dec(paidAt(oldPaid, m)).plus(balanceAt(oldSchedule, input.currentBalance, m));
  const refiCost = (m: number) => dec(upfrontCash).plus(paidAt(newPaid, m)).plus(balanceAt(newSchedule, newLoanAmount, m));

  const horizon = Math.max(1, Math.round(input.yearsInHome * 12));
  const maxMonths = Math.max(oldSchedule.periods, newSchedule.periods);
  let horizonBreakEvenMonth: number | null = null;
  for (let m = 1; m <= maxMonths; m++) {
    if (keepCost(m).minus(refiCost(m)).greaterThanOrEqualTo(0)) {
      horizonBreakEvenMonth = m;
      break;
    }
  }
  const yearlyAdvantage: { year: number; advantage: number }[] = [];
  const years = Math.min(50, Math.ceil(horizon / 12));
  for (let y = 1; y <= years; y++) {
    const m = Math.min(y * 12, horizon);
    yearlyAdvantage.push({ year: y, advantage: roundMoney(keepCost(m).minus(refiCost(m))) });
  }

  const keepAtH = roundMoney(keepCost(horizon));
  const refiAtH = roundMoney(refiCost(horizon));

  return {
    oldPayment,
    newPayment,
    monthlyDifference,
    newLoanAmount,
    pointsCost,
    totalRefinanceCosts: totalCosts,
    upfrontCash,
    simpleBreakEvenMonths: monthlyDifference > 0 && totalCosts > 0 ? Math.ceil(totalCosts / monthlyDifference) : monthlyDifference > 0 ? 0 : null,
    horizonBreakEvenMonth,
    horizonMonths: horizon,
    keepCostAtHorizon: keepAtH,
    refiCostAtHorizon: refiAtH,
    netBenefitAtHorizon: roundMoney(dec(keepAtH).minus(refiAtH)),
    keepBalanceAtHorizon: balanceAt(oldSchedule, input.currentBalance, horizon),
    refiBalanceAtHorizon: balanceAt(newSchedule, newLoanAmount, horizon),
    oldRemainingInterest: oldSchedule.totalInterest,
    newTotalInterest: newSchedule.totalInterest,
    oldRemainingPayments: oldSchedule.totalPaid,
    newTotalPayments: newSchedule.totalPaid,
    termExtensionMonths: newSchedule.periods - oldSchedule.periods,
    oldSchedule,
    newSchedule,
    yearlyAdvantage,
  };
}
