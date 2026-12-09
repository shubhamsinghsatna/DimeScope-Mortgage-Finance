import type { UpdateConfig } from '@/services/remoteConfig/remoteConfig';

export type StoreUpdateKind = 'required' | 'optional';

/**
 * Whether this build should prompt for a store update.
 *   required: versionCode is below update_min_version_code.
 *   optional: versionCode is below update_latest_version_code and the user hasn't already
 *             tapped "Not now" for that version.
 */
export function decideStoreUpdate(currentVersionCode: number, config: UpdateConfig, dismissedVersionCode: number): StoreUpdateKind | null {
  if (!Number.isFinite(currentVersionCode) || currentVersionCode <= 0) return null;
  if (config.minVersionCode > currentVersionCode) return 'required';
  if (config.latestVersionCode > currentVersionCode && config.latestVersionCode > dismissedVersionCode) return 'optional';
  return null;
}

export const DEFAULT_UPDATE_COPY: Record<StoreUpdateKind, { title: string; message: string }> = {
  required: {
    title: 'Update required',
    message: 'This version of DimeScope is no longer supported. Update to keep using the app. Your saved calculations stay on your device.',
  },
  optional: {
    title: 'Update available',
    message: 'A new version of DimeScope is available with improvements and fixes.',
  },
};
