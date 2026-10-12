import type { AdsModule } from './adsModule';

/** Web: the Google Mobile Ads SDK is native-only, so ads are simply unavailable. */
export function requireAdsModule(): AdsModule | null {
  return null;
}
