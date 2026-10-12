import { CalculationError } from '../../math/errors';
import { calculateArm, calculateHeloc, calculateInterestOnly } from '../advancedMortgage';
import { compareBiweekly, calculateExtraPayments } from '../extraPayments';
import {
  calculateAffordability,
  calculateClosingCosts,
  calculateEquity,
  calculateMortgage,
  calculatePoints,
  calculateSaleProceeds,
  compareMortgageOffers,
  planDownPayment,
} from '../mortgage';
import { calculateMortgageInsurance } from '../mortgageInsurance';
import { calculateRefinance } from '../refinance';
import { calculateRental, calculateRentVsBuy, irr } from '../realEstate';

const firstHouse = {
  homePrice: 400000,
  downPayment: 80000,
  annualRate: 6.5,
  termYears: 30,
  firstPaymentDate: '2026-11-01',
  propertyTaxAnnual: 4800,
  insuranceAnnual: 1800,
  pmiMode: 'rate' as const,
  pmiRate: 0.5,
  pmiMonthly: 0,
  hoaMonthly: 100,
  otherMonthly: 0,
  extraMonthly: 0,
};

describe('Standard mortgage (spec §26 sample user)', () => {
  const r = calculateMortgage(firstHouse);
  it('computes P&I and the monthly housing breakdown', () => {
    expect(r.loanAmount).toBe(320000);
    expect(r.principalAndInterest).toBe(2022.62);
    expect(r.monthlyTax).toBe(400);
    expect(r.monthlyInsurance).toBe(150);
    expect(r.monthlyHoa).toBe(100);
    expect(r.monthlyPmi).toBe(0); // 80% LTV → no PMI
    expect(r.totalMonthly).toBe(2672.62);
    expect(r.ltv).toBe(80);
    expect(r.downPaymentPercent).toBe(20);
    expect(r.payoffDate).toBe('2056-10-01');
  });
  it('keeps housing costs separate from loan interest and principal', () => {
    expect(r.totalPrincipal).toBe(320000);
    expect(r.totalInterest).toBeGreaterThan(408000);
    expect(r.totalInterest).toBeLessThan(408200);
    expect(r.totalNonLoanCosts).toBe((400 + 150 + 100) * 360);
    expect(r.totalOutflow).toBeCloseTo(80000 + r.totalPrincipalAndInterest + r.totalNonLoanCosts, 2);
  });
  it('rate change to 5.75% lowers P&I to $1,867.43', () => {
    expect(calculateMortgage({ ...firstHouse, annualRate: 5.75 }).principalAndInterest).toBe(1867.43);
  });
  it('$200 extra principal per month saves interest and time', () => {
    const e = calculateMortgage({ ...firstHouse, extraMonthly: 200 });
    expect(e.withExtra).not.toBeNull();
    expect(e.withExtra!.interestSaved).toBeGreaterThan(80000);
    expect(e.withExtra!.monthsSaved).toBeGreaterThan(60);
  });
  it('applies PMI only above 80% LTV and stops at the 78% milestone', () => {
    const low = calculateMortgage({ ...firstHouse, downPayment: 20000 });
    expect(low.monthlyPmi).toBe(158.33); // 380,000 × 0.5% / 12
    expect(low.pmi!.autoPeriod).not.toBeNull();
    expect(low.pmi!.requestPeriod!).toBeLessThan(low.pmi!.autoPeriod!);
    expect(low.pmiMonths).toBeLessThanOrEqual(180);
    expect(low.totalPmi).toBeCloseTo(158.33 * low.pmiMonths, 2);
  });
  it('rejects a down payment above the price', () => {
    expect(() => calculateMortgage({ ...firstHouse, downPayment: 500000 })).toThrow(CalculationError);
  });
});

describe('Extra payments', () => {
  it('reports payoff dates, months saved and interest saved', () => {
    const r = calculateExtraPayments({
      balance: 320000, annualRate: 6.5, remainingMonths: 360, regularPayment: 0, nextPaymentDate: '2026-11-01',
      extraMonthly: 200, extraStartDate: '2026-11-01', extraAnnual: 1000, extraAnnualMonth: 12, lumpSum: 5000, lumpSumDate: '2027-06-01',
    });
    expect(r.regularPayment).toBe(2022.62);
    expect(r.original.periods).toBe(360);
    expect(r.monthsSaved).toBeGreaterThan(0);
    expect(r.interestSaved).toBeGreaterThan(0);
    expect(r.accelerated.rows.at(-1)!.closingBalance).toBe(0);
    expect(r.totalExtraPaid).toBeGreaterThan(5000);
  });
  it('rejects a payment that does not cover interest', () => {
    expect(() =>
      calculateExtraPayments({ balance: 320000, annualRate: 6.5, remainingMonths: 360, regularPayment: 1000, nextPaymentDate: '2026-11-01', extraMonthly: 0, extraStartDate: '2026-11-01', extraAnnual: 0, extraAnnualMonth: 1, lumpSum: 0, lumpSumDate: '2026-11-01' }),
    ).toThrow(CalculationError);
  });
});

