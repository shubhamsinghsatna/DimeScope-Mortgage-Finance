import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import { formatDate } from '@/domain/formatting/format';
import { isValidISODate, parseISODate, todayISO, toISODate } from '@/domain/math/dates';
import { useTheme } from '@/theme/ThemeProvider';

/** Convert an ISO date to a local-midnight Date for the native picker, and back. */
const toDate = (iso: string) => {
  const { year, month, day } = parseISODate(isValidISODate(iso) ? iso : todayISO());
  return new Date(year, month - 1, day, 12);
};
const fromDate = (d: Date) => toISODate({ year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() });

export function DateInput({ value, onChange, accessibilityLabel, invalid }: { value: string; onChange: (iso: string) => void; accessibilityLabel: string; invalid?: boolean }) {
  const { colors, radius, spacing } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState<Date>(() => toDate(value));

  const open = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: toDate(value),
        mode: 'date',
        onChange: (event: DateTimePickerEvent, date?: Date) => {
          if (event.type === 'set' && date) onChange(fromDate(date));
        },
        minimumDate: new Date(1950, 0, 1),
        maximumDate: new Date(2150, 11, 31),
      });
    } else {
      setIosDraft(toDate(value));
      setIosOpen(true);
    }
  };

  return (
    <>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}, ${isValidISODate(value) ? formatDate(value) : 'not set'}`}
        accessibilityHint="Opens a date picker"
        style={[styles.box, { borderColor: invalid ? colors.error : colors.borderStrong, borderRadius: radius.md, backgroundColor: colors.surface, paddingHorizontal: spacing.md }]}
      >
        <AppText variant="number" style={styles.flex}>
          {isValidISODate(value) ? formatDate(value) : 'Choose a date'}
        </AppText>
        <Icon name="calendar" size={18} color={colors.textMuted} />
      </Pressable>
      {Platform.OS === 'ios' ? (
        <Dialog
          visible={iosOpen}
          onClose={() => setIosOpen(false)}
          title={accessibilityLabel}
          actions={
            <>
              <Button label="Cancel" variant="ghost" compact onPress={() => setIosOpen(false)} />
              <Button
                label="Done"
                compact
                onPress={() => {
                  onChange(fromDate(iosDraft));
                  setIosOpen(false);
                }}
              />
            </>
          }
        >
          <View>
            <DateTimePicker value={iosDraft} mode="date" display="inline" onChange={(_e, d) => d && setIosDraft(d)} />
          </View>
        </Dialog>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { minHeight: 52, borderWidth: 1, flexDirection: 'row', alignItems: 'center' },
});
