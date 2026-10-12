/**
 * Versioned US federal tax & retirement rule tables.
 *
 * Every figure here was transcribed from a primary source and must be re-verified
 * and extended each tax year. Do NOT add a year without a primary source citation.
 *
 * Sources
 *  - TY2025 brackets: IRS Rev. Proc. 2024-40, §3.01 Tables 1–4.
 *  - TY2025 standard deduction: amended by Pub. L. 119-21 ("One Big Beautiful Bill Act"),
 *    as published by the IRS (IR-2025-103): $15,750 single/MFS, $31,500 MFJ, $23,625 HoH.
 *  - TY2026 brackets & standard deduction: IRS Rev. Proc. 2025-32, §4.01 Tables 1–4 and §4.15 (released Oct 9, 2025).
 *  - Social Security wage base: SSA 2025 & 2026 COLA fact sheets ($176,100 / $184,500).
 *  - FICA & SE tax rates, Additional Medicare Tax thresholds: IRC §§ 1401, 3101, 3102(f) (statutory, not indexed).
 *  - 401(k)/IRA limits: IRS Notice 2024-80 (2025) and Notice 2025-67 (2026).
 */

export const TAX_RULES_VERSION = '2026.1';
export const TAX_RULES_LAST_UPDATED = '2026-10-08';

export type FilingStatus = 'single' | 'mfj' | 'mfs' | 'hoh';

export const FILING_STATUS_LABEL: Record<FilingStatus, string> = {
  single: 'Single',
  mfj: 'Married filing jointly',
  mfs: 'Married filing separately',
  hoh: 'Head of household',
};

/** A bracket applies `rate` to taxable income above `over` (and up to the next bracket's `over`). */
export interface Bracket {
  over: number;
  rate: number;
}

export interface FederalTaxYearRules {
  taxYear: number;
  source: string;
  brackets: Record<FilingStatus, Bracket[]>;
  standardDeduction: Record<FilingStatus, number>;
  /** Additional standard deduction per box (age 65+ or blind) — married statuses / unmarried statuses. */
  additionalStandardDeduction: { married: number; unmarried: number };
  socialSecurityWageBase: number;
}

const b = (...pairs: [number, number][]): Bracket[] => pairs.map(([over, rate]) => ({ over, rate }));

export const FEDERAL_TAX_RULES: Record<number, FederalTaxYearRules> = {
  2025: {
    taxYear: 2025,
    source: 'IRS Rev. Proc. 2024-40; standard deduction per Pub. L. 119-21 (IRS IR-2025-103); SSA 2025 fact sheet.',
    brackets: {
      single: b([0, 10], [11925, 12], [48475, 22], [103350, 24], [197300, 32], [250525, 35], [626350, 37]),
      mfj: b([0, 10], [23850, 12], [96950, 22], [206700, 24], [394600, 32], [501050, 35], [751600, 37]),
      mfs: b([0, 10], [11925, 12], [48475, 22], [103350, 24], [197300, 32], [250525, 35], [375800, 37]),
      hoh: b([0, 10], [17000, 12], [64850, 22], [103350, 24], [197300, 32], [250500, 35], [626350, 37]),
    },
    standardDeduction: { single: 15750, mfj: 31500, mfs: 15750, hoh: 23625 },
    additionalStandardDeduction: { married: 1600, unmarried: 2000 },
    socialSecurityWageBase: 176100,
  },
  2026: {
    taxYear: 2026,
    source: 'IRS Rev. Proc. 2025-32 (Oct 9, 2025); SSA 2026 fact sheet.',
    brackets: {
      single: b([0, 10], [12400, 12], [50400, 22], [105700, 24], [201775, 32], [256225, 35], [640600, 37]),
      mfj: b([0, 10], [24800, 12], [100800, 22], [211400, 24], [403550, 32], [512450, 35], [768700, 37]),
      mfs: b([0, 10], [12400, 12], [50400, 22], [105700, 24], [201775, 32], [256225, 35], [384350, 37]),
      hoh: b([0, 10], [17700, 12], [67450, 22], [105700, 24], [201750, 32], [256200, 35], [640600, 37]),
    },
    standardDeduction: { single: 16100, mfj: 32200, mfs: 16100, hoh: 24150 },
    additionalStandardDeduction: { married: 1650, unmarried: 2050 },
    socialSecurityWageBase: 184500,
  },
};

