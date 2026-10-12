import { type Decimal, ZERO, dec, minDec, roundMoney, toCents } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { addMonths } from '../math/dates';
import { type LoanSimulationResult, amortizingPayment, fixedRateSchedule, simulateLoan } from './amortization';

/* -------------------------------------------------------------------------- */
/*                      7.9  Adjustable-rate mortgage                         */
/* -------------------------------------------------------------------------- */

export interface ArmInput {
  loanAmount: number;
  termYears: number;
  initialRate: number;
  /** Initial fixed-rate period in months (e.g. 60 for a 5/6 ARM). */
  fixedMonths: number;
  /** Months between adjustments after the fixed period (e.g. 6 or 12). */
  adjustmentMonths: number;
  /** Hypothetical index value at the first adjustment (percent). */
  indexRate: number;
  margin: number;
  initialCap: number;
  periodicCap: number;
  /** Maximum increase over the initial rate over the life of the loan. */
  lifetimeCap: number;
  /** Lowest rate the note allows (percent). */
  rateFloor: number;
  /** Round the fully indexed rate to the nearest 0.125% (common note convention). */
  roundToEighth: boolean;
  /** Index change per adjustment for the rising / falling scenarios (percentage points). */
  scenarioStep: number;
  firstPaymentDate: string;
}

export type ArmScenarioId = 'base' | 'rising' | 'falling' | 'worst';

export interface ArmAdjustment {
  period: number;
  date: string;
  index: number;
  fullyIndexedRate: number;
  rate: number;
  payment: number;
  capApplied: 'none' | 'initial' | 'periodic' | 'lifetime' | 'floor';
}

export interface ArmScenarioResult {
  id: ArmScenarioId;
  label: string;
  description: string;
  adjustments: ArmAdjustment[];
  initialPayment: number;
  maxPayment: number;
  maxRate: number;
  totalInterest: number;
  balanceAtFirstAdjustment: number;
  paymentIncreaseAtFirstAdjustment: number;
  schedule: LoanSimulationResult;
}

const roundEighth = (rate: number) => Math.round(rate * 8) / 8;

export function armRatePath(input: ArmInput, indexAt: (adjustmentNumber: number) => number): { rates: number[]; adjustments: Omit<ArmAdjustment, 'payment' | 'date'>[] } {
  const n = Math.round(input.termYears * 12);
  const rates: number[] = [];
  const adjustments: Omit<ArmAdjustment, 'payment' | 'date'>[] = [];
  const ceiling = input.initialRate + input.lifetimeCap;
  const floor = Math.max(0, input.rateFloor);
  let current = input.initialRate;
  let k = 0;
  for (let p = 1; p <= n; p++) {
    const isAdjustment = p > input.fixedMonths && (p - input.fixedMonths - 1) % input.adjustmentMonths === 0;
    if (isAdjustment) {
      k += 1;
      const index = indexAt(k);
      let fully = index + input.margin;
      if (input.roundToEighth && Number.isFinite(fully)) fully = roundEighth(fully);
      const maxChange = k === 1 ? input.initialCap : input.periodicCap;
      let next = Math.min(Math.max(fully, current - maxChange), current + maxChange);
      let capApplied: ArmAdjustment['capApplied'] = 'none';
      if (fully > current + maxChange || fully < current - maxChange) capApplied = k === 1 ? 'initial' : 'periodic';
      if (next > ceiling) {
        next = ceiling;
        capApplied = 'lifetime';
      }
      if (next < floor) {
        next = floor;
        capApplied = 'floor';
      }
      current = Math.round(next * 1e6) / 1e6;
      adjustments.push({ period: p, index, fullyIndexedRate: fully, rate: current, capApplied });
    }
    rates.push(current);
  }
  return { rates, adjustments };
}

