import { roundMoney, roundTo } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { addMonths } from '../math/dates';

/**
 * Investment & savings projections.
 *
 * Projections are hypothetical and deterministic: a constant assumed rate is applied every
 * period. They use IEEE-754 doubles (≈15–16 significant digits), which is far below display
 * precision for these magnitudes; values are rounded to cents only when returned.
 */

export type CompoundingFrequency = 'annually' | 'semiannually' | 'quarterly' | 'monthly' | 'daily' | 'continuously';
export type ContributionFrequency = 'none' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annually';

export const COMPOUNDING_PER_YEAR: Record<Exclude<CompoundingFrequency, 'continuously'>, number> = {
  annually: 1,
  semiannually: 2,
  quarterly: 4,
  monthly: 12,
  daily: 365,
};

export const CONTRIBUTIONS_PER_YEAR: Record<ContributionFrequency, number> = {
  none: 0,
  weekly: 52,
  biweekly: 26,
  monthly: 12,
  quarterly: 4,
  annually: 1,
};

/** Effective annual rate for a nominal annual rate compounded at the given frequency. */
export function effectiveAnnualRate(nominalPercent: number, compounding: CompoundingFrequency): number {
  const r = nominalPercent / 100;
  if (compounding === 'continuously') return Math.exp(r) - 1;
  const m = COMPOUNDING_PER_YEAR[compounding];
  if (r <= -m) throw new CalculationError('The rate is too negative for this compounding frequency.');
  return (1 + r / m) ** m - 1;
}

/** Rate per period equivalent to an effective annual rate. */
export const ratePerPeriod = (effectiveAnnual: number, periodsPerYear: number): number => (1 + effectiveAnnual) ** (1 / periodsPerYear) - 1;

const assertRate = (percent: number, field = 'annualReturn') => {
  if (!Number.isFinite(percent) || percent <= -100) throw new CalculationError('Enter a rate greater than −100%.', field);
};

export interface GrowthYear {
  year: number;
  startBalance: number;
  contributions: number;
  growth: number;
  endBalance: number;
  totalContributions: number;
}

/* -------------------------------------------------------------------------- */
/*                         9.1 Compound interest                              */
/* -------------------------------------------------------------------------- */

export interface CompoundInterestInput {
  principal: number;
  annualRate: number;
  years: number;
  compounding: CompoundingFrequency;
  contribution: number;
  contributionFrequency: ContributionFrequency;
  contributionTiming: 'beginning' | 'end';
}

export interface GrowthResult {
  futureValue: number;
  totalContributions: number;
  totalGrowth: number;
  effectiveAnnualRate: number;
  years: GrowthYear[];
}

export function calculateCompoundInterest(input: CompoundInterestInput): GrowthResult {
  assertRate(input.annualRate, 'annualRate');
  if (input.years <= 0) throw new CalculationError('Enter a time period greater than zero.', 'years');
  if (input.years > 100) throw new CalculationError('Enter a time period of 100 years or less.', 'years');
  const ear = effectiveAnnualRate(input.annualRate, input.compounding);
  const f = CONTRIBUTIONS_PER_YEAR[input.contributionFrequency] || 12;
  const contribution = input.contributionFrequency === 'none' ? 0 : input.contribution;
  const i = ratePerPeriod(ear, f);
  const totalPeriods = Math.round(input.years * f);
  let balance = input.principal;
  let totalContrib = input.principal;
  const years: GrowthYear[] = [];
  let yearStart = balance;
  let yearContrib = 0;
  for (let p = 1; p <= totalPeriods; p++) {
    if (input.contributionTiming === 'beginning') {
      balance += contribution;
      yearContrib += contribution;
    }
    balance *= 1 + i;
    if (input.contributionTiming === 'end') {
      balance += contribution;
      yearContrib += contribution;
    }
    if (p % f === 0 || p === totalPeriods) {
      totalContrib += yearContrib;
      years.push({
        year: Math.ceil(p / f),
        startBalance: roundMoney(yearStart),
        contributions: roundMoney(yearContrib),
        growth: roundMoney(balance - yearStart - yearContrib),
        endBalance: roundMoney(balance),
        totalContributions: roundMoney(totalContrib),
      });
      yearStart = balance;
      yearContrib = 0;
    }
  }
  return {
    futureValue: roundMoney(balance),
    totalContributions: roundMoney(totalContrib),
    totalGrowth: roundMoney(balance - totalContrib),
    effectiveAnnualRate: ear * 100,
    years,
  };
}

