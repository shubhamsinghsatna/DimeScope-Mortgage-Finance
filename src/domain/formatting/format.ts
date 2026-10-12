import { parseISODate, splitMonths } from '../math/dates';

/**
 * en-US formatting helpers. Calculations always keep raw numbers; these
 * functions are the only place values become display strings.
 */

export type ValueFormat =
  | 'currency' // $250,000.00 (cents follow the user's decimal preference)
  | 'currencyCents' // always show cents
  | 'currencyWhole' // $250,000
  | 'percent' // 6.75%
  | 'number' // 1,250,000.5
  | 'integer' // 1,250,000
  | 'months' // 12 years, 4 months
  | 'years' // 30 years
  | 'date' // Oct 8, 2026  (value is an ISO date string)
  | 'monthYear' // Oct 2026
  | 'ratio' // 1.25x
  | 'text';

export interface FormatOptions {
  /** Show cents for 'currency' format. Defaults to true. */
  showCents?: boolean;
  /** Fraction digits for percent/number formats. */
  digits?: number;
  /** Always render a leading sign (+/-). */
  signed?: boolean;
}

const LOCALE = 'en-US';
const cache = new Map<string, Intl.NumberFormat>();

const numberFormatter = (key: string, options: Intl.NumberFormatOptions): Intl.NumberFormat => {
  let fmt = cache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(LOCALE, options);
    cache.set(key, fmt);
  }
  return fmt;
};

/** Normalize -0 and tiny negative float noise to 0 so we never show "-$0.00". */
const clean = (value: number, places: number): number => {
  const threshold = 0.5 * 10 ** -places;
  return Math.abs(value) < threshold ? 0 : value;
};

export const formatCurrency = (value: number, options: FormatOptions = {}): string => {
  if (!Number.isFinite(value)) return '—';
  const cents = options.showCents ?? true;
  const places = cents ? 2 : 0;
  const v = clean(value, places);
  const fmt = numberFormatter(`cur-${places}`, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
  const text = fmt.format(v);
  return options.signed && v > 0 ? `+${text}` : text;
};

export const formatPercent = (value: number, options: FormatOptions = {}): string => {
  if (!Number.isFinite(value)) return '—';
  const digits = options.digits ?? 2;
  const v = clean(value, digits);
  const fmt = numberFormatter(`pct-${digits}`, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const text = `${fmt.format(v)}%`;
  return options.signed && v > 0 ? `+${text}` : text;
};

export const formatNumber = (value: number, options: FormatOptions = {}): string => {
  if (!Number.isFinite(value)) return '—';
  const digits = options.digits ?? 2;
  const v = clean(value, digits);
  const fmt = numberFormatter(`num-${digits}`, { minimumFractionDigits: 0, maximumFractionDigits: digits });
  const text = fmt.format(v);
  return options.signed && v > 0 ? `+${text}` : text;
};

export const formatInteger = (value: number): string => {
  if (!Number.isFinite(value)) return '—';
  return numberFormatter('int', { maximumFractionDigits: 0 }).format(clean(Math.round(value), 0));
};

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Oct 8, 2026" — formatted without Date objects to avoid time-zone drift. */
export const formatDate = (iso: string): string => {
  try {
    const { year, month, day } = parseISODate(iso);
    return `${MONTHS_SHORT[month - 1]} ${day}, ${year}`;
  } catch {
    return '—';
  }
};

export const formatMonthYear = (iso: string): string => {
  try {
    const { year, month } = parseISODate(iso);
    return `${MONTHS_SHORT[month - 1]} ${year}`;
  } catch {
    return '—';
  }
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** 148 → "12 years, 4 months"; 12 → "1 year"; 5 → "5 months"; 0 → "0 months". */
export const formatDuration = (totalMonths: number): string => {
  if (!Number.isFinite(totalMonths)) return '—';
  const negative = totalMonths < 0;
  const { years, months } = splitMonths(Math.abs(totalMonths));
  let text: string;
  if (years === 0) text = plural(months, 'month');
  else if (months === 0) text = plural(years, 'year');
  else text = `${plural(years, 'year')}, ${plural(months, 'month')}`;
  return negative ? `-${text}` : text;
};

export const formatYears = (years: number): string => {
  if (!Number.isFinite(years)) return '—';
  const rounded = Math.round(years * 100) / 100;
  return `${formatNumber(rounded, { digits: 2 })} ${Math.abs(rounded) === 1 ? 'year' : 'years'}`;
};

export const formatValue = (value: number | string, format: ValueFormat, options: FormatOptions = {}): string => {
  if (typeof value === 'string') {
    if (format === 'date') return formatDate(value);
    if (format === 'monthYear') return formatMonthYear(value);
    return value;
  }
  switch (format) {
    case 'currency':
      return formatCurrency(value, options);
    case 'currencyCents':
      return formatCurrency(value, { ...options, showCents: true });
    case 'currencyWhole':
      return formatCurrency(value, { ...options, showCents: false });
    case 'percent':
      return formatPercent(value, options);
    case 'number':
      return formatNumber(value, options);
    case 'integer':
      return formatInteger(value);
    case 'months':
      return formatDuration(value);
    case 'years':
      return formatYears(value);
    case 'ratio':
      return Number.isFinite(value) ? `${formatNumber(value, { digits: options.digits ?? 2 })}x` : '—';
    case 'date':
    case 'monthYear':
    case 'text':
      return String(value);
  }
};

/** Compact axis labels: $1.2M, $350K, $900. */
export const formatCompactCurrency = (value: number): string => {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${trimZeros((abs / 1e9).toFixed(1))}B`;
  if (abs >= 1e6) return `${sign}$${trimZeros((abs / 1e6).toFixed(1))}M`;
  if (abs >= 1e3) return `${sign}$${trimZeros((abs / 1e3).toFixed(abs >= 1e5 ? 0 : 1))}K`;
  return `${sign}$${Math.round(abs)}`;
};

const trimZeros = (s: string) => s.replace(/\.0$/, '');
