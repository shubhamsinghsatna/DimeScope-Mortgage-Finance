import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Firebase (Analytics + Remote Config) is linked only in Android builds made with a
 * google-services.json (GOOGLE_SERVICES_JSON, see app.config.ts). Everywhere else
 * (Expo Go, web, iOS, tests, builds without the file) every Firebase call is a no-op.
 */
export const firebaseAvailable =
  Platform.OS === 'android' &&
  Constants.executionEnvironment !== 'storeClient' &&
  (Constants.expoConfig?.extra as { firebaseEnabled?: unknown } | undefined)?.firebaseEnabled === true;
