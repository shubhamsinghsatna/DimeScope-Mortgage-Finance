import DecimalBase from 'decimal.js';

/**
 * Decimal configured for money math.
 *
 * Rounding policy (see FINANCIAL_FORMULAS.md → "Rounding policy"):
 *  - Intermediate values keep 34 significant digits (IEEE-754 decimal128 equivalent).
 *  - Monetary amounts that a lender would post (periodic interest, scheduled
 *    payments, balances) are rounded to cents with ROUND_HALF_UP.
 *  - Display rounding happens only in the formatting layer.
 */
export const Decimal = DecimalBase.clone({
  precision: 34,
  rounding: DecimalBase.ROUND_HALF_UP,
  toExpNeg: -30,
  toExpPos: 30,
});

// Same-name value + type export is intentional (class-like API).
// eslint-disable-next-line @typescript-eslint/no-redeclare
export type Decimal = InstanceType<typeof Decimal>;
export type DecimalInput = Decimal | number | string;

export const ZERO = new Decimal(0);
export const ONE = new Decimal(1);
export const HUNDRED = new Decimal(100);

export const dec = (value: DecimalInput): Decimal => new Decimal(value);

/** Round to whole cents (half-up). */
export const toCents = (value: DecimalInput): Decimal =>
  new Decimal(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Round a Decimal/number to cents and return a JS number. */
export const roundMoney = (value: DecimalInput): number => toCents(value).toNumber();

/** Round a plain JS number to `places` decimals using half-up on the decimal representation. */
export const roundTo = (value: number, places = 2): number => {
  if (!Number.isFinite(value)) return value;
  return new Decimal(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP).toNumber();
};

export const maxDec = (a: Decimal, b: Decimal): Decimal => (a.greaterThan(b) ? a : b);
export const minDec = (a: Decimal, b: Decimal): Decimal => (a.lessThan(b) ? a : b);

/** Convert a percentage (e.g. 6.5) to a periodic rate (e.g. 0.065 / 12). */
export const periodicRate = (annualPercent: DecimalInput, periodsPerYear: number): Decimal =>
  new Decimal(annualPercent).dividedBy(100).dividedBy(periodsPerYear);

/**
 * True when every value is a finite number. Used as a final guard so a NaN or
 * Infinity can never escape a calculation into the UI.
 */
export const allFinite = (...values: number[]): boolean => values.every((v) => Number.isFinite(v));
