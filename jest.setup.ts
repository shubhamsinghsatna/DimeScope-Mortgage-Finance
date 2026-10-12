// Global Jest setup. Native modules that have no JS implementation are mocked here.
jest.mock('expo-crypto', () => ({
  randomUUID: () => (require('node:crypto') as typeof import('node:crypto')).randomUUID(),
}));

// The native SQLite module is unavailable in Jest; tests inject a node:sqlite database via setDbForTesting().
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: () => Promise.reject(new Error('Use setDbForTesting() in tests')),
}));

// Reanimated 4 runs on react-native-worklets; both provide official JS mocks.
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'));
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));
