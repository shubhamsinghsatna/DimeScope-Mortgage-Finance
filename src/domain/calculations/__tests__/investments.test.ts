import { CalculationError } from '../../math/errors';
import {
  calculateCagr,
  calculateCd,
  calculateCollege,
  calculateCompoundInterest,
  calculateDca,
  calculateDividends,
  calculateEmergencyFund,
  calculateInflation,
  calculateInvestmentGoal,
  calculateLumpSum,
  calculateRecurringInvestment,
  calculateRoi,
  calculateSavings,
  effectiveAnnualRate,
  realReturn,
  ruleOf72,
} from '../investments';
import { calculate401k, calculateFire, calculateIra, calculateRetirement } from '../retirement';

describe('Compound interest', () => {
  it('$10,000 at 5% compounded annually for 10 years → $16,288.95', () => {
    const r = calculateCompoundInterest({ principal: 10000, annualRate: 5, years: 10, compounding: 'annually', contribution: 0, contributionFrequency: 'none', contributionTiming: 'end' });
    expect(r.futureValue).toBe(16288.95);
    expect(r.years).toHaveLength(10);
  });
  it('$10,000 at 5% compounded monthly for 10 years → $16,470.09', () => {
    expect(calculateLumpSum({ amount: 10000, annualReturn: 5, years: 10, compounding: 'monthly' }).futureValue).toBe(16470.09);
  });
  it('$100/month at 6% (monthly) for 10 years, end of period → $16,387.93', () => {
    const r = calculateCompoundInterest({ principal: 0, annualRate: 6, years: 10, compounding: 'monthly', contribution: 100, contributionFrequency: 'monthly', contributionTiming: 'end' });
    expect(r.futureValue).toBe(16387.93);
    expect(r.totalContributions).toBe(12000);
  });
  it('beginning-of-period contributions earn one extra period', () => {
    const end = calculateCompoundInterest({ principal: 0, annualRate: 6, years: 10, compounding: 'monthly', contribution: 100, contributionFrequency: 'monthly', contributionTiming: 'end' });
    const begin = calculateCompoundInterest({ principal: 0, annualRate: 6, years: 10, compounding: 'monthly', contribution: 100, contributionFrequency: 'monthly', contributionTiming: 'beginning' });
    expect(begin.futureValue).toBeCloseTo(end.futureValue * 1.005, 1);
  });
  it('continuous compounding uses e^r', () => {
    expect(effectiveAnnualRate(5, 'continuously')).toBeCloseTo(Math.exp(0.05) - 1, 12);
  });
  it('large compound growth periods stay finite', () => {
    const r = calculateCompoundInterest({ principal: 1_000_000, annualRate: 15, years: 100, compounding: 'daily', contribution: 1000, contributionFrequency: 'weekly', contributionTiming: 'end' });
    expect(Number.isFinite(r.futureValue)).toBe(true);
  });
  it('rejects a rate at or below −100%', () => {
    expect(() => calculateCompoundInterest({ principal: 1, annualRate: -100, years: 1, compounding: 'annually', contribution: 0, contributionFrequency: 'none', contributionTiming: 'end' })).toThrow(CalculationError);
  });
});

describe('Recurring investments', () => {
  it('zero return → value equals contributions', () => {
    const r = calculateRecurringInvestment({ startingAmount: 1000, contribution: 100, frequency: 'monthly', annualReturn: 0, years: 5, annualIncrease: 0 });
    expect(r.futureValue).toBe(7000);
    expect(r.totalGrowth).toBe(0);
  });
  it('negative return → value below contributions', () => {
    const r = calculateRecurringInvestment({ startingAmount: 1000, contribution: 100, frequency: 'monthly', annualReturn: -5, years: 5, annualIncrease: 0 });
    expect(r.futureValue).toBeLessThan(7000);
    expect(r.totalGrowth).toBeLessThan(0);
  });
  it('annual increase raises contributions each year', () => {
    const r = calculateRecurringInvestment({ startingAmount: 0, contribution: 100, frequency: 'monthly', annualReturn: 0, years: 2, annualIncrease: 10 });
    expect(r.totalContributions).toBe(1200 + 1320);
  });
});

describe('Goals, inflation, ROI, CAGR, real return', () => {
  it('investment goal required payment reproduces the target', () => {
    const r = calculateInvestmentGoal({ targetAmount: 100000, currentInvestments: 10000, years: 10, annualReturn: 0, frequency: 'monthly' });
    expect(r.requiredContribution).toBe(750);
  });
  it('inflation: $100 at 3% for 10 years', () => {
    const r = calculateInflation({ amount: 100, inflationRate: 3, years: 10 });
    expect(r.futureEquivalent).toBe(134.39);
    expect(r.purchasingPower).toBe(74.41);
  });
  it('real return uses the Fisher relation, not subtraction', () => {
    expect(realReturn(7, 3)).toBeCloseTo(3.883495, 5);
  });
  it('CAGR $100 → $200 over 10 years ≈ 7.177%', () => {
    expect(calculateCagr(100, 200, 10)).toBeCloseTo(7.1773, 3);
  });
  it('CAGR rejects undefined inputs', () => {
    expect(() => calculateCagr(0, 100, 5)).toThrow(CalculationError);
    expect(() => calculateCagr(100, -1, 5)).toThrow(CalculationError);
  });
  it('ROI is not annualized when cash flows exist', () => {
    const r = calculateRoi({ initialInvestment: 10000, finalValue: 15000, additionalContributions: 2000, withdrawals: 0, costs: 0, years: 5 });
    expect(r.gain).toBe(3000);
    expect(r.roi).toBe(25);
    expect(r.annualized).toBeNull();
    expect(r.annualizedUnavailableReason).not.toBeNull();
  });
  it('rule of 72', () => {
    const r = ruleOf72(8);
    expect(r.approximateYears).toBe(9);
    expect(r.exactYears).toBeCloseTo(9.006, 3);
  });
});