/* -------------------------------------------------------------------------- */
/*                   9.2 Recurring investment  /  9.3 Lump sum                */
/* -------------------------------------------------------------------------- */

export interface RecurringInvestmentInput {
  startingAmount: number;
  contribution: number;
  frequency: 'weekly' | 'biweekly' | 'monthly';
  annualReturn: number;
  years: number;
  annualIncrease: number;
}

export function calculateRecurringInvestment(input: RecurringInvestmentInput): GrowthResult {
  assertRate(input.annualReturn);
  if (input.years <= 0 || input.years > 100) throw new CalculationError('Enter between 1 and 100 years.', 'years');
  const f = CONTRIBUTIONS_PER_YEAR[input.frequency];
  const i = ratePerPeriod(input.annualReturn / 100, f);
  const totalPeriods = Math.round(input.years * f);
  let balance = input.startingAmount;
  let total = input.startingAmount;
  let contribution = input.contribution;
  const years: GrowthYear[] = [];
  let yearStart = balance;
  let yearContrib = 0;
  for (let p = 1; p <= totalPeriods; p++) {
    balance = balance * (1 + i) + contribution;
    yearContrib += contribution;
    if (p % f === 0 || p === totalPeriods) {
      total += yearContrib;
      years.push({
        year: Math.ceil(p / f),
        startBalance: roundMoney(yearStart),
        contributions: roundMoney(yearContrib),
        growth: roundMoney(balance - yearStart - yearContrib),
        endBalance: roundMoney(balance),
        totalContributions: roundMoney(total),
      });
      yearStart = balance;
      yearContrib = 0;
      contribution *= 1 + input.annualIncrease / 100;
    }
  }
  return {
    futureValue: roundMoney(balance),
    totalContributions: roundMoney(total),
    totalGrowth: roundMoney(balance - total),
    effectiveAnnualRate: input.annualReturn,
    years,
  };
}

export interface LumpSumInput {
  amount: number;
  annualReturn: number;
  years: number;
  compounding: CompoundingFrequency;
}

export function calculateLumpSum(input: LumpSumInput): GrowthResult {
  return calculateCompoundInterest({
    principal: input.amount,
    annualRate: input.annualReturn,
    years: input.years,
    compounding: input.compounding,
    contribution: 0,
    contributionFrequency: 'none',
    contributionTiming: 'end',
  });
}

/* -------------------------------------------------------------------------- */
/*                         9.4 Investment goal                                */
/* -------------------------------------------------------------------------- */

/** Level end-of-period payment that grows `pv` to `fv` over `n` periods at rate `i`. */
export function requiredPayment(fv: number, pv: number, i: number, n: number): number {
  if (n <= 0) return Math.max(0, fv - pv);
  const growth = (1 + i) ** n;
  const shortfall = fv - pv * growth;
  if (shortfall <= 0) return 0;
  if (Math.abs(i) < 1e-12) return shortfall / n;
  return (shortfall * i) / (growth - 1);
}

export interface InvestmentGoalInput {
  targetAmount: number;
  currentInvestments: number;
  years: number;
  annualReturn: number;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annually';
}

export interface InvestmentGoalResult {
  requiredContribution: number;
  periodsPerYear: number;
  totalContributions: number;
  growthOfCurrent: number;
  savingsGap: number;
  progressPercent: number;
  scenarios: { label: string; annualReturn: number; requiredContribution: number }[];
}

export function calculateInvestmentGoal(input: InvestmentGoalInput): InvestmentGoalResult {
  assertRate(input.annualReturn);
  if (input.targetAmount <= 0) throw new CalculationError('Enter a target amount greater than zero.', 'targetAmount');
  if (input.years <= 0) throw new CalculationError('Enter a time horizon greater than zero.', 'years');
  const f = CONTRIBUTIONS_PER_YEAR[input.frequency];
  const n = Math.round(input.years * f);
  const solve = (ret: number) => requiredPayment(input.targetAmount, input.currentInvestments, ratePerPeriod(ret / 100, f), n);
  const pmt = solve(input.annualReturn);
  const growthOfCurrent = input.currentInvestments * (1 + input.annualReturn / 100) ** input.years;
  return {
    requiredContribution: roundMoney(pmt),
    periodsPerYear: f,
    totalContributions: roundMoney(pmt * n),
    growthOfCurrent: roundMoney(growthOfCurrent),
    savingsGap: roundMoney(Math.max(0, input.targetAmount - input.currentInvestments)),
    progressPercent: Math.min(100, (input.currentInvestments / input.targetAmount) * 100),
    scenarios: [-2, 0, 2]
      .map((d) => input.annualReturn + d)
      .filter((r) => r > -100)
      .map((r) => ({ label: `${roundTo(r, 2)}% return`, annualReturn: r, requiredContribution: roundMoney(solve(r)) })),
  };
}

