import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export function EmptyState({ icon = 'bookmark', title, message, actionLabel, onAction }: { icon?: IconName; title: string; message: string; actionLabel?: string; onAction?: () => void }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]} accessible accessibilityLabel={`${title}. ${message}`}>
      <View style={[styles.badge, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}>
        <Icon name={icon} size={28} color={colors.primary} />
      </View>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText color="muted" align="center">
        {message}
      </AppText>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} variant="secondary" /> : null}
    </View>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color={colors.primary} />
      <AppText color="muted">{label}</AppText>
    </View>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={[styles.center, { padding: spacing.xxl, gap: spacing.md }]} accessibilityRole="alert">
      <View style={[styles.badge, { backgroundColor: colors.errorSoft, borderRadius: radius.pill }]}>
        <Icon name="alert" size={28} color={colors.error} />
      </View>
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText color="muted" align="center">
        {message}
      </AppText>
      {onRetry ? <Button label="Try again" onPress={onRetry} variant="secondary" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  badge: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
});
