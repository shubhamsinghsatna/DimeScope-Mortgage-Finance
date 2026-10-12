import { Decimal, ZERO, dec, roundMoney, toCents } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { addMonths } from '../math/dates';
import { type LoanSimulationResult, type ScheduleRow, amortizingPayment, fixedRateSchedule, loanAmountForPayment } from './amortization';

/* -------------------------------------------------------------------------- */
/*                               Shared helpers                               */
/* -------------------------------------------------------------------------- */

/** Loan-to-value as a percentage. Returns 0 when value is 0 to avoid division by zero. */
export const ltvPercent = (loan: number, value: number): number => (value > 0 ? dec(loan).dividedBy(value).times(100).toNumber() : 0);

/** Monthly mortgage-insurance amount from an annual rate on the loan amount. */
export const monthlyFromAnnualRate = (base: number, annualPercent: number): number => roundMoney(dec(base).times(annualPercent).dividedBy(100).dividedBy(12));

export interface PmiMilestones {
  /** Payment number when the scheduled balance first reaches 80% of original value (borrower may request cancellation). */
  requestPeriod: number | null;
  requestDate: string | null;
  /** Payment number when the scheduled balance first reaches 78% of original value (automatic termination if current). */
  autoPeriod: number | null;
  autoDate: string | null;
  /** First payment after the midpoint of the amortization period (final termination). */
  midpointPeriod: number;
  midpointDate: string | null;
  /** Number of monthly payments that include PMI under the automatic-termination rule. */
  monthsCharged: number;
}

/**
 * Conventional-loan PMI milestones based on the ORIGINAL amortization schedule,
 * reflecting the Homeowners Protection Act (12 U.S.C. 4901 et seq.):
 *  - borrower-requested cancellation when the balance is scheduled to reach 80% of original value
 *  - automatic termination when scheduled to reach 78%
 *  - final termination at the midpoint of the amortization period
 * Real eligibility depends on payment history, liens, and servicer requirements.
 */
export function pmiMilestones(rows: ScheduleRow[], originalValue: number, termMonths: number): PmiMilestones {
  const limit80 = dec(originalValue).times(0.8);
  const limit78 = dec(originalValue).times(0.78);
  let requestPeriod: number | null = null;
  let autoPeriod: number | null = null;
  for (const row of rows) {
    if (requestPeriod === null && dec(row.closingBalance).lessThanOrEqualTo(limit80)) requestPeriod = row.period;
    if (autoPeriod === null && dec(row.closingBalance).lessThanOrEqualTo(limit78)) {
      autoPeriod = row.period;
      break;
    }
  }
  const midpointPeriod = Math.ceil(termMonths / 2) + 1;
  const dateOf = (p: number | null) => (p !== null ? rows[Math.min(p, rows.length) - 1]?.date ?? null : null);
  // PMI is charged on payments before termination; the terminating payment (balance reaching 78%) is the last one charged.
  const lastCharged = Math.min(autoPeriod ?? Number.POSITIVE_INFINITY, midpointPeriod - 1, rows.length);
  return {
    requestPeriod,
    requestDate: dateOf(requestPeriod),
    autoPeriod,
    autoDate: dateOf(autoPeriod),
    midpointPeriod,
    midpointDate: dateOf(midpointPeriod),
    monthsCharged: Math.max(0, lastCharged),
  };
}

/* -------------------------------------------------------------------------- */
/*                         7.1  Standard mortgage                             */
/* -------------------------------------------------------------------------- */

export type PmiMode = 'rate' | 'amount' | 'none';

export interface MortgageInput {
  homePrice: number;
  downPayment: number;
  annualRate: number;
  termYears: number;
  firstPaymentDate: string;
  propertyTaxAnnual: number;
  insuranceAnnual: number;
  pmiMode: PmiMode;
  /** Annual PMI rate as % of the original loan amount (used when pmiMode = 'rate'). */
  pmiRate: number;
  /** Monthly PMI premium (used when pmiMode = 'amount'). */
  pmiMonthly: number;
  hoaMonthly: number;
  otherMonthly: number;
  extraMonthly: number;
}

