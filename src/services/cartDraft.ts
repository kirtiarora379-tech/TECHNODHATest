import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Quantities } from '../utils/order';

const key = '@order-booking/cart-draft/v1';
let queue: Promise<unknown> = Promise.resolve();

function serialize<T>(operation: () => Promise<T>) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

export const cartDraft = {
  load(userId: number) {
    return serialize(async (): Promise<Quantities> => {
      try {
        const raw = await AsyncStorage.getItem(key);
        if (!raw) {
          return {};
        }
        const draft = JSON.parse(raw);
        if (
          draft?.userId !== userId ||
          !draft.quantities ||
          typeof draft.quantities !== 'object' ||
          Array.isArray(draft.quantities)
        ) {
          return {};
        }
        const quantities: Quantities = {};
        for (const [id, quantity] of Object.entries(draft.quantities)) {
          const productId = Number(id);
          if (
            String(productId) === id &&
            Number.isSafeInteger(productId) &&
            productId > 0 &&
            typeof quantity === 'number' &&
            Number.isSafeInteger(quantity) &&
            quantity > 0
          ) {
            quantities[productId] = quantity;
          }
        }
        return quantities;
      } catch {
        return {};
      }
    });
  },
  save(userId: number, quantities: Quantities) {
    return serialize(() =>
      Object.keys(quantities).length
        ? AsyncStorage.setItem(key, JSON.stringify({ userId, quantities }))
        : AsyncStorage.removeItem(key),
    );
  },
  clear() {
    return serialize(() => AsyncStorage.removeItem(key));
  },
};
