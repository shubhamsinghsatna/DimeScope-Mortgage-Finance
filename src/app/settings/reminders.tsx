import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChipGroup, ListRow, SectionHeader, ToggleRow } from '@/components/ui/Controls';
import { Dialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { toast } from '@/components/ui/Toast';
import type { Reminder, ReminderKind } from '@/database/repositories/planning';
import { CountField } from '@/features/planning/PlanningFields';
import { listReminders, removeReminder, saveReminder } from '@/services/notifications/reminders';
import { formatDate } from '@/domain/formatting/format';
import { useTheme } from '@/theme/ThemeProvider';

const PRESETS: { kind: ReminderKind; title: string; description: string }[] = [
  { kind: 'savingsGoal', title: 'Savings goal check-in', description: 'Monthly reminder to update your goals' },
  { kind: 'budgetReview', title: 'Budget review', description: 'Monthly reminder to review spending' },
  { kind: 'debtReview', title: 'Debt payoff review', description: 'Monthly reminder to check your payoff plan' },
  { kind: 'bill', title: 'Recurring bill', description: 'Monthly reminder for a bill you choose' },
];

export default function RemindersScreen() {
  const { spacing } = useTheme();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [draft, setDraft] = useState<{ kind: ReminderKind; title: string; day: number; hour: number } | null>(null);

  const load = useCallback(() => {
    listReminders()
      .then(setReminders)
      .catch(() => setReminders([]));
  }, []);
  useFocusEffect(load);

  const create = async () => {
    if (!draft) return;
    const day = Math.min(28, Math.max(1, Math.round(draft.day || 1)));
    const hour = Math.min(23, Math.max(0, Math.round(draft.hour || 9)));
    const r = await saveReminder({ kind: draft.kind, title: draft.title, schedule: { type: 'monthly', day, hour, minute: 0 }, enabled: true });
    setDraft(null);
    load();
    toast(r.ok ? 'Reminder scheduled' : r.reason ?? 'Reminder could not be scheduled.', r.ok ? 'success' : 'error');
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Reminders' }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        Reminders are scheduled on this device. DimeScope asks for notification permission only when you turn one on.
      </AppText>
      <SectionHeader title="Add a reminder" />
      <Card padded={false}>
        {PRESETS.map((p) => (
          <ListRow key={p.kind} icon="bell" title={p.title} subtitle={p.description} onPress={() => setDraft({ kind: p.kind, title: p.title, day: 1, hour: 9 })} />
        ))}
      </Card>
      <SectionHeader title="Your reminders" />
      {reminders.length === 0 ? (
        <AppText color="muted">No reminders yet.</AppText>
      ) : (
        reminders.map((r) => (
          <Card key={r.id} style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong">{r.title}</AppText>
                <AppText variant="caption" color="muted">
                  {r.schedule.type === 'monthly' ? `Monthly on day ${r.schedule.day} at ${r.schedule.hour}:00` : `On ${formatDate(r.schedule.date ?? '')} at ${r.schedule.hour}:00`}
                </AppText>
              </View>
              <IconButton
                icon="trash"
                size={18}
                label={`Delete ${r.title}`}
                onPress={async () => {
                  await removeReminder(r);
                  load();
                }}
              />
            </View>
            <ToggleRow
              label="Enabled"
              value={r.enabled}
              onChange={async (on) => {
                const res = await saveReminder({ ...r, enabled: on });
                if (!res.ok && res.reason) toast(res.reason, 'error');
                load();
              }}
            />
          </Card>
        ))
      )}
      <Dialog
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.title ?? 'Reminder'}
        actions={
          <>
            <Button label="Cancel" variant="ghost" compact onPress={() => setDraft(null)} />
            <Button label="Turn on" compact onPress={() => void create()} />
          </>
        }
      >
        {draft ? (
          <View style={{ gap: spacing.md }}>
            <CountField label="Day of month (1–28)" value={draft.day} onChange={(day) => setDraft({ ...draft, day })} />
            <ChipGroup label="Time" value={String(draft.hour)} onChange={(h) => setDraft({ ...draft, hour: Number(h) })} options={[8, 9, 12, 18, 20].map((h) => ({ value: String(h), label: h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM` }))} />
          </View>
        ) : null}
      </Dialog>
    </Screen>
  );
}