export interface MortgageResult {
  loanAmount: number;
  downPaymentPercent: number;
  ltv: number;
  principalAndInterest: number;
  monthlyTax: number;
  monthlyInsurance: number;
  monthlyPmi: number;
  monthlyHoa: number;
  monthlyOther: number;
  totalMonthly: number;
  totalInterest: number;
  totalPrincipal: number;
  totalPrincipalAndInterest: number;
  totalPmi: number;
  pmiMonths: number;
  pmi: PmiMilestones | null;
  totalNonLoanCosts: number;
  totalOutflow: number;
  payoffDate: string | null;
  termMonths: number;
  schedule: LoanSimulationResult;
  withExtra: {
    schedule: LoanSimulationResult;
    interestSaved: number;
    monthsSaved: number;
    payoffDate: string | null;
  } | null;
}

export function calculateMortgage(input: MortgageInput): MortgageResult {
  if (input.homePrice <= 0) throw new CalculationError('Enter a home price greater than zero.', 'homePrice');
  if (input.downPayment < 0) throw new CalculationError('Down payment cannot be negative.', 'downPayment');
  if (input.downPayment > input.homePrice) throw new CalculationError('Down payment cannot exceed the home price.', 'downPayment');
  if (input.termYears <= 0) throw new CalculationError('Enter a loan term greater than zero.', 'termYears');

  const termMonths = Math.round(input.termYears * 12);
  const loanAmount = roundMoney(dec(input.homePrice).minus(input.downPayment));
  const schedule = fixedRateSchedule({
    principal: loanAmount,
    annualRate: input.annualRate,
    termPeriods: termMonths,
    frequency: 'monthly',
    firstPaymentDate: input.firstPaymentDate,
  });
  const pi = schedule.scheduledPayment;
  const ltv = ltvPercent(loanAmount, input.homePrice);

  let monthlyPmi = 0;
  let pmi: PmiMilestones | null = null;
  if (input.pmiMode !== 'none' && ltv > 80 && loanAmount > 0) {
    monthlyPmi = input.pmiMode === 'rate' ? monthlyFromAnnualRate(loanAmount, input.pmiRate) : roundMoney(input.pmiMonthly);
    pmi = pmiMilestones(schedule.rows, input.homePrice, termMonths);
  }
  const pmiMonths = pmi ? pmi.monthsCharged : 0;
  const totalPmi = roundMoney(dec(monthlyPmi).times(pmiMonths));

  const monthlyTax = roundMoney(dec(input.propertyTaxAnnual).dividedBy(12));
  const monthlyInsurance = roundMoney(dec(input.insuranceAnnual).dividedBy(12));
  const monthlyHoa = roundMoney(input.hoaMonthly);
  const monthlyOther = roundMoney(input.otherMonthly);
  const totalMonthly = roundMoney(dec(pi).plus(monthlyTax).plus(monthlyInsurance).plus(monthlyPmi).plus(monthlyHoa).plus(monthlyOther));

  const months = schedule.periods;
  const totalNonLoanCosts = roundMoney(
    dec(monthlyTax).plus(monthlyInsurance).plus(monthlyHoa).plus(monthlyOther).times(months).plus(totalPmi),
  );
  const totalPrincipalAndInterest = schedule.totalPaid;
  const totalOutflow = roundMoney(dec(input.downPayment).plus(totalPrincipalAndInterest).plus(totalNonLoanCosts));

  let withExtra: MortgageResult['withExtra'] = null;
  if (input.extraMonthly > 0 && loanAmount > 0) {
    const extraSchedule = fixedRateSchedule({
      principal: loanAmount,
      annualRate: input.annualRate,
      termPeriods: termMonths,
      frequency: 'monthly',
      firstPaymentDate: input.firstPaymentDate,
      extra: { perPeriod: input.extraMonthly },
    });
    withExtra = {
      schedule: extraSchedule,
      interestSaved: roundMoney(dec(schedule.totalInterest).minus(extraSchedule.totalInterest)),
      monthsSaved: schedule.periods - extraSchedule.periods,
      payoffDate: extraSchedule.payoffDate,
    };
  }

  return {
    loanAmount,
    downPaymentPercent: input.homePrice > 0 ? dec(input.downPayment).dividedBy(input.homePrice).times(100).toNumber() : 0,
    ltv,
    principalAndInterest: pi,
    monthlyTax,
    monthlyInsurance,
    monthlyPmi,
    monthlyHoa,
    monthlyOther,
    totalMonthly,
    totalInterest: schedule.totalInterest,
    totalPrincipal: schedule.totalPrincipal,
    totalPrincipalAndInterest,
    totalPmi,
    pmiMonths,
    pmi,
    totalNonLoanCosts,
    totalOutflow,
    payoffDate: schedule.payoffDate,
    termMonths,
    schedule,
    withExtra,
  };
}

