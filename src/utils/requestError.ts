import axios from 'axios';

export function getRequestError(error: unknown, fallback: string) {
  if (axios.isAxiosError(error) && !error.response) {
    return 'Could not reach DummyJSON. Check your connection and try again.';
  }
  return fallback;
}
