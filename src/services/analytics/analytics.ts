import { firebaseAvailable } from '@/services/firebase/firebaseAvailability';

type AnalyticsModule = typeof import('@react-native-firebase/analytics');

/**
 * Google Analytics for Firebase — the only module that talks to the Analytics SDK.
 *
 * Privacy rules:
 *   - Collection starts OFF (firebase.json) and is switched on only while the user's
 *     "Share usage analytics" setting is on.
 *   - Consent mode starts DENIED (firebase.json). adService grants storage only after the
 *     Google consent message (UMP) allows it, so EEA/UK users who decline are not tracked.
 *   - Events describe what was used (screen, calculator id, export format), never the
 *     numbers, names or notes a user enters. Don't add params that could carry them.
 *   - No advertising ID collection (firebase.json).
 * Every call fails soft: no Firebase, offline, or an SDK error never affects the app.
 */

let cached: AnalyticsModule | null | undefined;

function load(): AnalyticsModule | null {
  if (cached !== undefined) return cached;
  if (!firebaseAvailable) {
    cached = null;
    return cached;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('@react-native-firebase/analytics') as AnalyticsModule;
  } catch {
    cached = null;
  }
  return cached;
}

/** Whether this build can send analytics at all (Settings shows the switch only then). */
export const analyticsAvailable = firebaseAvailable;

/** Applies the user's "Share usage analytics" setting. */
export async function setAnalyticsEnabled(enabled: boolean): Promise<void> {
  const mod = load();
  if (!mod) return;
  try {
    await mod.setAnalyticsCollectionEnabled(mod.getAnalytics(), enabled);
  } catch {
    // ignore
  }
}

export interface AnalyticsConsent {
  analyticsStorage: boolean;
  adStorage: boolean;
  adUserData: boolean;
  adPersonalization: boolean;
}

/** Google consent mode, derived from the UMP consent result (see adService). */
export async function applyAnalyticsConsent(consent: AnalyticsConsent): Promise<void> {
  const mod = load();
  if (!mod) return;
  try {
    await mod.setConsent(mod.getAnalytics(), {
      analytics_storage: consent.analyticsStorage,
      ad_storage: consent.adStorage,
      ad_user_data: consent.adUserData,
      ad_personalization: consent.adPersonalization,
    });
  } catch {
    // ignore
  }
}

export type AnalyticsEvent =
  | { name: 'calculator_view'; params: { calculator_id: string } }
  | { name: 'calculation_saved'; params: { calculator_id: string } }
  | { name: 'export_completed'; params: { format: 'pdf' | 'csv' } }
  | { name: 'update_prompt_shown'; params: { kind: 'required' | 'optional' } }
  | { name: 'update_prompt_action'; params: { kind: 'required' | 'optional'; action: 'update' | 'later' } }
  | { name: 'review_requested'; params: { calculations: number } };

/** Logs one of the app's known events. */
export function track(event: AnalyticsEvent): void {
  const mod = load();
  if (!mod) return;
  try {
    mod.logEvent(mod.getAnalytics(), event.name, event.params);
  } catch {
    // ignore
  }
}

const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,}|\d{4,})$/i;

/** Route path → screen name, with record ids replaced so no saved item is identifiable. */
export function screenNameForPath(pathname: string): string {
  const name = pathname
    .split('/')
    .map((segment) => (ID_SEGMENT.test(segment) ? ':id' : segment))
    .join('/');
  return (name.length > 1 ? name : '/').slice(0, 100);
}

let lastScreen: string | null = null;

/** Logs a screen view when the route changes. */
export function trackScreen(pathname: string): void {
  const mod = load();
  if (!mod) return;
  const screen = screenNameForPath(pathname);
  if (screen === lastScreen) return;
  lastScreen = screen;
  void mod.logScreenView(mod.getAnalytics(), { screen_name: screen, screen_class: screen }).catch(() => undefined);
}
