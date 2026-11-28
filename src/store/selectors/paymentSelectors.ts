import {
  canStartPayment,
  requiresReconciliation,
} from '../../services/paymentService';
import type { RootState } from '..';

export function selectPaymentOrder(state: RootState, orderId: string) {
  return state.orders.items.find(
    order => order.id === orderId && order.userId === state.auth.user?.id,
  );
}

export function selectPaymentOperation(state: RootState, orderId: string) {
  return state.orders.paymentOperations[orderId];
}

export function selectNeedsPaymentCheck(state: RootState, orderId: string) {
  const order = selectPaymentOrder(state, orderId);
  return Boolean(
    order &&
      (requiresReconciliation(order) ||
        selectPaymentOperation(state, orderId)?.verify),
  );
}

export function selectCanSubmitPayment(
  state: RootState,
  orderId: string,
  mode: 'pay' | 'retry',
) {
  const order = selectPaymentOrder(state, orderId);
  return Boolean(
    order &&
      !selectPaymentOperation(state, orderId)?.requestId &&
      !selectNeedsPaymentCheck(state, orderId) &&
      canStartPayment(order, mode),
  );
}