describe('Biweekly strategies', () => {
  const r = compareBiweekly({ balance: 300000, annualRate: 6, remainingMonths: 360, monthlyPayment: 0, nextPaymentDate: '2026-11-01' });
  it('pays 13 monthly payments per year via 26 half-payments', () => {
    const bi = r.strategies.find((s) => s.id === 'biweekly')!;
    expect(bi.paymentAmount).toBeCloseTo(1798.65 / 2, 2);
    expect(bi.annualAmountPaid).toBe(899.33 * 26); // $899.325 rounds half-up to $899.33
  });
  it('every accelerated strategy beats standard monthly', () => {
    const base = r.strategies[0]!;
    for (const s of r.strategies.slice(1)) {
      expect(s.totalInterest).toBeLessThan(base.totalInterest);
      expect(s.monthsSaved).toBeGreaterThan(48);
    }
  });
});

describe('Refinance', () => {
  const input = {
    currentBalance: 300000, currentRate: 7.5, currentRemainingMonths: 324, currentPayment: 0,
    newRate: 6, newTermYears: 30, closingCosts: 6000, pointsPercent: 0, financedCosts: 0, cashInAtClosing: 0, yearsInHome: 7, startDate: '2026-11-01',
  };
  it('computes break-even and horizon comparison including closing costs', () => {
    const r = calculateRefinance(input);
    expect(r.newPayment).toBe(1798.65);
    expect(r.monthlyDifference).toBeGreaterThan(0);
    expect(r.simpleBreakEvenMonths).toBe(Math.ceil(6000 / r.monthlyDifference));
    expect(r.termExtensionMonths).toBe(36);
    expect(r.netBenefitAtHorizon).toBeCloseTo(r.keepCostAtHorizon - r.refiCostAtHorizon, 2);
  });
  it('financed costs increase the new loan amount', () => {
    const r = calculateRefinance({ ...input, financedCosts: 6000 });
    expect(r.newLoanAmount).toBe(306000);
    expect(r.upfrontCash).toBe(0);
  });
  it('rejects financing more than total costs', () => {
    expect(() => calculateRefinance({ ...input, financedCosts: 9000 })).toThrow(CalculationError);
  });
  it('a lower payment from a longer term is not automatically a net benefit at a long horizon', () => {
    const r = calculateRefinance({ ...input, currentRate: 6.25, newRate: 6.0, currentRemainingMonths: 240, yearsInHome: 20 });
    expect(r.monthlyDifference).toBeGreaterThan(0);
    expect(r.newTotalInterest).toBeGreaterThan(r.oldRemainingInterest);
  });
});

describe('Affordability', () => {
  it('respects both DTI limits', () => {
    const r = calculateAffordability({ annualIncome: 120000, monthlyDebts: 500, downPaymentSavings: 60000, propertyTaxRate: 1.1, insuranceAnnual: 1800, hoaMonthly: 0, annualRate: 6.5, termYears: 30, pmiRate: 0.5, frontEndRatio: 28, backEndRatio: 36 });
    expect(r.monthlyIncome).toBe(10000);
    expect(r.maxHousingPayment).toBe(2800);
    expect(r.housingCost).toBeLessThanOrEqual(2800);
    expect(r.backEndDti).toBeLessThanOrEqual(36.0001);
    expect(r.homePrice).toBeGreaterThan(300000);
    expect(r.loanAmount + r.downPayment).toBeCloseTo(r.homePrice, 0);
  });
});

describe('Offer comparison and points', () => {
  it('compares at least two offers over a horizon', () => {
    const rows = compareMortgageOffers(
      [
        { name: 'A', loanAmount: 320000, annualRate: 6.5, termYears: 30, originationFees: 1000, pointsPercent: 0, closingCosts: 4000, monthlyCosts: 0 },
        { name: 'B', loanAmount: 320000, annualRate: 6.125, termYears: 30, originationFees: 1000, pointsPercent: 1, closingCosts: 4000, monthlyCosts: 0 },
        { name: 'C', loanAmount: 320000, annualRate: 5.75, termYears: 15, originationFees: 0, pointsPercent: 0, closingCosts: 5000, monthlyCosts: 0 },
      ],
      7,
      '2026-11-01',
    );
    expect(rows).toHaveLength(3);
    expect(rows[1]!.pointsCost).toBe(3200);
    expect(rows[1]!.principalAndInterest).toBeLessThan(rows[0]!.principalAndInterest);
    expect(rows[2]!.balanceAfterFiveYears).toBeLessThan(rows[0]!.balanceAfterFiveYears);
  });
  it('points break-even = upfront / monthly savings', () => {
    const r = calculatePoints({ loanAmount: 300000, rateWithoutPoints: 6.5, rateWithPoints: 6.25, points: 1, otherFees: 0, termYears: 30, ownershipYears: 10 });
    expect(r.pointsCost).toBe(3000);
    expect(r.monthlySavings).toBeGreaterThan(0);
    expect(r.breakEvenMonths).toBe(Math.ceil(3000 / r.monthlySavings));
  });
});

