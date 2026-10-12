import { type ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useTheme } from '@/theme/ThemeProvider';

export function InfoTooltip({ title, text }: { title: string; text: string }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="info" size={16} color={colors.textMuted} label={`About ${title}`} onPress={() => setOpen(true)} />
      <Dialog visible={open} onClose={() => setOpen(false)} title={title} actions={<Button label="Got it" compact onPress={() => setOpen(false)} />}>
        <AppText color="secondary">{text}</AppText>
      </Dialog>
    </>
  );
}

export function FieldShell({ label, help, error, hint, children }: { label: string; help?: string; error?: string; hint?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={styles.labelRow}>
        <AppText variant="label" color="secondary" style={styles.label}>
          {label}
        </AppText>
        {help ? <InfoTooltip title={label} text={help} /> : null}
      </View>
      {children}
      {error ? (
        <AppText variant="caption" color="error" accessibilityLiveRegion="polite" accessibilityRole="alert">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" color="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', minHeight: 24, marginBottom: -8 },
  label: { flexShrink: 1 },
});
