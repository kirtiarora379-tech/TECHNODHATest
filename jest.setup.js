const { jest: jestRuntime } = require('@jest/globals');

jestRuntime.mock('@react-native-async-storage/async-storage', () =>
  jestRuntime.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
