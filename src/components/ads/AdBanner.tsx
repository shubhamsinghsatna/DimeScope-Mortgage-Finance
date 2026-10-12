import { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { adUnitId } from '@/services/ads/adConfig';
import { loadAdsModule, recordPlacementEvent, requestOptions, useAdsState } from '@/services/ads/adService';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * Anchored adaptive banner placed in its own clearly labeled block, away from
 * inputs and primary buttons. Renders nothing when ads are unavailable or fail.
 */
export const AdBanner = memo(function AdBanner({ placement }: { placement: string }) {
  const { colors, spacing } = useTheme();
  const ready = useAdsState((s) => s.status === 'ready' && s.canRequestAds);
  const npa = useAdsState((s) => s.limitPersonalization || s.consentDeniedPersonalization);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const mod = loadAdsModule();
  const unit = adUnitId('banner');
  if (!ready || !mod || !unit || failed) return null;
  const { BannerAd, BannerAdSize } = mod;
  return (
    <View style={[styles.wrap, { marginVertical: spacing.sm, minHeight: loaded ? undefined : 66 }]} accessibilityLabel="Advertisement">
      <AppText variant="micro" color="muted" style={styles.label}>
        ADVERTISEMENT
      </AppText>
      <View style={[styles.slot, { borderColor: colors.border }]}>
        <BannerAd
          key={npa ? 'npa' : 'pa'}
          unitId={unit}
          size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
          requestOptions={requestOptions()}
          onAdLoaded={() => {
            setLoaded(true);
            recordPlacementEvent(placement, 'loaded');
          }}
          onAdFailedToLoad={() => {
            setFailed(true);
            recordPlacementEvent(placement, 'failed');
          }}
          onAdImpression={() => recordPlacementEvent(placement, 'impression')}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', alignSelf: 'stretch' },
  label: { marginBottom: 4 },
  slot: { alignItems: 'center', alignSelf: 'stretch', overflow: 'hidden' },
});
