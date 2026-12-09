import { AD_QUIET_PERIOD_MS, decideReview } from '../reviewDecision';

const longAgo = Number.POSITIVE_INFINITY;

describe('decideReview', () => {
  it('waits for the second completed calculation', () => {
    expect(decideReview({ calculations: 1, alreadyRequested: false, msSinceFullScreenAd: longAgo })).toBe('wait');
    expect(decideReview({ calculations: 2, alreadyRequested: false, msSinceFullScreenAd: longAgo })).toBe('request');
  });

  it('asks only once per install', () => {
    expect(decideReview({ calculations: 5, alreadyRequested: true, msSinceFullScreenAd: longAgo })).toBe('never');
  });

  it('does not ask right after a full-screen ad, but tries again next time', () => {
    expect(decideReview({ calculations: 2, alreadyRequested: false, msSinceFullScreenAd: 5_000 })).toBe('wait');
    expect(decideReview({ calculations: 3, alreadyRequested: false, msSinceFullScreenAd: AD_QUIET_PERIOD_MS })).toBe('request');
  });
});
