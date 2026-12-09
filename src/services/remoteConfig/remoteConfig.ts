import { firebaseAvailable } from '@/services/firebase/firebaseAvailability';

type RemoteConfigModule = typeof import('@react-native-firebase/remote-config');

/**
 * Firebase Remote Config — the only module that talks to the Remote Config SDK.
 *
 * Parameters (create them in the Firebase console → Remote Config; all optional):
 *   update_min_version_code     number  Builds with a lower versionCode must update
 *                                       (a dialog that can't be dismissed).
 *   update_latest_version_code  number  Builds with a lower versionCode are offered the
 *                                       update once per version ("Not now" hides it).
 *   update_title / update_message  string  Custom dialog text; empty = built-in text.
 * Leaving a parameter out (or 0) means no prompt. versionCode is android.versionCode in
 * EAS's remote versionCode (2.0.0 is 3).
 */
export const REMOTE_CONFIG_DEFAULTS = {
  update_min_version_code: 0,
  update_latest_version_code: 0,
  update_title: '',
  update_message: '',
};

export interface UpdateConfig {
  minVersionCode: number;
  latestVersionCode: number;
  title: string;
  message: string;
}

export const remoteConfigAvailable = firebaseAvailable;

let cached: RemoteConfigModule | null | undefined;

function load(): RemoteConfigModule | null {
  if (cached !== undefined) return cached;
  if (!firebaseAvailable) {
    cached = null;
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('@react-native-firebase/remote-config') as RemoteConfigModule;
  } catch {
    cached = null;
  }
  return cached;
}

const wholeNumber = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

let configured = false;

/**
 * Fetches and activates the latest values (at most once an hour in release builds) and
 * returns the update settings. Offline, it returns the last activated values. Returns null
 * when Remote Config isn't available at all.
 */
export async function fetchUpdateConfig(): Promise<UpdateConfig | null> {
  const mod = load();
  if (!mod) return null;
  try {
    const rc = mod.getRemoteConfig();
    if (!configured) {
      rc.settings = { minimumFetchIntervalMillis: __DEV__ ? 0 : 60 * 60 * 1000, fetchTimeoutMillis: 10_000 };
      rc.defaultConfig = REMOTE_CONFIG_DEFAULTS;
      configured = true;
    }
    try {
      await mod.fetchAndActivate(rc);
    } catch {
      // Offline or throttled: keep the last activated values.
    }
    return {
      minVersionCode: wholeNumber(mod.getNumber(rc, 'update_min_version_code')),
      latestVersionCode: wholeNumber(mod.getNumber(rc, 'update_latest_version_code')),
      title: mod.getString(rc, 'update_title').trim().slice(0, 80),
      message: mod.getString(rc, 'update_message').trim().slice(0, 400),
    };
  } catch {
    return null;
  }
}