/* -------------------------------------------------------------------------- */
/*                         7.6  Home affordability                            */
/* -------------------------------------------------------------------------- */

export interface AffordabilityInput {
  annualIncome: number;
  monthlyDebts: number;
  downPaymentSavings: number;
  propertyTaxRate: number; // annual % of home value
  insuranceAnnual: number;
  hoaMonthly: number;
  annualRate: number;
  termYears: number;
  pmiRate: number; // annual % of loan when LTV > 80%
  frontEndRatio: number; // % of gross income
  backEndRatio: number; // % of gross income
}

export interface AffordabilityResult {
  monthlyIncome: number;
  maxHousingPayment: number;
  limitedBy: 'front-end' | 'back-end';
  homePrice: number;
  loanAmount: number;
  downPayment: number;
  principalAndInterest: number;
  monthlyTax: number;
  monthlyInsurance: number;
  monthlyHoa: number;
  monthlyPmi: number;
  housingCost: number;
  frontEndDti: number;
  backEndDti: number;
}

const housingCostAt = (price: number, input: AffordabilityInput) => {
  const down = Math.min(input.downPaymentSavings, price);
  const loan = Math.max(0, price - down);
  const n = Math.round(input.termYears * 12);
  const pi = loan > 0 ? toCents(amortizingPayment(loan, input.annualRate, 12, n)).toNumber() : 0;
  const tax = roundMoney(dec(price).times(input.propertyTaxRate).dividedBy(100).dividedBy(12));
  const ins = roundMoney(dec(input.insuranceAnnual).dividedBy(12));
  const ltv = ltvPercent(loan, price);
  const pmi = ltv > 80 ? monthlyFromAnnualRate(loan, input.pmiRate) : 0;
  const total = roundMoney(dec(pi).plus(tax).plus(ins).plus(input.hoaMonthly).plus(pmi));
  return { down, loan, pi, tax, ins, pmi, total };
};

export function calculateAffordability(input: AffordabilityInput): AffordabilityResult {
  if (input.annualIncome <= 0) throw new CalculationError('Enter an annual income greater than zero.', 'annualIncome');
  if (input.termYears <= 0) throw new CalculationError('Enter a loan term greater than zero.', 'termYears');
  const monthlyIncome = roundMoney(dec(input.annualIncome).dividedBy(12));
  const frontCap = dec(monthlyIncome).times(input.frontEndRatio).dividedBy(100);
  const backCap = dec(monthlyIncome).times(input.backEndRatio).dividedBy(100).minus(input.monthlyDebts);
  const limitedBy = frontCap.lessThanOrEqualTo(backCap) ? 'front-end' : 'back-end';
  const maxHousing = roundMoney(Decimal.max(ZERO, Decimal.min(frontCap, backCap)));

  // Housing cost is monotonically non-decreasing in price, so bisection converges.
  let lo = 0;
  let hi = 1;
  if (housingCostAt(0, input).total > maxHousing) {
    throw new CalculationError(
      'Fixed costs (insurance and HOA) or existing debts already exceed the selected ratios. Adjust the DTI assumptions or monthly debts.',
    );
  }
  while (housingCostAt(hi, input).total <= maxHousing && hi < 1e11) hi *= 2;
  for (let i = 0; i < 200 && hi - lo > 0.5; i++) {
    const mid = (lo + hi) / 2;
    if (housingCostAt(mid, input).total <= maxHousing) lo = mid;
    else hi = mid;
  }
  const price = Math.floor(lo);
  const c = housingCostAt(price, input);
  return {
    monthlyIncome,
    maxHousingPayment: maxHousing,
    limitedBy,
    homePrice: price,
    loanAmount: roundMoney(c.loan),
    downPayment: roundMoney(c.down),
    principalAndInterest: c.pi,
    monthlyTax: c.tax,
    monthlyInsurance: c.ins,
    monthlyHoa: roundMoney(input.hoaMonthly),
    monthlyPmi: c.pmi,
    housingCost: c.total,
    frontEndDti: monthlyIncome > 0 ? (c.total / monthlyIncome) * 100 : 0,
    backEndDti: monthlyIncome > 0 ? ((c.total + input.monthlyDebts) / monthlyIncome) * 100 : 0,
  };
}