describe('ARM caps', () => {
  const arm = {
    loanAmount: 300000, termYears: 30, initialRate: 5, fixedMonths: 60, adjustmentMonths: 12, indexRate: 4, margin: 2.75,
    initialCap: 2, periodicCap: 1, lifetimeCap: 5, rateFloor: 2.75, roundToEighth: true, scenarioStep: 0.5, firstPaymentDate: '2026-11-01',
  };
  const r = calculateArm(arm);
  const get = (id: string) => r.scenarios.find((s) => s.id === id)!;
  it('base scenario moves to the fully indexed rate within the initial cap', () => {
    expect(get('base').adjustments[0]!.rate).toBe(6.75);
  });
  it('worst case climbs by caps and never exceeds the lifetime cap', () => {
    const w = get('worst');
    expect(w.adjustments[0]!.rate).toBe(7); // +2 initial cap
    expect(w.adjustments[1]!.rate).toBe(8); // +1 periodic cap
    expect(w.maxRate).toBe(10); // 5% + 5% lifetime cap
    expect(w.schedule.rows.at(-1)!.closingBalance).toBe(0);
  });
  it('falling scenario respects the rate floor', () => {
    const f = get('falling');
    expect(Math.min(...f.adjustments.map((a) => a.rate))).toBeGreaterThanOrEqual(2.75);
  });
  it('payment stays level during the fixed period', () => {
    const rows = get('base').schedule.rows.slice(0, 60);
    expect(new Set(rows.map((x) => x.payment)).size).toBe(1);
  });
});

describe('Interest-only and HELOC', () => {
  it('interest-only payment is interest; payment resets after IO period', () => {
    const r = calculateInterestOnly({ principal: 400000, annualRate: 6, interestOnlyYears: 10, structure: 'amortize', amortizationYears: 20, firstPaymentDate: '2026-11-01' });
    expect(r.interestOnlyPayment).toBe(2000);
    expect(r.balanceAtInterestOnlyEnd).toBe(400000);
    expect(r.paymentAfterInterestOnly).toBe(2865.72);
    expect(r.totalInterest).toBeGreaterThan(r.comparisonAmortizingInterest);
  });
  it('balloon structure reports the full principal as balloon', () => {
    const r = calculateInterestOnly({ principal: 200000, annualRate: 6, interestOnlyYears: 5, structure: 'balloon', amortizationYears: 0, firstPaymentDate: '2026-11-01' });
    expect(r.balloonAmount).toBe(200000);
  });
  it('HELOC repayment payment exceeds draw-period interest-only payment', () => {
    const r = calculateHeloc({ creditLimit: 100000, currentBalance: 50000, annualRate: 8, drawYears: 10, repayYears: 20, drawPaymentType: 'interestOnly', monthlyDraw: 0, monthlyExtraRepayment: 0, annualRateChange: 0, maxRate: 0, startDate: '2026-11-01' });
    expect(r.currentInterestOnlyPayment).toBe(333.33);
    expect(r.firstRepaymentPayment).toBeGreaterThan(r.lastDrawPeriodPayment);
    expect(r.months.at(-1)!.balance).toBe(0);
  });
});

describe('PMI / MIP rules', () => {
  const base = { purchasePrice: 400000, downPayment: 20000, annualRate: 6.5, termYears: 30, firstPaymentDate: '2026-11-01', asOfDate: '2026-10-08', premiumMode: 'rate' as const, annualPremiumRate: 0.55, monthlyPremium: 0, currentBalance: 0, currentValue: 0, fhaUpfrontPercent: 1.75, vaFundingFeePercent: 2.15, financeUpfrontFee: true };
  it('conventional PMI has 80%/78% milestones', () => {
    const r = calculateMortgageInsurance({ ...base, loanType: 'conventional' });
    expect(r.originalLtv).toBe(95);
    expect(r.milestones!.requestPeriod).toBeLessThan(r.milestones!.autoPeriod!);
  });
  it('FHA MIP lasts for the loan term when original LTV > 90%', () => {
    const r = calculateMortgageInsurance({ ...base, loanType: 'fha', downPayment: 14000 });
    expect(r.fhaDurationRule).toBe('life-of-loan');
    expect(r.upfrontFee).toBe(6755); // 386,000 × 1.75%
  });
  it('FHA MIP lasts 11 years when original LTV ≤ 90%', () => {
    const r = calculateMortgageInsurance({ ...base, loanType: 'fha', downPayment: 40000 });
    expect(r.fhaDurationRule).toBe('11-years');
    expect(r.monthsCharged).toBe(132);
  });
  it('VA has no monthly mortgage insurance and does not use PMI cancellation logic', () => {
    const r = calculateMortgageInsurance({ ...base, loanType: 'va' });
    expect(r.milestones).toBeNull();
    expect(r.totalPremiums).toBe(0);
    expect(r.upfrontFee).toBe(8170);
  });
});

