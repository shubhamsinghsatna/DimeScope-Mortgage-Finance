/** Ask for a store review after this many completed calculations. */
export const CALCULATIONS_BEFORE_REVIEW = 2;

/** A full-screen ad started this recently may still be on screen: wait for the next calculation. */
export const AD_QUIET_PERIOD_MS = 60_000;

export type ReviewDecision = 'request' | 'wait' | 'never';

/**
 * Whether to request the store review card now.
 *   never:   it was already requested once on this install.
 *   wait:    not enough calculations yet, or a full-screen ad just played.
 *   request: show it.
 */
export function decideReview(state: { calculations: number; alreadyRequested: boolean; msSinceFullScreenAd: number }): ReviewDecision {
  if (state.alreadyRequested) return 'never';
  if (state.calculations < CALCULATIONS_BEFORE_REVIEW) return 'wait';
  if (state.msSinceFullScreenAd < AD_QUIET_PERIOD_MS) return 'wait';
  return 'request';
}
