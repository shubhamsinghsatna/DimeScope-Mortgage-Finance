import { CalculationError } from '../../math/errors';
import { calculateBalanceTransfer, calculateCardPayoff, calculateConsolidation, calculateMinimumPayments, compareDebtStrategies, simulateDebtPlan } from '../debt';
import { calculateAutoLoan, calculateDti, calculateLoan, calculateStudentLoan, compareLoans, estimateApr } from '../loans';

describe('General & personal loans', () => {
  it('computes payment and total interest for a fixed loan', () => {
    const r = calculateLoan({ amount: 20000, annualRate: 9, termMonths: 60, frequency: 'monthly', fee: 0, feeTreatment: 'upfront', firstPaymentDate: '2026-11-01' });
    expect(r.payment).toBe(415.17);
    expect(r.schedule.rows.at(-1)!.closingBalance).toBe(0);
    expect(r.estimatedApr).toBe(9);
  });
  it('a deducted origination fee lowers net funds and raises the estimated APR', () => {
    const r = calculateLoan({ amount: 20000, annualRate: 9, termMonths: 60, frequency: 'monthly', fee: 1000, feeTreatment: 'deducted', firstPaymentDate: '2026-11-01' });
    expect(r.amountReceived).toBe(19000);
    expect(r.estimatedApr!).toBeGreaterThan(11);
    expect(r.estimatedApr!).toBeLessThan(11.5);
    expect(r.totalBorrowingCost).toBeCloseTo(r.totalInterest + 1000, 2);
  });
  it('financed fees increase principal', () => {
    const r = calculateLoan({ amount: 20000, annualRate: 9, termMonths: 60, frequency: 'monthly', fee: 500, feeTreatment: 'financed', firstPaymentDate: '2026-11-01' });
    expect(r.principal).toBe(20500);
  });
  it('estimateApr equals the note rate when there are no fees', () => {
    const payments = Array.from({ length: 12 }, () => 1000 * (0.01 / (1 - 1.01 ** -12)));
    expect(estimateApr(1000, payments, 12)!).toBeCloseTo(12, 6);
  });
});

describe('Auto loan', () => {
  const base = { vehiclePrice: 35000, downPayment: 3000, tradeInValue: 8000, tradeInPayoff: 5000, salesTaxRate: 7, taxAfterTradeIn: true, taxBeforeRebates: true, dealerFees: 600, rebates: 1000, financeTaxesAndFees: true, annualRate: 6.9, termMonths: 60, firstPaymentDate: '2026-11-01' };
  it('computes taxes and amount financed', () => {
    const r = calculateAutoLoan(base);
    expect(r.taxableAmount).toBe(27000);
    expect(r.salesTax).toBe(1890);
    expect(r.amountFinanced).toBe(35000 - 1000 - 3000 - 8000 + 5000 + 1890 + 600);
    expect(r.tradeInEquity).toBe(3000);
  });
  it('rolls negative equity into the loan', () => {
    const r = calculateAutoLoan({ ...base, tradeInValue: 5000, tradeInPayoff: 9000 });
    expect(r.negativeEquity).toBe(4000);
    expect(r.amountFinanced).toBeGreaterThan(calculateAutoLoan(base).amountFinanced);
  });
});

describe('Student loan, DTI, loan comparison', () => {
  it('extra payments shorten a student loan', () => {
    const r = calculateStudentLoan({ balance: 30000, annualRate: 5.5, remainingMonths: 120, monthlyPayment: 0, extraMonthly: 100, nextPaymentDate: '2026-11-01' });
    expect(r.base.periods).toBe(120);
    expect(r.monthsSaved).toBeGreaterThan(20);
    expect(r.interestSaved).toBeGreaterThan(0);
  });
  it('DTI', () => {
    const r = calculateDti({ grossMonthlyIncome: 8000, housing: 2000, studentLoans: 300, autoLoans: 400, creditCardMinimums: 100, otherDebts: 0 });
    expect(r.dti).toBe(35);
    expect(r.frontEndDti).toBe(25);
    expect(r.remainingIncome).toBe(5200);
  });
  it('compares loans', () => {
    const rows = compareLoans(
      [
        { name: 'A', principal: 10000, annualRate: 8, termMonths: 36, fee: 0, feeDeducted: false },
        { name: 'B', principal: 10000, annualRate: 7, termMonths: 36, fee: 400, feeDeducted: true },
      ],
      12,
    );
    expect(rows[1]!.cashReceived).toBe(9600);
    expect(rows[1]!.estimatedApr!).toBeGreaterThan(rows[0]!.estimatedApr!);
  });
});

