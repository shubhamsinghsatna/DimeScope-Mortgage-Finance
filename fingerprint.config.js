// Fingerprint settings for the EAS Update runtime version ("policy": "fingerprint").
//
// The runtime version must change only when native code changes. app.config.ts puts
// JavaScript-only values in `extra` (ad unit IDs, test device IDs, support email), so a
// change to one of those env vars must not cut existing builds off from OTA updates.
// This keeps Expo's default "balanced" skips and adds the `extra` section.
// Native values (plugins, AdMob App ID, google-services.json, permissions) still count.
const { SourceSkips } = require('expo/fingerprint');

/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips:
    SourceSkips.PackageJsonAndroidAndIosScriptsIfNotContainRun |
    SourceSkips.ExpoConfigVersions |
    SourceSkips.ExpoConfigRuntimeVersionIfString |
    SourceSkips.EasJson |
    SourceSkips.Easignore |
    SourceSkips.AutolinkingConfigPaths |
    SourceSkips.ExpoConfigExtraSection,
};
