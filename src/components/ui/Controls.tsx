import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { MIN_TOUCH } from '@/theme/tokens';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/* --------------------------------- Chips --------------------------------- */

export interface ChipOption {
  value: string;
  label: string;
}

export function ChipGroup({ options, value, onChange, label, scrollable }: { options: ChipOption[]; value: string; onChange: (v: string) => void; label: string; scrollable?: boolean }) {
  const { colors, radius, spacing } = useTheme();
  const chips = options.map((o) => {
    const selected = o.value === value;
    return (
      <Pressable
        key={o.value}
        onPress={() => onChange(o.value)}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        accessibilityLabel={`${label}: ${o.label}`}
        style={[
          styles.chip,
          { borderRadius: radius.pill, paddingHorizontal: spacing.md, backgroundColor: selected ? colors.primary : colors.surfaceAlt, borderColor: selected ? colors.primary : colors.border },
        ]}
      >
        <AppText variant="label" style={{ color: selected ? colors.onPrimary : colors.textSecondary }}>
          {o.label}
        </AppText>
      </Pressable>
    );
  });
  if (scrollable) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} accessibilityRole="radiogroup">
        {chips}
      </ScrollView>
    );
  }
  return (
    <View style={[styles.wrap, { gap: spacing.sm }]} accessibilityRole="radiogroup">
      {chips}
    </View>
  );
}

/* --------------------------- Segmented control --------------------------- */

export function Segmented({ options, value, onChange, label }: { options: ChipOption[]; value: string; onChange: (v: string) => void; label: string }) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${label}: ${o.label}`}
            style={[styles.segmentItem, { borderRadius: radius.sm, backgroundColor: selected ? colors.surface : 'transparent' }, selected && styles.segmentShadow]}
          >
            <AppText variant="label" numberOfLines={1} adjustsFontSizeToFit style={{ color: selected ? colors.primary : colors.textSecondary }}>
              {o.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/* --------------------------------- Toggle -------------------------------- */

export function ToggleRow({ label, description, value, onChange }: { label: string; description?: string; value: boolean; onChange: (v: boolean) => void }) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} style={[styles.toggle, { gap: spacing.md }]}>
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description ? (
          <AppText variant="caption" color="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.borderStrong }} thumbColor={colors.surface} accessibilityElementsHidden importantForAccessibility="no" />
    </Pressable>
  );
}

/* -------------------------------- List row ------------------------------- */

export function ListRow({
  title,
  subtitle,
  icon,
  onPress,
  right,
  destructive,
  accessibilityHint,
}: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  onPress?: () => void;
  right?: ReactNode;
  destructive?: boolean;
  accessibilityHint?: string;
}) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      android_ripple={{ color: colors.border }}
      style={({ pressed }) => [styles.row, { paddingHorizontal: spacing.lg, gap: spacing.md }, pressed && { backgroundColor: colors.surfaceAlt }]}
    >
      {icon ? (
        <View style={[styles.rowIcon, { backgroundColor: destructive ? colors.errorSoft : colors.primarySoft, borderRadius: radius.sm }]}>
          <Icon name={icon} size={18} color={destructive ? colors.error : colors.primary} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <AppText variant="bodyStrong" color={destructive ? 'error' : 'default'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ?? (onPress ? <Icon name="chevronRight" size={18} color={colors.textMuted} /> : null)}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: inset }} />;
}

/* ----------------------------- Section header ---------------------------- */

export function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  const { spacing } = useTheme();
  return (
    <View style={[styles.sectionHeader, { marginTop: spacing.sm }]}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" accessibilityLabel={actionLabel} hitSlop={10} style={styles.sectionAction}>
          <AppText variant="label" color="primary">
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { minHeight: 40, justifyContent: 'center', borderWidth: 1 },
  segment: { flexDirection: 'row', padding: 3 },
  segmentItem: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentShadow: { elevation: 1, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  toggle: { flexDirection: 'row', alignItems: 'center', minHeight: MIN_TOUCH },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingVertical: 10 },
  rowIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionAction: { minHeight: 32, justifyContent: 'center' },
});
