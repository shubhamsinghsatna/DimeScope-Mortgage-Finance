import { Stack } from 'expo-router';

import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { TAX_RULES_LAST_UPDATED, TAX_RULES_VERSION, SUPPORTED_TAX_YEARS } from '@/domain/assumptions/taxRules';
import { formatDate } from '@/domain/formatting/format';
import { APP_DISCLAIMER } from '@/services/exports/report';
import { useTheme } from '@/theme/ThemeProvider';

const POINTS = [
  'DimeScope is an independent educational calculator. It is not a bank, lender, mortgage broker, investment adviser, broker-dealer, tax preparer, or credit reporting agency, and it is not affiliated with any government agency.',
  'DimeScope does not offer, arrange, or recommend loans or financial products, and does not collect loan applications.',
  'Interest rates, returns, inflation, and other assumptions are entered by you. DimeScope does not provide live or current market rates. Any example values are hypothetical.',
  'Mortgage products differ. Conventional, FHA, VA, adjustable-rate, and interest-only loans follow different rules; results apply only the rules described in each calculator.',
  'APR and interest rate are different. APR estimates are labeled as estimates.',
  'Investment projections assume constant rates and are not guarantees. Actual returns vary and can be negative.',
  `Tax estimates use verified federal rule tables for tax years ${SUPPORTED_TAX_YEARS.join(' and ')} (rule data v${TAX_RULES_VERSION}, updated ${formatDate(TAX_RULES_LAST_UPDATED)}). State tax calculations are verified only for states without a wage income tax; other states use a manual rate you supply.`,
  'DimeScope does not calculate official credit scores.',
  'Consult a qualified professional before making financial, tax, or legal decisions.',
];

export default function DisclaimerScreen() {
  const { spacing } = useTheme();
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Financial disclaimer' }} />
      <Card tone="warning" style={{ marginTop: spacing.lg }}>
        <AppText variant="bodyStrong">{APP_DISCLAIMER}</AppText>
      </Card>
      <Card style={{ gap: spacing.md }}>
        {POINTS.map((p) => (
          <AppText key={p} color="secondary">
            {'• '}
            {p}
          </AppText>
        ))}
      </Card>
    </Screen>
  );
}
