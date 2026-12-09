import { create } from 'zustand';

import { adsEnabled, isExpoGo, testDeviceIds } from './adConfig';
import { requireAdsModule, type AdsModule } from './adsModule';

/**
 * AdService — the only place that talks to the advertising SDK.
 *
 * Screens never import the SDK directly; they render <AdBanner/> / <NativeAdCard/> or
 * call `useAdsState`. Swapping in mediation (AppLovin MAX, Unity LevelPlay) means
 * changing this module and the ad components, not calculator screens.
 *
 * Order of operations (Google UMP guidance):
 *   1. gatherConsent()  — shows the consent / US state-privacy message when required
 *   2. canRequestAds    — only then initialize the SDK and request ads
 * Everything fails soft: offline, denied consent, no fill, or a missing native module
 * simply means no ads. Core features never wait on ads.
 */

let cached: AdsModule | null | undefined;

export function loadAdsModule(): AdsModule | null {
  if (cached !== undefined) return cached;
  if (!adsEnabled || isExpoGo) {
    cached = null;
    return cached;
  }
  try {
    cached = requireAdsModule();
  } catch {
    cached = null;
  }
  return cached;
}

export type AdsStatus = 'idle' | 'initializing' | 'ready' | 'unavailable';

interface AdsState {
  status: AdsStatus;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  /** User preference: request non-personalized ads only. */
  limitPersonalization: boolean;
  /** Derived from UMP choices: user did not consent to personalized ads. */
  consentDeniedPersonalization: boolean;
  lastError: string | null;
  /** In-memory, non-identifying counters (never sent anywhere). */
  placementEvents: Record<string, number>;
}

export const useAdsState = create<AdsState>(() => ({
  status: 'idle',
  canRequestAds: false,
  privacyOptionsRequired: false,
  limitPersonalization: false,
  consentDeniedPersonalization: false,
  lastError: null,
  placementEvents: {},
}));

let initPromise: Promise<void> | null = null;

async function refreshConsentFlags(mod: AdsModule) {
  const info = await mod.AdsConsent.getConsentInfo();
  let deniedPersonalization = false;
  // A TCF consent string only exists after the user answered a consent form (e.g. in the EEA/UK).
  if (info.status === mod.AdsConsentStatus.OBTAINED) {
    try {
      const choices = await mod.AdsConsent.getUserChoices();
      deniedPersonalization = choices.selectPersonalisedAds === false;
    } catch {
      // Consent string unreadable — keep the default (personalization not denied).
    }
  }
  useAdsState.setState({
    canRequestAds: info.canRequestAds,
    privacyOptionsRequired: info.privacyOptionsRequirementStatus === mod.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    consentDeniedPersonalization: deniedPersonalization,
  });
  return info.canRequestAds;
}

/** Initialize consent and the SDK once. Safe to call repeatedly. */
export function initializeAds(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const mod = loadAdsModule();
    if (!mod) {
      useAdsState.setState({ status: 'unavailable' });
      return;
    }
    useAdsState.setState({ status: 'initializing' });
    try {
      try {
        await mod.AdsConsent.gatherConsent();
      } catch {
        // Offline or form error: fall back to the cached consent state below.
      }
      const allowed = await refreshConsentFlags(mod);
      if (!allowed) {
        useAdsState.setState({ status: 'unavailable' });
        return;
      }
      await mod.default().setRequestConfiguration({
        maxAdContentRating: mod.MaxAdContentRating.PG,
        tagForChildDirectedTreatment: false,
        tagForUnderAgeOfConsent: false,
        ...(testDeviceIds.length > 0 ? { testDeviceIdentifiers: testDeviceIds } : {}),
      });
      await mod.default().initialize();
      useAdsState.setState({ status: 'ready', lastError: null });
    } catch (e) {
      useAdsState.setState({ status: 'unavailable', lastError: e instanceof Error ? e.message : 'Ads unavailable' });
    }
  })();
  return initPromise;
}

/** Re-run consent after the user changes privacy choices. */
export async function showPrivacyOptions(): Promise<boolean> {
  const mod = loadAdsModule();
  if (!mod) return false;
  try {
    await mod.AdsConsent.showPrivacyOptionsForm();
    const allowed = await refreshConsentFlags(mod);
    if (allowed && useAdsState.getState().status !== 'ready') {
      initPromise = null;
      await initializeAds();
    }
    if (!allowed) useAdsState.setState({ status: 'unavailable' });
    return true;
  } catch {
    return false;
  }
}

export function setLimitPersonalization(limit: boolean) {
  useAdsState.setState({ limitPersonalization: limit });
}

/** Request options applied to every ad request. */
export function requestOptions() {
  const s = useAdsState.getState();
  return { requestNonPersonalizedAdsOnly: s.limitPersonalization || s.consentDeniedPersonalization };
}

export function recordPlacementEvent(placement: string, event: 'loaded' | 'failed' | 'impression' | 'clicked') {
  const key = `${placement}:${event}`;
  useAdsState.setState((s) => ({ placementEvents: { ...s.placementEvents, [key]: (s.placementEvents[key] ?? 0) + 1 } }));
}

export const adsReady = () => useAdsState.getState().status === 'ready' && useAdsState.getState().canRequestAds;
