// Ads are on from DimeScope 2.0.0. The AdMob SDK is linked only when ads are enabled AND an
// Android App ID is set, exactly like app.config.ts: a linked SDK with no App ID in the
// manifest would crash at launch. ADS_ENABLED=false keeps it out on purpose.
//
// Load .env the same way Expo does (shell and EAS variables win), because autolinking can
// run outside the Expo CLI. @expo/env is a dependency of expo (pnpm doesn't hoist it).
const path = require('node:path');

try {
  const expoEnv = require(require.resolve('@expo/env', { paths: [path.dirname(require.resolve('expo/package.json'))] }));
  expoEnv.loadProjectEnv(__dirname, { silent: true });
} catch {
  // No @expo/env: rely on variables already in the environment.
}

const fs = require('node:fs');

const has = (name) => (process.env[name] ?? '').trim().length > 0;
const adsEnabled = process.env.ADS_ENABLED !== 'false' && has('ADMOB_ANDROID_APP_ID');
// iOS needs its own App ID; until ADMOB_IOS_APP_ID is set, iOS builds leave the SDK out.
const iosAds = adsEnabled && has('ADMOB_IOS_APP_ID');

// Firebase (Analytics + Remote Config) is linked only when GOOGLE_SERVICES_JSON names an
// existing file, exactly like app.config.ts. Android only for now.
const firebaseFile = (process.env.GOOGLE_SERVICES_JSON ?? '').trim();
const firebaseEnabled = firebaseFile.length > 0 && fs.existsSync(path.resolve(__dirname, firebaseFile));
const FIREBASE_MODULES = ['@react-native-firebase/app', '@react-native-firebase/analytics', '@react-native-firebase/remote-config'];

const dependencies = {};
if (!(adsEnabled && iosAds)) {
  dependencies['react-native-google-mobile-ads'] = {
    platforms: { ...(adsEnabled ? {} : { android: null }), ios: null },
  };
}
for (const name of FIREBASE_MODULES) {
  dependencies[name] = { platforms: { ...(firebaseEnabled ? {} : { android: null }), ios: null } };
}

module.exports = { dependencies };
