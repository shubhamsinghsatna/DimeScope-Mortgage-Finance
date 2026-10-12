import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

export interface CardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  tone?: 'default' | 'primary' | 'soft' | 'warning' | 'error' | 'success' | 'info';
}

export function Card({ children, style, padded = true, onPress, accessibilityLabel, accessibilityHint, tone = 'default' }: CardProps) {
  const { colors, radius, spacing } = useTheme();
  const bg = {
    default: colors.surface,
    primary: colors.primary,
    soft: colors.primarySoft,
    warning: colors.warningSoft,
    error: colors.errorSoft,
    success: colors.successSoft,
    info: colors.infoSoft,
  }[tone];
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: radius.lg,
    padding: padded ? spacing.lg : 0,
    borderWidth: tone === 'default' ? StyleSheet.hairlineWidth : 0,
    borderColor: colors.border,
  };
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        android_ripple={{ color: colors.border, borderless: false }}
        style={({ pressed }) => [base, styles.clip, pressed && styles.pressed, style]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  pressed: { opacity: 0.85 },
});
