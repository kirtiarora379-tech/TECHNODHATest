import { configureStore } from '@reduxjs/toolkit';
import {
  AxiosError,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import * as keychain from 'react-native-keychain';
import { authorizedClient, publicClient } from '../src/api/axiosClient';
import { AUTH_PATHS } from '../src/constants/api';
import { cartDraft } from '../src/services/cartDraft';
import { secureStorage } from '../src/services/secureStorage';
import { persistCart, rootReducer, store } from '../src/store';
import auth, {
  login,
  logout,
  restoreSession,
} from '../src/store/slices/authSlice';
import { changeQuantity } from '../src/store/slices/cartSlice';
import { catalogRevalidated } from '../src/store/slices/productSlice';
import { validateLogin } from '../src/utils/validation';

jest.mock('react-native-keychain', () => {
  let stored: string | undefined;
  return {
    setGenericPassword: jest.fn(async (_: string, value: string) => {
      stored = value;
      return { service: 'test', storage: 'test' };
    }),
    getGenericPassword: jest.fn(async () =>
      stored ? { username: 'session', password: stored } : false,
    ),
    resetGenericPassword: jest.fn(async () => {
      stored = undefined;
      return true;
    }),
  };
});

const originalTokens = {
  accessToken: 'original-access',
  refreshToken: 'original-refresh',
};
const refreshedTokens = {
  accessToken: 'updated-access',
  refreshToken: 'updated-refresh',
};
const user = {
  id: 1,
  firstName: 'Test',
  lastName: 'User',
  username: 'example',
  email: 'test@example.com',
};
const credentials = { username: user.username, password: 'test-password' };

function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
): AxiosResponse {
  return { config, data, status, statusText: '', headers: {} };
}