describe('Equity, closing costs, sale proceeds, down payment', () => {
  it('equity and CLTV', () => {
    const r = calculateEquity({ propertyValue: 500000, firstMortgage: 300000, otherLiens: 0, helocBalance: 25000, maxCltv: 85 });
    expect(r.equity).toBe(175000);
    expect(r.cltv).toBe(65);
    expect(r.borrowingCapacity).toBe(100000);
  });
  it('cash to close avoids double counting', () => {
    const r = calculateClosingCosts({ homePrice: 400000, loanAmount: 320000, originationCharges: 1500, pointsPercent: 0, appraisal: 600, titleAndSettlement: 2500, recordingAndTransfer: 400, otherCharges: 0, prepaidInsurance: 1800, prepaidInterest: 500, initialEscrow: 1200, lenderCredits: 1000, sellerCredits: 0, earnestMoney: 5000, financedCosts: 0 });
    expect(r.totalClosingCosts).toBe(8500);
    expect(r.cashToClose).toBe(80000 + 7500 - 5000);
  });
  it('net sale proceeds', () => {
    const r = calculateSaleProceeds({ salePrice: 500000, mortgageBalance: 250000, commissionPercent: 5, sellerClosingCosts: 3000, repairsConcessions: 2000, otherLiens: 0, otherFees: 500 });
    expect(r.netProceeds).toBe(500000 - 25000 - 5500 - 250000);
  });
  it('down payment planner', () => {
    const r = planDownPayment({ targetPrice: 400000, downPaymentPercent: 20, closingCostPercent: 3, existingSavings: 20000, monthlySavings: 2000, savingsApy: 0, monthsToTarget: 36, startDate: '2026-10-08' });
    expect(r.totalNeeded).toBe(92000);
    expect(r.requiredMonthly).toBe(2000);
    expect(r.monthsToGoal).toBe(36);
  });
});

describe('Rent vs buy and rental', () => {
  it('produces consistent net positions and sensitivity', () => {
    const r = calculateRentVsBuy({ monthlyRent: 2400, rentIncrease: 3, rentersInsuranceMonthly: 15, homePrice: 400000, downPayment: 80000, annualRate: 6.5, termYears: 30, propertyTaxRate: 1.1, insuranceAnnual: 1800, hoaMonthly: 0, maintenanceRate: 1, pmiRate: 0.5, appreciation: 3, costInflation: 2.5, investmentReturn: 6, buyingClosingCostPercent: 3, sellingCostPercent: 6, years: 10, startDate: '2026-11-01' });
    expect(r.years).toHaveLength(10);
    expect(r.netPosition).toBeCloseTo(r.buyerNetWorth - r.renterNetWorth, 0);
    const hiApp = r.sensitivity.find((s) => s.label.startsWith('Appreciation 5'))!;
    expect(hiApp.netPosition).toBeGreaterThan(r.netPosition);
  });
  it('irr of a simple cash flow', () => {
    expect(irr([-1000, 1100])!).toBeCloseTo(0.1, 6);
    expect(irr([1, 2])).toBeNull();
  });
  it('rental NOI excludes debt service and cap rate uses price', () => {
    const r = calculateRental({ purchasePrice: 300000, downPayment: 75000, closingCosts: 6000, annualRate: 7, termYears: 30, monthlyRent: 2500, otherMonthlyIncome: 0, vacancyRate: 5, propertyTaxAnnual: 3600, insuranceAnnual: 1500, maintenanceRate: 5, managementRate: 8, capexRate: 5, hoaMonthly: 0, otherMonthlyExpenses: 0, appreciation: 3, rentGrowth: 3, expenseGrowth: 3, holdYears: 10, sellingCostPercent: 6, startDate: '2026-11-01' });
    expect(r.capRate).toBeCloseTo((r.noi / 300000) * 100, 8);
    expect(r.annualCashFlow).toBeCloseTo(r.noi - r.debtService, 1);
  });
});