/* -------------------------------------------------------------------------- */
/*                       7.7  Mortgage offer comparison                       */
/* -------------------------------------------------------------------------- */

export interface MortgageOffer {
  name: string;
  loanAmount: number;
  annualRate: number;
  termYears: number;
  originationFees: number;
  pointsPercent: number;
  closingCosts: number;
  monthlyCosts: number;
}

export interface OfferResult {
  name: string;
  loanAmount: number;
  principalAndInterest: number;
  monthlyTotal: number;
  totalInterest: number;
  pointsCost: number;
  upfrontCosts: number;
  fiveYearCost: number;
  balanceAfterFiveYears: number;
  horizonPaid: number;
  horizonInterest: number;
  horizonBalance: number;
  /** Fees + interest + other monthly costs paid during the ownership horizon. */
  horizonCostOfBorrowing: number;
}

export function compareMortgageOffers(offers: MortgageOffer[], ownershipYears: number, firstPaymentDate: string): OfferResult[] {
  if (offers.length < 2) throw new CalculationError('Add at least two offers to compare.');
  const horizon = Math.max(1, Math.round(ownershipYears * 12));
  return offers.map((o) => {
    const termMonths = Math.round(o.termYears * 12);
    const s = fixedRateSchedule({ principal: o.loanAmount, annualRate: o.annualRate, termPeriods: termMonths, frequency: 'monthly', firstPaymentDate });
    const pointsCost = roundMoney(dec(o.loanAmount).times(o.pointsPercent).dividedBy(100));
    const upfront = roundMoney(dec(o.originationFees).plus(pointsCost).plus(o.closingCosts));
    const monthlyTotal = roundMoney(dec(s.scheduledPayment).plus(o.monthlyCosts));
    const at = (k: number) => {
      const n = Math.min(k, s.rows.length);
      const row = s.rows[n - 1];
      let paid = ZERO;
      for (let i = 0; i < n; i++) paid = paid.plus(s.rows[i]!.totalPayment);
      return {
        paid: paid.toNumber(),
        interest: row?.cumulativeInterest ?? 0,
        balance: k >= s.rows.length ? 0 : row?.closingBalance ?? o.loanAmount,
        months: n,
      };
    };
    const five = at(60);
    const h = at(horizon);
    return {
      name: o.name,
      loanAmount: o.loanAmount,
      principalAndInterest: s.scheduledPayment,
      monthlyTotal,
      totalInterest: s.totalInterest,
      pointsCost,
      upfrontCosts: upfront,
      fiveYearCost: roundMoney(dec(upfront).plus(five.paid).plus(dec(o.monthlyCosts).times(60))),
      balanceAfterFiveYears: five.balance,
      horizonPaid: h.paid,
      horizonInterest: h.interest,
      horizonBalance: h.balance,
      horizonCostOfBorrowing: roundMoney(dec(upfront).plus(h.interest).plus(dec(o.monthlyCosts).times(horizon))),
    };
  });
}

