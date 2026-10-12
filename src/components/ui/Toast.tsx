import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useTheme } from '@/theme/ThemeProvider';

import { AppText } from './AppText';
import { Icon } from './Icon';

interface ToastState {
  message: string | null;
  tone: 'success' | 'error' | 'info';
  id: number;
  show: (message: string, tone?: 'success' | 'error' | 'info') => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set, get) => ({
  message: null,
  tone: 'success',
  id: 0,
  show: (message, tone = 'success') => set({ message, tone, id: get().id + 1 }),
  hide: () => set({ message: null }),
}));

export const toast = (message: string, tone: 'success' | 'error' | 'info' = 'success') => useToast.getState().show(message, tone);

/** Non-blocking status message (announced to screen readers). */
export function ToastHost() {
  const { message, tone, id, hide } = useToast();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(hide, 2800);
    return () => clearTimeout(t);
  }, [message, id, hide]);
  if (!message) return null;
  const icon = tone === 'error' ? 'alert' : tone === 'info' ? 'info' : 'check';
  const fg = tone === 'error' ? colors.error : colors.primary;
  return (
    <View pointerEvents="none" style={[styles.host, { bottom: insets.bottom + 88 }]}>
      <Animated.View
        key={id}
        entering={FadeInDown.duration(180)}
        exiting={FadeOutDown.duration(160)}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[styles.toast, { backgroundColor: colors.surfaceRaised, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm, borderColor: colors.border }]}
      >
        <Icon name={icon} size={18} color={fg} />
        <AppText variant="bodyStrong" style={styles.text}>
          {message}
        </AppText>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, elevation: 4, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, maxWidth: 480 },
  text: { flexShrink: 1 },
});