/* -------------------------------------------------------------------------- */
/*                     9.9 Inflation  /  9.19 Real return                     */
/* -------------------------------------------------------------------------- */

export interface InflationInput {
  amount: number;
  inflationRate: number;
  years: number;
}

export interface InflationResult {
  futureEquivalent: number;
  purchasingPower: number;
  cumulativeInflation: number;
  purchasingPowerLoss: number;
  years: { year: number; futureEquivalent: number; purchasingPower: number }[];
}

export function calculateInflation(input: InflationInput): InflationResult {
  assertRate(input.inflationRate, 'inflationRate');
  if (input.years <= 0 || input.years > 200) throw new CalculationError('Enter between 1 and 200 years.', 'years');
  const g = 1 + input.inflationRate / 100;
  const years = [];
  for (let y = 1; y <= Math.ceil(input.years); y++) {
    const t = Math.min(y, input.years);
    years.push({ year: y, futureEquivalent: roundMoney(input.amount * g ** t), purchasingPower: roundMoney(input.amount / g ** t) });
  }
  const factor = g ** input.years;
  return {
    futureEquivalent: roundMoney(input.amount * factor),
    purchasingPower: roundMoney(input.amount / factor),
    cumulativeInflation: (factor - 1) * 100,
    purchasingPowerLoss: (1 - 1 / factor) * 100,
    years,
  };
}

/** Real (inflation-adjusted) return via the Fisher relation: (1 + n) / (1 + i) − 1. */
export function realReturn(nominalPercent: number, inflationPercent: number): number {
  if (inflationPercent <= -100) throw new CalculationError('Inflation must be greater than −100%.', 'inflationRate');
  return ((1 + nominalPercent / 100) / (1 + inflationPercent / 100) - 1) * 100;
}

/* -------------------------------------------------------------------------- */
/*                         9.10 ROI  /  9.11 CAGR                             */
/* -------------------------------------------------------------------------- */

export interface RoiInput {
  initialInvestment: number;
  finalValue: number;
  additionalContributions: number;
  withdrawals: number;
  costs: number;
  years: number;
}

export interface RoiResult {
  totalInvested: number;
  gain: number;
  roi: number;
  annualized: number | null;
  annualizedUnavailableReason: string | null;
}

export function calculateRoi(input: RoiInput): RoiResult {
  const invested = input.initialInvestment + input.additionalContributions + input.costs;
  if (invested <= 0) throw new CalculationError('Enter an initial investment greater than zero.', 'initialInvestment');
  const gain = input.finalValue + input.withdrawals - invested;
  const roi = (gain / invested) * 100;
  let annualized: number | null = null;
  let reason: string | null = null;
  if (input.additionalContributions > 0 || input.withdrawals > 0) {
    reason = 'Contributions or withdrawals during the period mean simple ROI is not an annualized return. Use a money-weighted (IRR) or time-weighted method instead.';
  } else if (input.years > 0 && 1 + roi / 100 > 0) {
    annualized = ((1 + roi / 100) ** (1 / input.years) - 1) * 100;
  } else if (input.years > 0) {
    reason = 'An annualized rate is undefined when the entire investment was lost.';
  }
  return { totalInvested: roundMoney(invested), gain: roundMoney(gain), roi, annualized, annualizedUnavailableReason: reason };
}

export function calculateCagr(beginValue: number, endValue: number, years: number): number {
  if (beginValue <= 0) throw new CalculationError('CAGR needs a beginning value greater than zero.', 'beginValue');
  if (endValue < 0) throw new CalculationError('CAGR is undefined for a negative ending value.', 'endValue');
  if (years <= 0) throw new CalculationError('Enter a number of years greater than zero.', 'years');
  return ((endValue / beginValue) ** (1 / years) - 1) * 100;
}

/* -------------------------------------------------------------------------- */
/*                     9.12 Dollar-cost averaging                             */
/* -------------------------------------------------------------------------- */

export interface DcaInput {
  amountPerPeriod: number;
  prices: number[];
  /** Price used to value the position at the end; 0 = last entered price. */
  endingPrice: number;
}

