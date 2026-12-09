import { type ErrorBoundaryProps, Stack, usePathname } from 'expo-router';
import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from 'expo-router/react-navigation';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastHost } from '@/components/ui/Toast';
import { ErrorState } from '@/components/ui/States';
import { StoreUpdateDialog } from '@/components/updates/StoreUpdateDialog';
import { initializeAds, setLimitPersonalization } from '@/services/ads/adService';
import { preloadFullScreenAds } from '@/services/ads/fullScreenAds';
import { setAnalyticsEnabled, trackScreen } from '@/services/analytics/analytics';
import { checkStoreUpdateOnLaunch } from '@/services/updates/storeUpdate';
import { useAppStore } from '@/stores/appStore';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Route-level error boundary: never show raw exceptions to users. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <ThemeProvider>
      <ErrorScreen retry={retry} />
    </ThemeProvider>
  );
}

function ErrorScreen({ retry }: { retry: () => Promise<void> }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
      <ErrorState message="This screen ran into a problem. Your saved data is safe on your device." onRetry={() => void retry()} />
    </View>
  );
}

function Navigator() {
  const theme = useTheme();
  const { colors } = theme;
  const pathname = usePathname();
  useEffect(() => {
    trackScreen(pathname);
  }, [pathname]);
  const navTheme = useMemo(() => {
    const base = theme.mode === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: colors.primary, background: colors.background, card: colors.surface, text: colors.text, border: colors.border, notification: colors.error } };
  }, [theme.mode, colors]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  return (
    <NavThemeProvider value={navTheme}>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          headerTitleStyle: { fontWeight: '600' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          headerBackButtonDisplayMode: 'minimal',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="search" options={{ title: 'Search calculators', animation: 'fade_from_bottom' }} />
        <Stack.Screen name="table" options={{ title: 'Full table' }} />
        <Stack.Screen name="glossary" options={{ title: 'Financial glossary' }} />
      </Stack>
      <ToastHost />
      <StoreUpdateDialog />
    </NavThemeProvider>
  );
}

export default function RootLayout() {
  const hydrate = useAppStore((s) => s.hydrate);
  const hydrated = useAppStore((s) => s.hydrated);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated) return;
    void SplashScreen.hideAsync().catch(() => undefined);
    // Start analytics, consent + ads and the update check only after the UI is interactive; nothing waits on these.
    const start = () => {
      const prefs = useAppStore.getState().preferences;
      void setAnalyticsEnabled(prefs.shareAnalytics);
      setLimitPersonalization(prefs.limitAdPersonalization);
      void initializeAds().then(preloadFullScreenAds);
      void checkStoreUpdateOnLaunch();
    };
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(start, { timeout: 3000 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(start, 1000);
    return () => clearTimeout(t);
  }, [hydrated]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>{hydrated ? <Navigator /> : null}</ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
