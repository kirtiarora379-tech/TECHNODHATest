import * as Keychain from 'react-native-keychain';
import type { SessionTokens } from '../types/auth';

const options = { service: 'com.technodhatest.auth' };

export class SecureStorageError extends Error {
  constructor() {
    super('Secure sign-in data could not be accessed. Please try again.');
  }
}

function isTokenPair(value: unknown): value is SessionTokens {
  return (
    typeof value === 'object' &&
    value !== null &&
    'accessToken' in value &&
    typeof value.accessToken === 'string' &&
    value.accessToken.length > 0 &&
    'refreshToken' in value &&
    typeof value.refreshToken === 'string' &&
    value.refreshToken.length > 0
  );
}

export const secureStorage = {
  async save(tokens: SessionTokens) {
    try {
      const saved = await Keychain.setGenericPassword(
        'session',
        JSON.stringify(tokens),
        options,
      );
      if (!saved) {
        throw new SecureStorageError();
      }
    } catch {
      throw new SecureStorageError();
    }
  },

  async read(): Promise<SessionTokens | null> {
    let entry: Awaited<ReturnType<typeof Keychain.getGenericPassword>>;
    try {
      entry = await Keychain.getGenericPassword(options);
    } catch {
      throw new SecureStorageError();
    }

    if (!entry) {
      return null;
    }
    try {
      const value: unknown = JSON.parse(entry.password);
      if (isTokenPair(value)) {
        return value;
      }
    } catch {
      // An unreadable token record is discarded below.
    }
    await secureStorage.clear();
    return null;
  },

  async clear() {
    try {
      const cleared = await Keychain.resetGenericPassword(options);
      if (!cleared && (await Keychain.hasGenericPassword(options))) {
        throw new SecureStorageError();
      }
    } catch {
      throw new SecureStorageError();
    }
  },
};
