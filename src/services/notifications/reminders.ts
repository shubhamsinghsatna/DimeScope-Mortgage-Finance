import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { type Reminder, type ReminderSchedule, deleteReminder, listReminders, upsertReminder } from '@/database/repositories/planning';
import { parseISODate } from '@/domain/math/dates';

/**
 * Optional local reminders. Permission is requested only when the user turns a
 * reminder on — never at startup. Notifications are scheduled on-device; no push
 * service or server is involved.
 */

const CHANNEL_ID = 'reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldPlaySound: false, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
});

async function ensureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'Reminders', importance: AndroidImportance.DEFAULT });
  }
}

export type PermissionResult = 'granted' | 'denied' | 'unavailable';

export async function requestReminderPermission(): Promise<PermissionResult> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return 'granted';
    if (!current.canAskAgain) return 'denied';
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

function trigger(s: ReminderSchedule): Notifications.NotificationTriggerInput | null {
  if (s.type === 'monthly') {
    return { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day: Math.min(28, Math.max(1, s.day ?? 1)), hour: s.hour, minute: s.minute, channelId: CHANNEL_ID };
  }
  if (!s.date) return null;
  const { year, month, day } = parseISODate(s.date);
  const when = new Date(year, month - 1, day, s.hour, s.minute);
  if (when.getTime() <= Date.now()) return null;
  return { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID };
}

const BODY: Record<Reminder['kind'], string> = {
  savingsGoal: 'Time to check in on your savings goals.',
  budgetReview: 'Review this month’s budget in DimeScope.',
  debtReview: 'Check your debt payoff progress.',
  bill: 'A recurring bill or subscription is coming up.',
};

/** Schedule (or reschedule) a reminder and persist it. Returns false if permission is missing. */
export async function saveReminder(input: Omit<Reminder, 'id' | 'notificationId'> & { id?: string; notificationId?: string | null }): Promise<{ ok: boolean; reason?: string }> {
  if (input.notificationId) await Notifications.cancelScheduledNotificationAsync(input.notificationId).catch(() => undefined);
  let notificationId: string | null = null;
  if (input.enabled) {
    const perm = await requestReminderPermission();
    if (perm !== 'granted') {
      await upsertReminder({ ...input, enabled: false, notificationId: null });
      return { ok: false, reason: perm === 'denied' ? 'Notifications are turned off for DimeScope. You can allow them in your device settings.' : 'Reminders are not available on this device.' };
    }
    await ensureChannel();
    const t = trigger(input.schedule);
    if (!t) return { ok: false, reason: 'Choose a reminder date in the future.' };
    notificationId = await Notifications.scheduleNotificationAsync({ content: { title: input.title, body: BODY[input.kind] }, trigger: t });
  }
  await upsertReminder({ ...input, notificationId });
  return { ok: true };
}

export async function removeReminder(r: Reminder): Promise<void> {
  if (r.notificationId) await Notifications.cancelScheduledNotificationAsync(r.notificationId).catch(() => undefined);
  await deleteReminder(r.id);
}

/** Cancel every scheduled DimeScope notification (used when clearing local data). */
export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
}

/** Schedule one-time reminders three days before each subscription renewal. */
export async function scheduleSubscriptionReminders(items: { name: string; renewalDate: string }[]): Promise<{ scheduled: number; reason?: string }> {
  const perm = await requestReminderPermission();
  if (perm !== 'granted') return { scheduled: 0, reason: perm === 'denied' ? 'Notifications are turned off for DimeScope. You can allow them in your device settings.' : 'Reminders are not available on this device.' };
  await ensureChannel();
  let scheduled = 0;
  for (const item of items) {
    const { year, month, day } = parseISODate(item.renewalDate);
    const when = new Date(year, month - 1, day - 3, 9, 0);
    if (when.getTime() <= Date.now()) continue;
    const date = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
    const r = await saveReminder({ kind: 'bill', title: `${item.name} renews in 3 days`, schedule: { type: 'once', date, hour: 9, minute: 0 }, enabled: true });
    if (r.ok) scheduled += 1;
  }
  return { scheduled };
}

export { listReminders };
