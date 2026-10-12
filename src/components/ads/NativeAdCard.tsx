import { Image, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { adUnitId } from '@/services/ads/adConfig';
import { loadAdsModule, requestOptions, useAdsState } from '@/services/ads/adService';
import { useTheme } from '@/theme/ThemeProvider';

const mod = loadAdsModule();

/**
 * Native ad shown between clearly separated browsing sections. It is visibly
 * labeled "Ad" and styled differently from calculator cards.
 */
function NativeAdInner({ unit }: { unit: string }) {
  const { colors, radius, spacing } = useTheme();
  const ads = mod!;
  const { nativeAd, status } = ads.useNativeAd({ adUnitId: unit, requestOptions: requestOptions() });
  if (status !== 'loaded' || !nativeAd) return null;
  const { NativeAdView, NativeAsset, NativeAssetType, NativeMediaView } = ads;
  return (
    <NativeAdView nativeAd={nativeAd} style={[styles.card, { backgroundColor: colors.surfaceAlt, borderRadius: radius.lg, padding: spacing.md, borderColor: colors.borderStrong }]}>
      <View style={[styles.row, { gap: spacing.sm }]}>
        <View style={[styles.badge, { backgroundColor: colors.warning, borderRadius: 4 }]}>
          <AppText variant="micro" style={{ color: colors.onPrimary }}>
            Ad
          </AppText>
        </View>
        {nativeAd.advertiser ? (
          <NativeAsset assetType={NativeAssetType.ADVERTISER}>
            <AppText variant="caption" color="muted" numberOfLines={1}>
              {nativeAd.advertiser}
            </AppText>
          </NativeAsset>
        ) : null}
      </View>
      <View style={[styles.row, { gap: spacing.md, marginTop: spacing.sm }]}>
        {nativeAd.icon ? (
          <NativeAsset assetType={NativeAssetType.ICON}>
            <Image source={{ uri: nativeAd.icon.url }} style={styles.icon} accessibilityIgnoresInvertColors />
          </NativeAsset>
        ) : null}
        <View style={styles.flex}>
          <NativeAsset assetType={NativeAssetType.HEADLINE}>
            <AppText variant="bodyStrong" numberOfLines={2}>
              {nativeAd.headline}
            </AppText>
          </NativeAsset>
          {nativeAd.body ? (
            <NativeAsset assetType={NativeAssetType.BODY}>
              <AppText variant="caption" color="secondary" numberOfLines={2}>
                {nativeAd.body}
              </AppText>
            </NativeAsset>
          ) : null}
        </View>
      </View>
      {nativeAd.mediaContent ? <NativeMediaView style={[styles.media, { borderRadius: radius.md, marginTop: spacing.sm }]} resizeMode="cover" /> : null}
      {nativeAd.callToAction ? (
        <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
          <AppText variant="label" color="primary" style={{ marginTop: spacing.sm }}>
            {nativeAd.callToAction}
          </AppText>
        </NativeAsset>
      ) : null}
    </NativeAdView>
  );
}

export function NativeAdCard() {
  const ready = useAdsState((s) => s.status === 'ready' && s.canRequestAds);
  const unit = adUnitId('native');
  if (!mod || !ready || !unit) return null;
  return <NativeAdInner unit={unit} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center' },
  badge: { paddingHorizontal: 6, paddingVertical: 2 },
  icon: { width: 44, height: 44, borderRadius: 8 },
  media: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden' },
});
