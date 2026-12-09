import Storage from 'expo-sqlite/kv-store';
import * as StoreReview from 'expo-store-review';
import { Platform } from 'react-native';

import { msSinceFullScreenAd } from '@/services/ads/fullScreenAds';
import { track } from '@/services/analytics/analytics';

import { decideReview } from './reviewDecision';

/**
 * In-app store review (Google Play In-App Review via expo-store-review).
 *
 * A "completed calculation" is a calculator visit where the user changed an input and got
 * a valid result (or saved it). After the second one, the review card is requested once,
 * when the user leaves the calculator, never while they are typing, and never right after
 * a full-screen ad. Google Play decides whether the card actually appears (it limits how
 * often a user sees it) and never tells the app what the user did, so the app only asks once.
 */

const COUNT_KEY = 'storeReview.completedCalculations';
const REQUESTED_KEY = 'storeReview.requested';
// Let the back navigation finish before the review card slides up.
const REQUEST_DELAY_MS = 700;

let busy = false;

export async function recordCompletedCalculation(): Promise<void> {
  if (Platform.OS === 'web' || busy) return;
  busy = true;
  try {
    const alreadyRequested = (await Storage.getItem(REQUESTED_KEY)) === '1';
    if (alreadyRequested) return;
    const calculations = (Number(await Storage.getItem(COUNT_KEY)) || 0) + 1;
    await Storage.setItem(COUNT_KEY, String(calculations));
    if (decideReview({ calculations, alreadyRequested, msSinceFullScreenAd: msSinceFullScreenAd() }) !== 'request') return;
    if (!(await StoreReview.isAvailableAsync()) || !(await StoreReview.hasAction())) return;
    await Storage.setItem(REQUESTED_KEY, '1');
    track({ name: 'review_requested', params: { calculations } });
    setTimeout(() => {
      StoreReview.requestReview().catch(() => undefined);
    }, REQUEST_DELAY_MS);
  } catch {
    // Reviews are optional; never affect the app.
  } finally {
    busy = false;
  }
}
