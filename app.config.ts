import fs from "node:fs";
import path from "node:path";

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
 *   ADMOB_TEST_DEVICE_IDS         comma-separated AdMob test device IDs: real ads on these
 *                                 devices are served as "Test Ad" and are safe to tap
 *
 * Optional overrides of app.json values: IOS_BUNDLE_ID, ANDROID_PACKAGE,
 * ANDROID_VERSION_CODE, SUPPORT_EMAIL. PRIVACY_POLICY_URL has no default.
 *
 * There are no fallback IDs. A missing ad unit disables that placement; a missing App ID
 * builds the app without the ad SDK, and `pnpm run check:ads` (run by
 * `build:android:release`) refuses to build a release.
 *
 * Firebase (Analytics + Remote Config) is on when GOOGLE_SERVICES_JSON points to the
 * Firebase `google-services.json` (git-ignored; an EAS "file" variable for EAS builds).
 * Without it the Firebase SDK is not linked (react-native.config.js must agree) and the
 * app runs without analytics and falls back to Google Play's own update check.
 */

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
  ADMOB_TEST_DEVICE_IDS: clean(process.env.ADMOB_TEST_DEVICE_IDS),
  SUPPORT_EMAIL: clean(process.env.SUPPORT_EMAIL),
  PRIVACY_POLICY_URL: clean(process.env.PRIVACY_POLICY_URL),
  GOOGLE_SERVICES_JSON: clean(process.env.GOOGLE_SERVICES_JSON),
};
const env = (key: keyof typeof ENV): string | undefined => ENV[key];

// Every AdMob ID comes from the environment; the project contains no fallback IDs.
// Without an Android App ID the native SDK would crash at launch, so ads are switched off
// for that build (no SDK, no AD_ID permission). Must match react-native.config.js.
const ANDROID_APP_ID = env("ADMOB_ANDROID_APP_ID");
const IOS_APP_ID = env("ADMOB_IOS_APP_ID");
const ADS_REQUESTED = env("ADS_ENABLED") !== "false";
const ADS_ENABLED = ADS_REQUESTED && ANDROID_APP_ID !== undefined;
if (ADS_REQUESTED && !ADS_ENABLED) {
  console.warn("[DimeScope] ADMOB_ANDROID_APP_ID is not set, so this build has no ads. Copy .env.example to .env and fill it in.");
}

const TEST_DEVICE_IDS = (env("ADMOB_TEST_DEVICE_IDS") ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter((id) => id.length > 0);

// Firebase is on only when the google-services.json file named by GOOGLE_SERVICES_JSON
// exists: the Firebase config plugin fails without it. Must match react-native.config.js.
function googleServicesFile(projectRoot: string): string | undefined {
  const file = env("GOOGLE_SERVICES_JSON");
  if (!file) return undefined;
  const resolved = path.resolve(projectRoot, file);
  // Keep the path as given: it ends up in the embedded app config, and a relative path
  // doesn't reveal the build machine's folders.
  if (fs.existsSync(resolved)) return file;
  console.warn(`[DimeScope] GOOGLE_SERVICES_JSON points to ${file}, which does not exist, so this build has no Firebase.`);
  return undefined;
}

export default ({ config, projectRoot }: ConfigContext): ExpoConfig => {
  const versionCode = env("ANDROID_VERSION_CODE");
  const firebaseFile = googleServicesFile(projectRoot);
  const firebaseEnabled = firebaseFile !== undefined;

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
      ...(firebaseFile ? { googleServicesFile: firebaseFile } : {}),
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
                androidAppId: ANDROID_APP_ID,
                ...(IOS_APP_ID ? { iosAppId: IOS_APP_ID } : {}),
                // Do not start measurement until the app has evaluated consent.
                delayAppMeasurementInit: true,
              },
            ] as [string, Record<string, unknown>],
          ]
        : []),
      // Analytics + Remote Config. Remote Config has no config plugin. Android only for now:
      // iOS needs GoogleService-Info.plist and dynamic frameworks (expo-build-properties).
      ...(firebaseEnabled ? ["@react-native-firebase/app", "@react-native-firebase/analytics"] : []),
    ],
    extra: {
      ...config.extra,
      adsEnabled: ADS_ENABLED,
      firebaseEnabled,
      admob: {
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
