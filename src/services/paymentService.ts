import {
  mockOutcomes,
  type MockOutcome,
  type MockTransaction,
  type Order,
  type PaymentAttempt,
  type PaymentStatus,
} from '../types/order';
import { createLocalId } from '../utils/localId';

const responseDelayMs = 1600;

const transitions: Record<PaymentStatus, readonly PaymentStatus[]> = {
  PENDING: ['PROCESSING'],
  PROCESSING: mockOutcomes,
  FAILED: ['PROCESSING'],
  SUCCESS: [],
  CANCELLED: [],
};

export class PaymentRuleError extends Error {}

function requireTransition(from: PaymentStatus, to: PaymentStatus) {
  if (!transitions[from].includes(to)) {
    throw new PaymentRuleError(
      'This payment status does not allow that operation.',
    );
  }
}

function isUnresolved(attempt: PaymentAttempt) {
  return attempt.status === 'PROCESSING' || attempt.status === 'PENDING';
}

export function requiresReconciliation(order: Order) {
  return (
    order.paymentStatus === 'PROCESSING' ||
    order.paymentHistory.some(isUnresolved)
  );
}

export function canStartPayment(order: Order, mode: 'pay' | 'retry') {
  return (
    order.paymentStatus === (mode === 'pay' ? 'PENDING' : 'FAILED') &&
    Number.isSafeInteger(order.totalAmountCents) &&
    order.totalAmountCents > 0 &&
    !requiresReconciliation(order) &&
    !order.paymentHistory.some(
      attempt => attempt.status === 'SUCCESS' || attempt.status === 'CANCELLED',
    )
  );
}

function transactionFor(attempt: PaymentAttempt | undefined): MockTransaction {
  const record = attempt?.mockTransaction;
  if (
    !attempt ||
    typeof record !== 'object' ||
    record === null ||
    !('attemptId' in record) ||
    record.attemptId !== attempt.id ||
    !('outcome' in record) ||
    !mockOutcomes.some(outcome => outcome === record.outcome) ||
    !('resolvesAt' in record) ||
    typeof record.resolvesAt !== 'number' ||
    !Number.isSafeInteger(record.resolvesAt) ||
    !Number.isFinite(new Date(record.resolvesAt).getTime()) ||
    record.resolvesAt <= Date.parse(attempt.createdAt)
  ) {
    throw new PaymentRuleError(
      'The previous payment status could not be confirmed. Check again before making another payment.',
    );
  }
  return {
    attemptId: attempt.id,
    outcome: record.outcome as MockOutcome,
    resolvesAt: record.resolvesAt,
  };
}

function begin(
  order: Order,
  mode: 'pay' | 'retry',
  outcome: MockOutcome,
  now = Date.now(),
): Order {
  requireTransition(order.paymentStatus, 'PROCESSING');
  if (!canStartPayment(order, mode) || !mockOutcomes.includes(outcome)) {
    throw new PaymentRuleError(
      'This order is not eligible for this payment operation.',
    );
  }
  const id = createLocalId('txn', now);
  if (order.paymentHistory.some(attempt => attempt.id === id)) {
    throw new PaymentRuleError(
      'Could not allocate a payment reference. Please try again.',
    );
  }
  const timestamp = new Date(now).toISOString();
  const attempt: PaymentAttempt = {
    id,
    orderId: order.id,
    userId: order.userId,
    currency: order.currency,
    amountCents: order.totalAmountCents,
    status: 'PROCESSING',
    createdAt: timestamp,
    updatedAt: timestamp,
    mockTransaction: {
      attemptId: id,
      outcome,
      resolvesAt: now + responseDelayMs,
    } satisfies MockTransaction,
  };
  return {
    ...order,
    paymentStatus: 'PROCESSING',
    paymentHistory: [...order.paymentHistory, attempt],
    updatedAt: timestamp,
  };
}

function reconcile(
  order: Order,
  now = Date.now(),
  expectedAttemptId?: string,
): Order {
  if (!requiresReconciliation(order)) {
    return order;
  }
  const attempt = order.paymentHistory.at(-1);
  const transaction = transactionFor(attempt);
  if (
    order.paymentStatus !== 'PROCESSING' ||
    !attempt ||
    attempt.status !== 'PROCESSING' ||
    order.paymentHistory.filter(isUnresolved).length !== 1
  ) {
    throw new PaymentRuleError(
      'The previous payment status could not be confirmed. Check again before making another payment.',
    );
  }
  if (
    (expectedAttemptId && transaction.attemptId !== expectedAttemptId) ||
    now < transaction.resolvesAt
  ) {
    return order;
  }
  requireTransition(attempt.status, transaction.outcome);
  const completedAt = new Date(transaction.resolvesAt).toISOString();
  const completed = {
    ...attempt,
    status: transaction.outcome,
    updatedAt: completedAt,
    completedAt,
    ...(transaction.outcome === 'FAILED' && {
      failureReason:
        'The mock gateway declined this payment. You can retry with a different demo outcome.',
    }),
  };
  return {
    ...order,
    paymentStatus: transaction.outcome,
    paymentHistory: [...order.paymentHistory.slice(0, -1), completed],
    updatedAt: completedAt,
  };
}

async function waitForResponse(attempt: PaymentAttempt) {
  const transaction = transactionFor(attempt);
  const delay = transaction.resolvesAt - Date.now();
  if (delay > 0) {
    await new Promise<void>(resolve => setTimeout(resolve, delay));
  }
}

export const paymentService = { begin, waitForResponse, reconcile };
