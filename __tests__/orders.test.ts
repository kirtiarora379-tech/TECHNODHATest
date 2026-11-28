import { configureStore } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authorizedClient } from '../src/api/axiosClient';
import { orderApi } from '../src/api/orderApi';
import { productApi } from '../src/api/productApi';
import { orderStorage } from '../src/services/orderStorage';
import { rootReducer, type RootState } from '../src/store';
import {
  selectCanBook,
  selectCartSummary,
} from '../src/store/selectors/cartSelectors';
import { logout } from '../src/store/slices/authSlice';
import { changeQuantity, clearCart } from '../src/store/slices/cartSlice';
import {
  bookOrder,
  fetchDemoCarts,
  hydrateOrders,
} from '../src/store/slices/orderSlice';
import { catalogRevalidated } from '../src/store/slices/productSlice';
import type { Product } from '../src/types/product';
import { createOrder, summarizeCart } from '../src/utils/order';

jest.mock('react-native-keychain', () => ({
  resetGenericPassword: jest.fn(async () => true),
}));

const lowStock: Product = {
  id: 101,
  title: 'Sample item',
  price: 0.1,
  stock: 2,
  thumbnail: '',
};
const ordinary: Product = {
  id: 102,
  title: 'Another item',
  price: 0.2,
  stock: 3,
  thumbnail: '',
};
const unavailable: Product = {
  id: 103,
  title: 'Sold out',
  price: 20,
  stock: 0,
  thumbnail: '',
};
const catalog = [lowStock, ordinary, unavailable];

const list = jest.spyOn(productApi, 'list');
const realCreate = orderApi.create;
const create = jest.spyOn(orderApi, 'create');
const getUserCarts = jest.spyOn(orderApi, 'getUserCarts');
const write = jest.mocked(AsyncStorage.setItem);

function makeStore(userId = 7) {
  const initial = rootReducer(undefined, { type: 'test/init' });
  const preloadedState: RootState = {
    ...initial,
    auth: {
      ...initial.auth,
      initialization: 'ready',
      user: {
        id: userId,
        username: 'demo',
        firstName: 'Demo',
        lastName: 'User',
        email: 'demo@example.com',
      },
    },
  };
  return configureStore({ reducer: rootReducer, preloadedState });
}

async function readyStore(userId = 7) {
  const store = makeStore(userId);
  store.dispatch(catalogRevalidated(catalog));
  await store.dispatch(hydrateOrders(userId));
  return store;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  list.mockResolvedValue(catalog);
  create.mockResolvedValue(51);
  getUserCarts.mockResolvedValue([]);
});

test('increments and decrements within stock, deletes zero quantities, and clears the cart', async () => {
  const store = await readyStore();
  expect(selectCanBook(store.getState())).toBe(false);
  store.dispatch(changeQuantity(lowStock.id, -1));
  store.dispatch(changeQuantity(unavailable.id, 1));
  expect(store.getState().cart).toEqual({});
  for (let index = 0; index < 3; index += 1) {
    store.dispatch(changeQuantity(lowStock.id, 1));
  }
  expect(store.getState().cart[lowStock.id]).toBe(2);
  expect(selectCanBook(store.getState())).toBe(true);
  store.dispatch(changeQuantity(lowStock.id, -1));
  expect(store.getState().cart[lowStock.id]).toBe(1);
  store.dispatch(changeQuantity(lowStock.id, -1));
  expect(store.getState().cart).toEqual({});
  store.dispatch(changeQuantity(ordinary.id, 1));
  store.dispatch(clearCart());
  expect(store.getState().cart).toEqual({});
});

test('calculates prices in integer cents and keeps selections during catalog refresh', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));
  store.dispatch(changeQuantity(ordinary.id, 1));
  store.dispatch(catalogRevalidated([...catalog]));
  expect(selectCartSummary(store.getState())).toMatchObject({
    totalQuantity: 2,
    totalAmountCents: 30,
    valid: true,
  });
});

test('books a single pending order with an immutable snapshot and clears quantities after saving', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));
  const first = store.dispatch(bookOrder());
  const second = await store.dispatch(bookOrder());
  expect(second.meta).toMatchObject({ condition: true });

  const order = await first.unwrap();
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith({
    userId: 7,
    products: [{ id: lowStock.id, quantity: 1 }],
  });
  expect(order).toMatchObject({
    userId: 7,
    serverCartId: 51,
    totalQuantity: 1,
    totalAmountCents: 10,
    currency: 'USD',
    paymentStatus: 'PENDING',
    paymentHistory: [],
    items: [
      {
        productId: lowStock.id,
        title: lowStock.title,
        quantity: 1,
        unitPriceCents: 10,
      },
    ],
  });
  expect(order.id).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(order.createdAt).toBe(order.updatedAt);
  expect(store.getState().cart).toEqual({});
  store.dispatch(
    catalogRevalidated([{ ...lowStock, title: 'Updated title', price: 10 }]),
  );
  expect(store.getState().orders.items).toEqual([order]);
  expect(await orderStorage.find(7, order.id)).toEqual(order);
});

