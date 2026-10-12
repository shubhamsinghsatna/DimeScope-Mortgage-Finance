import { dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { type FilingStatus, getFederalRules, getState } from '../assumptions/taxRules';
import { employeeFica, taxFromBrackets } from './tax';

/* -------------------------------------------------------------------------- */
/*                         10.1 Salary ↔ hourly                               */
/* -------------------------------------------------------------------------- */

export type PayPeriod = 'annual' | 'monthly' | 'semimonthly' | 'biweekly' | 'weekly' | 'hourly';

export interface SalaryInput {
  amount: number;
  period: PayPeriod;
  hoursPerWeek: number;
  /** Paid weeks per year (52 when vacation is paid; fewer if some weeks are unpaid). */
  paidWeeksPerYear: number;
}

export interface SalaryResult {
  annual: number;
  monthly: number;
  semimonthly: number;
  biweekly: number;
  weekly: number;
  daily: number;
  hourly: number;
  paidHoursPerYear: number;
}

export function convertSalary(input: SalaryInput): SalaryResult {
  if (input.hoursPerWeek <= 0 || input.hoursPerWeek > 168) throw new CalculationError('Enter hours per week between 1 and 168.', 'hoursPerWeek');
  if (input.paidWeeksPerYear <= 0 || input.paidWeeksPerYear > 52) throw new CalculationError('Enter paid weeks per year between 1 and 52.', 'paidWeeksPerYear');
  const paidHours = input.hoursPerWeek * input.paidWeeksPerYear;
  const annualFrom: Record<PayPeriod, number> = {
    annual: input.amount,
    monthly: input.amount * 12,
    semimonthly: input.amount * 24,
    biweekly: input.amount * 26,
    weekly: input.amount * input.paidWeeksPerYear,
    hourly: input.amount * paidHours,
  };
  const annual = annualFrom[input.period];
  const hourly = annual / paidHours;
  return {
    annual: roundMoney(annual),
    monthly: roundMoney(annual / 12),
    semimonthly: roundMoney(annual / 24),
    biweekly: roundMoney(annual / 26),
    weekly: roundMoney(hourly * input.hoursPerWeek),
    daily: roundMoney((hourly * input.hoursPerWeek) / 5),
    hourly: roundMoney(hourly),
    paidHoursPerYear: paidHours,
  };
}

/* -------------------------------------------------------------------------- */
/*                            10.2 Overtime                                   */
/* -------------------------------------------------------------------------- */

export interface OvertimeInput {
  hourlyRate: number;
  regularHours: number;
  overtimeHours: number;
  overtimeMultiplier: number;
  doubleTimeHours: number;
  doubleTimeMultiplier: number;
}

export interface OvertimeResult {
  regularPay: number;
  overtimeRate: number;
  overtimePay: number;
  doubleTimeRate: number;
  doubleTimePay: number;
  totalPay: number;
  totalHours: number;
  effectiveHourly: number;
}

export function calculateOvertime(input: OvertimeInput): OvertimeResult {
  const reg = dec(input.hourlyRate).times(input.regularHours);
  const otRate = dec(input.hourlyRate).times(input.overtimeMultiplier);
  const ot = otRate.times(input.overtimeHours);
  const dtRate = dec(input.hourlyRate).times(input.doubleTimeMultiplier);
  const dt = dtRate.times(input.doubleTimeHours);
  const total = reg.plus(ot).plus(dt);
  const hours = input.regularHours + input.overtimeHours + input.doubleTimeHours;
  return {
    regularPay: roundMoney(reg),
    overtimeRate: roundMoney(otRate),
    overtimePay: roundMoney(ot),
    doubleTimeRate: roundMoney(dtRate),
    doubleTimePay: roundMoney(dt),
    totalPay: roundMoney(total),
    totalHours: hours,
    effectiveHourly: hours > 0 ? roundMoney(total.dividedBy(hours)) : 0,
  };
}

/* -------------------------------------------------------------------------- */
/*                       10.3 Take-home pay estimator                         */
/* -------------------------------------------------------------------------- */

export interface TakeHomeInput {
  mode: 'manual' | 'estimate';
  grossPay: number;
  payPeriodsPerYear: number;
  /** 401(k)/403(b) deferrals: exempt from income tax, still subject to FICA. */
  preTaxRetirement: number;
  /** Section 125 health/FSA/HSA payroll deductions: exempt from income tax and FICA. */
  preTaxHealth: number;
  postTaxDeductions: number;
  // Manual mode
  federalWithholding: number;
  stateWithholding: number;
  localWithholding: number;
  calculateFica: boolean;
  socialSecurityManual: number;
  medicareManual: number;
  // Estimate mode
  taxYear: number;
  filingStatus: FilingStatus;
  stateRate: number;
  localRate: number;
}

export interface TakeHomeResult {
  mode: 'manual' | 'estimate';
  gross: number;
  federal: number;
  state: number;
  local: number;
  socialSecurity: number;
  medicare: number;
  preTax: number;
  postTax: number;
  totalDeductions: number;
  netPay: number;
  annualNet: number;
  netPercent: number;
  annualTaxableWages: number;
}

export function calculateTakeHome(input: TakeHomeInput): TakeHomeResult {
  if (input.grossPay <= 0) throw new CalculationError('Enter gross pay greater than zero.', 'grossPay');
  const n = Math.max(1, Math.round(input.payPeriodsPerYear));
  const preTax = input.preTaxRetirement + input.preTaxHealth;
  if (preTax + input.postTaxDeductions > input.grossPay) throw new CalculationError('Deductions cannot exceed gross pay.', 'preTaxRetirement');
  const ficaWagesAnnual = (input.grossPay - input.preTaxHealth) * n;
  const incomeTaxWagesAnnual = (input.grossPay - preTax) * n;

  let federal: number;
  let state: number;
  let local: number;
  let ss: number;
  let medicare: number;
  if (input.mode === 'manual') {
    federal = input.federalWithholding;
    state = input.stateWithholding;
    local = input.localWithholding;
    if (input.calculateFica) {
      const fica = employeeFica(ficaWagesAnnual, getFederalRules(input.taxYear) ? input.taxYear : 2026);
      ss = fica.socialSecurity / n;
      medicare = (fica.medicare + fica.additionalMedicare) / n;
    } else {
      ss = input.socialSecurityManual;
      medicare = input.medicareManual;
    }
  } else {
    const rules = getFederalRules(input.taxYear);
    if (!rules) throw new CalculationError(`Verified tax data for ${input.taxYear} is not available. Use manual withholding mode.`, 'taxYear');
    const taxable = Math.max(0, incomeTaxWagesAnnual - rules.standardDeduction[input.filingStatus]);
    federal = taxFromBrackets(taxable, rules.brackets[input.filingStatus]).tax / n;
    const fica = employeeFica(ficaWagesAnnual, input.taxYear);
    ss = fica.socialSecurity / n;
    medicare = (fica.medicare + fica.additionalMedicare) / n;
    state = ((input.grossPay - preTax) * input.stateRate) / 100;
    local = ((input.grossPay - preTax) * input.localRate) / 100;
  }
  const taxes = federal + state + local + ss + medicare;
  const total = taxes + preTax + input.postTaxDeductions;
  const net = input.grossPay - total;
  return {
    mode: input.mode,
    gross: roundMoney(input.grossPay),
    federal: roundMoney(federal),
    state: roundMoney(state),
    local: roundMoney(local),
    socialSecurity: roundMoney(ss),
    medicare: roundMoney(medicare),
    preTax: roundMoney(preTax),
    postTax: roundMoney(input.postTaxDeductions),
    totalDeductions: roundMoney(total),
    netPay: roundMoney(net),
    annualNet: roundMoney(net * n),
    netPercent: (net / input.grossPay) * 100,
    annualTaxableWages: roundMoney(incomeTaxWagesAnnual),
  };
}

/* -------------------------------------------------------------------------- */
/*                       10.5 State income tax estimator                      */
/* -------------------------------------------------------------------------- */

export interface StateTaxInput {
  stateCode: string;
  taxableIncome: number;
  /** Effective rate for manual mode (states without a verified rules module). */
  manualRate: number;
}

export interface StateTaxResult {
  stateName: string;
  model: 'none' | 'manual';
  tax: number;
  effectiveRate: number;
  monthly: number;
  note: string | null;
}

export function calculateStateTax(input: StateTaxInput): StateTaxResult {
  const state = getState(input.stateCode);
  if (!state) throw new CalculationError('Choose a state.', 'stateCode');
  if (input.taxableIncome < 0) throw new CalculationError('Income cannot be negative.', 'taxableIncome');
  if (state.wageTaxModel === 'none') {
    return { stateName: state.name, model: 'none', tax: 0, effectiveRate: 0, monthly: 0, note: state.note ?? `${state.name} does not levy a broad-based income tax on wages.` };
  }
  const tax = roundMoney(dec(input.taxableIncome).times(input.manualRate).dividedBy(100));
  return {
    stateName: state.name,
    model: 'manual',
    tax,
    effectiveRate: input.manualRate,
    monthly: roundMoney(dec(tax).dividedBy(12)),
    note: `${state.name}'s brackets, deductions, and credits are not yet implemented in this version. This estimate applies the effective rate you entered.`,
  };
}

/* -------------------------------------------------------------------------- */
/*                   10.7 Raise  /  10.8 Income growth                        */
/* -------------------------------------------------------------------------- */

export interface RaiseInput {
  currentSalary: number;
  mode: 'percent' | 'newSalary';
  raisePercent: number;
  newSalary: number;
  inflation: number;
}

export interface RaiseResult {
  newSalary: number;
  dollarRaise: number;
  percentRaise: number;
  newMonthly: number;
  monthlyIncrease: number;
  realRaisePercent: number;
  inflationAdjustedNewSalary: number;
}

export function calculateRaise(input: RaiseInput): RaiseResult {
  if (input.currentSalary <= 0) throw new CalculationError('Enter your current salary.', 'currentSalary');
  const newSalary = input.mode === 'percent' ? input.currentSalary * (1 + input.raisePercent / 100) : input.newSalary;
  if (newSalary < 0) throw new CalculationError('New salary cannot be negative.', 'newSalary');
  const pct = ((newSalary - input.currentSalary) / input.currentSalary) * 100;
  const real = ((1 + pct / 100) / (1 + input.inflation / 100) - 1) * 100;
  return {
    newSalary: roundMoney(newSalary),
    dollarRaise: roundMoney(newSalary - input.currentSalary),
    percentRaise: pct,
    newMonthly: roundMoney(newSalary / 12),
    monthlyIncrease: roundMoney((newSalary - input.currentSalary) / 12),
    realRaisePercent: real,
    inflationAdjustedNewSalary: roundMoney(newSalary / (1 + input.inflation / 100)),
  };
}

export interface IncomeGrowthInput {
  startingIncome: number;
  annualRaise: number;
  years: number;
}

export function projectIncome(input: IncomeGrowthInput): { finalIncome: number; cumulative: number; years: { year: number; income: number; cumulative: number }[] } {
  if (input.years <= 0 || input.years > 60) throw new CalculationError('Enter between 1 and 60 years.', 'years');
  let income = input.startingIncome;
  let cumulative = 0;
  const years = [];
  for (let y = 1; y <= Math.round(input.years); y++) {
    cumulative += income;
    years.push({ year: y, income: roundMoney(income), cumulative: roundMoney(cumulative) });
    income *= 1 + input.annualRaise / 100;
  }
  return { finalIncome: years[years.length - 1]!.income, cumulative: roundMoney(cumulative), years };
}
