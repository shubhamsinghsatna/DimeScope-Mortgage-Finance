import { Text, type TextProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import type { ColorScheme, typography } from '@/theme/tokens';

export type TextVariant = keyof typeof typography;
export type TextColor = 'default' | 'secondary' | 'muted' | 'primary' | 'success' | 'warning' | 'error' | 'onPrimary' | 'info';

const colorKey: Record<TextColor, keyof ColorScheme> = {
  default: 'text',
  secondary: 'textSecondary',
  muted: 'textMuted',
  primary: 'primary',
  success: 'success',
  warning: 'warning',
  error: 'error',
  onPrimary: 'onPrimary',
  info: 'info',
};

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: TextColor;
  align?: 'left' | 'center' | 'right';
}

/** Themed text. Font scaling stays enabled; very large scales are capped to keep layouts usable. */
export function AppText({ variant = 'body', color = 'default', align, style, maxFontSizeMultiplier = 1.8, ...rest }: AppTextProps) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[theme.typography[variant], { color: theme.colors[colorKey[color]] as string }, align ? { textAlign: align } : null, style]}
      {...rest}
    />
  );
}