/* -------------------------------------------------------------------------- */
/*                         7.8  Mortgage points                               */
/* -------------------------------------------------------------------------- */

export interface PointsInput {
  loanAmount: number;
  rateWithoutPoints: number;
  rateWithPoints: number;
  points: number;
  otherFees: number;
  termYears: number;
  ownershipYears: number;
}

export interface PointsResult {
  pointsCost: number;
  upfrontCost: number;
  paymentWithout: number;
  paymentWith: number;
  monthlySavings: number;
  breakEvenMonths: number | null;
  horizonMonths: number;
  /** Upfront + payments + remaining balance at the horizon, for each option. */
  horizonCostWithout: number;
  horizonCostWith: number;
  horizonNetSavings: number;
  interestWithout: number;
  interestWith: number;
}

export function calculatePoints(input: PointsInput): PointsResult {
  if (input.loanAmount <= 0) throw new CalculationError('Enter a loan amount greater than zero.', 'loanAmount');
  const n = Math.round(input.termYears * 12);
  const date = '2000-01-01'; // dates are irrelevant here
  const a = fixedRateSchedule({ principal: input.loanAmount, annualRate: input.rateWithoutPoints, termPeriods: n, frequency: 'monthly', firstPaymentDate: date });
  const b = fixedRateSchedule({ principal: input.loanAmount, annualRate: input.rateWithPoints, termPeriods: n, frequency: 'monthly', firstPaymentDate: date });
  const pointsCost = roundMoney(dec(input.loanAmount).times(input.points).dividedBy(100));
  const upfront = roundMoney(dec(pointsCost).plus(input.otherFees));
  const savings = roundMoney(dec(a.scheduledPayment).minus(b.scheduledPayment));
  const horizon = Math.max(1, Math.round(input.ownershipYears * 12));
  const costAt = (s: typeof a, k: number, up: number) => {
    const m = Math.min(k, s.rows.length);
    let paid = ZERO;
    for (let i = 0; i < m; i++) paid = paid.plus(s.rows[i]!.totalPayment);
    const bal = k >= s.rows.length ? 0 : s.rows[m - 1]!.closingBalance;
    return roundMoney(paid.plus(bal).plus(up));
  };
  const costWithout = costAt(a, horizon, 0);
  const costWith = costAt(b, horizon, upfront);
  return {
    pointsCost,
    upfrontCost: upfront,
    paymentWithout: a.scheduledPayment,
    paymentWith: b.scheduledPayment,
    monthlySavings: savings,
    breakEvenMonths: savings > 0 ? Math.ceil(dec(upfront).dividedBy(savings).toNumber()) : null,
    horizonMonths: horizon,
    horizonCostWithout: costWithout,
    horizonCostWith: costWith,
    horizonNetSavings: roundMoney(dec(costWithout).minus(costWith)),
    interestWithout: a.totalInterest,
    interestWith: b.totalInterest,
  };
}

/* -------------------------------------------------------------------------- */
/*                         7.13  Home equity & LTV                            */
/* -------------------------------------------------------------------------- */

export interface EquityInput {
  propertyValue: number;
  firstMortgage: number;
  otherLiens: number;
  helocBalance: number;
  maxCltv: number;
}

export interface EquityResult {
  totalDebt: number;
  equity: number;
  equityPercent: number;
  ltv: number;
  cltv: number;
  borrowingCapacity: number;
  maxTotalDebt: number;
}

export function calculateEquity(input: EquityInput): EquityResult {
  if (input.propertyValue <= 0) throw new CalculationError('Enter a property value greater than zero.', 'propertyValue');
  const totalDebt = roundMoney(dec(input.firstMortgage).plus(input.otherLiens).plus(input.helocBalance));
  const equity = roundMoney(dec(input.propertyValue).minus(totalDebt));
  const maxTotalDebt = roundMoney(dec(input.propertyValue).times(input.maxCltv).dividedBy(100));
  return {
    totalDebt,
    equity,
    equityPercent: dec(equity).dividedBy(input.propertyValue).times(100).toNumber(),
    ltv: ltvPercent(input.firstMortgage, input.propertyValue),
    cltv: ltvPercent(totalDebt, input.propertyValue),
    borrowingCapacity: Math.max(0, roundMoney(dec(maxTotalDebt).minus(totalDebt))),
    maxTotalDebt,
  };
}

