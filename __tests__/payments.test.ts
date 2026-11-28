import { configureStore } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { orderApi } from '../src/api/orderApi';
import { orderStorage } from '../src/services/orderStorage';
import { paymentService } from '../src/services/paymentService';
import { rootReducer, type RootState } from '../src/store';
import {
  selectCanSubmitPayment,
  selectNeedsPaymentCheck,
} from '../src/store/selectors/paymentSelectors';
import { logout } from '../src/store/slices/authSlice';
import { hydrateOrders, runPayment } from '../src/store/slices/orderSlice';
import { catalogRevalidated } from '../src/store/slices/productSlice';
import type { MockOutcome, Order } from '../src/types/order';
import { createOrder, summarizeCart } from '../src/utils/order';

jest.mock('react-native-keychain', () => ({
  resetGenericPassword: jest.fn(async () => true),
}));

const product = {
  id: 41,
  title: 'Mock item',
  thumbnail: '',
  stock: 2,
  price: 19.99,
};
const userId = 7;
const otherUser = 8;
const gateway = jest.spyOn(paymentService, 'waitForResponse');
const addCart = jest
  .spyOn(orderApi, 'create')
  .mockRejectedValue(new Error('Payment must not call the carts API'));
const write = jest.mocked(AsyncStorage.setItem);

function newOrder(owner = userId) {
  return createOrder(owner, 51, summarizeCart([product], { [product.id]: 2 }));
}

async function loadedStore(owner = userId) {
  const initial = rootReducer(undefined, { type: 'test/init' });
  const preloadedState: RootState = {
    ...initial,
    auth: {
      ...initial.auth,
      initialization: 'ready',
      user: {
        id: owner,
        username: 'demo',
        firstName: 'Demo',
        lastName: 'User',
        email: 'demo@example.com',
      },
    },
  };
  const store = configureStore({ reducer: rootReducer, preloadedState });
  await store.dispatch(hydrateOrders(owner)).unwrap();
  return store;
}

type TestStore = Awaited<ReturnType<typeof loadedStore>>;

function whenProcessing(store: TestStore, id: string) {
  if (
    store.getState().orders.items.find(order => order.id === id)
      ?.paymentStatus === 'PROCESSING'
  ) {
    return Promise.resolve();
  }
  return new Promise<void>(resolve => {
    const unsubscribe = store.subscribe(() => {
      if (
        store.getState().orders.items.find(order => order.id === id)
          ?.paymentStatus === 'PROCESSING'
      ) {
        unsubscribe();
        resolve();
      }
    });
  });
}

async function complete(
  store: TestStore,
  order: Order,
  outcome: MockOutcome,
  mode: 'pay' | 'retry' = 'pay',
) {
  const pending = store.dispatch(
    runPayment({ orderId: order.id, mode, outcome }),
  );
  await whenProcessing(store, order.id);
  await jest.advanceTimersByTimeAsync(2000);
  return pending.unwrap();
}

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.useRealTimers();
});

test('new orders are PENDING and invalid or terminal transitions are rejected', () => {
  const order = newOrder();
  expect(order).toMatchObject({ paymentStatus: 'PENDING', paymentHistory: [] });
  expect(() => paymentService.begin(order, 'retry', 'SUCCESS')).toThrow();
  expect(() =>
    paymentService.begin({ ...order, totalAmountCents: 0 }, 'pay', 'SUCCESS'),
  ).toThrow();

  const processing = paymentService.begin(order, 'pay', 'SUCCESS');
  expect(processing.paymentStatus).toBe('PROCESSING');
  expect(() => paymentService.begin(processing, 'pay', 'FAILED')).toThrow();
  const terminal = paymentService.reconcile(processing, Date.now() + 2000);
  expect(terminal.paymentStatus).toBe('SUCCESS');
  expect(paymentService.reconcile(terminal)).toBe(terminal);
  expect(() => paymentService.begin(terminal, 'pay', 'FAILED')).toThrow();
});

test.each<MockOutcome>(['SUCCESS', 'FAILED', 'CANCELLED'])(
  'stores PROCESSING before the gateway and persists %s as one attempt',
  async outcome => {
    const order = newOrder();
    await orderStorage.save(order);
    const store = await loadedStore();
    const completed = await complete(store, order, outcome);
    expect(completed.paymentStatus).toBe(outcome);
    expect(completed.paymentHistory).toHaveLength(1);
    expect(completed.paymentHistory[0]).toMatchObject({
      userId,
      currency: 'USD',
      amountCents: 3998,
      status: outcome,
      completedAt: expect.any(String),
    });
    if (outcome === 'FAILED') {
      expect(completed.paymentHistory[0].failureReason).toMatch(
        /mock gateway declined/,
      );
    }
    expect(gateway).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PROCESSING' }),
    );
    expect(await orderStorage.load(userId)).toEqual([completed]);
    expect(selectCanSubmitPayment(store.getState(), order.id, 'pay')).toBe(
      false,
    );
    expect(selectCanSubmitPayment(store.getState(), order.id, 'retry')).toBe(
      outcome === 'FAILED',
    );
  },
);

