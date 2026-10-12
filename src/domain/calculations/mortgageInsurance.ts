import { ZERO, dec, roundMoney } from '../math/decimal';
import { CalculationError } from '../math/errors';
import { monthsBetween } from '../math/dates';
import { type LoanSimulationResult, fixedRateSchedule } from './amortization';
import { type PmiMilestones, ltvPercent, monthlyFromAnnualRate, pmiMilestones } from './mortgage';

export type LoanProduct = 'conventional' | 'fha' | 'va';

export interface MortgageInsuranceInput {
  loanType: LoanProduct;
  purchasePrice: number;
  downPayment: number;
  annualRate: number;
  termYears: number;
  firstPaymentDate: string;
  asOfDate: string;
  premiumMode: 'rate' | 'amount';
  /** Conventional PMI or FHA annual MIP rate, % of loan per year. */
  annualPremiumRate: number;
  /** Conventional PMI monthly premium when premiumMode = 'amount'. */
  monthlyPremium: number;
  /** Current balance; 0 = use the scheduled balance as of `asOfDate`. */
  currentBalance: number;
  /** Current estimated value; 0 = use the purchase price. */
  currentValue: number;
  /** FHA upfront MIP, % of base loan. User-entered — confirm with your lender. */
  fhaUpfrontPercent: number;
  /** VA funding fee, % of base loan. Varies by service, usage and down payment; exempt borrowers pay 0. */
  vaFundingFeePercent: number;
  financeUpfrontFee: boolean;
}

export interface MortgageInsuranceResult {
  loanType: LoanProduct;
  baseLoan: number;
  loanAmount: number;
  upfrontFee: number;
  originalLtv: number;
  currentBalance: number;
  currentValue: number;
  currentLtv: number;
  monthlyPremiumNow: number;
  initialMonthlyPremium: number;
  monthsCharged: number | null;
  /** True if premiums last for the full loan term under the modeled rule. */
  lifeOfLoan: boolean;
  totalPremiums: number;
  milestones: PmiMilestones | null;
  fhaDurationRule: '11-years' | 'life-of-loan' | null;
  schedule: LoanSimulationResult;
  /** Monthly premium by loan year (FHA MIP recalculates annually on average balance). */
  premiumByYear: { year: number; monthly: number }[];
  notApplicable: boolean;
}

export function calculateMortgageInsurance(input: MortgageInsuranceInput): MortgageInsuranceResult {
  if (input.purchasePrice <= 0) throw new CalculationError('Enter the home price or original value.', 'purchasePrice');
  if (input.downPayment >= input.purchasePrice) throw new CalculationError('Down payment must be less than the home price.', 'downPayment');
  const termMonths = Math.round(input.termYears * 12);
  const baseLoan = roundMoney(dec(input.purchasePrice).minus(input.downPayment));
  const upfrontPercent = input.loanType === 'fha' ? input.fhaUpfrontPercent : input.loanType === 'va' ? input.vaFundingFeePercent : 0;
  const upfrontFee = roundMoney(dec(baseLoan).times(upfrontPercent).dividedBy(100));
  const loanAmount = input.financeUpfrontFee ? roundMoney(dec(baseLoan).plus(upfrontFee)) : baseLoan;
  const schedule = fixedRateSchedule({ principal: loanAmount, annualRate: input.annualRate, termPeriods: termMonths, frequency: 'monthly', firstPaymentDate: input.firstPaymentDate });
  const originalLtv = ltvPercent(baseLoan, input.purchasePrice);

  const paymentsMade = Math.max(0, Math.min(schedule.rows.length, monthsBetween(input.firstPaymentDate, input.asOfDate) + 1));
  const scheduledBalance = paymentsMade === 0 ? loanAmount : schedule.rows[paymentsMade - 1]!.closingBalance;
  const currentBalance = input.currentBalance > 0 ? input.currentBalance : scheduledBalance;
  const currentValue = input.currentValue > 0 ? input.currentValue : input.purchasePrice;
  const currentLtv = ltvPercent(currentBalance, currentValue);

  const premiumByYear: { year: number; monthly: number }[] = [];
  let monthsCharged: number | null = null;
  let lifeOfLoan = false;
  let total = ZERO;
  let milestones: PmiMilestones | null = null;
  let fhaDurationRule: MortgageInsuranceResult['fhaDurationRule'] = null;
  let initialMonthly = 0;
  let monthlyNow = 0;
  let notApplicable = false;

  if (input.loanType === 'conventional') {
    if (originalLtv <= 80) {
      notApplicable = true;
      monthsCharged = 0;
    } else {
      initialMonthly = input.premiumMode === 'rate' ? monthlyFromAnnualRate(baseLoan, input.annualPremiumRate) : roundMoney(input.monthlyPremium);
      milestones = pmiMilestones(schedule.rows, input.purchasePrice, termMonths);
      monthsCharged = milestones.monthsCharged;
      total = dec(initialMonthly).times(monthsCharged);
      monthlyNow = paymentsMade < monthsCharged ? initialMonthly : 0;
      premiumByYear.push({ year: 1, monthly: initialMonthly });
    }
  } else if (input.loanType === 'fha') {
    // HUD Mortgagee Letter 2013-04 (case numbers assigned on/after June 3, 2013):
    // annual MIP lasts 11 years when the original LTV is ≤ 90%, otherwise for the loan term.
    fhaDurationRule = originalLtv <= 90 ? '11-years' : 'life-of-loan';
    lifeOfLoan = fhaDurationRule === 'life-of-loan';
    const chargedMonths = lifeOfLoan ? schedule.rows.length : Math.min(132, schedule.rows.length);
    monthsCharged = chargedMonths;
    // Annual MIP is based on the average scheduled outstanding balance for each loan year.
    for (let y = 0; y * 12 < chargedMonths; y++) {
      const rows = schedule.rows.slice(y * 12, Math.min((y + 1) * 12, chargedMonths));
      if (rows.length === 0) break;
      const avg = rows.reduce((s, r) => s.plus(r.openingBalance), ZERO).dividedBy(rows.length);
      const monthly = roundMoney(avg.times(input.annualPremiumRate).dividedBy(1200));
      premiumByYear.push({ year: y + 1, monthly });
      total = total.plus(dec(monthly).times(rows.length));
      if (paymentsMade >= y * 12 && paymentsMade < (y + 1) * 12) monthlyNow = monthly;
    }
    if (paymentsMade === 0) monthlyNow = premiumByYear[0]?.monthly ?? 0;
    initialMonthly = premiumByYear[0]?.monthly ?? 0;
  } else {
    // VA loans have no monthly mortgage insurance; the funding fee is a one-time charge.
    monthsCharged = 0;
    notApplicable = true;
  }

  return {
    loanType: input.loanType,
    baseLoan,
    loanAmount,
    upfrontFee,
    originalLtv,
    currentBalance,
    currentValue,
    currentLtv,
    monthlyPremiumNow: monthlyNow,
    initialMonthlyPremium: initialMonthly,
    monthsCharged,
    lifeOfLoan,
    totalPremiums: total.toDecimalPlaces(2).toNumber(),
    milestones,
    fhaDurationRule,
    schedule,
    premiumByYear,
    notApplicable,
  };
}
