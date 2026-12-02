// Global Jest setup. Native modules that have no JS implementation are mocked here.
jest.mock('expo-crypto', () => ({
  randomUUID: () => (require('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

// The native SQLite module is unavailable in Jest; tests inject a node:sqlite database via setDbForTesting().
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: () => Promise.reject(new Error('Use setDbForTesting() in tests')),
}));

// Reanimated 4 runs on react-native-worklets, which ships an official JS mock.
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));

// Reanimated 4.7.1 (pinned by Expo SDK 58) throws on import from its own `react-native-reanimated/mock`
// ("setCSSEventHandler is not available in JSReanimated"). The app only uses Animated.View with
// entering/exiting layout animations, so a minimal stand-in is enough. Revisit when Expo bumps Reanimated.
jest.mock('react-native-reanimated', () => {
  const RN = require('react-native') as typeof import('react-native');
  // Layout-animation builders are chainable (FadeIn.duration(200).delay(50)…); every call returns the builder.
  const builder: object = new Proxy(() => builder, { get: () => () => builder });
  const Animated = { View: RN.View, Text: RN.Text, ScrollView: RN.ScrollView, Image: RN.Image, createAnimatedComponent: <T,>(c: T) => c };
  return { __esModule: true, default: Animated, ...Animated, FadeIn: builder, FadeOut: builder, FadeInDown: builder, FadeOutDown: builder };
});