test('preserves selections on a failed API booking and on updated stock or prices', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));

  create.mockRejectedValueOnce(new Error('Unavailable'));
  await expect(store.dispatch(bookOrder()).unwrap()).rejects.toMatch(/confirm/);
  expect(store.getState().cart).toEqual({ [lowStock.id]: 1 });
  expect(await orderStorage.load(7)).toEqual([]);

  list.mockResolvedValueOnce([{ ...lowStock, price: 0.5 }]);
  await expect(store.dispatch(bookOrder()).unwrap()).rejects.toMatch(
    /Prices changed/,
  );
  expect(selectCartSummary(store.getState()).totalAmountCents).toBe(50);

  list.mockResolvedValueOnce([{ ...lowStock, stock: 0 }]);
  await expect(store.dispatch(bookOrder()).unwrap()).rejects.toMatch(
    /Stock changed/,
  );
  expect(store.getState().cart).toEqual({ [lowStock.id]: 1 });
  expect(selectCanBook(store.getState())).toBe(false);
  expect(create).toHaveBeenCalledTimes(1);
});

test('retries the same confirmed order after an ambiguous disk write without a second POST', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));
  const save = write.getMockImplementation();
  write.mockImplementationOnce(async (key, value) => {
    await save?.(key, value);
    throw new Error('Storage returned an error after writing');
  });
  await expect(store.dispatch(bookOrder()).unwrap()).rejects.toMatch(
    /could not be saved/,
  );
  const pending = store.getState().orders.pendingSave;
  expect(pending?.id).toBeDefined();
  expect(store.getState().orders.items).toEqual([]);
  expect(store.getState().cart).toEqual({ [lowStock.id]: 1 });
  store.dispatch(clearCart());
  expect(store.getState().cart).toEqual({ [lowStock.id]: 1 });

  const recovered = await store.dispatch(bookOrder()).unwrap();
  expect(recovered).toEqual(pending);
  expect(create).toHaveBeenCalledTimes(1);
  expect(await orderStorage.load(7)).toEqual([recovered]);
  expect(store.getState().cart).toEqual({});
});

test('stores distinct local IDs even with the same simulated cart ID and concurrent saves', async () => {
  const summary = summarizeCart(catalog, { [lowStock.id]: 1 });
  const now = jest.spyOn(Date.prototype, 'getTime').mockReturnValue(1);
  const first = createOrder(7, 51, summary);
  const second = createOrder(7, 51, summary);
  now.mockRestore();
  expect(first.id).not.toBe(second.id);
  await Promise.all([orderStorage.save(first), orderStorage.save(second)]);
  expect(await orderStorage.load(7)).toEqual([second, first]);
  expect(await orderStorage.load(8)).toEqual([]);
  expect(await orderStorage.find(8, first.id)).toBeUndefined();
  const updated = await orderStorage.update(7, second.id, order => ({
    ...order,
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));
  expect(await orderStorage.find(7, second.id)).toEqual(updated);
  expect(await orderStorage.load(7)).toHaveLength(2);
});

test('preserves malformed records rather than overwriting them', async () => {
  const key = '@order-booking/orders/v1/7';
  await AsyncStorage.setItem(key, '{"unexpected":true}');
  await expect(orderStorage.load(7)).rejects.toThrow();
  const order = createOrder(
    7,
    51,
    summarizeCart(catalog, { [lowStock.id]: 1 }),
  );
  await expect(orderStorage.save(order)).rejects.toThrow();
  expect(await AsyncStorage.getItem(key)).toBe('{"unexpected":true}');
});

test('loads local history for the same account and keeps demo carts out of local orders', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));
  const order = await store.dispatch(bookOrder()).unwrap();
  getUserCarts.mockResolvedValueOnce([
    {
      id: 51,
      userId: 7,
      products: [],
      total: 0,
      discountedTotal: 0,
      totalProducts: 0,
      totalQuantity: 0,
    },
  ]);
  await store.dispatch(fetchDemoCarts(7));
  expect(getUserCarts).toHaveBeenCalledWith(7);
  expect(store.getState().orders.demoCarts).toHaveLength(1);
  expect(store.getState().orders.items).toEqual([order]);
  await store.dispatch(logout());
  expect(store.getState().orders.items).toEqual([]);
  expect(store.getState().orders.demoCarts).toEqual([]);
  expect((await readyStore()).getState().orders.items).toEqual([order]);
  expect((await readyStore(8)).getState().orders.items).toEqual([]);
});

test('discards an API booking that completes after logout', async () => {
  const store = await readyStore();
  store.dispatch(changeQuantity(lowStock.id, 1));
  let sendResponse!: (id: number) => void;
  let confirmStarted!: () => void;
  const started = new Promise<void>(resolve => {
    confirmStarted = resolve;
  });
  create.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        sendResponse = resolve;
        confirmStarted();
      }),
  );
  const booking = store.dispatch(bookOrder());
  await started;
  await store.dispatch(logout());
  sendResponse(51);
  expect(bookOrder.rejected.match(await booking)).toBe(true);
  expect(store.getState().cart).toEqual({});
  expect(store.getState().orders.items).toEqual([]);
  expect(await orderStorage.load(7)).toEqual([]);
});

test('rejects a cart confirmation that does not match the requested quantities', async () => {
  const post = jest.spyOn(authorizedClient, 'post').mockResolvedValueOnce({
    data: {
      id: 51,
      userId: 7,
      totalProducts: 1,
      totalQuantity: 2,
      products: [{ id: lowStock.id, quantity: 2 }],
    },
  });
  try {
    const request = { userId: 7, products: [{ id: lowStock.id, quantity: 1 }] };
    create.mockImplementationOnce(realCreate);
    await expect(orderApi.create(request)).rejects.toThrow(
      'Invalid booking confirmation.',
    );
    expect(post).toHaveBeenCalledWith('/carts/add', request);
  } finally {
    post.mockRestore();
  }
});