export interface DcaResult {
  totalInvested: number;
  unitsAcquired: number;
  averageCost: number;
  averagePrice: number;
  endingValue: number;
  gain: number;
  lumpSumUnits: number;
  lumpSumEndingValue: number;
  periods: { period: number; price: number; units: number; cumulativeUnits: number; cumulativeInvested: number; value: number }[];
}

export function calculateDca(input: DcaInput): DcaResult {
  if (input.prices.length === 0) throw new CalculationError('Enter at least one price.');
  if (input.prices.some((p) => !(p > 0))) throw new CalculationError('Every price must be greater than zero.');
  let units = 0;
  let invested = 0;
  const periods = input.prices.map((price, idx) => {
    const u = input.amountPerPeriod / price;
    units += u;
    invested += input.amountPerPeriod;
    return { period: idx + 1, price, units: roundTo(u, 6), cumulativeUnits: roundTo(units, 6), cumulativeInvested: roundMoney(invested), value: roundMoney(units * price) };
  });
  const end = input.endingPrice > 0 ? input.endingPrice : input.prices[input.prices.length - 1]!;
  const lumpUnits = invested / input.prices[0]!;
  return {
    totalInvested: roundMoney(invested),
    unitsAcquired: roundTo(units, 6),
    averageCost: units > 0 ? roundTo(invested / units, 4) : 0,
    averagePrice: roundTo(input.prices.reduce((s, p) => s + p, 0) / input.prices.length, 4),
    endingValue: roundMoney(units * end),
    gain: roundMoney(units * end - invested),
    lumpSumUnits: roundTo(lumpUnits, 6),
    lumpSumEndingValue: roundMoney(lumpUnits * end),
    periods,
  };
}

/* -------------------------------------------------------------------------- */
/*                         9.13 Dividend income                               */
/* -------------------------------------------------------------------------- */

export interface DividendInput {
  shares: number;
  annualDividendPerShare: number;
  paymentsPerYear: number;
  sharePrice: number;
  years: number;
  reinvest: boolean;
  dividendGrowth: number;
  priceGrowth: number;
}

export interface DividendResult {
  annualIncome: number;
  monthlyEquivalent: number;
  perPayment: number;
  yieldOnPrice: number | null;
  finalShares: number;
  finalAnnualIncome: number;
  totalDividends: number;
  finalValue: number | null;
  years: { year: number; shares: number; dividends: number; annualIncomeRate: number; value: number | null }[];
}

export function calculateDividends(input: DividendInput): DividendResult {
  if (input.shares < 0) throw new CalculationError('Shares cannot be negative.', 'shares');
  if (input.reinvest && !(input.sharePrice > 0)) throw new CalculationError('Enter a share price to model reinvestment.', 'sharePrice');
  const f = Math.max(1, Math.round(input.paymentsPerYear));
  const annual = input.shares * input.annualDividendPerShare;
  let shares = input.shares;
  let dps = input.annualDividendPerShare;
  let price = input.sharePrice;
  let total = 0;
  const priceStep = (1 + input.priceGrowth / 100) ** (1 / f);
  const years = [];
  for (let y = 1; y <= Math.round(input.years); y++) {
    let yearDiv = 0;
    for (let k = 0; k < f; k++) {
      const div = (shares * dps) / f;
      yearDiv += div;
      if (input.reinvest && price > 0) shares += div / price;
      price *= priceStep;
    }
    total += yearDiv;
    years.push({ year: y, shares: roundTo(shares, 4), dividends: roundMoney(yearDiv), annualIncomeRate: roundMoney(shares * dps), value: input.sharePrice > 0 ? roundMoney(shares * price) : null });
    dps *= 1 + input.dividendGrowth / 100;
  }
  return {
    annualIncome: roundMoney(annual),
    monthlyEquivalent: roundMoney(annual / 12),
    perPayment: roundMoney(annual / f),
    yieldOnPrice: input.sharePrice > 0 ? (input.annualDividendPerShare / input.sharePrice) * 100 : null,
    finalShares: roundTo(shares, 4),
    finalAnnualIncome: years.length ? years[years.length - 1]!.annualIncomeRate : roundMoney(annual),
    totalDividends: roundMoney(total),
    finalValue: input.sharePrice > 0 ? roundMoney(shares * price) : null,
    years,
  };
}

/* -------------------------------------------------------------------------- */
/*                               9.14 CD                                      */
/* -------------------------------------------------------------------------- */