describe('DCA, dividends, CD, savings', () => {
  it('DCA average cost is the harmonic mean of prices', () => {
    const r = calculateDca({ amountPerPeriod: 100, prices: [10, 20], endingPrice: 0 });
    expect(r.unitsAcquired).toBe(15);
    expect(r.averageCost).toBeCloseTo(13.3333, 4);
    expect(r.endingValue).toBe(300);
  });
  it('dividend income without reinvestment', () => {
    const r = calculateDividends({ shares: 100, annualDividendPerShare: 2, paymentsPerYear: 4, sharePrice: 50, years: 1, reinvest: false, dividendGrowth: 0, priceGrowth: 0 });
    expect(r.annualIncome).toBe(200);
    expect(r.perPayment).toBe(50);
    expect(r.yieldOnPrice).toBe(4);
  });
  it('CD: APY and APR are converted, never interchanged', () => {
    expect(calculateCd({ deposit: 10000, rateType: 'apy', rate: 5, termMonths: 12, compounding: 'daily', withdrawalMonth: 0, penaltyMonths: 0 }).maturityValue).toBe(10500);
    const apr = calculateCd({ deposit: 10000, rateType: 'apr', rate: 5, termMonths: 12, compounding: 'monthly', withdrawalMonth: 0, penaltyMonths: 0 });
    expect(apr.apy).toBeCloseTo(5.116189, 5);
    expect(apr.maturityValue).toBe(10511.62);
  });
  it('CD early-withdrawal penalty', () => {
    const r = calculateCd({ deposit: 10000, rateType: 'apr', rate: 6, termMonths: 24, compounding: 'monthly', withdrawalMonth: 6, penaltyMonths: 6 });
    expect(r.earlyWithdrawal!.penalty).toBe(300);
  });
  it('savings with deposits and withdrawals', () => {
    const r = calculateSavings({ openingBalance: 1000, apy: 0, monthlyDeposit: 100, monthlyWithdrawal: 50, months: 12 });
    expect(r.endingBalance).toBe(1600);
  });
  it('emergency fund months until target', () => {
    const r = calculateEmergencyFund({ monthlyExpenses: 3000, coverageMonths: 6, currentSavings: 6000, monthlySavings: 1000, apy: 0, targetMonths: 12, startDate: '2026-10-08' });
    expect(r.target).toBe(18000);
    expect(r.monthsUntilTarget).toBe(12);
    expect(r.requiredMonthly).toBe(1000);
  });
  it('college plan target and gap', () => {
    const r = calculateCollege({ childAge: 5, collegeAge: 18, yearsInCollege: 4, currentSavings: 10000, annualCostToday: 25000, costInflation: 0, monthlyContribution: 0, expectedReturn: 0, coveragePercent: 100 });
    expect(r.fundingTarget).toBe(100000);
    expect(r.fundingGap).toBe(90000);
  });
});

describe('Retirement, 401(k), IRA, FIRE', () => {
  it('retirement plan with zero returns and inflation is simple arithmetic', () => {
    const r = calculateRetirement({ currentAge: 40, retirementAge: 65, planToAge: 90, currentSavings: 100000, monthlyContribution: 1000, contributionGrowth: 0, preRetirementReturn: 0, postRetirementReturn: 0, inflation: 0, desiredAnnualSpending: 40000, otherAnnualIncome: 20000 });
    expect(r.projectedSavings).toBe(100000 + 1000 * 12 * 25);
    expect(r.requiredSavings).toBe(20000 * 25);
    expect(r.surplus).toBe(400000 - 500000 > 0 ? 0 : 0);
    expect(r.gap).toBe(100000);
    expect(r.requiredMonthlyContribution).toBeCloseTo(400000 / 300, 2);
    expect(r.depletionAge).not.toBeNull();
  });
  it('401(k) employer match is capped at the match limit', () => {
    const r = calculate401k({ annualSalary: 100000, employeePercent: 10, matchPercent: 50, matchLimitPercent: 6, employerNonElectivePercent: 0, currentBalance: 0, years: 1, annualReturn: 0, salaryGrowth: 0 });
    expect(r.employeeAnnual).toBe(10000);
    expect(r.employerMatchAnnual).toBe(3000);
    expect(r.projectedBalance).toBe(13000);
    expect(r.matchLeftOnTable).toBe(0);
  });
  it('401(k) shows match left on the table', () => {
    const r = calculate401k({ annualSalary: 100000, employeePercent: 3, matchPercent: 100, matchLimitPercent: 5, employerNonElectivePercent: 0, currentBalance: 0, years: 1, annualReturn: 0, salaryGrowth: 0 });
    expect(r.matchLeftOnTable).toBe(2000);
  });
  it('IRA growth', () => {
    const r = calculateIra({ initialBalance: 0, annualContribution: 7000, contributionTiming: 'end', years: 2, annualReturn: 10 });
    expect(r.projectedValue).toBe(14700);
  });
  it('FIRE target = expenses / withdrawal rate', () => {
    const r = calculateFire({ annualExpenses: 40000, currentInvestments: 1000000, annualContributions: 0, nominalReturn: 3, inflation: 3, withdrawalRate: 4 });
    expect(r.targetAmount).toBe(1000000);
    expect(r.yearsToTarget).toBe(0);
    expect(r.realReturn).toBeCloseTo(0, 10);
  });
});
