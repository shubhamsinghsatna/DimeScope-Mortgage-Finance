import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Ad unit configuration.
 *
 * - Development builds (__DEV__) ALWAYS use Google's published test units.
 * - Release builds use the production units from app.config.ts `extra.admob`
 *   (populated from environment variables). If a production unit is missing,
 *   that placement is disabled rather than falling back to a fake ID.
 * - Set ADS_FORCE_TEST_IDS=true to use test units in a release build for QA.
 * - Set ADS_DEV_USE_PRODUCTION_IDS=true to use the production units in development builds.
 *   Register the device in ADMOB_TEST_DEVICE_IDS first so its real ads are served as
 *   "Test Ad" and taps don't count as invalid clicks.
 *
 * Never click production ads during testing.
 */

export type Placement = 'banner' | 'native' | 'rewarded' | 'interstitial';

// Google's sample ad units: https://developers.google.com/admob/android/test-ads
const TEST_UNITS: Record<'android' | 'ios', Record<Placement, string>> = {
  android: {
    banner: 'ca-app-pub-3940256099942544/9214589741', // adaptive banner
    native: 'ca-app-pub-3940256099942544/2247696110',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
  },
  ios: {
    banner: 'ca-app-pub-3940256099942544/2435281174',
    native: 'ca-app-pub-3940256099942544/3986624511',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
  },
};

interface AdmobExtra {
  forceTestIds?: boolean;
  devUseProductionIds?: boolean;
  testDeviceIds?: string[];
  android?: Partial<Record<Placement, string | null>>;
  ios?: Partial<Record<Placement, string | null>>;
}

const extra = (Constants.expoConfig?.extra?.admob ?? {}) as AdmobExtra;

/** Build-time switch (ADS_ENABLED, on by default since 1.1.0; false builds without the ad SDK). */
export const adsEnabled = Constants.expoConfig?.extra?.adsEnabled === true;
const platform: 'android' | 'ios' = Platform.OS === 'ios' ? 'ios' : 'android';

export const usingTestAds =
  adsEnabled && (extra.forceTestIds === true || (__DEV__ && extra.devUseProductionIds !== true));

/** AdMob test device IDs: real ad units on these devices are served as labelled test ads. */
export const testDeviceIds: string[] = Array.isArray(extra.testDeviceIds)
  ? extra.testDeviceIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
  : [];

export function adUnitId(placement: Placement): string | null {
  if (usingTestAds) return TEST_UNITS[platform][placement];
  const id = extra[platform]?.[placement];
  return typeof id === 'string' && id.startsWith('ca-app-pub-') ? id : null;
}

/** Ads are skipped entirely in Expo Go, which does not include the native AdMob SDK. */
export const isExpoGo = Constants.executionEnvironment === 'storeClient';