/* -------------------------------------------------------------------------- */
/*                         7.16  Closing costs                                */
/* -------------------------------------------------------------------------- */

export interface ClosingCostInput {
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
}

export interface ClosingCostResult {
  downPayment: number;
  pointsCost: number;
  loanCosts: number;
  otherCosts: number;
  prepaids: number;
  initialEscrow: number;
  totalClosingCosts: number;
  totalCredits: number;
  netClosingCosts: number;
  cashToClose: number;
  closingCostPercentOfPrice: number;
}

export function calculateClosingCosts(input: ClosingCostInput): ClosingCostResult {
  if (input.loanAmount > input.homePrice) throw new CalculationError('Loan amount cannot exceed the home price in this estimate.', 'loanAmount');
  const downPayment = roundMoney(dec(input.homePrice).minus(input.loanAmount));
  const pointsCost = roundMoney(dec(input.loanAmount).times(input.pointsPercent).dividedBy(100));
  const loanCosts = roundMoney(dec(input.originationCharges).plus(pointsCost).plus(input.appraisal));
  const otherCosts = roundMoney(dec(input.titleAndSettlement).plus(input.recordingAndTransfer).plus(input.otherCharges));
  const prepaids = roundMoney(dec(input.prepaidInsurance).plus(input.prepaidInterest));
  const total = roundMoney(dec(loanCosts).plus(otherCosts).plus(prepaids).plus(input.initialEscrow));
  const credits = roundMoney(dec(input.lenderCredits).plus(input.sellerCredits));
  const net = roundMoney(dec(total).minus(credits));
  if (input.financedCosts > Math.max(0, net)) {
    throw new CalculationError('Financed costs cannot exceed the net closing costs.', 'financedCosts');
  }
  // Down payment and closing costs are counted once; earnest money already paid and financed costs reduce cash due.
  const cashToClose = roundMoney(dec(downPayment).plus(net).minus(input.financedCosts).minus(input.earnestMoney));
  return {
    downPayment,
    pointsCost,
    loanCosts,
    otherCosts,
    prepaids,
    initialEscrow: roundMoney(input.initialEscrow),
    totalClosingCosts: total,
    totalCredits: credits,
    netClosingCosts: net,
    cashToClose,
    closingCostPercentOfPrice: input.homePrice > 0 ? (net / input.homePrice) * 100 : 0,
  };
}

/* -------------------------------------------------------------------------- */
/*                         7.17  Home sale proceeds                           */
/* -------------------------------------------------------------------------- */

export interface SaleProceedsInput {
  salePrice: number;
  mortgageBalance: number;
  commissionPercent: number;
  sellerClosingCosts: number;
  repairsConcessions: number;
  otherLiens: number;
  otherFees: number;
}

export interface SaleProceedsResult {
  grossProceeds: number;
  commission: number;
  sellingCosts: number;
  payoffs: number;
  netProceeds: number;
  sellingCostPercent: number;
}

export function calculateSaleProceeds(input: SaleProceedsInput): SaleProceedsResult {
  if (input.salePrice <= 0) throw new CalculationError('Enter a sale price greater than zero.', 'salePrice');
  const commission = roundMoney(dec(input.salePrice).times(input.commissionPercent).dividedBy(100));
  const selling = roundMoney(dec(commission).plus(input.sellerClosingCosts).plus(input.repairsConcessions).plus(input.otherFees));
  const payoffs = roundMoney(dec(input.mortgageBalance).plus(input.otherLiens));
  return {
    grossProceeds: roundMoney(input.salePrice),
    commission,
    sellingCosts: selling,
    payoffs,
    netProceeds: roundMoney(dec(input.salePrice).minus(selling).minus(payoffs)),
    sellingCostPercent: (selling / input.salePrice) * 100,
  };
}

