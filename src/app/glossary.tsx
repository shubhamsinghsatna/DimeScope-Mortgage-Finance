import { Fragment, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { AdBanner } from '@/components/ads/AdBanner';
import { NativeAdCard } from '@/components/ads/NativeAdCard';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Screen } from '@/components/ui/Screen';
import { GLOSSARY } from '@/features/glossary/glossary';
import { useTheme } from '@/theme/ThemeProvider';

export default function GlossaryScreen() {
  const { colors, spacing, radius, typography } = useTheme();
  const [q, setQ] = useState('');
  const terms = GLOSSARY.filter((t) => !q || `${t.term} ${t.definition}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.term.localeCompare(b.term));
  return (
    <Screen edges={['bottom']}>
      <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: spacing.lg, marginTop: spacing.lg }]}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search terms" placeholderTextColor={colors.textMuted} accessibilityLabel="Search glossary" style={[typography.body, styles.flex, { color: colors.text, marginLeft: spacing.sm }]} />
      </View>
      {terms.map((t, i) => (
        <Fragment key={t.id}>
          <Card style={{ gap: spacing.xs }}>
            <AppText variant="subheading" accessibilityRole="header">
              {t.term}
            </AppText>
            <AppText color="secondary">{t.definition}</AppText>
          </Card>
          {i === 4 ? <AdBanner placement="glossary" /> : null}
          {i === 14 ? <NativeAdCard /> : null}
        </Fragment>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, box: { minHeight: 48, flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth } });
