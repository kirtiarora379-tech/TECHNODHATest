import AsyncStorage from '@react-native-async-storage/async-storage';
import { paymentStatuses, type Order } from '../types/order';

const keyFor = (userId: number) => `@order-booking/orders/v1/${userId}`;
const localId = /^[A-Za-z0-9_-]+$/;
const statuses = new Set<string>(paymentStatuses);
let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>) {
  const next = queue.then(operation);
  queue = next.catch(() => {});
  return next;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown, min = 0): value is number {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= min
  );
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isStatus(value: unknown) {
  return typeof value === 'string' && statuses.has(value);
}

function isOrder(value: unknown, userId: number): value is Order {
  if (
    !isObject(value) ||
    typeof value.id !== 'string' ||
    !localId.test(value.id) ||
    value.userId !== userId ||
    (value.serverCartId !== undefined && !isInteger(value.serverCartId, 1)) ||
    value.currency !== 'USD' ||
    !isStatus(value.paymentStatus) ||
    !isInteger(value.totalQuantity, 1) ||
    !isInteger(value.totalAmountCents) ||
    !isDate(value.createdAt) ||
    !isDate(value.updatedAt) ||
    !Array.isArray(value.items) ||
    value.items.length === 0 ||
    !Array.isArray(value.paymentHistory)
  ) {
    return false;
  }

  let quantity = 0;
  let amount = 0;
  const products = new Set<number>();
  for (const item of value.items as unknown[]) {
    if (
      !isObject(item) ||
      !isInteger(item.productId, 1) ||
      products.has(item.productId) ||
      typeof item.title !== 'string' ||
      typeof item.thumbnail !== 'string' ||
      !isInteger(item.quantity, 1) ||
      !isInteger(item.unitPriceCents) ||
      !isInteger(item.totalCents) ||
      item.totalCents !== item.unitPriceCents * item.quantity
    ) {
      return false;
    }
    products.add(item.productId);
    quantity += item.quantity;
    amount += item.totalCents;
  }

  return (
    quantity === value.totalQuantity &&
    amount === value.totalAmountCents &&
    (value.paymentHistory as unknown[]).every(
      attempt =>
        isObject(attempt) &&
        typeof attempt.id === 'string' &&
        localId.test(attempt.id) &&
        attempt.orderId === value.id &&
        attempt.amountCents === value.totalAmountCents &&
        (attempt.userId === undefined || attempt.userId === userId) &&
        (attempt.currency === undefined ||
          attempt.currency === value.currency) &&
        (attempt.completedAt === undefined || isDate(attempt.completedAt)) &&
        (attempt.failureReason === undefined ||
          typeof attempt.failureReason === 'string') &&
        isStatus(attempt.status) &&
        isDate(attempt.createdAt) &&
        isDate(attempt.updatedAt),
    )
  );
}

export const orderStorageMessages = {
  malformed:
    'Saved orders could not be read because the data is invalid. Existing data was preserved.',
  load: 'Could not load your saved orders. Please try again.',
  save: 'The demo cart was confirmed, but the order could not be saved on this device. Retry to save the same order.',
};

export class InvalidOrderData extends Error {}

async function read(userId: number): Promise<Order[]> {
  const raw = await AsyncStorage.getItem(keyFor(userId));
  if (raw === null) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new InvalidOrderData();
  }
  if (!Array.isArray(parsed)) {
    throw new InvalidOrderData();
  }
  const orders: Order[] = [];
  const ids = new Set<string>();
  for (const entry of parsed as unknown[]) {
    if (!isOrder(entry, userId) || ids.has(entry.id)) {
      throw new InvalidOrderData();
    }
    ids.add(entry.id);
    orders.push(entry);
  }
  return orders;
}

export const orderStorage = {
  load(userId: number) {
    return serialized(() => read(userId));
  },

  find(userId: number, orderId: string) {
    return serialized(async () =>
      (await read(userId)).find(order => order.id === orderId),
    );
  },

  save(order: Order) {
    return serialized(async () => {
      const orders = await read(order.userId);
      const existing = orders.find(entry => entry.id === order.id);
      if (existing) {
        if (JSON.stringify(existing) === JSON.stringify(order)) {
          return existing;
        }
        throw new Error('This local order ID is already in use.');
      }
      if (!isOrder(order, order.userId)) {
        throw new Error('Invalid local order.');
      }
      await AsyncStorage.setItem(
        keyFor(order.userId),
        JSON.stringify([order, ...orders]),
      );
      return order;
    });
  },

  update(
    userId: number,
    orderId: string,
    updateOrder: (order: Order) => Order,
  ) {
    return serialized(async () => {
      const orders = await read(userId);
      const index = orders.findIndex(order => order.id === orderId);
      if (index < 0) {
        throw new Error('Order not found.');
      }
      const updated = updateOrder(orders[index]);
      if (!isOrder(updated, userId) || updated.id !== orderId) {
        throw new Error('Invalid order update.');
      }
      if (updated === orders[index]) {
        return updated;
      }
      orders[index] = updated;
      await AsyncStorage.setItem(keyFor(userId), JSON.stringify(orders));
      return updated;
    });
  },
};