test('guards duplicate submissions and retries the same order with its original amount and previous attempt', async () => {
  const order = newOrder();
  await orderStorage.save(order);
  const store = await loadedStore();
  store.dispatch(catalogRevalidated([{ ...product, price: 900 }]));
  const first = store.dispatch(
    runPayment({ orderId: order.id, mode: 'pay', outcome: 'FAILED' }),
  );
  const duplicate = await store.dispatch(
    runPayment({ orderId: order.id, mode: 'pay', outcome: 'SUCCESS' }),
  );
  expect(duplicate.meta).toMatchObject({ condition: true });
  await whenProcessing(store, order.id);
  const persisted = await orderStorage.find(userId, order.id);
  expect(persisted?.paymentStatus).toBe('PROCESSING');
  expect(persisted?.paymentHistory).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(2000);
  const failed = await first.unwrap();
  expect(gateway).toHaveBeenCalledTimes(1);

  const paid = await complete(store, failed, 'SUCCESS', 'retry');
  expect(paid.id).toBe(order.id);
  expect(paid.items).toEqual(order.items);
  expect(paid.totalAmountCents).toBe(3998);
  expect(paid.paymentHistory.map(attempt => attempt.status)).toEqual([
    'FAILED',
    'SUCCESS',
  ]);
  expect(new Set(paid.paymentHistory.map(attempt => attempt.id)).size).toBe(2);
  expect(paid.paymentHistory[0]).toEqual(failed.paymentHistory[0]);
  expect((await loadedStore()).getState().orders.items).toEqual([paid]);
  expect(addCart).not.toHaveBeenCalled();
});

test('an interrupted attempt stays unresolved before its due time and is reconciled once after reload', async () => {
  const order = paymentService.begin(newOrder(), 'pay', 'SUCCESS');
  await orderStorage.save(order);
  const store = await loadedStore();
  const check = { orderId: order.id, mode: 'reconcile' } as const;
  expect(selectNeedsPaymentCheck(store.getState(), order.id)).toBe(true);
  expect(
    (
      await store.dispatch(
        runPayment({ orderId: order.id, mode: 'pay', outcome: 'FAILED' }),
      )
    ).meta,
  ).toMatchObject({ condition: true });
  const early = store.dispatch(runPayment(check));
  expect((await store.dispatch(runPayment(check))).meta).toMatchObject({
    condition: true,
  });
  expect(await early.unwrap()).toEqual(order);
  jest.setSystemTime(Date.now() + 2000);
  const confirmed = await store.dispatch(runPayment(check)).unwrap();
  expect(confirmed.paymentStatus).toBe('SUCCESS');
  expect(confirmed.paymentHistory[0].id).toBe(order.paymentHistory[0].id);
  expect(confirmed.paymentHistory).toHaveLength(1);
  expect((await store.dispatch(runPayment(check))).meta).toMatchObject({
    condition: true,
  });
  expect(await orderStorage.load(userId)).toEqual([confirmed]);
  expect(gateway).not.toHaveBeenCalled();
});

test.each([
  undefined,
  { attemptId: 'unknown', outcome: 'SUCCESS', resolvesAt: 123 },
])(
  'keeps a payment with missing or corrupt gateway metadata unresolved',
  async mockTransaction => {
    const order = paymentService.begin(newOrder(), 'pay', 'SUCCESS');
    order.paymentHistory[0].mockTransaction = mockTransaction;
    await orderStorage.save(order);
    const store = await loadedStore();
    await expect(
      store
        .dispatch(runPayment({ orderId: order.id, mode: 'reconcile' }))
        .unwrap(),
    ).rejects.toMatch(/could not be confirmed/);
    expect(selectNeedsPaymentCheck(store.getState(), order.id)).toBe(true);
    expect(selectCanSubmitPayment(store.getState(), order.id, 'retry')).toBe(
      false,
    );
    expect((await orderStorage.find(userId, order.id))?.paymentStatus).toBe(
      'PROCESSING',
    );
  },
);

test('a failed initial write does not start the mock gateway and requires a storage check', async () => {
  const order = newOrder();
  await orderStorage.save(order);
  const store = await loadedStore();
  write.mockRejectedValueOnce(new Error('Disk unavailable'));
  await expect(
    store
      .dispatch(
        runPayment({ orderId: order.id, mode: 'pay', outcome: 'SUCCESS' }),
      )
      .unwrap(),
  ).rejects.toMatch(/Could not save/);
  expect(gateway).not.toHaveBeenCalled();
  expect(selectCanSubmitPayment(store.getState(), order.id, 'pay')).toBe(false);
  expect(
    (await orderStorage.find(userId, order.id))?.paymentHistory,
  ).toHaveLength(0);

  await store
    .dispatch(runPayment({ orderId: order.id, mode: 'reconcile' }))
    .unwrap();
  expect(selectCanSubmitPayment(store.getState(), order.id, 'pay')).toBe(true);
});

