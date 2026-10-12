import { roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { ratePerPeriod, realReturn } from './investments';

/* -------------------------------------------------------------------------- */
/*                       9.5 Retirement savings                               */
/* -------------------------------------------------------------------------- */

export interface RetirementInput {
  currentAge: number;
  retirementAge: number;
  /** Age through which retirement income is needed. */
  planToAge: number;
  currentSavings: number;
  monthlyContribution: number;
  contributionGrowth: number;
  preRetirementReturn: number;
  postRetirementReturn: number;
  inflation: number;
  /** Desired annual retirement spending in today's dollars. */
  desiredAnnualSpending: number;
  /** Other annual retirement income in today's dollars (e.g. a Social Security estimate). */
  otherAnnualIncome: number;
}

export interface RetirementYear {
  age: number;
  phase: 'saving' | 'retired';
  contributions: number;
  withdrawals: number;
  balance: number;
  balanceTodaysDollars: number;
}

export interface RetirementResult {
  yearsToRetirement: number;
  retirementYears: number;
  projectedSavings: number;
  projectedSavingsTodaysDollars: number;
  firstYearSpendingNominal: number;
  firstYearWithdrawalNominal: number;
  requiredSavings: number;
  gap: number;
  surplus: number;
  requiredMonthlyContribution: number;
  depletionAge: number | null;
  totalContributions: number;
  timeline: RetirementYear[];
}

/** Future value of savings + growing monthly contributions over `months`. */
function accumulate(current: number, monthly: number, growthPct: number, annualReturnPct: number, months: number): { balance: number; contributions: number } {
  const i = ratePerPeriod(annualReturnPct / 100, 12);
  let balance = current;
  let c = monthly;
  let contributions = 0;
  for (let m = 1; m <= months; m++) {
    balance = balance * (1 + i) + c;
    contributions += c;
    if (m % 12 === 0) c *= 1 + growthPct / 100;
  }
  return { balance, contributions };
}

export function calculateRetirement(input: RetirementInput): RetirementResult {
  const yearsTo = input.retirementAge - input.currentAge;
  const duration = input.planToAge - input.retirementAge;
  if (yearsTo < 0) throw new CalculationError('Retirement age must be at or after your current age.', 'retirementAge');
  if (duration <= 0) throw new CalculationError('Plan-to age must be after retirement age.', 'planToAge');
  if (input.preRetirementReturn <= -100 || input.postRetirementReturn <= -100) throw new CalculationError('Returns must be greater than −100%.');
  const months = Math.round(yearsTo * 12);
  const acc = accumulate(input.currentSavings, input.monthlyContribution, input.contributionGrowth, input.preRetirementReturn, months);
  const infl = 1 + input.inflation / 100;
  const spendingNominal = input.desiredAnnualSpending * infl ** yearsTo;
  const withdrawalNominal = Math.max(0, input.desiredAnnualSpending - input.otherAnnualIncome) * infl ** yearsTo;
  const r = input.postRetirementReturn / 100;
  const g = input.inflation / 100;
  // Present value at retirement of inflation-growing withdrawals taken at the start of each year.
  let required = 0;
  for (let t = 0; t < Math.round(duration); t++) required += (withdrawalNominal * (1 + g) ** t) / (1 + r) ** t;

  // Contribution needed: FV is linear in the monthly contribution.
  const base = accumulate(input.currentSavings, 0, input.contributionGrowth, input.preRetirementReturn, months).balance;
  const unit = accumulate(0, 1, input.contributionGrowth, input.preRetirementReturn, months).balance;
  const requiredMonthly = required <= base ? 0 : unit > 0 ? (required - base) / unit : Number.POSITIVE_INFINITY;

  const timeline: RetirementYear[] = [];
  const i = ratePerPeriod(input.preRetirementReturn / 100, 12);
  let balance = input.currentSavings;
  let c = input.monthlyContribution;
  for (let y = 1; y <= Math.round(yearsTo); y++) {
    let contrib = 0;
    for (let m = 0; m < 12; m++) {
      balance = balance * (1 + i) + c;
      contrib += c;
    }
    c *= 1 + input.contributionGrowth / 100;
    timeline.push({ age: input.currentAge + y, phase: 'saving', contributions: roundMoney(contrib), withdrawals: 0, balance: roundMoney(balance), balanceTodaysDollars: roundMoney(balance / infl ** y) });
  }
  balance = acc.balance;
  let depletionAge: number | null = null;
  for (let t = 0; t < Math.round(duration); t++) {
    const w = withdrawalNominal * (1 + g) ** t;
    const taken = Math.min(w, Math.max(0, balance));
    balance = (balance - taken) * (1 + r);
    const age = input.retirementAge + t + 1;
    if (depletionAge === null && taken < w - 0.005) depletionAge = input.retirementAge + t;
    timeline.push({ age, phase: 'retired', contributions: 0, withdrawals: roundMoney(taken), balance: roundMoney(Math.max(0, balance)), balanceTodaysDollars: roundMoney(Math.max(0, balance) / infl ** (yearsTo + t + 1)) });
  }
  const gap = Math.max(0, required - acc.balance);
  return {
    yearsToRetirement: yearsTo,
    retirementYears: duration,
    projectedSavings: roundMoney(acc.balance),
    projectedSavingsTodaysDollars: roundMoney(acc.balance / infl ** yearsTo),
    firstYearSpendingNominal: roundMoney(spendingNominal),
    firstYearWithdrawalNominal: roundMoney(withdrawalNominal),
    requiredSavings: roundMoney(required),
    gap: roundMoney(gap),
    surplus: roundMoney(Math.max(0, acc.balance - required)),
    requiredMonthlyContribution: Number.isFinite(requiredMonthly) ? roundMoney(requiredMonthly) : 0,
    depletionAge,
    totalContributions: roundMoney(acc.contributions),
    timeline,
  };
}

/* -------------------------------------------------------------------------- */
/*                         9.6 401(k) contributions                           */
/* -------------------------------------------------------------------------- */

export interface FourOhOneKInput {
  annualSalary: number;
  employeePercent: number;
  /** Employer matches this % of employee contributions… */
  matchPercent: number;
  /** …on contributions up to this % of salary. */
  matchLimitPercent: number;
  /** Employer non-elective contribution, % of salary (0 if none). */
  employerNonElectivePercent: number;
  currentBalance: number;
  years: number;
  annualReturn: number;
  salaryGrowth: number;
}

export interface FourOhOneKResult {
  employeeAnnual: number;
  employerMatchAnnual: number;
  employerNonElectiveAnnual: number;
  totalAnnual: number;
  projectedBalance: number;
  totalEmployee: number;
  totalEmployer: number;
  totalGrowth: number;
  matchLeftOnTable: number;
  years: { year: number; salary: number; employee: number; employer: number; balance: number }[];
}

export function calculate401k(input: FourOhOneKInput): FourOhOneKResult {
  if (input.annualSalary <= 0) throw new CalculationError('Enter an annual salary greater than zero.', 'annualSalary');
  if (input.annualReturn <= -100) throw new CalculationError('Return must be greater than −100%.', 'annualReturn');
  const match = (salary: number) => (salary * Math.min(input.employeePercent, input.matchLimitPercent) * input.matchPercent) / 10000;
  const i = ratePerPeriod(input.annualReturn / 100, 12);
  let balance = input.currentBalance;
  let salary = input.annualSalary;
  let totalEmployee = 0;
  let totalEmployer = 0;
  const years = [];
  for (let y = 1; y <= Math.round(input.years); y++) {
    const employee = (salary * input.employeePercent) / 100;
    const employer = match(salary) + (salary * input.employerNonElectivePercent) / 100;
    for (let m = 0; m < 12; m++) balance = balance * (1 + i) + (employee + employer) / 12;
    totalEmployee += employee;
    totalEmployer += employer;
    years.push({ year: y, salary: roundMoney(salary), employee: roundMoney(employee), employer: roundMoney(employer), balance: roundMoney(balance) });
    salary *= 1 + input.salaryGrowth / 100;
  }
  const employeeAnnual = (input.annualSalary * input.employeePercent) / 100;
  const matchAnnual = match(input.annualSalary);
  const fullMatch = (input.annualSalary * input.matchLimitPercent * input.matchPercent) / 10000;
  const nonElective = (input.annualSalary * input.employerNonElectivePercent) / 100;
  return {
    employeeAnnual: roundMoney(employeeAnnual),
    employerMatchAnnual: roundMoney(matchAnnual),
    employerNonElectiveAnnual: roundMoney(nonElective),
    totalAnnual: roundMoney(employeeAnnual + matchAnnual + nonElective),
    projectedBalance: roundMoney(balance),
    totalEmployee: roundMoney(totalEmployee),
    totalEmployer: roundMoney(totalEmployer),
    totalGrowth: roundMoney(balance - input.currentBalance - totalEmployee - totalEmployer),
    matchLeftOnTable: roundMoney(Math.max(0, fullMatch - matchAnnual)),
    years,
  };
}

/* -------------------------------------------------------------------------- */
/*                       9.7 IRA / Roth IRA growth                            */
/* -------------------------------------------------------------------------- */

export interface IraInput {
  initialBalance: number;
  annualContribution: number;
  contributionTiming: 'beginning' | 'end';
  years: number;
  annualReturn: number;
}

export interface IraResult {
  projectedValue: number;
  totalContributions: number;
  totalGrowth: number;
  years: { year: number; contributions: number; balance: number }[];
}

export function calculateIra(input: IraInput): IraResult {
  if (input.years <= 0 || input.years > 80) throw new CalculationError('Enter between 1 and 80 years.', 'years');
  if (input.annualReturn <= -100) throw new CalculationError('Return must be greater than −100%.', 'annualReturn');
  const r = input.annualReturn / 100;
  let balance = input.initialBalance;
  let contributions = input.initialBalance;
  const years = [];
  for (let y = 1; y <= Math.round(input.years); y++) {
    if (input.contributionTiming === 'beginning') balance += input.annualContribution;
    balance *= 1 + r;
    if (input.contributionTiming === 'end') balance += input.annualContribution;
    contributions += input.annualContribution;
    years.push({ year: y, contributions: roundMoney(contributions), balance: roundMoney(balance) });
  }
  return { projectedValue: roundMoney(balance), totalContributions: roundMoney(contributions), totalGrowth: roundMoney(balance - contributions), years };
}

/* -------------------------------------------------------------------------- */
/*                               9.8 FIRE                                     */
/* -------------------------------------------------------------------------- */

export interface FireInput {
  annualExpenses: number;
  currentInvestments: number;
  annualContributions: number;
  nominalReturn: number;
  inflation: number;
  withdrawalRate: number;
}

export interface FireResult {
  targetAmount: number;
  realReturn: number;
  savingsRate: number;
  yearsToTarget: number | null;
  progressPercent: number;
  years: { year: number; balance: number; target: number }[];
  sensitivity: { withdrawalRate: number; target: number; yearsToTarget: number | null }[];
  returnSensitivity: { nominalReturn: number; yearsToTarget: number | null }[];
}

function yearsToFire(start: number, contribution: number, real: number, target: number): { years: number | null; path: number[] } {
  let balance = start;
  const path = [balance];
  if (balance >= target) return { years: 0, path };
  for (let y = 1; y <= 100; y++) {
    balance = balance * (1 + real) + contribution;
    path.push(balance);
    if (balance >= target) return { years: y, path };
  }
  return { years: null, path };
}

export function calculateFire(input: FireInput): FireResult {
  if (input.annualExpenses <= 0) throw new CalculationError('Enter annual expenses greater than zero.', 'annualExpenses');
  if (!(input.withdrawalRate > 0)) throw new CalculationError('Enter a withdrawal rate greater than zero.', 'withdrawalRate');
  const real = realReturn(input.nominalReturn, input.inflation) / 100;
  const target = input.annualExpenses / (input.withdrawalRate / 100);
  const { years, path } = yearsToFire(input.currentInvestments, input.annualContributions, real, target);
  const horizon = Math.min(path.length - 1, years ?? 60);
  return {
    targetAmount: roundMoney(target),
    realReturn: real * 100,
    savingsRate: input.annualContributions + input.annualExpenses > 0 ? (input.annualContributions / (input.annualContributions + input.annualExpenses)) * 100 : 0,
    yearsToTarget: years,
    progressPercent: Math.min(100, (input.currentInvestments / target) * 100),
    years: path.slice(0, horizon + 1).map((b, y) => ({ year: y, balance: roundMoney(b), target: roundMoney(target) })),
    sensitivity: [3, 3.5, 4, 4.5, 5].map((wr) => {
      const t = input.annualExpenses / (wr / 100);
      return { withdrawalRate: wr, target: roundMoney(t), yearsToTarget: yearsToFire(input.currentInvestments, input.annualContributions, real, t).years };
    }),
    returnSensitivity: [-2, 0, 2].map((d) => {
      const nr = input.nominalReturn + d;
      return { nominalReturn: nr, yearsToTarget: nr > -100 ? yearsToFire(input.currentInvestments, input.annualContributions, realReturn(nr, input.inflation) / 100, target).years : null };
    }),
  };
}
