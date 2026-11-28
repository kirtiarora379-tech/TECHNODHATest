export const paymentStatuses = [
  'PENDING',
  'PROCESSING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
] as const;
export type PaymentStatus = (typeof paymentStatuses)[number];

export const mockOutcomes = ['SUCCESS', 'FAILED', 'CANCELLED'] as const;
export type MockOutcome = (typeof mockOutcomes)[number];

export interface MockTransaction {
  attemptId: string;
  outcome: MockOutcome;
  resolvesAt: number;
}

export interface OrderItem {
  productId: number;
  title: string;
  thumbnail: string;
  unitPriceCents: number;
  quantity: number;
  totalCents: number;
}

export interface PaymentAttempt {
  id: string;
  orderId: string;
  userId?: number;
  currency?: 'USD';
  amountCents: number;
  status: PaymentStatus;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  failureReason?: string;
  // Recovery validates the persisted gateway record separately from the order.
  mockTransaction?: unknown;
}

export interface Order {
  id: string;
  userId: number;
  serverCartId?: number;
  items: OrderItem[];
  totalQuantity: number;
  totalAmountCents: number;
  currency: 'USD';
  paymentStatus: PaymentStatus;
  paymentHistory: PaymentAttempt[];
  createdAt: string;
  updatedAt: string;
}

export interface CartRequest {
  userId: number;
  products: { id: number; quantity: number }[];
}

export interface RemoteCart {
  id: number;
  userId: number;
  products: {
    id: number;
    title: string;
    price: number;
    quantity: number;
    total: number;
    discountPercentage: number;
    discountedPrice: number;
    thumbnail: string;
  }[];
  total: number;
  discountedTotal: number;
  totalQuantity: number;
  totalProducts: number;
}

export interface RemoteCartResponse {
  carts: RemoteCart[];
  total: number;
  skip: number;
  limit: number;
}
