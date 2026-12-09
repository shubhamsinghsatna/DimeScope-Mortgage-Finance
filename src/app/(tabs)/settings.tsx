import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Divider, ListRow, SectionHeader, Segmented, ToggleRow } from '@/components/ui/Controls';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { toast } from '@/components/ui/Toast';
import { type ClearScope, BackupError, clearLocalData, exportBackup, parseBackup, restoreBackup } from '@/database/repositories/dataManagement';
import { showPrivacyOptions, setLimitPersonalization, useAdsState } from '@/services/ads/adService';
import { analyticsAvailable, setAnalyticsEnabled } from '@/services/analytics/analytics';
import { adsEnabled } from '@/services/ads/adConfig';
import { ExportError, exportTextFile, pickTextFile } from '@/services/exports/share';
import { cancelAllReminders } from '@/services/notifications/reminders';
import { checkForUpdateManually } from '@/services/updates/inAppUpdates';
import { useAppStore, useDraftStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

const CLEAR_COPY: Record<ClearScope, { title: string; message: string }> = {
  saved: {
    title: 'Delete all saved calculations?',
    message: 'Every saved scenario will be permanently removed from this device.',
  },
  history: {
    title: 'Clear history & favorites?',
    message: 'Recently used calculators and favorites will be removed.',
  },
  planning: {
    title: 'Delete planning data?',
    message: 'Goals, budgets, net-worth snapshots, loan records, and reminders will be permanently removed.',
  },
  all: {
    title: 'Erase all local data?',
    message: 'Everything DimeScope stores on this device — saved calculations, planning data, history, and settings — will be permanently erased. This cannot be undone.',
  },
};

export default function SettingsTab() {
  const { spacing } = useTheme();
  const prefs = useAppStore((s) => s.preferences);
  const update = useAppStore((s) => s.updatePreferences);
  const hydrate = useAppStore((s) => s.hydrate);
  const bumpData = useAppStore((s) => s.bumpData);
  const clearDrafts = useDraftStore((s) => s.clearAll);
  const adStatus = useAdsState((s) => s.status);
  const privacyRequired = useAdsState((s) => s.privacyOptionsRequired);
  const [clearScope, setClearScope] = useState<ClearScope | null>(null);
  const [restoreJson, setRestoreJson] = useState<string | null>(null);

  const backup = async () => {
    try {
      const doc = await exportBackup();
      await exportTextFile(JSON.stringify(doc, null, 2), 'DimeScope-backup', 'json', 'application/json');
    } catch (e) {
      toast(e instanceof ExportError ? e.message : 'The backup could not be created.', 'error');
    }
  };

  const chooseRestore = async () => {
    try {
      const text = await pickTextFile();
      if (!text) return;
      parseBackup(text); // validate before asking to overwrite
      setRestoreJson(text);
    } catch (e) {
      toast(e instanceof BackupError || e instanceof ExportError ? e.message : 'That file could not be read.', 'error');
    }
  };

  const doRestore = async () => {
    if (!restoreJson) return;
    try {
      const { restoredRows } = await restoreBackup(parseBackup(restoreJson));
      await hydrate();
      bumpData();
      toast(`Restored ${restoredRows.toLocaleString('en-US')} records`);
    } catch (e) {
      toast(e instanceof BackupError ? e.message : 'Restore failed. Your existing data was not changed.', 'error');
    } finally {
      setRestoreJson(null);
    }
  };

  const doClear = async () => {
    if (!clearScope) return;
    try {
      await clearLocalData(clearScope);
      if (clearScope === 'planning' || clearScope === 'all') await cancelAllReminders();
      if (clearScope === 'all') clearDrafts();
      await hydrate();
      bumpData();
      toast('Data deleted');
    } catch {
      toast('Data could not be deleted. Please try again.', 'error');
    } finally {
      setClearScope(null);
    }
  };

  return (
    <Screen edges={['top']}>
      <AppText variant="title" accessibilityRole="header" style={{ paddingTop: spacing.md }}>
        Settings
      </AppText>

      <SectionHeader title="Appearance" />
      <Card style={{ gap: spacing.md }}>
        <AppText variant="label" color="secondary">
          Theme
        </AppText>
        <Segmented
          label="Theme"
          value={prefs.theme}
          onChange={(v) => void update({ theme: v as typeof prefs.theme })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
        <ToggleRow
          label="Show cents in results"
          description="Example: $1,798.65 instead of $1,799"
          value={prefs.decimalPreference === 'cents'}
          onChange={(on) => void update({ decimalPreference: on ? 'cents' : 'whole' })}
        />
      </Card>

      <SectionHeader title="Region" />
      <Card padded={false}>
        <ListRow icon="dollar" title="Currency" subtitle="US dollar (USD). DimeScope is designed for US finances." right={<AppText color="muted">USD</AppText>} />
        <Divider inset={64} />
        <ListRow icon="book" title="Language" subtitle="English (United States)" right={<AppText color="muted">en-US</AppText>} />
      </Card>

      <SectionHeader title="Reminders" />
      <Card padded={false}>
        <ListRow icon="bell" title="Reminders" subtitle="Optional local reminders for goals, budgets, debt, and bills" onPress={() => router.push('/settings/reminders')} />
      </Card>

      <SectionHeader title="Your data" />
      <Card padded={false}>
        <ListRow icon="shieldCheck" title="Stored on this device" subtitle="Your calculations and plans are not uploaded. No account is required." />
        <Divider inset={64} />
        <ListRow icon="download" title="Back up to a file" subtitle="Create a JSON backup and save it where you choose" onPress={() => void backup()} />
        <Divider inset={64} />
        <ListRow icon="upload" title="Restore from backup" subtitle="Replaces current data after confirmation" onPress={() => void chooseRestore()} />
        <Divider inset={64} />
        <ListRow icon="trash" title="Delete saved calculations" onPress={() => setClearScope('saved')} destructive />
        <ListRow icon="trash" title="Clear history & favorites" onPress={() => setClearScope('history')} destructive />
        <ListRow icon="trash" title="Delete planning data" onPress={() => setClearScope('planning')} destructive />
        <ListRow icon="trash" title="Erase all local data" onPress={() => setClearScope('all')} destructive />
      </Card>

      <SectionHeader title={adsEnabled ? 'Advertising & privacy' : 'Privacy'} />
      <Card padded={false}>
        {adsEnabled ? (
          <>
            <View style={{ paddingHorizontal: spacing.lg }}>
              <ToggleRow
                label="Limit ad personalization"
                description="Request non-personalized ads only. Ads may still appear."
                value={prefs.limitAdPersonalization}
                onChange={(on) => {
                  setLimitPersonalization(on);
                  void update({ limitAdPersonalization: on });
                }}
              />
            </View>
            <Divider />
            <ListRow
              icon="shield"
              title="Privacy choices"
              subtitle={privacyRequired ? 'Review or change your ad consent choices' : adStatus === 'unavailable' ? 'Ad privacy options are unavailable right now' : 'Review the ad consent message when available'}
              onPress={async () => {
                const shown = await showPrivacyOptions();
                if (!shown) toast('Privacy options are not available right now. Try again when online.', 'info');
              }}
            />
            <Divider inset={64} />
          </>
        ) : null}
        {analyticsAvailable ? (
          <>
            <View style={{ paddingHorizontal: spacing.lg }}>
              <ToggleRow
                label="Share usage analytics"
                description="Anonymous info about which screens and features you use. Never the numbers you enter."
                value={prefs.shareAnalytics}
                onChange={(on) => {
                  void setAnalyticsEnabled(on);
                  void update({ shareAnalytics: on });
                }}
              />
            </View>
            <Divider />
          </>
        ) : null}
        <ListRow icon="lock" title="Privacy policy" onPress={() => router.push('/settings/privacy')} />
      </Card>

      <SectionHeader title="About" />
      <Card padded={false}>
        <ListRow icon="alert" title="Financial disclaimer" onPress={() => router.push('/settings/disclaimer')} />
        <Divider inset={64} />
        <ListRow icon="book" title="Financial glossary" onPress={() => router.push('/glossary')} />
        <Divider inset={64} />
        <ListRow icon="info" title="About DimeScope" subtitle={`Version ${Constants.expoConfig?.version ?? '1.0.0'}`} onPress={() => router.push('/settings/about')} />
        {Platform.OS === 'android' ? (
          <>
            <Divider inset={64} />
            <ListRow
              icon="refresh"
              title="Check for updates"
              subtitle="Get the latest version from Google Play"
              onPress={async () => {
                const result = await checkForUpdateManually();
                if (result === 'up-to-date') toast('You have the latest version.', 'success');
                else if (result === 'unavailable') toast('Update check is available only for the Google Play version, when online.', 'info');
              }}
            />
          </>
        ) : null}
      </Card>

      <ConfirmDialog
        visible={!!clearScope}
        title={clearScope ? CLEAR_COPY[clearScope].title : ''}
        message={clearScope ? CLEAR_COPY[clearScope].message : ''}
        confirmLabel="Delete"
        destructive
        onCancel={() => setClearScope(null)}
        onConfirm={() => void doClear()}
      />
      <ConfirmDialog
        visible={!!restoreJson}
        title="Restore this backup?"
        message="Your current saved calculations, planning data, and settings will be replaced by the backup. This cannot be undone."
        confirmLabel="Restore"
        destructive
        onCancel={() => setRestoreJson(null)}
        onConfirm={() => void doRestore()}
      />
    </Screen>
  );
}
