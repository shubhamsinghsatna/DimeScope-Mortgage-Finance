export type AdsModule = typeof import('react-native-google-mobile-ads');

/** Native: the Google Mobile Ads SDK. Throws if the native module is missing. */
export function requireAdsModule(): AdsModule | null {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('react-native-google-mobile-ads') as AdsModule;
}