describe('Credit cards', () => {
  it('pays off $5,000 at 18% with $200/month in 32 months', () => {
    const r = calculateCardPayoff({ balance: 5000, apr: 18, monthlyPayment: 200, monthlyCharges: 0, monthlyFee: 0, targetMonths: 0, startDate: '2026-11-01' });
    expect(r.paidOff).toBe(true);
    expect(r.monthsToPayoff).toBe(32);
    expect(r.totalPaid).toBeCloseTo(5000 + r.totalInterest, 2);
  });
  it('detects a balance that can never be paid off', () => {
    const r = calculateCardPayoff({ balance: 5000, apr: 24, monthlyPayment: 100, monthlyCharges: 0, monthlyFee: 0, targetMonths: 0, startDate: '2026-11-01' });
    expect(r.paidOff).toBe(false);
    expect(r.neverPaysOffReason).toMatch(/never/);
  });
  it('new purchases can prevent payoff', () => {
    const r = calculateCardPayoff({ balance: 2000, apr: 20, monthlyPayment: 300, monthlyCharges: 300, monthlyFee: 0, targetMonths: 0, startDate: '2026-11-01' });
    expect(r.paidOff).toBe(false);
  });
  it('minimum payments take far longer than a fixed payment', () => {
    const r = calculateMinimumPayments({ balance: 5000, apr: 22, minimumPercent: 1, addInterestToMinimum: true, minimumFloor: 35, monthlyCharges: 0, comparisonPayment: 250, startDate: '2026-11-01' });
    expect(r.minimum.paidOff).toBe(true);
    expect(r.fixed!.monthsToPayoff!).toBeLessThan(r.minimum.monthsToPayoff!);
    expect(r.interestSavedWithFixed!).toBeGreaterThan(0);
    // 1% of the new statement balance ($5,091.67, which includes interest) plus interest ($91.67).
    expect(r.firstMinimumPayment).toBe(142.59);
  });
  it('balance transfer: fee is charged and payment to clear is computed', () => {
    const r = calculateBalanceTransfer({ balance: 6000, currentApr: 24, transferFeePercent: 3, promoApr: 0, promoMonths: 18, postPromoApr: 26, monthlyPayment: 300, startDate: '2026-11-01' });
    expect(r.transferFee).toBe(180);
    expect(r.paymentToClearInPromo).toBe(343.33);
    expect(r.estimatedSavings!).toBeGreaterThan(0);
  });
});

describe('Debt snowball vs avalanche', () => {
  const debts = [
    { name: 'Card A', balance: 2500, apr: 24.99, minPayment: 75 },
    { name: 'Card B', balance: 800, apr: 18.99, minPayment: 25 },
    { name: 'Auto', balance: 12000, apr: 6.5, minPayment: 300 },
    { name: 'Personal', balance: 5000, apr: 11.5, minPayment: 150 },
  ];
  it('snowball targets the smallest balance first; avalanche the highest APR', () => {
    expect(simulateDebtPlan(debts, 300, 'snowball', '2026-11-01').order[0]).toBe(1);
    expect(simulateDebtPlan(debts, 300, 'avalanche', '2026-11-01').order[0]).toBe(0);
  });
  it('avalanche never pays more interest than snowball; both beat minimums', () => {
    const c = compareDebtStrategies(debts, 300, 'avalanche', '2026-11-01');
    expect(c.primary.totalInterest).toBeLessThanOrEqual(c.alternative.totalInterest);
    expect(c.interestSavedVsMinimums!).toBeGreaterThan(0);
    expect(c.primary.months.at(-1)!.totalBalance).toBe(0);
    // Budget stays constant: freed payments roll into the next debt.
    for (const m of c.primary.months.slice(0, -1)) {
      expect(m.payments.reduce((s, p) => s + p, 0)).toBeCloseTo(c.primary.monthlyBudget, 2);
    }
  });
  it('flags plans that never pay off', () => {
    const r = simulateDebtPlan([{ name: 'X', balance: 10000, apr: 30, minPayment: 50 }], 0, 'snowball', '2026-11-01');
    expect(r.monthsToDebtFree).toBeNull();
    expect(r.neverPaysOffReason).not.toBeNull();
  });
  it('rejects negative inputs', () => {
    expect(() => simulateDebtPlan([{ name: 'X', balance: -1, apr: 5, minPayment: 10 }], 0, 'snowball', '2026-11-01')).toThrow(CalculationError);
  });
});

describe('Consolidation', () => {
  it('accounts for the fee and the term', () => {
    const r = calculateConsolidation({
      debts: [
        { name: 'Card A', balance: 8000, apr: 24, minPayment: 250 },
        { name: 'Card B', balance: 4000, apr: 21, minPayment: 150 },
      ],
      newRate: 11,
      newTermMonths: 48,
      feePercent: 5,
      feeFinanced: true,
      startDate: '2026-11-01',
    });
    expect(r.fee).toBe(600);
    expect(r.newLoanAmount).toBe(12600);
    expect(r.newTotalCost).toBeCloseTo(r.newInterest + 600, 2);
  });
});
