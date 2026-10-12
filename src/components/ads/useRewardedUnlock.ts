import { useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';

import { adUnitId } from '@/services/ads/adConfig';
import { loadAdsModule, requestOptions, useAdsState } from '@/services/ads/adService';

const mod = loadAdsModule();
const UNLOCK_MS = 24 * 60 * 60 * 1000;

interface UnlockState {
  unlockedUntil: number;
  grant: () => void;
}

/** Optional rewarded unlock for the enhanced report layout (in-memory, 24 hours). */
export const useUnlockStore = create<UnlockState>((set) => ({
  unlockedUntil: 0,
  grant: () => set({ unlockedUntil: Date.now() + UNLOCK_MS }),
}));

type Hook = (onGranted: () => void) => { request: () => void; adRequired: boolean };

/**
 * Rewarded ads are strictly optional: they only gate an *enhanced* report layout.
 * When ads cannot be shown (offline, no consent, no fill, Expo Go), the feature is
 * granted without an ad so users are never blocked.
 */
const useRewardedWithAds: Hook = (onGranted) => {
  const ready = useAdsState((s) => s.status === 'ready' && s.canRequestAds);
  const unit = adUnitId('rewarded');
  const unlocked = useUnlockStore((s) => s.unlockedUntil > Date.now());
  const grant = useUnlockStore((s) => s.grant);
  const pending = useRef(false);
  // Keep a stable unit id and gate requests with autoLoad (per the SDK's consent guidance).
  const ad = mod!.useRewardedAd({ adUnitId: unit, requestOptions: requestOptions(), autoLoad: ready && !unlocked && unit !== null });

  useEffect(() => {
    if (ad.earnedReward && pending.current) {
      pending.current = false;
      grant();
      onGranted();
    }
  }, [ad.earnedReward, grant, onGranted]);

  useEffect(() => {
    // If the user closes the ad without earning the reward, nothing is unlocked.
    if (ad.status === 'closed' && !ad.earnedReward) pending.current = false;
  }, [ad.status, ad.earnedReward]);

  const request = useCallback(() => {
    if (unlocked || ad.status !== 'loaded') {
      if (!unlocked) grant();
      onGranted();
      return;
    }
    pending.current = true;
    ad.show();
  }, [unlocked, ad, grant, onGranted]);

  return { request, adRequired: !unlocked && ad.status === 'loaded' };
};

const useRewardedWithoutAds: Hook = (onGranted) => ({ request: onGranted, adRequired: false });

export const useRewardedUnlock: Hook = mod ? useRewardedWithAds : useRewardedWithoutAds;