export function calculateArm(input: ArmInput): { scenarios: ArmScenarioResult[]; fixedComparisonPayment: number } {
  if (input.loanAmount <= 0) throw new CalculationError('Enter a loan amount greater than zero.', 'loanAmount');
  const n = Math.round(input.termYears * 12);
  if (input.fixedMonths >= n) throw new CalculationError('The initial fixed period must be shorter than the loan term.', 'fixedMonths');
  if (input.adjustmentMonths <= 0) throw new CalculationError('Enter an adjustment frequency greater than zero.', 'adjustmentMonths');

  const defs: { id: ArmScenarioId; label: string; description: string; indexAt: (k: number) => number }[] = [
    { id: 'base', label: 'Base', description: 'Index stays at the value you entered.', indexAt: () => input.indexRate },
    { id: 'rising', label: 'Rising rates', description: `Index rises ${input.scenarioStep} pts at every adjustment.`, indexAt: (k) => input.indexRate + input.scenarioStep * k },
    { id: 'falling', label: 'Falling rates', description: `Index falls ${input.scenarioStep} pts at every adjustment (not below 0%).`, indexAt: (k) => Math.max(0, input.indexRate - input.scenarioStep * k) },
    { id: 'worst', label: 'Worst case under caps', description: 'Rate rises by the maximum the caps allow at every adjustment.', indexAt: () => Number.POSITIVE_INFINITY },
  ];

  const scenarios = defs.map((def) => {
    const { rates, adjustments } = armRatePath(input, def.indexAt);
    const adjustmentPeriods = new Set(adjustments.map((a) => a.period));
    const schedule = simulateLoan({
      principal: input.loanAmount,
      frequency: 'monthly',
      firstPaymentDate: input.firstPaymentDate,
      termPeriods: n,
      rateForPeriod: (p) => rates[p - 1] ?? input.initialRate,
      // Payment is recalculated at each adjustment to fully amortize the remaining balance over the remaining term.
      scheduledPayment: (ctx) =>
        ctx.period === 1 || adjustmentPeriods.has(ctx.period) || !ctx.previousPayment
          ? amortizingPayment(ctx.balance, ctx.annualRate, 12, ctx.remainingPeriods)
          : ctx.previousPayment,
    });
    const rowsByPeriod = schedule.rows;
    const fullAdjustments: ArmAdjustment[] = adjustments
      .filter((a) => a.period <= rowsByPeriod.length)
      .map((a) => ({ ...a, date: rowsByPeriod[a.period - 1]?.date ?? addMonths(input.firstPaymentDate, a.period - 1), payment: rowsByPeriod[a.period - 1]?.payment ?? 0 }));
    const initialPayment = rowsByPeriod[0]?.payment ?? 0;
    // The final row may include a cents-level settlement; exclude it from the max-payment scan.
    const regularRows = rowsByPeriod.slice(0, -1).length > 0 ? rowsByPeriod.slice(0, -1) : rowsByPeriod;
    const maxPayment = regularRows.reduce((m, r) => Math.max(m, r.payment), 0);
    const first = fullAdjustments[0];
    return {
      id: def.id,
      label: def.label,
      description: def.description,
      adjustments: fullAdjustments,
      initialPayment,
      maxPayment,
      maxRate: Math.max(...rates),
      totalInterest: schedule.totalInterest,
      balanceAtFirstAdjustment: rowsByPeriod[input.fixedMonths - 1]?.closingBalance ?? input.loanAmount,
      paymentIncreaseAtFirstAdjustment: first ? roundMoney(dec(first.payment).minus(initialPayment)) : 0,
      schedule,
    };
  });

  return {
    scenarios,
    fixedComparisonPayment: toCents(amortizingPayment(input.loanAmount, input.initialRate, 12, n)).toNumber(),
  };
}

/* -------------------------------------------------------------------------- */
/*                      7.10  Interest-only mortgage                          */
/* -------------------------------------------------------------------------- */

export type InterestOnlyStructure = 'amortize' | 'balloon';

export interface InterestOnlyInput {
  principal: number;
  annualRate: number;
  interestOnlyYears: number;
  structure: InterestOnlyStructure;
  /** Amortization period after the interest-only period (structure = 'amortize'). */
  amortizationYears: number;
  firstPaymentDate: string;
}

