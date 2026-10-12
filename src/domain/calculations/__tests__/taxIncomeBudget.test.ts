import { CalculationError } from '../../math/errors';
import { FEDERAL_TAX_RULES, STATES } from '../../assumptions/taxRules';
import { calculateBudget, calculateEmergencyBudget, calculateFiftyThirtyTwenty, calculateNetWorth, calculateSavingsGoal, calculateSubscriptions } from '../budgeting';
import { calculateOvertime, calculateRaise, calculateStateTax, calculateTakeHome, convertSalary, projectIncome } from '../income';
import { calculateFederalTax, calculateSelfEmployment, employeeFica, taxFromBrackets } from '../tax';

const fed = (taxYear: number, filingStatus: 'single' | 'mfj' | 'mfs' | 'hoh', grossIncome: number) =>
  calculateFederalTax({ taxYear, filingStatus, grossIncome, adjustments: 0, deductionType: 'standard', itemizedDeductions: 0, additionalDeductionBoxes: 0, nonrefundableCredits: 0, withholdingAndPayments: 0 });

describe('Federal tax tables (verified against Rev. Proc. tables)', () => {
  it('bracket cumulative amounts match the published "plus" amounts for 2026', () => {
    // Rev. Proc. 2025-32, Table 3 (single): over $640,600 → $192,979.25 + 37%.
    expect(taxFromBrackets(640600, FEDERAL_TAX_RULES[2026]!.brackets.single).tax).toBe(192979.25);
    // Table 1 (MFJ): over $768,700 → $206,583.50.
    expect(taxFromBrackets(768700, FEDERAL_TAX_RULES[2026]!.brackets.mfj).tax).toBe(206583.5);
    // Table 2 (HoH): over $640,600 → $191,171.
    expect(taxFromBrackets(640600, FEDERAL_TAX_RULES[2026]!.brackets.hoh).tax).toBe(191171);
    // Table 4 (MFS): over $384,350 → $103,291.75.
    expect(taxFromBrackets(384350, FEDERAL_TAX_RULES[2026]!.brackets.mfs).tax).toBe(103291.75);
  });
  it('bracket cumulative amounts match Rev. Proc. 2024-40 for 2025', () => {
    expect(taxFromBrackets(626350, FEDERAL_TAX_RULES[2025]!.brackets.single).tax).toBe(188769.75);
    expect(taxFromBrackets(751600, FEDERAL_TAX_RULES[2025]!.brackets.mfj).tax).toBe(202154.5);
    expect(taxFromBrackets(626350, FEDERAL_TAX_RULES[2025]!.brackets.hoh).tax).toBe(187031.5);
    expect(taxFromBrackets(375800, FEDERAL_TAX_RULES[2025]!.brackets.mfs).tax).toBe(101077.25);
  });
  it('2026 single, $116,100 income → $100,000 taxable → $16,712 tax, 22% marginal', () => {
    const r = fed(2026, 'single', 116100);
    expect(r.taxableIncome).toBe(100000);
    expect(r.totalTax).toBe(16712);
    expect(r.marginalRate).toBe(22);
  });
  it('2025 MFJ taxable $200,000 → $33,828', () => {
    const r = fed(2025, 'mfj', 231500);
    expect(r.taxableIncome).toBe(200000);
    expect(r.totalTax).toBe(33828);
  });
  it('income below the standard deduction owes no tax', () => {
    expect(fed(2026, 'hoh', 20000).totalTax).toBe(0);
  });
  it('unsupported tax year is rejected with guidance, never approximated', () => {
    expect(() => fed(2019, 'single', 50000)).toThrow(CalculationError);
  });
  it('additional standard deduction for age/blindness', () => {
    const r = calculateFederalTax({ taxYear: 2026, filingStatus: 'single', grossIncome: 50000, adjustments: 0, deductionType: 'standard', itemizedDeductions: 0, additionalDeductionBoxes: 1, nonrefundableCredits: 0, withholdingAndPayments: 0 });
    expect(r.standardDeduction).toBe(16100 + 2050);
  });
});

describe('Payroll & self-employment tax', () => {
  it('Social Security stops at the 2026 wage base ($11,439 max)', () => {
    const r = employeeFica(250000, 2026);
    expect(r.socialSecurity).toBe(11439);
    expect(r.medicare).toBe(3625);
    expect(r.additionalMedicare).toBe(450);
  });
  it('SE tax on $100,000 profit (2026, no W-2 wages)', () => {
    const r = calculateSelfEmployment({ taxYear: 2026, filingStatus: 'single', revenue: 120000, expenses: 20000, w2Wages: 0, incomeTaxRate: 0, estimatedPaymentsMade: 0 });
    expect(r.netEarnings).toBe(92350);
    expect(r.socialSecurityTax).toBe(11451.4);
    expect(r.medicareTax).toBe(2678.15);
    expect(r.selfEmploymentTax).toBe(14129.55);
    expect(r.halfSeDeduction).toBe(7064.78);
  });
  it('W-2 wages reduce the Social Security room for SE tax', () => {
    const r = calculateSelfEmployment({ taxYear: 2026, filingStatus: 'single', revenue: 100000, expenses: 0, w2Wages: 184500, incomeTaxRate: 0, estimatedPaymentsMade: 0 });
    expect(r.socialSecurityTax).toBe(0);
  });
  it('no SE tax under $400 of net earnings', () => {
    expect(calculateSelfEmployment({ taxYear: 2026, filingStatus: 'single', revenue: 400, expenses: 0, w2Wages: 0, incomeTaxRate: 0, estimatedPaymentsMade: 0 }).selfEmploymentTax).toBe(0);
  });
});

