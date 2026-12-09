import * as Application from 'expo-application';
import Storage from 'expo-sqlite/kv-store';
import { Linking } from 'react-native';
import { create } from 'zustand';

import { track } from '@/services/analytics/analytics';
import { fetchUpdateConfig, remoteConfigAvailable } from '@/services/remoteConfig/remoteConfig';

import { promptForUpdateOnLaunch, startPlayUpdate } from './inAppUpdates';
import { DEFAULT_UPDATE_COPY, decideStoreUpdate, type StoreUpdateKind } from './updateDecision';

/**
 * Store update prompt, triggered from Firebase Remote Config (see remoteConfig.ts).
 * Without Firebase in the build, it falls back to Google Play's own update check.
 */

interface StoreUpdateState {
  kind: StoreUpdateKind | null;
  title: string;
  message: string;
  versionCode: number;
}

export const useStoreUpdate = create<StoreUpdateState>(() => ({ kind: null, title: '', message: '', versionCode: 0 }));

const DISMISSED_KEY = 'storeUpdate.dismissedVersionCode';
const PACKAGE = Application.applicationId ?? 'in.tfptechnologies.dimescope';

let checked = false;

/** Called once after startup. */
export async function checkStoreUpdateOnLaunch(): Promise<void> {
  if (checked) return;
  checked = true;
  const config = remoteConfigAvailable ? await fetchUpdateConfig() : null;
  if (!config) {
    await promptForUpdateOnLaunch();
    return;
  }
  let dismissed = 0;
  try {
    dismissed = Number(await Storage.getItem(DISMISSED_KEY)) || 0;
  } catch {
    // ignore
  }
  const current = Number(Application.nativeBuildVersion);
  const kind = decideStoreUpdate(current, config, dismissed);
  if (!kind) return;
  useStoreUpdate.setState({
    kind,
    title: config.title || DEFAULT_UPDATE_COPY[kind].title,
    message: config.message || DEFAULT_UPDATE_COPY[kind].message,
    versionCode: Math.max(config.latestVersionCode, config.minVersionCode),
  });
  track({ name: 'update_prompt_shown', params: { kind } });
}

async function openStoreListing(): Promise<void> {
  try {
    await Linking.openURL(`market://details?id=${PACKAGE}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PACKAGE}`).catch(() => undefined);
  }
}

/** "Update": Google Play's in-app update when it's offered, otherwise the store page. */
export async function acceptStoreUpdate(): Promise<void> {
  const { kind } = useStoreUpdate.getState();
  if (!kind) return;
  track({ name: 'update_prompt_action', params: { kind, action: 'update' } });
  // A required update keeps its dialog until the app is actually updated.
  if (kind === 'optional') useStoreUpdate.setState({ kind: null });
  const started = await startPlayUpdate(kind === 'required');
  if (!started) await openStoreListing();
}

/** "Not now" on an optional update: don't offer this version again. */
export async function dismissOptionalUpdate(): Promise<void> {
  const { kind, versionCode } = useStoreUpdate.getState();
  if (kind !== 'optional') return;
  useStoreUpdate.setState({ kind: null });
  track({ name: 'update_prompt_action', params: { kind, action: 'later' } });
  try {
    await Storage.setItem(DISMISSED_KEY, String(versionCode));
  } catch {
    // ignore
  }
}
