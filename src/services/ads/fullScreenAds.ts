import { adUnitId } from './adConfig';
import { adsReady, loadAdsModule, recordPlacementEvent, requestOptions } from './adService';

/**
 * Full-screen ads: rewarded (before every export) and interstitial (after saving a
 * calculation). One ad of each kind is loaded ahead of time and replaced after it is shown.
 *
 * Everything fails soft. When ads are off, consent is missing, the device is offline or
 * there is no fill, `showRewardedAd` resolves 'unavailable' and the export goes ahead.
 */

export type RewardedResult = 'earned' | 'dismissed' | 'unavailable';

/** How long an export waits for a rewarded ad that is still loading. */
const REWARDED_WAIT_MS = 6000;
/** Minimum gap between an interstitial and any earlier full-screen ad. */
const INTERSTITIAL_COOLDOWN_MS = 2 * 60 * 1000;
/** Let the save dialog close and the toast appear before the interstitial. */
const INTERSTITIAL_DELAY_MS = 600;

/** The parts of RewardedAd / InterstitialAd this module uses. */
interface FullScreenAd {
  loaded: boolean;
  load(): void;
  show(): Promise<void>;
  addAdEventListener(type: never, listener: (...args: never[]) => void): () => void;
}
type Listen = (ad: FullScreenAd, type: string, listener: () => void) => () => void;
const listen: Listen = (ad, type, listener) => (ad.addAdEventListener as unknown as (t: string, l: () => void) => () => void)(type, listener);

let lastFullScreenAt = 0;

function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

class Slot {
  private ad: FullScreenAd | null = null;
  private npa = false;
  private loading: Promise<boolean> | null = null;

  constructor(private readonly kind: 'rewarded' | 'interstitial') {}

  /** Start loading if nothing is loaded or loading. Resolves whether an ad is ready. */
  load(): Promise<boolean> {
    const npa = requestOptions().requestNonPersonalizedAdsOnly;
    // A preloaded ad keeps the personalization setting it was requested with.
    if (this.ad && this.npa !== npa && !this.loading) this.ad = null;
    if (this.ad?.loaded) return Promise.resolve(true);
    if (this.loading) return this.loading;
    const mod = loadAdsModule();
    const unit = adUnitId(this.kind);
    if (!mod || !unit || !adsReady()) return Promise.resolve(false);

    const options = requestOptions();
    const ad: FullScreenAd = this.kind === 'rewarded' ? mod.RewardedAd.createForAdRequest(unit, options) : mod.InterstitialAd.createForAdRequest(unit, options);
    const loadedEvent: string = this.kind === 'rewarded' ? mod.RewardedAdEventType.LOADED : mod.AdEventType.LOADED;
    this.ad = ad;
    this.npa = npa;
    this.loading = new Promise<boolean>((resolve) => {
      const offs: (() => void)[] = [];
      const done = (ok: boolean) => {
        offs.forEach((off) => off());
        this.loading = null;
        if (!ok && this.ad === ad) this.ad = null;
        resolve(ok);
      };
      offs.push(listen(ad, loadedEvent, () => done(true)));
      offs.push(listen(ad, mod.AdEventType.ERROR, () => done(false)));
      try {
        ad.load();
      } catch {
        done(false);
      }
    });
    return this.loading;
  }

  /** Hand over the loaded ad (each ad can be shown once). */
  take(): FullScreenAd | null {
    const ad = this.ad?.loaded ? this.ad : null;
    if (ad) this.ad = null;
    return ad;
  }
}

const rewarded = new Slot('rewarded');
const interstitial = new Slot('interstitial');

/** Load one rewarded and one interstitial ad so they are ready when needed. */
export function preloadFullScreenAds(): void {
  void rewarded.load();
  void interstitial.load();
}

/**
 * Show a rewarded ad. Waits briefly if it is still loading.
 * - 'earned': the user watched it, so go ahead.
 * - 'dismissed': the user closed it early, so stop.
 * - 'unavailable': no ad could be shown, so go ahead without one.
 */
export async function showRewardedAd(placement: string): Promise<RewardedResult> {
  const mod = loadAdsModule();
  if (!mod || !adUnitId('rewarded') || !adsReady()) return 'unavailable';
  const ready = await within(rewarded.load(), REWARDED_WAIT_MS, false);
  const ad = ready ? rewarded.take() : null;
  if (!ad) {
    recordPlacementEvent(placement, 'failed');
    return 'unavailable';
  }
  const result = await new Promise<RewardedResult>((resolve) => {
    let earned = false;
    let offs: (() => void)[] = [];
    const finish = (r: RewardedResult) => {
      offs.forEach((off) => off());
      offs = [];
      resolve(r);
    };
    offs = [
      listen(ad, mod.RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
      }),
      listen(ad, mod.AdEventType.CLOSED, () => finish(earned ? 'earned' : 'dismissed')),
      listen(ad, mod.AdEventType.ERROR, () => finish(earned ? 'earned' : 'unavailable')),
    ];
    ad.show().catch(() => finish('unavailable'));
  });
  lastFullScreenAt = Date.now();
  recordPlacementEvent(placement, result === 'unavailable' ? 'failed' : 'impression');
  void rewarded.load();
  return result;
}

/**
 * Show an interstitial after a completed save, if one is loaded and no full-screen ad
 * was shown in the last two minutes. Never waits for an ad to load.
 */
export function showInterstitialAfterSave(placement: string): void {
  if (Date.now() - lastFullScreenAt < INTERSTITIAL_COOLDOWN_MS) {
    void interstitial.load();
    return;
  }
  const ad = interstitial.take();
  if (!ad) {
    void interstitial.load();
    return;
  }
  lastFullScreenAt = Date.now();
  const mod = loadAdsModule();
  setTimeout(() => {
    const offs: (() => void)[] = [];
    const reload = () => {
      offs.forEach((off) => off());
      void interstitial.load();
    };
    if (mod) {
      offs.push(listen(ad, mod.AdEventType.CLOSED, reload));
      offs.push(listen(ad, mod.AdEventType.ERROR, reload));
    }
    recordPlacementEvent(placement, 'impression');
    ad.show().catch(reload);
  }, INTERSTITIAL_DELAY_MS);
}

/** Milliseconds since a full-screen ad last started (Infinity if none this launch). */
export function msSinceFullScreenAd(): number {
  return lastFullScreenAt === 0 ? Number.POSITIVE_INFINITY : Date.now() - lastFullScreenAt;
}

/** Test helper: forget cooldowns. */
export function resetFullScreenAdsForTests(): void {
  lastFullScreenAt = 0;
}
