module.exports = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  preset: '@react-native/jest-preset',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|immer|react-redux|redux|redux-thunk|reselect)/)',
  ],
};
