import { type ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

import { AppText } from './AppText';
import { Button } from './Button';

export function Dialog({ visible, onClose, title, children, actions }: { visible: boolean; onClose: () => void; title: string; children?: ReactNode; actions?: ReactNode }) {
  const { colors, radius, spacing } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
          {/* Sibling, not a wrapper: nesting the card's buttons inside a pressable is invalid HTML on web. */}
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close dialog" accessibilityRole="button" />
          <View style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.xl, gap: spacing.lg }]} accessibilityViewIsModal>
            <AppText variant="heading" accessibilityRole="header">
              {title}
            </AppText>
            {children}
            {actions ? <View style={[styles.actions, { gap: spacing.sm }]}>{actions}</View> : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  destructive,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      visible={visible}
      onClose={onCancel}
      title={title}
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={onCancel} compact />
          <Button label={confirmLabel} variant={destructive ? 'danger' : 'primary'} onPress={onConfirm} compact />
        </>
      }
    >
      <AppText color="secondary">{message}</AppText>
    </Dialog>
  );
}

interface TextPromptProps {
  visible: boolean;
  title: string;
  label: string;
  initialValue: string;
  confirmLabel: string;
  maxLength?: number;
  onSubmit: (value: string) => void;
  onCancel: () => void;
  /** Optional second action (e.g. "Save as new"). */
  secondaryLabel?: string;
  onSecondary?: (value: string) => void;
}

function TextPromptBody({ title, label, initialValue, confirmLabel, maxLength = 80, onSubmit, onCancel, secondaryLabel, onSecondary }: Omit<TextPromptProps, 'visible'>) {
  const { colors, radius, spacing, typography } = useTheme();
  const [value, setValue] = useState(initialValue);
  const trimmed = value.trim();
  return (
    <Dialog
      visible
      onClose={onCancel}
      title={title}
      actions={
        <>
          <Button label="Cancel" variant="ghost" onPress={onCancel} compact />
          {secondaryLabel && onSecondary ? <Button label={secondaryLabel} variant="secondary" onPress={() => onSecondary(trimmed)} disabled={trimmed.length === 0} compact /> : null}
          <Button label={confirmLabel} onPress={() => onSubmit(trimmed)} disabled={trimmed.length === 0} compact />
        </>
      }
    >
      <View style={{ gap: spacing.xs }}>
        <AppText variant="label" color="secondary">
          {label}
        </AppText>
        <TextInput
          value={value}
          onChangeText={setValue}
          maxLength={maxLength}
          autoFocus
          selectTextOnFocus
          returnKeyType="done"
          onSubmitEditing={() => trimmed && onSubmit(trimmed)}
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          style={[typography.body, styles.input, { color: colors.text, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.md, backgroundColor: colors.surfaceAlt }]}
        />
      </View>
    </Dialog>
  );
}

/** Dialog with a single text field (save / rename). Its state resets each time it opens. */
export function TextPromptDialog({ visible, ...rest }: TextPromptProps) {
  if (!visible) return null;
  return <TextPromptBody key={rest.initialValue} {...rest} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { maxWidth: 480, width: '100%', alignSelf: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap' },
  input: { minHeight: 48, borderWidth: 1 },
});