test('checks an initial write that committed without starting a second payment', async () => {
  const order = newOrder();
  await orderStorage.save(order);
  const store = await loadedStore();
  const originalWrite = write.getMockImplementation();
  write.mockImplementationOnce(async (key, value) => {
    await originalWrite?.(key, value);
    throw new Error('Disk write result not confirmed');
  });
  await expect(
    store
      .dispatch(
        runPayment({ orderId: order.id, mode: 'pay', outcome: 'FAILED' }),
      )
      .unwrap(),
  ).rejects.toMatch(/Could not save/);
  expect(gateway).not.toHaveBeenCalled();
  const pending = await store
    .dispatch(runPayment({ orderId: order.id, mode: 'reconcile' }))
    .unwrap();
  expect(pending.paymentStatus).toBe('PROCESSING');
  expect(selectCanSubmitPayment(store.getState(), order.id, 'pay')).toBe(false);
  jest.setSystemTime(Date.now() + 2000);
  const resolved = await store
    .dispatch(runPayment({ orderId: order.id, mode: 'reconcile' }))
    .unwrap();
  expect(resolved.paymentStatus).toBe('FAILED');
  expect(resolved.paymentHistory).toHaveLength(1);
  expect(resolved.paymentHistory[0].id).toBe(pending.paymentHistory[0].id);
  expect(gateway).not.toHaveBeenCalled();
});

test.each([false, true])(
  'reconciles a failed final write without a second attempt (committed: %s)',
  async committed => {
    const order = newOrder();
    await orderStorage.save(order);
    const store = await loadedStore();
    const attempt = store.dispatch(
      runPayment({ orderId: order.id, mode: 'pay', outcome: 'SUCCESS' }),
    );
    await whenProcessing(store, order.id);
    const originalWrite = write.getMockImplementation();
    write.mockImplementationOnce(async (key, value) => {
      if (committed) {
        await originalWrite?.(key, value);
      }
      throw new Error('Disk write result not confirmed');
    });
    await Promise.all([
      expect(attempt.unwrap()).rejects.toMatch(/Could not save/),
      jest.advanceTimersByTimeAsync(2000),
    ]);
    expect(store.getState().orders.items[0].paymentStatus).toBe('PROCESSING');
    expect(selectCanSubmitPayment(store.getState(), order.id, 'pay')).toBe(
      false,
    );
    expect(selectCanSubmitPayment(store.getState(), order.id, 'retry')).toBe(
      false,
    );

    const recovered = await store
      .dispatch(runPayment({ orderId: order.id, mode: 'reconcile' }))
      .unwrap();
    expect(recovered.paymentStatus).toBe('SUCCESS');
    expect(recovered.paymentHistory).toHaveLength(1);
    expect(gateway).toHaveBeenCalledTimes(1);
  },
);

test('scopes storage to the original user and ignores a payment completion after account switching', async () => {
  const order = newOrder();
  await orderStorage.save(order);
  const otherOrder = newOrder(otherUser);
  await orderStorage.save(otherOrder);
  const store = await loadedStore();
  expect(
    (
      await store.dispatch(
        runPayment({ orderId: otherOrder.id, mode: 'pay', outcome: 'SUCCESS' }),
      )
    ).meta,
  ).toMatchObject({ condition: true });

  const pending = store.dispatch(
    runPayment({ orderId: order.id, mode: 'pay', outcome: 'SUCCESS' }),
  );
  await whenProcessing(store, order.id);
  await store.dispatch(logout());
  const auth = { ...store.getState().auth };
  store.dispatch({ type: 'auth/login/pending' });
  store.dispatch({
    type: 'auth/login/fulfilled',
    payload: {
      id: otherUser,
      username: 'other',
      firstName: 'Other',
      lastName: 'User',
      email: 'other@example.com',
    },
  });
  await store.dispatch(hydrateOrders(otherUser)).unwrap();
  await jest.advanceTimersByTimeAsync(2000);
  await pending.unwrap();

  expect(auth.user).toBeNull();
  expect(store.getState().auth.user?.id).toBe(otherUser);
  expect(store.getState().orders.items).toEqual([otherOrder]);
  expect(store.getState().orders.paymentOperations).toEqual({});
  expect(await orderStorage.find(otherUser, order.id)).toBeUndefined();
  expect((await orderStorage.find(userId, order.id))?.paymentStatus).toBe(
    'SUCCESS',
  );
});
