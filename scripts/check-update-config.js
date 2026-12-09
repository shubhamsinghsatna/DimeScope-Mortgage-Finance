#!/usr/bin/env node
/**
 * Guard for publishing an EAS Update (run by `pnpm run update:preview` / `update:production`).
 *
 * An update carries the app config's `extra` section, which tells the JavaScript whether ads
 * and Firebase are on and which ad units to use. Publishing from a machine without the
 * AdMob IDs or google-services.json would switch ads or Firebase off for everyone who gets
 * the update, so this refuses to publish in that case.
 */
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { getConfig } = require('expo/config');

const projectRoot = path.resolve(__dirname, '..');
const expoEnv = require(require.resolve('@expo/env', { paths: [path.dirname(require.resolve('expo/package.json'))] }));
expoEnv.loadProjectEnv(projectRoot, { silent: true });

// Same checks as a release build: App ID, every ad unit, publisher matches app-ads.txt.
execFileSync(process.execPath, [path.join(__dirname, 'check-ads-config.js')], { stdio: 'inherit' });

const { exp } = getConfig(projectRoot, { skipSDKVersionRequirement: true, isPublicConfig: false });
if (exp.extra?.firebaseEnabled !== true) {
  console.error('Update check FAILED:\n  - Firebase is off in this config (GOOGLE_SERVICES_JSON is not set or the file is missing). Publishing would turn analytics and update notices off for everyone who gets the update.');
  process.exit(1);
}
console.log('Update config check passed (ads and Firebase are on).');
