import { CalculationError } from '../../math/errors';
import { amortizingPayment, extraFromPlan, fixedRateSchedule, loanAmountForPayment, simulateLoan, summarizeByYear } from '../amortization';

const pay = (p: number, r: number, years: number, ppy = 12) => amortizingPayment(p, r, ppy, years * ppy).toDecimalPlaces(2).toNumber();

describe('amortizingPayment — reference payments', () => {
  it('$300,000 at 6% for 30 years → $1,798.65', () => expect(pay(300000, 6, 30)).toBe(1798.65));
  it('$300,000 at 6% for 15 years → $2,531.57', () => expect(pay(300000, 6, 15)).toBe(2531.57));
  it('$320,000 at 6.5% for 30 years → $2,022.62', () => expect(pay(320000, 6.5, 30)).toBe(2022.62));
  it('$320,000 at 5.75% for 30 years → $1,867.43', () => expect(pay(320000, 5.75, 30)).toBe(1867.43));
  it('$120,000 at 0% for 10 years → $1,000.00', () => expect(pay(120000, 0, 10)).toBe(1000));
  it('one-payment loan: $1,000 at 12% for 1 month → $1,010.00', () => expect(amortizingPayment(1000, 12, 12, 1).toNumber()).toBe(1010));
  it('is numerically stable for tiny rates', () => {
    const p = amortizingPayment(100000, 0.0001, 12, 360).toNumber();
    expect(p).toBeGreaterThan(100000 / 360);
    expect(p).toBeLessThan(100000 / 360 + 0.01);
  });
  it('rejects a zero term', () => expect(() => amortizingPayment(1000, 5, 12, 0)).toThrow(CalculationError));
  it('inverts with loanAmountForPayment', () => {
    const m = amortizingPayment(250000, 7.25, 12, 360);
    expect(loanAmountForPayment(m, 7.25, 12, 360).toDecimalPlaces(6).toNumber()).toBeCloseTo(250000, 4);
  });
});

describe('fixedRateSchedule', () => {
  const base = { frequency: 'monthly' as const, firstPaymentDate: '2026-11-01' };

  it('30-year loan closes at exactly $0.00 with principal fully repaid', () => {
    const s = fixedRateSchedule({ ...base, principal: 300000, annualRate: 6, termPeriods: 360 });
    expect(s.periods).toBe(360);
    expect(s.rows.at(-1)!.closingBalance).toBe(0);
    expect(s.totalPrincipal).toBe(300000);
    expect(s.payoffDate).toBe('2056-10-01');
    // Interest rounded to cents each month; residual reconciled in the final payment.
    expect(Math.abs(s.finalSettlement)).toBeLessThan(5);
    expect(s.totalInterest).toBeCloseTo(1798.65 * 360 - 300000, -1);
  });

  it('never produces a negative balance, NaN, or principal mismatch across many inputs', () => {
    for (const principal of [1, 999.99, 15000, 250000, 3_500_000, 50_000_000]) {
      for (const rate of [0, 0.125, 3.5, 6.875, 12, 29.99]) {
        for (const years of [1, 5, 15, 30]) {
          const s = fixedRateSchedule({ ...base, principal, annualRate: rate, termPeriods: years * 12 });
          for (const r of s.rows) {
            expect(r.closingBalance).toBeGreaterThanOrEqual(0);
            expect(Number.isFinite(r.interest)).toBe(true);
            expect(r.interest).toBeGreaterThanOrEqual(0);
          }
          expect(s.rows.at(-1)!.closingBalance).toBe(0);
          expect(s.totalPrincipal).toBeCloseTo(principal, 2);
        }
      }
    }
  });

  it('extra principal shortens the loan and saves interest', () => {
    const plain = fixedRateSchedule({ ...base, principal: 320000, annualRate: 6.5, termPeriods: 360 });
    const extra = fixedRateSchedule({ ...base, principal: 320000, annualRate: 6.5, termPeriods: 360, extra: { perPeriod: 200 } });
    expect(extra.periods).toBeLessThan(plain.periods);
    expect(extra.totalInterest).toBeLessThan(plain.totalInterest);
    expect(extra.rows.at(-1)!.closingBalance).toBe(0);
    expect(extra.totalPrincipal).toBe(320000);
  });

  it('a lump sum larger than the balance only pays the balance (partial final payment)', () => {
    const s = fixedRateSchedule({ ...base, principal: 10000, annualRate: 5, termPeriods: 60, extra: { lumpSums: [{ period: 3, amount: 1_000_000 }] } });
    expect(s.periods).toBe(3);
    expect(s.rows[2]!.closingBalance).toBe(0);
    expect(s.totalPrincipal).toBe(10000);
  });

  it('supports biweekly frequency with 26 periods per year', () => {
    const s = fixedRateSchedule({ principal: 100000, annualRate: 6, termPeriods: 26 * 30, frequency: 'biweekly', firstPaymentDate: '2026-01-02' });
    expect(s.rows[1]!.date).toBe('2026-01-16');
    expect(s.rows.at(-1)!.closingBalance).toBe(0);
  });

  it('summarizes by loan year', () => {
    const s = fixedRateSchedule({ ...base, principal: 120000, annualRate: 0, termPeriods: 120 });
    const years = summarizeByYear(s.rows, 12);
    expect(years).toHaveLength(10);
    expect(years[0]!.principal).toBe(12000);
    expect(years.at(-1)!.endingBalance).toBe(0);
  });

  it('throws when a payment override cannot cover interest', () => {
    expect(() => fixedRateSchedule({ ...base, principal: 100000, annualRate: 12, termPeriods: 360, paymentOverride: 900 })).toThrow(CalculationError);
  });
});

describe('extraFromPlan', () => {
  it('applies an annual extra once per calendar year in the chosen month', () => {
    const fn = extraFromPlan({ annual: 1000, annualMonth: 12 })!;
    expect(fn(1, '2026-12-01')).toBe(1000);
    expect(fn(2, '2027-01-01')).toBe(0);
    expect(fn(13, '2027-12-01')).toBe(1000);
  });
  it('respects the start period for recurring extras', () => {
    const fn = extraFromPlan({ perPeriod: 50, startPeriod: 5 })!;
    expect(fn(4, '2026-04-01')).toBe(0);
    expect(fn(5, '2026-05-01')).toBe(50);
  });
});

describe('simulateLoan', () => {
  it('stops at the horizon without settling when asked', () => {
    const s = simulateLoan({
      principal: 1200,
      frequency: 'monthly',
      firstPaymentDate: '2026-01-01',
      termPeriods: 6,
      rateForPeriod: () => 0,
      scheduledPayment: () => 100,
      settleAtEnd: false,
    });
    expect(s.remainingBalance).toBe(600);
    expect(s.payoffDate).toBeNull();
  });
});
