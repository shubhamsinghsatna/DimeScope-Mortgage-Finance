import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewProps } from 'react-native';
import { type Edge, SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/ThemeProvider';

export interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
  /** Safe-area edges to pad. Stack screens with a native header use ['bottom']. */
  edges?: Edge[];
  contentPadding?: boolean;
  footer?: ReactNode;
  scrollProps?: ScrollViewProps;
}

/** Standard screen container: safe areas, themed background, keyboard handling. */
export function Screen({ children, scroll = true, edges = ['top', 'bottom'], contentPadding = true, footer, scrollProps }: ScreenProps) {
  const { colors, spacing } = useTheme();
  const padding = contentPadding ? { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl } : null;
  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[padding, { gap: spacing.lg }]} {...scrollProps}>
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.flex, padding]}>{children}</View>
        )}
        {footer}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
