import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * DimeScope app configuration.
 *
 * Everything static (name, version, icons, permissions, plugins) lives in app.json.
 * Expo reads app.json first and passes it in as `config`; this file only adds the parts
 * that depend on environment variables.
 *
 * Ads (Google AdMob) are ON from version 1.1.0. Set ADS_ENABLED=false to build without
 * them: the AdMob SDK is then not linked at all (see react-native.config.js, which must
 * agree) and the AD_ID permission is removed.
 *
 * Production AdMob IDs come from the environment, normally a git-ignored `.env` file
 * (copy `.env.example` to `.env`). Expo loads it for prebuild and for the config embedded
 * during the Gradle build. Values already set in the shell win over `.env`.
 *   ADMOB_ANDROID_APP_ID          ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
 *   ADMOB_ANDROID_BANNER_ID       ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ
 *   ADMOB_ANDROID_NATIVE_ID       ...
 *   ADMOB_ANDROID_REWARDED_ID     ...
 *   ADS_FORCE_TEST_IDS=true       use test units even in a release build (internal QA)
 *   ADS_DEV_USE_PRODUCTION_IDS=true  use the real units in development builds too
 *   ADMOB_TEST_DEVICE_IDS         comma-separated AdMob test device IDs: real ads on these
 *                                 devices are served as "Test Ad" and are safe to tap
 *
 * Optional overrides of app.json values: IOS_BUNDLE_ID, ANDROID_PACKAGE,
 * ANDROID_VERSION_CODE, SUPPORT_EMAIL. PRIVACY_POLICY_URL has no default.
 *
 * While an ID is missing, development builds use Google's TEST IDs (no revenue), and
 * `pnpm run check:ads` (run by `build:android:release`) refuses to build a release.
 */

// Google-published sample App IDs (https://developers.google.com/admob/android/test-ads).
const TEST_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

const clean = (value: string | undefined): string | undefined =>
  value && value.trim().length > 0 ? value.trim() : undefined;

// Static property access (required by expo/no-dynamic-env-var).
const ENV = {
  IOS_BUNDLE_ID: clean(process.env.IOS_BUNDLE_ID),
  ANDROID_PACKAGE: clean(process.env.ANDROID_PACKAGE),
  ANDROID_VERSION_CODE: clean(process.env.ANDROID_VERSION_CODE),
  ADMOB_ANDROID_APP_ID: clean(process.env.ADMOB_ANDROID_APP_ID),
  ADMOB_IOS_APP_ID: clean(process.env.ADMOB_IOS_APP_ID),
  ADMOB_ANDROID_BANNER_ID: clean(process.env.ADMOB_ANDROID_BANNER_ID),
  ADMOB_ANDROID_NATIVE_ID: clean(process.env.ADMOB_ANDROID_NATIVE_ID),
  ADMOB_ANDROID_REWARDED_ID: clean(process.env.ADMOB_ANDROID_REWARDED_ID),
  ADMOB_ANDROID_INTERSTITIAL_ID: clean(
    process.env.ADMOB_ANDROID_INTERSTITIAL_ID,
  ),
  ADMOB_IOS_BANNER_ID: clean(process.env.ADMOB_IOS_BANNER_ID),
  ADMOB_IOS_NATIVE_ID: clean(process.env.ADMOB_IOS_NATIVE_ID),
  ADMOB_IOS_REWARDED_ID: clean(process.env.ADMOB_IOS_REWARDED_ID),
  ADMOB_IOS_INTERSTITIAL_ID: clean(process.env.ADMOB_IOS_INTERSTITIAL_ID),
  ADS_ENABLED: clean(process.env.ADS_ENABLED),
  ADS_FORCE_TEST_IDS: clean(process.env.ADS_FORCE_TEST_IDS),
  ADS_DEV_USE_PRODUCTION_IDS: clean(process.env.ADS_DEV_USE_PRODUCTION_IDS),
  ADMOB_TEST_DEVICE_IDS: clean(process.env.ADMOB_TEST_DEVICE_IDS),
  SUPPORT_EMAIL: clean(process.env.SUPPORT_EMAIL),
  PRIVACY_POLICY_URL: clean(process.env.PRIVACY_POLICY_URL),
};
const env = (key: keyof typeof ENV): string | undefined => ENV[key];

// Must match react-native.config.js.
const ADS_ENABLED = env("ADS_ENABLED") !== "false";

const TEST_DEVICE_IDS = (env("ADMOB_TEST_DEVICE_IDS") ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter((id) => id.length > 0);

export default ({ config }: ConfigContext): ExpoConfig => {
  const versionCode = env("ANDROID_VERSION_CODE");

  return {
    ...config,
    name: config.name ?? "DimeScope",
    slug: config.slug ?? "dimescope",
    ios: {
      ...config.ios,
      bundleIdentifier: env("IOS_BUNDLE_ID") ?? config.ios?.bundleIdentifier,
    },
    android: {
      ...config.android,
      package: env("ANDROID_PACKAGE") ?? config.android?.package,
      // Must be higher than every versionCode already uploaded to Play (1.0.0 was 1).
      versionCode: versionCode ? Number(versionCode) : config.android?.versionCode,
      blockedPermissions: [
        ...(config.android?.blockedPermissions ?? []),
        // No advertising ID without ads.
        ...(ADS_ENABLED ? [] : ["com.google.android.gms.permission.AD_ID"]),
      ],
    },
    plugins: [
      ...(config.plugins ?? []),
      ...(ADS_ENABLED
        ? [
            [
              "react-native-google-mobile-ads",
              {
                androidAppId: env("ADMOB_ANDROID_APP_ID") ?? TEST_ANDROID_APP_ID,
                iosAppId: env("ADMOB_IOS_APP_ID") ?? TEST_IOS_APP_ID,
                // Do not start measurement until the app has evaluated consent.
                delayAppMeasurementInit: true,
              },
            ] as [string, Record<string, unknown>],
          ]
        : []),
    ],
    extra: {
      ...config.extra,
      adsEnabled: ADS_ENABLED,
      admob: {
        forceTestIds: env("ADS_FORCE_TEST_IDS") === "true",
        devUseProductionIds: env("ADS_DEV_USE_PRODUCTION_IDS") === "true",
        testDeviceIds: TEST_DEVICE_IDS,
        android: {
          banner: env("ADMOB_ANDROID_BANNER_ID") ?? null,
          native: env("ADMOB_ANDROID_NATIVE_ID") ?? null,
          rewarded: env("ADMOB_ANDROID_REWARDED_ID") ?? null,
          interstitial: env("ADMOB_ANDROID_INTERSTITIAL_ID") ?? null,
        },
        ios: {
          banner: env("ADMOB_IOS_BANNER_ID") ?? null,
          native: env("ADMOB_IOS_NATIVE_ID") ?? null,
          rewarded: env("ADMOB_IOS_REWARDED_ID") ?? null,
          interstitial: env("ADMOB_IOS_INTERSTITIAL_ID") ?? null,
        },
      },
      supportEmail: env("SUPPORT_EMAIL") ?? config.extra?.supportEmail,
      privacyPolicyUrl: env("PRIVACY_POLICY_URL") ?? null,
    },
  };
};
