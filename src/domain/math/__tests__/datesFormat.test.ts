import { formatCompactCurrency, formatCurrency, formatDate, formatDuration, formatPercent, formatValue } from '../../formatting/format';
import { Decimal, roundMoney, toCents } from '../decimal';
import { addDays, addMonths, daysBetween, fromEpochDay, isValidISODate, monthsBetween, paymentDate, toEpochDay } from '../dates';

describe('dates', () => {
  it('clamps month-end dates', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });
  it('keeps the anchor day after a short month in monthly schedules', () => {
    expect(paymentDate('2026-01-31', 2, 'monthly')).toBe('2026-03-31');
  });
  it('epoch-day round trip and day differences', () => {
    for (const d of ['1970-01-01', '2000-02-29', '2026-10-08', '2099-12-31']) expect(fromEpochDay(toEpochDay(d))).toBe(d);
    expect(daysBetween('2026-01-01', '2027-01-01')).toBe(365);
    expect(addDays('2026-12-25', 14)).toBe('2027-01-08');
  });
  it('months between', () => {
    expect(monthsBetween('2026-10-08', '2027-10-08')).toBe(12);
    expect(monthsBetween('2026-10-08', '2027-10-07')).toBe(11);
  });
  it('validates dates', () => {
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-13-01')).toBe(false);
  });
  it('semi-monthly payment dates alternate', () => {
    expect(paymentDate('2026-01-01', 1, 'semimonthly')).toBe('2026-01-16');
    expect(paymentDate('2026-01-01', 2, 'semimonthly')).toBe('2026-02-01');
  });
});

describe('formatting (en-US)', () => {
  it('currency', () => {
    expect(formatCurrency(250000)).toBe('$250,000.00');
    expect(formatCurrency(-1234.5)).toBe('-$1,234.50');
    expect(formatCurrency(-0.001)).toBe('$0.00');
    expect(formatCurrency(1999.6, { showCents: false })).toBe('$2,000');
    expect(formatCurrency(Number.NaN)).toBe('—');
  });
  it('percent and numbers', () => {
    expect(formatPercent(6.75)).toBe('6.75%');
    expect(formatValue(1250000, 'integer')).toBe('1,250,000');
  });
  it('dates and durations', () => {
    expect(formatDate('2026-10-08')).toBe('Oct 8, 2026');
    expect(formatDuration(148)).toBe('12 years, 4 months');
    expect(formatDuration(12)).toBe('1 year');
    expect(formatDuration(1)).toBe('1 month');
    expect(formatValue(30, 'years')).toBe('30 years');
  });
  it('compact axis labels', () => {
    expect(formatCompactCurrency(1250000)).toBe('$1.3M');
    expect(formatCompactCurrency(350000)).toBe('$350K');
    expect(formatCompactCurrency(-900)).toBe('-$900');
  });
});

describe('decimal precision', () => {
  it('avoids binary floating-point drift', () => {
    expect(new Decimal(0.1).plus(0.2).toNumber()).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01); // binary 1.005 is 1.00499…; decimal rounding is half-up on the decimal string
    expect(toCents('2.675').toNumber()).toBe(2.68);
  });
});