function httpError(config: InternalAxiosRequestConfig, status: number): never {
  throw new AxiosError(
    'Request failed',
    undefined,
    config,
    undefined,
    response(config, {}, status),
  );
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

const publicAdapter = jest.fn(async (config: InternalAxiosRequestConfig) =>
  response(config, originalTokens),
);
const authorizedAdapter = jest.fn(async (config: InternalAxiosRequestConfig) =>
  response(config, user),
);

beforeEach(async () => {
  await store.dispatch(logout());
  jest.clearAllMocks();
  publicClient.defaults.adapter = publicAdapter;
  authorizedClient.defaults.adapter = authorizedAdapter;
});

test('rejects blank and whitespace-only fields', () => {
  expect(validateLogin({ username: '', password: '   ' })).toEqual({
    username: 'Enter your username.',
    password: 'Enter your password.',
  });
});

test('signs in once, attaches a bearer token, and keeps secrets out of Redux', async () => {
  const attempt = store.dispatch(login(credentials));
  const duplicate = await store.dispatch(login(credentials));
  const result = await attempt;
  expect(duplicate.meta).toMatchObject({ condition: true });
  expect(publicAdapter).toHaveBeenCalledTimes(1);
  expect(authorizedAdapter.mock.calls[0][0].headers.get('Authorization')).toBe(
    'Bearer original-access',
  );
  expect(store.getState().auth.user).toEqual(user);
  expect(await secureStorage.read()).toEqual(originalTokens);
  for (const secret of [
    credentials.password,
    originalTokens.accessToken,
    originalTokens.refreshToken,
  ]) {
    expect(JSON.stringify([result, store.getState()])).not.toContain(secret);
  }
  await store.dispatch(logout());
  expect(store.getState().auth.user).toBeNull();
  expect(await secureStorage.read()).toBeNull();
});

test('reports invalid credentials without storing a session', async () => {
  publicAdapter.mockImplementationOnce(async config => httpError(config, 400));
  await store.dispatch(login(credentials));
  expect(store.getState().auth).toMatchObject({
    operation: 'idle',
    user: null,
    error: 'The username or password is incorrect.',
  });
  expect(await secureStorage.read()).toBeNull();
});

test('preserves stored tokens during a temporary startup failure and restores on retry', async () => {
  await secureStorage.save(originalTokens);
  const freshStore = configureStore({ reducer: { auth } });
  authorizedAdapter.mockRejectedValueOnce(
    new AxiosError('Network Error', 'ERR_NETWORK'),
  );
  await freshStore.dispatch(restoreSession());
  expect(freshStore.getState().auth.initialization).toBe('failed');
  expect(await secureStorage.read()).toEqual(originalTokens);
  await freshStore.dispatch(restoreSession());
  expect(freshStore.getState().auth).toMatchObject({
    initialization: 'ready',
    user,
  });
});

test('shares one refresh across concurrent 401s and retries with the new bearer token', async () => {
  await store.dispatch(login(credentials));
  const started = deferred();
  const finish = deferred();
  publicAdapter.mockImplementationOnce(async config => {
    started.resolve();
    await finish.promise;
    return response(config, refreshedTokens);
  });
  const expired = async (config: InternalAxiosRequestConfig) =>
    httpError(config, 401);
  authorizedAdapter
    .mockImplementationOnce(expired)
    .mockImplementationOnce(expired);
  const requests = Promise.all([
    authorizedClient.get(AUTH_PATHS.me),
    authorizedClient.get(AUTH_PATHS.me),
  ]);
  await started.promise;
  finish.resolve();
  await requests;

  expect(
    publicAdapter.mock.calls.filter(
      ([config]) => config.url === AUTH_PATHS.refresh,
    ),
  ).toHaveLength(1);
  expect(
    authorizedAdapter.mock.calls
      .slice(-2)
      .map(([config]) => config.headers.get('Authorization')),
  ).toEqual(['Bearer updated-access', 'Bearer updated-access']);
  expect(await secureStorage.read()).toEqual(refreshedTokens);
});

test('clears the session when the refresh token is rejected', async () => {
  await store.dispatch(login(credentials));
  authorizedAdapter.mockImplementationOnce(async config =>
    httpError(config, 401),
  );
  publicAdapter.mockImplementationOnce(async config => httpError(config, 403));
  await expect(authorizedClient.get(AUTH_PATHS.me)).rejects.toThrow();
  expect(store.getState().auth).toMatchObject({
    user: null,
    operation: 'idle',
  });
  expect(await secureStorage.read()).toBeNull();
});

test('prevents an in-flight refresh from persisting a session after logout', async () => {
  await store.dispatch(login(credentials));
  const started = deferred();
  const finish = deferred();
  publicAdapter.mockImplementationOnce(async config => {
    started.resolve();
    await finish.promise;
    return response(config, refreshedTokens);
  });
  authorizedAdapter.mockImplementationOnce(async config =>
    httpError(config, 401),
  );
  await Promise.all([
    expect(authorizedClient.get(AUTH_PATHS.me)).rejects.toThrow(),
    (async () => {
      await started.promise;
      await store.dispatch(logout());
      finish.resolve();
    })(),
  ]);
  expect(keychain.setGenericPassword).toHaveBeenCalledTimes(1);
  expect(await secureStorage.read()).toBeNull();
  expect(store.getState().auth.user).toBeNull();
});

test('keeps the session when refresh fails temporarily', async () => {
  await store.dispatch(login(credentials));
  authorizedAdapter.mockImplementationOnce(async config =>
    httpError(config, 401),
  );
  publicAdapter.mockRejectedValueOnce(
    new AxiosError('Network Error', 'ERR_NETWORK'),
  );
  await expect(authorizedClient.get(AUTH_PATHS.me)).rejects.toThrow(
    'Network Error',
  );
  expect(await secureStorage.read()).toEqual(originalTokens);
  expect(store.getState().auth.user).toEqual(user);
});

test('restores unbooked quantities after restart and discards them on sign-out', async () => {
  await store.dispatch(login(credentials)).unwrap();
  const product = {
    id: 15,
    title: 'Test product',
    price: 1,
    thumbnail: '',
    stock: 3,
  };
  store.dispatch(catalogRevalidated([product]));
  store.dispatch(changeQuantity(product.id, 1));
  store.dispatch(changeQuantity(product.id, 1));

  const restarted = configureStore({
    reducer: rootReducer,
    middleware: getDefaultMiddleware =>
      getDefaultMiddleware().concat(persistCart),
  });
  await restarted.dispatch(restoreSession()).unwrap();
  expect(restarted.getState().cart).toEqual({ [product.id]: 2 });
  expect(await cartDraft.load(user.id + 1)).toEqual({});

  restarted.dispatch(catalogRevalidated([product]));
  restarted.dispatch(changeQuantity(product.id, -1));
  await restarted.dispatch(logout()).unwrap();
  expect(await cartDraft.load(user.id)).toEqual({});
  await restarted.dispatch(login(credentials)).unwrap();
  expect(restarted.getState().cart).toEqual({});
});
