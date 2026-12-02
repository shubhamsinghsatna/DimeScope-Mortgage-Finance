// Ads are on from DimeScope 1.1.0. ADS_ENABLED=false keeps the AdMob SDK out of the native
// build; this must match app.config.ts. Without this, a linked SDK with no AdMob App ID
// in the manifest would crash at launch.
const adsEnabled = process.env.ADS_ENABLED !== 'false';

module.exports = {
  dependencies: adsEnabled
    ? {}
    : {
        'react-native-google-mobile-ads': {
          platforms: { android: null, ios: null },
        },
      },
};
