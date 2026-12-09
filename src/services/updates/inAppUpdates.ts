import { Platform } from 'react-native';

type UpdatesModule = typeof import('expo-in-app-updates');

/**
 * Google Play in-app updates.
 *
 * When a newer version is live on Google Play, Play shows its own update dialog. By default
 * this is a *flexible* update: the user taps Update, it downloads in the background while they
 * keep using the app, and the app restarts to install once it has downloaded. A release with
 * Play "update priority" 4–5 (set via the Play Developer API) becomes an *immediate*,
 * full-screen update instead.
 *
 * Only works for installs that came from Google Play (not sideloaded APKs, not dev builds);
 * everywhere else, and when offline, these calls quietly do nothing.
 */

const supported = Platform.OS === 'android' && !__DEV__;

function load(): UpdatesModule | null {
  if (!supported) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-in-app-updates') as UpdatesModule;
  } catch {
    return null;
  }
}

let checkedThisLaunch = false;

/** Fallback when Remote Config isn't available: shows Google Play's update dialog if a newer version exists. */
export async function promptForUpdateOnLaunch(): Promise<void> {
  if (checkedThisLaunch) return;
  checkedThisLaunch = true;
  const mod = load();
  if (!mod) return;
  try {
    await mod.checkAndStartUpdate();
  } catch {
    // Not installed from Play, offline, or Play services unavailable — never block the app.
  }
}

/**
 * Starts Google Play's update flow if Play has a newer version (immediate = full screen,
 * otherwise flexible). Returns false when Play can't offer one (not a Play install,
 * offline, or the release hasn't reached this device yet).
 */
export async function startPlayUpdate(immediate: boolean): Promise<boolean> {
  const mod = load();
  if (!mod) return false;
  try {
    const result = await mod.checkForUpdate();
    if (!result.updateAvailable) return false;
    return await mod.startUpdate(immediate);
  } catch {
    return false;
  }
}

export type ManualCheckResult = 'started' | 'up-to-date' | 'unavailable';

/** Settings → "Check for updates". */
export async function checkForUpdateManually(): Promise<ManualCheckResult> {
  const mod = load();
  if (!mod) return 'unavailable';
  try {
    const result = await mod.checkForUpdate();
    if (!result.updateAvailable) return 'up-to-date';
    return (await mod.startUpdate()) ? 'started' : 'unavailable';
  } catch {
    return 'unavailable';
  }
}
