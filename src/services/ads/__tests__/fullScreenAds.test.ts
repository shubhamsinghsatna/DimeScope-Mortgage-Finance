type Listener = () => void;

class MockAd {
  static instances: MockAd[] = [];
  loaded = false;
  listeners = new Map<string, Set<Listener>>();
  shown = 0;
  constructor(public readonly kind: 'rewarded' | 'interstitial') {
    MockAd.instances.push(this);
  }
  addAdEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
    return () => this.listeners.get(type)!.delete(listener);
  }
  emit(type: string) {
    [...(this.listeners.get(type) ?? [])].forEach((l) => l());
  }
  load() {}
  finishLoading() {
    this.loaded = true;
    this.emit(this.kind === 'rewarded' ? 'rewarded_loaded' : 'loaded');
  }
  show() {
    this.shown += 1;
    return Promise.resolve();
  }
}

const mockModule = {
  AdEventType: { LOADED: 'loaded', ERROR: 'error', CLOSED: 'closed' },
  RewardedAdEventType: { LOADED: 'rewarded_loaded', EARNED_REWARD: 'rewarded_earned_reward' },
  RewardedAd: { createForAdRequest: () => new MockAd('rewarded') },
  InterstitialAd: { createForAdRequest: () => new MockAd('interstitial') },
};

let mockReady = true;
jest.mock('../adService', () => ({
  adsReady: () => mockReady,
  loadAdsModule: () => mockModule,
  requestOptions: () => ({ requestNonPersonalizedAdsOnly: false }),
  recordPlacementEvent: jest.fn(),
}));
jest.mock('../adConfig', () => ({ adUnitId: (p: string) => `ca-app-pub-0000000000000000/${p}` }));

// eslint-disable-next-line import/first
import { preloadFullScreenAds, resetFullScreenAdsForTests, showInterstitialAfterSave, showRewardedAd } from '../fullScreenAds';

const flush = () => new Promise((r) => setImmediate(r));
const latest = (kind: 'rewarded' | 'interstitial') => [...MockAd.instances].reverse().find((a) => a.kind === kind)!;

beforeEach(() => {
  mockReady = true;
  resetFullScreenAdsForTests();
});

describe('showRewardedAd', () => {
  it('resolves earned when the user watches the ad', async () => {
    preloadFullScreenAds();
    latest('rewarded').finishLoading();
    const result = showRewardedAd('test');
    await flush();
    const ad = MockAd.instances.find((a) => a.kind === 'rewarded' && a.shown === 1)!;
    ad.emit('rewarded_earned_reward');
    ad.emit('closed');
    await expect(result).resolves.toBe('earned');
  });

  it('resolves dismissed when the ad is closed early, and loads the next one', async () => {
    const before = MockAd.instances.length;
    const result = showRewardedAd('test');
    latest('rewarded').finishLoading();
    await flush();
    const ad = MockAd.instances.find((a, i) => i >= before - 1 && a.kind === 'rewarded' && a.shown === 1)!;
    ad.emit('closed');
    await expect(result).resolves.toBe('dismissed');
    expect(latest('rewarded')).not.toBe(ad);
  });

  it('resolves unavailable when ads are not mockReady', async () => {
    mockReady = false;
    await expect(showRewardedAd('test')).resolves.toBe('unavailable');
  });

  it('resolves unavailable when the ad fails to load', async () => {
    const result = showRewardedAd('test');
    latest('rewarded').emit('error');
    await expect(result).resolves.toBe('unavailable');
  });

  it('gives up waiting after a few seconds', async () => {
    jest.useFakeTimers();
    try {
      const result = showRewardedAd('test');
      jest.advanceTimersByTime(6000);
      await expect(result).resolves.toBe('unavailable');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('showInterstitialAfterSave', () => {
  it('shows a loaded interstitial, then waits two minutes before the next', () => {
    jest.useFakeTimers();
    try {
      preloadFullScreenAds();
      const first = latest('interstitial');
      first.finishLoading();
      showInterstitialAfterSave('save');
      jest.advanceTimersByTime(600);
      expect(first.shown).toBe(1);

      first.emit('closed');
      const second = latest('interstitial');
      expect(second).not.toBe(first);
      second.finishLoading();
      showInterstitialAfterSave('save');
      jest.advanceTimersByTime(600);
      expect(second.shown).toBe(0);

      jest.advanceTimersByTime(2 * 60 * 1000);
      showInterstitialAfterSave('save');
      jest.advanceTimersByTime(600);
      expect(second.shown).toBe(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('never waits for an interstitial that is still loading', () => {
    jest.useFakeTimers();
    try {
      const before = MockAd.instances.filter((a) => a.kind === 'interstitial' && a.shown > 0).length;
      showInterstitialAfterSave('save');
      jest.advanceTimersByTime(10_000);
      expect(MockAd.instances.filter((a) => a.kind === 'interstitial' && a.shown > 0).length).toBe(before);
    } finally {
      jest.useRealTimers();
    }
  });
});
