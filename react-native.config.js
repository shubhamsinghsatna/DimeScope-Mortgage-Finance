// DimeScope 1.x ships without ads: keep the AdMob SDK out of the native build unless
// ADS_ENABLED=true (must match app.config.ts). Without this, the linked SDK would
// crash at launch because no AdMob App ID is configured.
const adsEnabled = process.env.ADS_ENABLED === 'true';

module.exports = {
  dependencies: adsEnabled
    ? {}
    : {
        'react-native-google-mobile-ads': {
          platforms: { android: null, ios: null },
        },
      },
};