export interface InterestOnlyResult {
  interestOnlyPayment: number;
  paymentAfterInterestOnly: number;
  paymentIncrease: number;
  paymentIncreasePercent: number;
  balanceAtInterestOnlyEnd: number;
  balloonAmount: number;
  balloonDate: string | null;
  totalInterest: number;
  totalPaid: number;
  comparisonAmortizingPayment: number;
  comparisonAmortizingInterest: number;
  schedule: LoanSimulationResult;
}

export function calculateInterestOnly(input: InterestOnlyInput): InterestOnlyResult {
  if (input.principal <= 0) throw new CalculationError('Enter a loan amount greater than zero.', 'principal');
  const io = Math.round(input.interestOnlyYears * 12);
  if (io <= 0) throw new CalculationError('Enter an interest-only period greater than zero.', 'interestOnlyYears');
  const amort = input.structure === 'amortize' ? Math.round(input.amortizationYears * 12) : 0;
  if (input.structure === 'amortize' && amort <= 0) {
    throw new CalculationError('Enter an amortization period greater than zero.', 'amortizationYears');
  }
  const total = io + amort;
  let amortizingLevel: Decimal | null = null;
  const schedule = simulateLoan({
    principal: input.principal,
    frequency: 'monthly',
    firstPaymentDate: input.firstPaymentDate,
    termPeriods: total,
    rateForPeriod: () => input.annualRate,
    scheduledPayment: (ctx) => {
      if (ctx.period <= io) return toCents(ctx.balance.times(ctx.periodicRate));
      if (!amortizingLevel) amortizingLevel = toCents(amortizingPayment(ctx.balance, input.annualRate, 12, ctx.remainingPeriods));
      return amortizingLevel;
    },
  });
  const ioPayment = schedule.rows[0]?.payment ?? 0;
  const after = input.structure === 'amortize' ? schedule.rows[io]?.payment ?? 0 : 0;
  const balloon = input.structure === 'balloon' ? schedule.finalSettlement : 0;
  const comparison = fixedRateSchedule({ principal: input.principal, annualRate: input.annualRate, termPeriods: total, frequency: 'monthly', firstPaymentDate: input.firstPaymentDate });
  return {
    interestOnlyPayment: ioPayment,
    paymentAfterInterestOnly: after,
    paymentIncrease: input.structure === 'amortize' ? roundMoney(dec(after).minus(ioPayment)) : 0,
    paymentIncreasePercent: input.structure === 'amortize' && ioPayment > 0 ? ((after - ioPayment) / ioPayment) * 100 : 0,
    balanceAtInterestOnlyEnd: schedule.rows[io - 1]?.closingBalance ?? 0,
    balloonAmount: balloon,
    balloonDate: input.structure === 'balloon' ? schedule.rows[io - 1]?.date ?? null : null,
    totalInterest: schedule.totalInterest,
    totalPaid: schedule.totalPaid,
    comparisonAmortizingPayment: comparison.scheduledPayment,
    comparisonAmortizingInterest: comparison.totalInterest,
    schedule,
  };
}

/* -------------------------------------------------------------------------- */
/*                               7.14  HELOC                                  */
/* -------------------------------------------------------------------------- */

export type HelocDrawPayment = 'interestOnly' | 'amortizing';

export interface HelocInput {
  creditLimit: number;
  currentBalance: number;
  annualRate: number;
  drawYears: number;
  repayYears: number;
  drawPaymentType: HelocDrawPayment;
  monthlyDraw: number;
  monthlyExtraRepayment: number;
  /** Change in the variable rate each year (percentage points, may be negative). */
  annualRateChange: number;
  /** Lifetime maximum rate; 0 = no cap modeled. */
  maxRate: number;
  startDate: string;
}

export interface HelocMonth {
  month: number;
  date: string;
  phase: 'draw' | 'repay';
  rate: number;
  draw: number;
  interest: number;
  payment: number;
  balance: number;
}

