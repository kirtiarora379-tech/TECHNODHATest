import type { LoginCredentials } from '../types/auth';

export type LoginErrors = Partial<Record<keyof LoginCredentials, string>>;

export function validateLogin({
  username,
  password,
}: LoginCredentials): LoginErrors {
  const errors: LoginErrors = {};
  if (!username.trim()) {
    errors.username = 'Enter your username.';
  }
  if (!password.trim()) {
    errors.password = 'Enter your password.';
  }
  return errors;
}
