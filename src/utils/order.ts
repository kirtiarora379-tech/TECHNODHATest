import type { Order, OrderItem } from '../types/order';
import type { Product } from '../types/product';
import { createLocalId } from './localId';
import { dollarsToCents } from './money';

export type Quantities = Record<number, number>;

export function summarizeCart(products: Product[], quantities: Quantities) {
  const byId = new Map(products.map(product => [product.id, product]));
  const items: OrderItem[] = [];
  let totalQuantity = 0;
  let totalAmountCents = 0;
  let valid = true;

  for (const [id, quantity] of Object.entries(quantities)) {
    const product = byId.get(Number(id));
    totalQuantity += quantity;
    if (!product) {
      valid = false;
      continue;
    }
    if (
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      quantity > product.stock
    ) {
      valid = false;
    }
    const unitPriceCents = dollarsToCents(product.price);
    const totalCents = unitPriceCents * quantity;
    items.push({
      productId: product.id,
      title: product.title,
      thumbnail: product.thumbnail,
      unitPriceCents,
      quantity,
      totalCents,
    });
    totalAmountCents += totalCents;
  }
  return { items, totalQuantity, totalAmountCents, valid };
}

export function createOrder(
  userId: number,
  serverCartId: number,
  snapshot: ReturnType<typeof summarizeCart>,
): Order {
  const now = new Date();
  const timestamp = now.toISOString();
  return {
    id: createLocalId(`ord-${userId}`, now.getTime()),
    userId,
    serverCartId,
    items: snapshot.items,
    totalQuantity: snapshot.totalQuantity,
    totalAmountCents: snapshot.totalAmountCents,
    currency: 'USD',
    paymentStatus: 'PENDING',
    paymentHistory: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
