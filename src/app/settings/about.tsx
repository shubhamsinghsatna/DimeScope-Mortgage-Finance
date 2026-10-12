import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { Image, Linking } from 'react-native';

import { CALCULATORS, CATEGORIES } from '@/calculators/registry';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { LATEST_SCHEMA_VERSION } from '@/database/migrations';
import { TAX_RULES_VERSION } from '@/domain/assumptions/taxRules';
import { usingTestAds } from '@/services/ads/adConfig';
import { useTheme } from '@/theme/ThemeProvider';

export default function AboutScreen() {
  const { spacing, radius } = useTheme();
  const email = (Constants.expoConfig?.extra?.supportEmail as string | null) ?? null;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'About' }} />
      <Card style={{ alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg }}>
        <Image source={require('../../../assets/icon.png')} style={{ width: 72, height: 72, borderRadius: radius.lg }} accessibilityIgnoresInvertColors accessible={false} />
        <AppText variant="title">DimeScope</AppText>
        <AppText color="muted">Mortgage & Finance</AppText>
        <AppText variant="caption" color="muted">
          Version {Constants.expoConfig?.version ?? '1.0.0'}
        </AppText>
      </Card>
      <Card style={{ gap: spacing.sm }}>
        <AppText color="secondary">
          {CALCULATORS.length} private, offline calculators across {CATEGORIES.length} categories for mortgages, loans, savings, retirement, income, and budgeting — designed for people in the United States.
        </AppText>
        <AppText variant="caption" color="muted">
          Database schema v{LATEST_SCHEMA_VERSION} · Tax rules v{TAX_RULES_VERSION}
          {usingTestAds ? ' · Test ads enabled' : ''}
        </AppText>
      </Card>
      {email ? <Button label="Contact support" icon="info" variant="secondary" onPress={() => void Linking.openURL(`mailto:${email}`)} /> : null}
    </Screen>
  );
}