export interface HelocResult {
  currentInterestOnlyPayment: number;
  lastDrawPeriodPayment: number;
  firstRepaymentPayment: number;
  maxPayment: number;
  paymentReset: number;
  balanceAtRepaymentStart: number;
  totalInterest: number;
  totalPaid: number;
  totalDrawn: number;
  payoffDate: string | null;
  months: HelocMonth[];
}

export function calculateHeloc(input: HelocInput): HelocResult {
  if (input.creditLimit <= 0) throw new CalculationError('Enter a credit line greater than zero.', 'creditLimit');
  if (input.currentBalance > input.creditLimit) throw new CalculationError('The drawn balance cannot exceed the credit line.', 'currentBalance');
  const drawM = Math.round(input.drawYears * 12);
  const repayM = Math.round(input.repayYears * 12);
  if (repayM <= 0) throw new CalculationError('Enter a repayment period greater than zero.', 'repayYears');
  const totalM = drawM + repayM;

  const rateFor = (m: number) => {
    let r = input.annualRate + input.annualRateChange * Math.floor((m - 1) / 12);
    if (input.maxRate > 0) r = Math.min(r, input.maxRate);
    return Math.max(0, r);
  };

  let balance = toCents(input.currentBalance);
  let totalInterest = ZERO;
  let totalPaid = ZERO;
  let totalDrawn = ZERO;
  const months: HelocMonth[] = [];
  let payoffDate: string | null = null;

  for (let m = 1; m <= totalM; m++) {
    const date = addMonths(input.startDate, m - 1);
    const phase: HelocMonth['phase'] = m <= drawM ? 'draw' : 'repay';
    const rate = rateFor(m);
    const r = dec(rate).dividedBy(1200);
    let draw = ZERO;
    if (phase === 'draw' && input.monthlyDraw > 0) {
      draw = minDec(toCents(input.monthlyDraw), dec(input.creditLimit).minus(balance));
      if (draw.lessThan(0)) draw = ZERO;
      balance = balance.plus(draw);
      totalDrawn = totalDrawn.plus(draw);
    }
    const interest = toCents(balance.times(r));
    let payment: Decimal;
    if (phase === 'draw') {
      const base = input.drawPaymentType === 'interestOnly' ? interest : toCents(amortizingPayment(balance, rate, 12, totalM - m + 1));
      payment = base.plus(input.monthlyExtraRepayment);
    } else {
      payment = toCents(amortizingPayment(balance, rate, 12, totalM - m + 1));
    }
    const due = balance.plus(interest);
    if (payment.greaterThan(due) || m === totalM) payment = due;
    if (payment.lessThan(interest)) payment = interest;
    balance = due.minus(payment);
    totalInterest = totalInterest.plus(interest);
    totalPaid = totalPaid.plus(payment);
    months.push({
      month: m,
      date,
      phase,
      rate,
      draw: draw.toNumber(),
      interest: interest.toNumber(),
      payment: payment.toNumber(),
      balance: balance.toNumber(),
    });
    if (balance.lessThanOrEqualTo(0) && (phase === 'repay' || input.monthlyDraw <= 0)) {
      payoffDate = date;
      break;
    }
  }

  const lastDraw = months.filter((x) => x.phase === 'draw').at(-1);
  const firstRepay = months.find((x) => x.phase === 'repay');
  const regular = months.slice(0, -1);
  return {
    currentInterestOnlyPayment: roundMoney(dec(input.currentBalance).times(input.annualRate).dividedBy(1200)),
    lastDrawPeriodPayment: lastDraw?.payment ?? 0,
    firstRepaymentPayment: firstRepay?.payment ?? 0,
    maxPayment: (regular.length ? regular : months).reduce((mx, x) => Math.max(mx, x.payment), 0),
    paymentReset: firstRepay && lastDraw ? roundMoney(dec(firstRepay.payment).minus(lastDraw.payment)) : 0,
    balanceAtRepaymentStart: lastDraw?.balance ?? input.currentBalance,
    totalInterest: totalInterest.toNumber(),
    totalPaid: totalPaid.toNumber(),
    totalDrawn: totalDrawn.toNumber(),
    payoffDate,
    months,
  };
}
