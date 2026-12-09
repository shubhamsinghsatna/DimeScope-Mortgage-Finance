import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Ad unit configuration. DimeScope only ever requests its production AdMob units, from
 * app.config.ts `extra.admob` (filled from `.env` locally and from EAS environment
 * variables for EAS builds). If a unit is missing, that placement shows nothing; there is
 * no fallback to Google's sample units.
 *
 * Phones listed in ADMOB_TEST_DEVICE_IDS still get the real ads, labelled "Test Ad" by
 * AdMob, so the team can tap them without invalid-click risk. Never tap an unlabelled ad.
 */

export type Placement = 'banner' | 'native' | 'rewarded' | 'interstitial';

interface AdmobExtra {
  testDeviceIds?: string[];
  android?: Partial<Record<Placement, string | null>>;
  ios?: Partial<Record<Placement, string | null>>;
}

const extra = (Constants.expoConfig?.extra?.admob ?? {}) as AdmobExtra;

/** Build-time switch (ADS_ENABLED, on by default since 1.1.0; false builds without the ad SDK). */
export const adsEnabled = Constants.expoConfig?.extra?.adsEnabled === true;
const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';

/** AdMob test device IDs: real ad units on these devices are served as labelled test ads. */
export const testDeviceIds: string[] = Array.isArray(extra.testDeviceIds)
  ? extra.testDeviceIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
  : [];

// Google's sample publisher. Its units are never requested.
const SAMPLE_PUBLISHER = 'ca-app-pub-3940256099942544';

export function adUnitId(placement: Placement): string | null {
  const id = extra[platform]?.[placement];
  return typeof id === 'string' && id.startsWith('ca-app-pub-') && !id.startsWith(SAMPLE_PUBLISHER) ? id : null;
}

/** Ads are skipped entirely in Expo Go, which does not include the native AdMob SDK. */
export const isExpoGo = Constants.executionEnvironment === 'storeClient';