export const SUPPORTED_TAX_YEARS = Object.keys(FEDERAL_TAX_RULES).map(Number).sort((a, b2) => a - b2);
export const LATEST_TAX_YEAR = SUPPORTED_TAX_YEARS[SUPPORTED_TAX_YEARS.length - 1]!;

export const getFederalRules = (year: number): FederalTaxYearRules | null => FEDERAL_TAX_RULES[year] ?? null;

/** Statutory payroll / self-employment tax parameters (IRC §§ 1401, 1402, 3101). */
export const PAYROLL_RULES = {
  socialSecurityEmployeeRate: 6.2,
  medicareEmployeeRate: 1.45,
  additionalMedicareRate: 0.9,
  /** Employer withholding threshold for Additional Medicare Tax, regardless of filing status (IRC §3102(f)). */
  additionalMedicareWithholdingThreshold: 200000,
  /** Additional Medicare Tax liability thresholds by filing status (IRC §1401(b)(2)). */
  additionalMedicareThreshold: { single: 200000, hoh: 200000, mfj: 250000, mfs: 125000 } satisfies Record<FilingStatus, number>,
  selfEmploymentSocialSecurityRate: 12.4,
  selfEmploymentMedicareRate: 2.9,
  /** Net earnings from self-employment = 92.35% of net profit (IRC §1402(a)(12)). */
  netEarningsFactor: 0.9235,
} as const;

export interface RetirementLimitRules {
  taxYear: number;
  source: string;
  electiveDeferral: number;
  catchUp50: number;
  /** SECURE 2.0 higher catch-up for ages 60–63. */
  catchUp60to63: number;
  iraLimit: number;
  iraCatchUp50: number;
}

export const RETIREMENT_LIMITS: Record<number, RetirementLimitRules> = {
  2025: { taxYear: 2025, source: 'IRS Notice 2024-80', electiveDeferral: 23500, catchUp50: 7500, catchUp60to63: 11250, iraLimit: 7000, iraCatchUp50: 1000 },
  2026: { taxYear: 2026, source: 'IRS Notice 2025-67', electiveDeferral: 24500, catchUp50: 8000, catchUp60to63: 11250, iraLimit: 7500, iraCatchUp50: 1100 },
};

export const getRetirementLimits = (year: number): RetirementLimitRules | null => RETIREMENT_LIMITS[year] ?? null;

/* -------------------------------------------------------------------------- */
/*                               State rules                                  */
/* -------------------------------------------------------------------------- */

export interface StateInfo {
  code: string;
  name: string;
  /**
   * 'none'   — verified: no broad-based state tax on wage income for supported tax years.
   * 'manual' — not yet implemented; the user supplies an effective rate.
   */
  wageTaxModel: 'none' | 'manual';
  note?: string;
}

/**
 * Only states with no tax on wage income are modeled as "verified" — their treatment is
 * stable and well documented. Every other jurisdiction uses a clearly labeled manual-rate mode
 * until a year-specific, source-verified rules module is implemented.
 */
export const STATES: StateInfo[] = [
  ['AL', 'Alabama'], ['AK', 'Alaska', 'none'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida', 'none'],
  ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'],
  ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'],
  ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'],
  ['NV', 'Nevada', 'none'],
  ['NH', 'New Hampshire', 'none', 'New Hampshire does not tax wages; its interest & dividends tax was repealed for tax years beginning after Dec 31, 2024.'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'],
  ['SD', 'South Dakota', 'none'], ['TN', 'Tennessee', 'none'], ['TX', 'Texas', 'none'], ['UT', 'Utah'], ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington', 'none', 'Washington does not tax wages; it does levy a separate tax on certain long-term capital gains, which is not modeled.'],
  ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming', 'none'],
].map(([code, name, model, note]) => ({ code: code!, name: name!, wageTaxModel: (model as StateInfo['wageTaxModel']) ?? 'manual', note }));

export const getState = (code: string): StateInfo | undefined => STATES.find((s) => s.code === code);
