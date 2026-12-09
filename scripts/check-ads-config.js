#!/usr/bin/env node
/**
 * Release guard for AdMob. Run before every Play build (`pnpm run build:android:release`
 * runs it first). Fails when ads are wanted but an ID is missing or malformed, the IDs come
 * from different AdMob accounts, or they don't belong to the publisher in docs/app-ads.txt
 * (which also catches sample or test IDs pasted into .env).
 *
 * Usage: node scripts/check-ads-config.js
 */
const path = require('node:path');
const { getConfig } = require('expo/config');

const projectRoot = path.resolve(__dirname, '..');

// Load .env exactly as Expo does for prebuild and the Gradle build (shell variables win).
// @expo/env is a dependency of expo, so resolve it from there (pnpm doesn't hoist it).
const expoEnv = require(require.resolve('@expo/env', { paths: [path.dirname(require.resolve('expo/package.json'))] }));
expoEnv.loadProjectEnv(projectRoot, { silent: true });

const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true, isPublicConfig: false });

const problems = [];
const extra = exp.extra ?? {};

if (extra.adsEnabled !== true) {
  if (process.env.ADS_ENABLED === 'false') {
    console.log('Ads are disabled (ADS_ENABLED=false): nothing to check.');
    process.exit(0);
  }
  console.error('AdMob release check FAILED:\n  - Android AdMob App ID is missing, so this build would have no ads (set ADMOB_ANDROID_APP_ID in .env).');
  process.exit(1);
}

const plugin = (exp.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'react-native-google-mobile-ads');
const appId = plugin?.[1]?.androidAppId;
if (!appId) {
  problems.push('Android AdMob App ID is missing (set ADMOB_ANDROID_APP_ID in .env).');
} else if (!/^ca-app-pub-\d{16}~\d{10}$/.test(appId)) {
  problems.push(`Android AdMob App ID "${appId}" does not look like ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY.`);
}

// Expo's config loader serializes `null` in `extra` as `{}`, so accept only non-empty strings.
const str = (v) => (typeof v === 'string' && v.length > 0 ? v : null);
const PLACEMENTS = ['banner', 'native', 'rewarded', 'interstitial'];
const units = Object.fromEntries(PLACEMENTS.map((p) => [p, str(extra.admob?.android?.[p])]));
for (const placement of PLACEMENTS) {
  const id = units[placement];
  if (!id) problems.push(`Ad unit "${placement}" is missing (set ADMOB_ANDROID_${placement.toUpperCase()}_ID in .env).`);
  else if (!/^ca-app-pub-\d{16}\/\d{10}$/.test(id)) problems.push(`Ad unit "${placement}" ("${id}") does not look like ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ.`);
}

const publishers = new Set([appId, ...Object.values(units)].filter(Boolean).map((id) => id.split(/[~/]/)[0]));
if (publishers.size > 1) problems.push(`App ID and ad units belong to different AdMob accounts: ${[...publishers].join(', ')}.`);


// docs/app-ads.txt is the file to publish at the website root; its publisher must match the app.
const fs = require('node:fs');
const appAds = fs.readFileSync(path.join(projectRoot, 'docs', 'app-ads.txt'), 'utf8');
const appAdsPub = /google\.com,\s*(pub-\d{16})\s*,\s*DIRECT/.exec(appAds)?.[1];
const appPub = appId?.replace(/^ca-app-/, '').split('~')[0];
if (appPub && appAdsPub !== appPub) {
  problems.push(`docs/app-ads.txt lists ${appAdsPub ?? 'no publisher'}, but the App ID belongs to ${appPub}.`);
}

if (problems.length > 0) {
  console.error('AdMob release check FAILED:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log(`AdMob release check passed (${appId}, version ${exp.version}, versionCode ${exp.android?.versionCode}).`);
