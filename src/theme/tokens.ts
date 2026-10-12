import type { TextStyle } from 'react-native';

/**
 * Design tokens. All colors used by the UI must come from here — never inline
 * hex values in components.
 */

export const palette = {
  primary: '#008968',
  primaryDark: '#006B54',
  backgroundLight: '#F7F9FC',
  surfaceLight: '#FFFFFF',
  backgroundDark: '#101820',
  surfaceDark: '#1B2730',
  success: '#16A34A',
  warning: '#F59E0B',
  error: '#DC2626',
  textLight: '#17202A',
  textDark: '#F5F7FA',
} as const;

export interface ColorScheme {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  surfaceRaised: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  error: string;
  errorSoft: string;
  info: string;
  infoSoft: string;
  overlay: string;
  /** Categorical series colors for charts, validated for contrast on both surfaces. */
  chart: readonly string[];
  /** Color used for the "interest" side of principal-vs-interest visuals. */
  chartInterest: string;
  chartPrincipal: string;
  chartGrid: string;
  heroGradientStart: string;
  heroGradientEnd: string;
}

export const lightColors: ColorScheme = {
  primary: palette.primary,
  primaryPressed: palette.primaryDark,
  primarySoft: '#E3F4EE',
  onPrimary: '#FFFFFF',
  background: palette.backgroundLight,
  surface: palette.surfaceLight,
  surfaceAlt: '#F0F3F8',
  surfaceRaised: '#FFFFFF',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  text: palette.textLight,
  textSecondary: '#475467',
  // #667085 on #F7F9FC ≈ 4.7:1 — passes WCAG AA for body text.
  textMuted: '#667085',
  success: palette.success,
  successSoft: '#E7F6EC',
  warning: '#B45309', // darker amber for readable text on light surfaces
  warningSoft: '#FEF3C7',
  error: palette.error,
  errorSoft: '#FDECEC',
  info: '#2563EB',
  infoSoft: '#E8EFFD',
  overlay: 'rgba(16, 24, 32, 0.45)',
  chart: ['#008968', '#2563EB', '#F59E0B', '#9333EA', '#DC2626', '#0891B2', '#65A30D', '#DB2777'],
  chartInterest: '#F59E0B',
  chartPrincipal: '#008968',
  chartGrid: '#E2E8F0',
  heroGradientStart: '#008968',
  heroGradientEnd: '#006B54',
};

export const darkColors: ColorScheme = {
  primary: '#1FB28C',
  primaryPressed: palette.primary,
  primarySoft: '#123A33',
  onPrimary: '#04140F',
  background: palette.backgroundDark,
  surface: palette.surfaceDark,
  surfaceAlt: '#22313C',
  surfaceRaised: '#243440',
  border: '#2C3D4A',
  borderStrong: '#3C5163',
  text: palette.textDark,
  textSecondary: '#C4CDD6',
  textMuted: '#97A6B4',
  success: '#22C55E',
  successSoft: '#123222',
  warning: palette.warning,
  warningSoft: '#3A2C10',
  error: '#F87171',
  errorSoft: '#3B1A1A',
  info: '#60A5FA',
  infoSoft: '#142A45',
  overlay: 'rgba(0, 0, 0, 0.6)',
  chart: ['#1FB28C', '#60A5FA', '#FBBF24', '#C084FC', '#F87171', '#22D3EE', '#A3E635', '#F472B6'],
  chartInterest: '#FBBF24',
  chartPrincipal: '#1FB28C',
  chartGrid: '#2C3D4A',
  heroGradientStart: '#0B6B55',
  heroGradientEnd: '#0A4F40',
};

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const typography = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '700', letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  subheading: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 0.4 },
  number: { fontSize: 17, lineHeight: 22, fontWeight: '600', fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

/** Minimum recommended touch target (Android Material guidance: 48dp). */
export const MIN_TOUCH = 48;

export type ThemeMode = 'light' | 'dark';

export interface Theme {
  mode: ThemeMode;
  colors: ColorScheme;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
}

export const lightTheme: Theme = { mode: 'light', colors: lightColors, spacing, radius, typography };
export const darkTheme: Theme = { mode: 'dark', colors: darkColors, spacing, radius, typography };
