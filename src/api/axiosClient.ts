import axios, { type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL, AUTH_PATHS } from '../constants/api';
import {
  clearSession,
  getSession,
  requireCurrentSession,
  saveTokens,
  SessionEndedError,
} from '../services/session';
import type { RefreshRequest, SessionTokens } from '../types/auth';

const options = {
  baseURL: API_BASE_URL,
  timeout: 10000,
  withCredentials: false,
  allowAbsoluteUrls: false,
};

export const publicClient = axios.create(options);
export const authorizedClient = axios.create(options);

interface AuthorizedConfig extends InternalAxiosRequestConfig {
  sessionGeneration?: number;
  retried?: boolean;
}

let refresh: { generation: number; promise: Promise<void> } | undefined;
let onInvalidSession: (cleanup: Promise<void>) => void = () => {};

export function setInvalidSessionHandler(handler: typeof onInvalidSession) {
  onInvalidSession = handler;
}

function invalidate(generation: number) {
  requireCurrentSession(generation);
  const cleanup = clearSession();
  onInvalidSession(cleanup);
  return cleanup;
}

function refreshSession(generation: number, refreshToken: string) {
  if (refresh?.generation === generation) {
    return refresh.promise;
  }

  const promise = (async () => {
    try {
      const { data } = await publicClient.post<SessionTokens>(
        AUTH_PATHS.refresh,
        { refreshToken } satisfies RefreshRequest,
      );
      const { accessToken, refreshToken: nextRefreshToken } = data;
      await saveTokens(
        { accessToken, refreshToken: nextRefreshToken },
        generation,
      );
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 400 || status === 401 || status === 403) {
        await invalidate(generation);
        throw new SessionEndedError();
      }
      throw error;
    }
  })().finally(() => {
    if (refresh?.promise === promise) {
      refresh = undefined;
    }
  });
  refresh = { generation, promise };
  return promise;
}

authorizedClient.interceptors.request.use((config: AuthorizedConfig) => {
  const session = getSession();
  config.sessionGeneration ??= session.generation;
  requireCurrentSession(config.sessionGeneration);
  if (!session.tokens) {
    throw new SessionEndedError();
  }
  config.headers.set('Authorization', `Bearer ${session.tokens.accessToken}`);
  return config;
});

authorizedClient.interceptors.response.use(
  undefined,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 401) {
      throw error;
    }
    const config: AuthorizedConfig | undefined = error.config;
    const { generation, tokens } = getSession();
    if (!config || !tokens || config.sessionGeneration !== generation) {
      throw new SessionEndedError();
    }

    if (config.retried) {
      await invalidate(generation);
      throw new SessionEndedError();
    }

    config.retried = true;
    // A delayed 401 may belong to a request sent before a concurrent refresh.
    if (
      config.headers.get('Authorization') === `Bearer ${tokens.accessToken}`
    ) {
      await refreshSession(generation, tokens.refreshToken);
    }
    requireCurrentSession(generation);
    return authorizedClient.request(config);
  },
);
