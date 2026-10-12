/**
 * Calendar math on plain ISO dates (YYYY-MM-DD).
 *
 * We deliberately avoid JS Date arithmetic in local time: daylight-saving
 * transitions and time zones can shift a midnight timestamp into the previous
 * day. All arithmetic here is done on integer year/month/day triples.
 */

export interface YMD {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export const daysInMonth = (year: number, month: number): number => {
  const table = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return table[month - 1] ?? 30;
};

export const isValidISODate = (value: string): boolean => {
  const m = ISO_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return year >= 1900 && year <= 2300 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
};

export const parseISODate = (value: string): YMD => {
  const m = ISO_RE.exec(value);
  if (!m || !isValidISODate(value)) {
    throw new RangeError(`Invalid ISO date: ${value}`);
  }
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
};

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export const toISODate = ({ year, month, day }: YMD): string => `${pad(year, 4)}-${pad(month)}-${pad(day)}`;

/** Today's date in the device's local calendar. */
export const todayISO = (now: Date = new Date()): string =>
  toISODate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });

/** First day of the month after `iso` (typical first mortgage payment convention). */
export const firstOfNextMonth = (iso: string): string => {
  const { year, month } = parseISODate(iso);
  return month === 12 ? toISODate({ year: year + 1, month: 1, day: 1 }) : toISODate({ year, month: month + 1, day: 1 });
};

/**
 * Add calendar months, clamping to the last valid day (Jan 31 + 1 month → Feb 28/29).
 * `anchorDay` lets a schedule keep its original day-of-month after a short month.
 */
export const addMonths = (iso: string, months: number, anchorDay?: number): string => {
  const { year, month, day } = parseISODate(iso);
  const total = year * 12 + (month - 1) + months;
  const newYear = Math.floor(total / 12);
  const newMonth = (total % 12) + 1;
  const targetDay = anchorDay ?? day;
  return toISODate({ year: newYear, month: newMonth, day: Math.min(targetDay, daysInMonth(newYear, newMonth)) });
};

/** Days since 1970-01-01 for a calendar date (proleptic Gregorian). */
export const toEpochDay = (iso: string): number => {
  const { year, month, day } = parseISODate(iso);
  // Algorithm from Howard Hinnant's days_from_civil.
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = (month + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
};

export const fromEpochDay = (epochDay: number): string => {
  const z = epochDay + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
  return toISODate({ year, month, day });
};

export const addDays = (iso: string, days: number): string => fromEpochDay(toEpochDay(iso) + days);

export const daysBetween = (fromISO: string, toISO: string): number => toEpochDay(toISO) - toEpochDay(fromISO);

/** Whole calendar months from `fromISO` to `toISO` (negative if `toISO` is earlier). */
export const monthsBetween = (fromISO: string, toISO: string): number => {
  const a = parseISODate(fromISO);
  const b = parseISODate(toISO);
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  if (months > 0 && b.day < a.day) months -= 1;
  if (months < 0 && b.day > a.day) months += 1;
  return months;
};

export type PaymentFrequency = 'monthly' | 'semimonthly' | 'biweekly' | 'weekly' | 'quarterly' | 'annually';

export const PERIODS_PER_YEAR: Record<PaymentFrequency, number> = {
  monthly: 12,
  semimonthly: 24,
  biweekly: 26,
  weekly: 52,
  quarterly: 4,
  annually: 1,
};

export const FREQUENCY_LABEL: Record<PaymentFrequency, string> = {
  monthly: 'Monthly',
  semimonthly: 'Semi-monthly',
  biweekly: 'Biweekly',
  weekly: 'Weekly',
  quarterly: 'Quarterly',
  annually: 'Annually',
};

/**
 * Date of the payment `index` periods after `firstPaymentISO` (index 0 = first payment).
 * Semi-monthly schedules alternate the anchor day and the date ~15 days later.
 */
export const paymentDate = (firstPaymentISO: string, index: number, frequency: PaymentFrequency): string => {
  switch (frequency) {
    case 'monthly':
      return addMonths(firstPaymentISO, index, parseISODate(firstPaymentISO).day);
    case 'quarterly':
      return addMonths(firstPaymentISO, index * 3, parseISODate(firstPaymentISO).day);
    case 'annually':
      return addMonths(firstPaymentISO, index * 12, parseISODate(firstPaymentISO).day);
    case 'biweekly':
      return addDays(firstPaymentISO, index * 14);
    case 'weekly':
      return addDays(firstPaymentISO, index * 7);
    case 'semimonthly': {
      const anchor = parseISODate(firstPaymentISO).day;
      const monthOffset = Math.floor(index / 2);
      const base = addMonths(firstPaymentISO, monthOffset, anchor);
      if (index % 2 === 0) return base;
      const { year, month } = parseISODate(base);
      const secondDay = Math.min(anchor + 15, daysInMonth(year, month));
      return toISODate({ year, month, day: secondDay });
    }
  }
};

/** Split a month count into years and months, e.g. 148 → { years: 12, months: 4 }. */
export const splitMonths = (totalMonths: number): { years: number; months: number } => {
  const whole = Math.max(0, Math.round(totalMonths));
  return { years: Math.floor(whole / 12), months: whole % 12 };
};
