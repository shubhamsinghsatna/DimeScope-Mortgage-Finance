import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { Linking } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Screen } from '@/components/ui/Screen';
import { adsEnabled } from '@/services/ads/adConfig';
import { analyticsAvailable } from '@/services/analytics/analytics';
import { useTheme } from '@/theme/ThemeProvider';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'Your financial data stays on your device',
    body: 'Everything you enter in DimeScope — calculator inputs, saved scenarios, goals, budgets, loan records, and net-worth snapshots — is stored only in a database on your device. DimeScope has no accounts and no servers, and it never uploads your financial data.',
  },
  {
    title: 'What is not collected',
    body: 'DimeScope does not collect your name, email, contacts, precise location, or financial account credentials, and it does not link to bank accounts. The app does not log your financial inputs for analytics.',
  },
  {
    title: 'Usage history',
    body: 'To show "Recently used," the app stores which calculators you opened and when — never the numbers you entered. You can clear this at any time in Settings.',
  },
  adsEnabled
    ? {
        title: 'Advertising',
        body: 'DimeScope is free and supported by ads from Google AdMob. The Google Mobile Ads SDK may collect device identifiers (such as the advertising ID), IP address, and ad-interaction data to serve and measure ads, as described in Google’s policies. Where required, you will be asked for consent through Google’s User Messaging Platform, and you can change your choices in Settings → Privacy choices. You can also turn on "Limit ad personalization" to request non-personalized ads, or reset/delete your advertising ID in your device settings. Your financial calculations are never shared with advertisers.',
      }
    : {
        title: 'No ads',
        body: 'This version of DimeScope contains no advertising software and does not use your device’s advertising ID.',
      },
  ...(analyticsAvailable
    ? [
        {
          title: 'Usage analytics',
          body: 'If "Share usage analytics" is on (Settings), DimeScope sends anonymous usage statistics to Google Analytics for Firebase: screens viewed, calculators opened, that a calculation was saved or exported, app version, device model, and a random app-instance ID. It never sends the numbers you enter, the names of saved calculations, or your planning data, and it does not use your advertising ID. Where consent is required, analytics only stores data on your device if you allowed it in the consent message. Turn the setting off to stop it at any time.',
        },
        {
          title: 'Update notices',
          body: 'When the app starts, it checks Firebase Remote Config (at most about once an hour) to see whether a newer version should be offered. The check includes a Firebase installation ID, the app version, and basic device information, never your financial data.',
        },
      ]
    : []),
  {
    title: 'Exports and backups',
    body: 'PDF, CSV, and backup files are created on your device. They leave your device only if you choose to share or save them somewhere, such as email or cloud storage you control.',
  },
  {
    title: 'Notifications',
    body: 'Reminders are scheduled locally on your device. Permission is requested only when you turn a reminder on.',
  },
  {
    title: 'Deleting your data',
    body: 'You can delete saved calculations, history, planning data, or everything from Settings → Your data. Uninstalling the app also removes its local data.',
  },
  {
    title: 'Contact',
    body: 'DimeScope is developed by TFP Technologies. Questions about privacy: tech@tfptechnologies.in',
  },
  {
    title: 'Children',
    body: 'DimeScope is a general-audience finance app and is not directed to children under 13.',
  },
];

export default function PrivacyScreen() {
  const { spacing } = useTheme();
  const url = (Constants.expoConfig?.extra?.privacyPolicyUrl as string | null) ?? null;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Privacy policy' }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        This summary describes how DimeScope handles information in this version of the app.
      </AppText>
      {SECTIONS.map((s) => (
        <Card key={s.title} style={{ gap: spacing.xs }}>
          <AppText variant="subheading" accessibilityRole="header">
            {s.title}
          </AppText>
          <AppText color="secondary">{s.body}</AppText>
        </Card>
      ))}
      {url ? <Button label="Read the full privacy policy online" variant="secondary" icon="fileText" onPress={() => void Linking.openURL(url)} /> : null}
    </Screen>
  );
}