describe('Take-home pay', () => {
  const base = { mode: 'manual' as const, grossPay: 4000, payPeriodsPerYear: 26, preTaxRetirement: 200, preTaxHealth: 100, postTaxDeductions: 50, federalWithholding: 400, stateWithholding: 150, localWithholding: 0, calculateFica: true, socialSecurityManual: 0, medicareManual: 0, taxYear: 2026, filingStatus: 'single' as const, stateRate: 0, localRate: 0 };
  it('manual mode with FICA on (gross − section 125)', () => {
    const r = calculateTakeHome(base);
    expect(r.socialSecurity).toBe(241.8); // 3,900 × 6.2%
    expect(r.medicare).toBe(56.55);
    expect(r.netPay).toBeCloseTo(4000 - 400 - 150 - 241.8 - 56.55 - 300 - 50, 2);
  });
  it('estimate mode uses the federal brackets and standard deduction', () => {
    const r = calculateTakeHome({ ...base, mode: 'estimate' });
    const annualTaxable = (4000 - 300) * 26 - 16100;
    expect(r.federal).toBeCloseTo(taxFromBrackets(annualTaxable, FEDERAL_TAX_RULES[2026]!.brackets.single).tax / 26, 2);
  });
});

describe('State tax', () => {
  it('lists 50 states plus DC', () => expect(STATES).toHaveLength(51));
  it('no-wage-tax states return zero', () => expect(calculateStateTax({ stateCode: 'TX', taxableIncome: 100000, manualRate: 5 }).tax).toBe(0));
  it('other states use a labeled manual rate', () => {
    const r = calculateStateTax({ stateCode: 'CA', taxableIncome: 100000, manualRate: 6 });
    expect(r.model).toBe('manual');
    expect(r.tax).toBe(6000);
  });
});

describe('Salary, overtime, raise, income growth', () => {
  it('uses configurable hours rather than assuming 2,080', () => {
    expect(convertSalary({ amount: 52000, period: 'annual', hoursPerWeek: 40, paidWeeksPerYear: 52 }).hourly).toBe(25);
    expect(convertSalary({ amount: 52000, period: 'annual', hoursPerWeek: 37.5, paidWeeksPerYear: 52 }).hourly).toBe(26.67);
    expect(convertSalary({ amount: 25, period: 'hourly', hoursPerWeek: 40, paidWeeksPerYear: 50 }).annual).toBe(50000);
  });
  it('overtime with a user-chosen multiplier', () => {
    const r = calculateOvertime({ hourlyRate: 20, regularHours: 40, overtimeHours: 5, overtimeMultiplier: 1.5, doubleTimeHours: 0, doubleTimeMultiplier: 2 });
    expect(r.totalPay).toBe(950);
  });
  it('raise with inflation', () => {
    const r = calculateRaise({ currentSalary: 80000, mode: 'percent', raisePercent: 5, newSalary: 0, inflation: 3 });
    expect(r.newSalary).toBe(84000);
    expect(r.realRaisePercent).toBeCloseTo(1.9417, 3);
  });
  it('income growth cumulative', () => {
    expect(projectIncome({ startingIncome: 50000, annualRaise: 0, years: 3 }).cumulative).toBe(150000);
  });
});

describe('Budgeting', () => {
  it('budget totals and savings rate', () => {
    const r = calculateBudget([{ label: 'Salary', amount: 6000 }], [{ label: 'Rent', amount: 2000 }, { label: 'Savings', amount: 600, isSavings: true }, { label: 'Food', amount: 800 }]);
    expect(r.remaining).toBe(2600);
    expect(r.savingsRate).toBeCloseTo(((600 + 2600) / 6000) * 100, 8);
  });
  it('50/30/20 requires 100%', () => {
    expect(() => calculateFiftyThirtyTwenty({ monthlyIncome: 5000, needsPercent: 50, wantsPercent: 30, savingsPercent: 30, actualNeeds: 0, actualWants: 0, actualSavings: 0 })).toThrow(CalculationError);
    expect(calculateFiftyThirtyTwenty({ monthlyIncome: 5000, needsPercent: 50, wantsPercent: 30, savingsPercent: 20, actualNeeds: 0, actualWants: 0, actualSavings: 0 }).buckets[0]!.target).toBe(2500);
  });
  it('net worth', () => {
    expect(calculateNetWorth([{ label: 'Cash', amount: 10000 }, { label: 'Home', amount: 400000 }], [{ label: 'Mortgage', amount: 300000 }]).netWorth).toBe(110000);
  });
  it('savings goal', () => {
    const r = calculateSavingsGoal({ targetAmount: 12000, currentSavings: 0, monthlyContribution: 1000, targetDate: '2027-10-08', apy: 0, today: '2026-10-08' });
    expect(r.monthsRemaining).toBe(12);
    expect(r.requiredMonthly).toBe(1000);
    expect(r.onTrack).toBe(true);
  });
  it('subscriptions annualize by frequency', () => {
    const r = calculateSubscriptions([{ name: 'A', amount: 10, frequency: 'monthly', renewalDate: '2026-11-01' }, { name: 'B', amount: 120, frequency: 'annual', renewalDate: '2027-01-01' }]);
    expect(r.totalAnnual).toBe(240);
    expect(r.totalMonthly).toBe(20);
  });
  it('emergency runway', () => {
    const r = calculateEmergencyBudget({ currentCash: 12000, essentialExpenses: 4000, reducedIncome: 1000, oneTimeExpenses: 0 });
    expect(r.runwayMonths).toBe(4);
    expect(r.scenarios[3]!.expenses).toBe(2800);
  });
});
