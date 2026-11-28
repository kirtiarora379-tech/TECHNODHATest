import axios from 'axios';
import { SecureStorageError } from '../services/secureStorage';
import { SessionEndedError } from '../services/session';

export function getAuthError(error: unknown, signingIn = false): string {
  if (error instanceof SecureStorageError) {
    return error.message;
  }
  if (error instanceof SessionEndedError) {
    return 'Your session ended. Please sign in again.';
  }
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!status) {
      return 'Could not reach the sign-in service. Check your connection and try again.';
    }
    if (signingIn && (status === 400 || status === 401 || status === 403)) {
      return 'The username or password is incorrect.';
    }
    if (status === 429 || status >= 500) {
      return 'The sign-in service is temporarily unavailable. Please try again.';
    }
  }
  return 'Something went wrong. Please try again.';
}