/* -------------------------------------------------------------------------- */
/*                     7.15  Down payment savings planner                     */
/* -------------------------------------------------------------------------- */

export interface DownPaymentPlanInput {
  targetPrice: number;
  downPaymentPercent: number;
  closingCostPercent: number;
  existingSavings: number;
  monthlySavings: number;
  savingsApy: number;
  monthsToTarget: number;
  startDate: string;
}

export interface DownPaymentPlanResult {
  requiredDownPayment: number;
  closingCosts: number;
  totalNeeded: number;
  savingsGap: number;
  requiredMonthly: number;
  monthsToGoal: number | null;
  completionDate: string | null;
  projectedAtTarget: number;
  progress: { month: number; balance: number }[];
}

/** Monthly rate equivalent to an APY: (1 + APY)^(1/12) − 1. */
export const monthlyRateFromApy = (apyPercent: number): Decimal => dec(1).plus(dec(apyPercent).dividedBy(100)).pow(dec(1).dividedBy(12)).minus(1);

/** Required end-of-month deposit to grow `pv` to `fv` in `n` months at monthly rate `i`. */
export const requiredMonthlyDeposit = (fv: number, pv: number, i: Decimal, n: number): number => {
  if (n <= 0) return Math.max(0, fv - pv);
  const growth = dec(1).plus(i).pow(n);
  const shortfall = dec(fv).minus(dec(pv).times(growth));
  if (shortfall.lessThanOrEqualTo(0)) return 0;
  if (i.isZero()) return roundMoney(shortfall.dividedBy(n));
  return roundMoney(shortfall.times(i).dividedBy(growth.minus(1)));
};

export function planDownPayment(input: DownPaymentPlanInput): DownPaymentPlanResult {
  const required = roundMoney(dec(input.targetPrice).times(input.downPaymentPercent).dividedBy(100));
  const closing = roundMoney(dec(input.targetPrice).times(input.closingCostPercent).dividedBy(100));
  const total = roundMoney(dec(required).plus(closing));
  const gap = Math.max(0, roundMoney(dec(total).minus(input.existingSavings)));
  const i = monthlyRateFromApy(input.savingsApy);
  const n = Math.max(0, Math.round(input.monthsToTarget));
  const requiredMonthly = requiredMonthlyDeposit(total, input.existingSavings, i, n);

  const progress: { month: number; balance: number }[] = [{ month: 0, balance: roundMoney(input.existingSavings) }];
  let balance = dec(input.existingSavings);
  let monthsToGoal: number | null = balance.greaterThanOrEqualTo(total) ? 0 : null;
  let projectedAtTarget = balance.toNumber();
  const horizon = Math.max(n, 1);
  for (let m = 1; m <= 1200; m++) {
    balance = balance.times(dec(1).plus(i)).plus(input.monthlySavings);
    if (m <= Math.max(horizon, monthsToGoal ?? 0) || monthsToGoal === null) {
      if (m <= 600) progress.push({ month: m, balance: roundMoney(balance) });
    }
    if (m === n) projectedAtTarget = roundMoney(balance);
    if (monthsToGoal === null && balance.greaterThanOrEqualTo(total)) monthsToGoal = m;
    if (monthsToGoal !== null && m >= n) break;
  }
  return {
    requiredDownPayment: required,
    closingCosts: closing,
    totalNeeded: total,
    savingsGap: gap,
    requiredMonthly,
    monthsToGoal,
    completionDate: monthsToGoal !== null ? addMonths(input.startDate, monthsToGoal) : null,
    projectedAtTarget: n === 0 ? roundMoney(input.existingSavings) : projectedAtTarget,
    progress,
  };
}

/** Maximum loan supported by a monthly P&I budget (used by planners). */
export const maxLoanForPayment = (payment: number, annualRate: number, termYears: number): number =>
  roundMoney(loanAmountForPayment(payment, annualRate, 12, Math.round(termYears * 12)));
