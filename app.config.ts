import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * DimeScope app configuration.
 *
 * Ads (Google AdMob) are ON from version 1.1.0. Set ADS_ENABLED=false to build without
 * them: the AdMob SDK is then not linked at all (see react-native.config.js, which must
 * agree) and the AD_ID permission is removed.
 *
 * Production AdMob IDs live in PRODUCTION_ADMOB below. They are not secrets (they ship
 * inside the app), so they are committed. Environment variables override them:
 *   ADMOB_ANDROID_APP_ID          ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
 *   ADMOB_ANDROID_BANNER_ID       ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ
 *   ADMOB_ANDROID_NATIVE_ID       ...
 *   ADMOB_ANDROID_REWARDED_ID     ...
 *   ADS_FORCE_TEST_IDS=true       use test units even in a release build (internal QA)
 *
 * While an ID is missing, development builds use Google's TEST IDs (no revenue), and
 * `pnpm run check:ads` (run by `build:android:release`) refuses to build a release.
 */

// Google-published sample App IDs (https://developers.google.com/admob/android/test-ads).
const TEST_ANDROID_APP_ID = "ca-app-pub-3940256099942544~3347511713";
const TEST_IOS_APP_ID = "ca-app-pub-3940256099942544~1458002511";

// TODO(ads): fill in from AdMob → Apps → DimeScope (Android). Interstitials are not used.
const PRODUCTION_ADMOB = {
  androidAppId: null as string | null,
  androidBanner: null as string | null,
  androidNative: null as string | null,
  androidRewarded: null as string | null,
};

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
  SUPPORT_EMAIL: clean(process.env.SUPPORT_EMAIL),
  PRIVACY_POLICY_URL: clean(process.env.PRIVACY_POLICY_URL),
};
const env = (key: keyof typeof ENV): string | undefined => ENV[key];

// Must match react-native.config.js.
const ADS_ENABLED = env("ADS_ENABLED") !== "false";
const PACKAGE_ID = "in.tfptechnologies.dimescope";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "DimeScope",
  slug: "dimescope",
  version: "1.1.0",
  scheme: "dimescope",
  orientation: "default",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#F7F9FC",
  ios: {
    supportsTablet: true,
    bundleIdentifier: env("IOS_BUNDLE_ID") ?? PACKAGE_ID,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: env("ANDROID_PACKAGE") ?? PACKAGE_ID,
    // Must be higher than every versionCode already uploaded to Play (1.0.0 was 1).
    versionCode: Number(env("ANDROID_VERSION_CODE") ?? 2),
    adaptiveIcon: {
      backgroundColor: "#008968",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    // Privacy by design: strip permissions the app never needs.
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.READ_MEDIA_IMAGES",
      "android.permission.READ_MEDIA_VIDEO",
      "android.permission.READ_MEDIA_AUDIO",
      "android.permission.RECORD_AUDIO",
      "android.permission.CAMERA",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
      "android.permission.READ_CONTACTS",
      "android.permission.SYSTEM_ALERT_WINDOW",
      // No advertising ID without ads.
      ...(ADS_ENABLED ? [] : ["com.google.android.gms.permission.AD_ID"]),
    ],
  },
  web: {
    favicon: "./assets/favicon.png",
  },
  plugins: [
    [
      "expo-router",
      {
        // Cross-origin isolation for expo-sqlite (SharedArrayBuffer) on web.
        headers: {
          "Cross-Origin-Embedder-Policy": "credentialless",
          "Cross-Origin-Opener-Policy": "same-origin",
        },
      },
    ],
    "expo-sqlite",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 160,
        resizeMode: "contain",
        backgroundColor: "#F7F9FC",
        dark: { image: "./assets/splash-icon.png", backgroundColor: "#101820" },
      },
    ],
    [
      "expo-notifications",
      {
        color: "#008968",
      },
    ],
    "@react-native-community/datetimepicker",
    "expo-sharing",
    "expo-status-bar",
    // Local release signing with the Play upload key (no-op unless the Gradle properties exist).
    "./plugins/withReleaseSigning",
    ...(ADS_ENABLED
      ? [
          [
            "react-native-google-mobile-ads",
            {
              androidAppId:
                env("ADMOB_ANDROID_APP_ID") ??
                PRODUCTION_ADMOB.androidAppId ??
                TEST_ANDROID_APP_ID,
              iosAppId: env("ADMOB_IOS_APP_ID") ?? TEST_IOS_APP_ID,
              // Do not start measurement until the app has evaluated consent.
              delayAppMeasurementInit: true,
            },
          ] as [string, Record<string, unknown>],
        ]
      : []),
  ],
  experiments: {
    typedRoutes: false,
  },
  extra: {
    adsEnabled: ADS_ENABLED,
    admob: {
      forceTestIds: env("ADS_FORCE_TEST_IDS") === "true",
      android: {
        banner:
          env("ADMOB_ANDROID_BANNER_ID") ?? PRODUCTION_ADMOB.androidBanner,
        native:
          env("ADMOB_ANDROID_NATIVE_ID") ?? PRODUCTION_ADMOB.androidNative,
        rewarded:
          env("ADMOB_ANDROID_REWARDED_ID") ?? PRODUCTION_ADMOB.androidRewarded,
        interstitial: env("ADMOB_ANDROID_INTERSTITIAL_ID") ?? null,
      },
      ios: {
        banner: env("ADMOB_IOS_BANNER_ID") ?? null,
        native: env("ADMOB_IOS_NATIVE_ID") ?? null,
        rewarded: env("ADMOB_IOS_REWARDED_ID") ?? null,
        interstitial: env("ADMOB_IOS_INTERSTITIAL_ID") ?? null,
      },
    },
    developerName: "TFP Technologies",
    supportEmail: env("SUPPORT_EMAIL") ?? "tech@tfptechnologies.in",
    privacyPolicyUrl: env("PRIVACY_POLICY_URL") ?? null,
  },
});
