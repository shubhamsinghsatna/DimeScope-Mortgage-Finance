import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * DimeScope app configuration.
 *
 * AdMob identifiers are read from environment variables so that production IDs
 * never need to be committed. When a variable is missing, Google's published
 * TEST identifiers are used (safe for development; they never generate revenue).
 *
 * Ads are OFF unless ADS_ENABLED=true. With ads off (version 1.x), the AdMob SDK is not
 * linked into the native app at all (see react-native.config.js) and the AD_ID
 * permission is removed, so the build contains no advertising code.
 *
 * Production setup (see README.md → "AdMob configuration"):
 *   ADS_ENABLED=true
 *   ADMOB_ANDROID_APP_ID          ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
 *   ADMOB_IOS_APP_ID              ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
 *   ADMOB_ANDROID_BANNER_ID       ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ
 *   ADMOB_ANDROID_NATIVE_ID       ...
 *   ADMOB_ANDROID_REWARDED_ID     ...
 *   ADMOB_ANDROID_INTERSTITIAL_ID ...
 *   ADS_FORCE_TEST_IDS=true       use test units even in a release build (internal QA)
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
  SUPPORT_EMAIL: clean(process.env.SUPPORT_EMAIL),
  PRIVACY_POLICY_URL: clean(process.env.PRIVACY_POLICY_URL),
};
const env = (key: keyof typeof ENV): string | undefined => ENV[key];

const ADS_ENABLED = env("ADS_ENABLED") === "true";
const PACKAGE_ID = "in.tfptechnologies.dimescope";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "DimeScope",
  slug: "dimescope",
  version: "1.0.0",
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
    versionCode: Number(env("ANDROID_VERSION_CODE") ?? 1),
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
              androidAppId: env("ADMOB_ANDROID_APP_ID") ?? TEST_ANDROID_APP_ID,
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
    developerName: "TFP Technologies",
    supportEmail: env("SUPPORT_EMAIL") ?? "tech@tfptechnologies.in",
    privacyPolicyUrl: env("PRIVACY_POLICY_URL") ?? null,
  },
});