export interface CdInput {
  deposit: number;
  rateType: 'apy' | 'apr';
  rate: number;
  termMonths: number;
  compounding: Exclude<CompoundingFrequency, 'continuously'>;
  /** Month of a hypothetical early withdrawal; 0 = hold to maturity. */
  withdrawalMonth: number;
  /** Early-withdrawal penalty expressed as months of simple interest (issuer-specific). */
  penaltyMonths: number;
}

export interface CdResult {
  apy: number;
  nominalRate: number;
  maturityValue: number;
  interestEarned: number;
  earlyWithdrawal: { valueBeforePenalty: number; penalty: number; netValue: number; netGain: number } | null;
}

export function calculateCd(input: CdInput): CdResult {
  if (input.deposit <= 0) throw new CalculationError('Enter a deposit greater than zero.', 'deposit');
  if (input.termMonths <= 0) throw new CalculationError('Enter a term greater than zero.', 'termMonths');
  if (input.rate < 0) throw new CalculationError('The rate cannot be negative.', 'rate');
  const m = COMPOUNDING_PER_YEAR[input.compounding];
  // APY and APR are NOT interchangeable: convert explicitly in each direction.
  const apy = input.rateType === 'apy' ? input.rate / 100 : (1 + input.rate / 100 / m) ** m - 1;
  const nominal = input.rateType === 'apr' ? input.rate / 100 : m * ((1 + apy) ** (1 / m) - 1);
  const valueAt = (months: number) => input.deposit * (1 + apy) ** (months / 12);
  const maturity = valueAt(input.termMonths);
  let early: CdResult['earlyWithdrawal'] = null;
  if (input.withdrawalMonth > 0 && input.withdrawalMonth < input.termMonths) {
    const before = valueAt(input.withdrawalMonth);
    const penalty = (input.deposit * nominal * input.penaltyMonths) / 12;
    early = { valueBeforePenalty: roundMoney(before), penalty: roundMoney(penalty), netValue: roundMoney(before - penalty), netGain: roundMoney(before - penalty - input.deposit) };
  }
  return { apy: apy * 100, nominalRate: nominal * 100, maturityValue: roundMoney(maturity), interestEarned: roundMoney(maturity - input.deposit), earlyWithdrawal: early };
}

/* -------------------------------------------------------------------------- */
/*                 9.15 High-yield savings  /  9.16 Emergency fund            */
/* -------------------------------------------------------------------------- */

export interface SavingsInput {
  openingBalance: number;
  apy: number;
  monthlyDeposit: number;
  monthlyWithdrawal: number;
  months: number;
}

export interface SavingsResult {
  endingBalance: number;
  totalDeposits: number;
  totalWithdrawals: number;
  interestEarned: number;
  depletedMonth: number | null;
  months: { month: number; balance: number; interest: number }[];
}

export function calculateSavings(input: SavingsInput): SavingsResult {
  if (input.months <= 0 || input.months > 1200) throw new CalculationError('Enter between 1 and 1,200 months.', 'months');
  if (input.apy < 0) throw new CalculationError('APY cannot be negative.', 'apy');
  const i = ratePerPeriod(input.apy / 100, 12);
  let balance = input.openingBalance;
  let deposits = 0;
  let withdrawals = 0;
  let interest = 0;
  let depletedMonth: number | null = null;
  const months = [];
  for (let m = 1; m <= Math.round(input.months); m++) {
    const earned = balance * i;
    interest += earned;
    balance += earned + input.monthlyDeposit;
    deposits += input.monthlyDeposit;
    const w = Math.min(input.monthlyWithdrawal, Math.max(0, balance));
    balance -= w;
    withdrawals += w;
    if (depletedMonth === null && input.monthlyWithdrawal > 0 && balance <= 0.005) depletedMonth = m;
    months.push({ month: m, balance: roundMoney(balance), interest: roundMoney(earned) });
  }
  return { endingBalance: roundMoney(balance), totalDeposits: roundMoney(deposits), totalWithdrawals: roundMoney(withdrawals), interestEarned: roundMoney(interest), depletedMonth, months };
}

export interface EmergencyFundInput {
  monthlyExpenses: number;
  coverageMonths: number;
  currentSavings: number;
  monthlySavings: number;
  apy: number;
  targetMonths: number;
  startDate: string;
}

export interface EmergencyFundResult {
  target: number;
  shortfall: number;
  coverageNow: number;
  monthsUntilTarget: number | null;
  targetDate: string | null;
  requiredMonthly: number | null;
}

export function calculateEmergencyFund(input: EmergencyFundInput): EmergencyFundResult {
  if (input.monthlyExpenses <= 0) throw new CalculationError('Enter your essential monthly expenses.', 'monthlyExpenses');
  const target = roundMoney(input.monthlyExpenses * input.coverageMonths);
  const shortfall = Math.max(0, roundMoney(target - input.currentSavings));
  const i = ratePerPeriod(Math.max(0, input.apy) / 100, 12);
  let months: number | null = shortfall <= 0 ? 0 : null;
  let balance = input.currentSavings;
  for (let m = 1; m <= 1200 && months === null; m++) {
    balance = balance * (1 + i) + input.monthlySavings;
    if (balance >= target) months = m;
    if (input.monthlySavings <= 0 && i === 0) break;
  }
  return {
    target,
    shortfall,
    coverageNow: input.currentSavings / input.monthlyExpenses,
    monthsUntilTarget: months,
    targetDate: months !== null ? addMonths(input.startDate, months) : null,
    requiredMonthly: input.targetMonths > 0 ? roundMoney(requiredPayment(target, input.currentSavings, i, Math.round(input.targetMonths))) : null,
  };
}

/* -------------------------------------------------------------------------- */
/*                       9.17 College savings                                 */
/* -------------------------------------------------------------------------- */

export interface CollegeInput {
  childAge: number;
  collegeAge: number;
  yearsInCollege: number;
  currentSavings: number;
  annualCostToday: number;
  costInflation: number;
  monthlyContribution: number;
  expectedReturn: number;
  coveragePercent: number;
}

export interface CollegeResult {
  yearsUntilCollege: number;
  fundingTarget: number;
  totalNominalCost: number;
  projectedSavings: number;
  fundingGap: number;
  requiredMonthly: number;
  costByYear: { year: number; age: number; cost: number }[];
  savingsByYear: { year: number; age: number; balance: number }[];
}

export function calculateCollege(input: CollegeInput): CollegeResult {
  const yearsUntil = input.collegeAge - input.childAge;
  if (yearsUntil < 0) throw new CalculationError('College starting age must be at or after the child’s current age.', 'collegeAge');
  if (input.yearsInCollege <= 0) throw new CalculationError('Enter the number of years in college.', 'yearsInCollege');
  assertRate(input.expectedReturn, 'expectedReturn');
  const r = input.expectedReturn / 100;
  const share = input.coveragePercent / 100;
  const costByYear = [];
  let target = 0;
  let nominal = 0;
  for (let k = 0; k < Math.round(input.yearsInCollege); k++) {
    const cost = input.annualCostToday * (1 + input.costInflation / 100) ** (yearsUntil + k) * share;
    nominal += cost;
    // Present value at college start, assuming the remaining savings keep earning the return.
    target += cost / (1 + r) ** k;
    costByYear.push({ year: k + 1, age: input.collegeAge + k, cost: roundMoney(cost) });
  }
  const months = Math.round(yearsUntil * 12);
  const i = ratePerPeriod(r, 12);
  let balance = input.currentSavings;
  const savingsByYear = [{ year: 0, age: input.childAge, balance: roundMoney(balance) }];
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + i) + input.monthlyContribution;
    if (m % 12 === 0) savingsByYear.push({ year: m / 12, age: input.childAge + m / 12, balance: roundMoney(balance) });
  }
  return {
    yearsUntilCollege: yearsUntil,
    fundingTarget: roundMoney(target),
    totalNominalCost: roundMoney(nominal),
    projectedSavings: roundMoney(balance),
    fundingGap: roundMoney(Math.max(0, target - balance)),
    requiredMonthly: roundMoney(requiredPayment(target, input.currentSavings, i, months)),
    costByYear,
    savingsByYear,
  };
}

/* -------------------------------------------------------------------------- */
/*                           9.18 Rule of 72                                  */
/* -------------------------------------------------------------------------- */

export function ruleOf72(ratePercent: number): { approximateYears: number; exactYears: number; differenceYears: number } {
  if (!(ratePercent > 0)) throw new CalculationError('Enter a positive annual growth rate.', 'rate');
  const approx = 72 / ratePercent;
  const exact = Math.log(2) / Math.log(1 + ratePercent / 100);
  return { approximateYears: approx, exactYears: exact, differenceYears: approx - exact };
}
