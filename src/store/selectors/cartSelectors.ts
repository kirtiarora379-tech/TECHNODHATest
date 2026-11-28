import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '..';
import { summarizeCart } from '../../utils/order';

export const selectCartSummary = createSelector(
  [
    (state: RootState) => state.products.items,
    (state: RootState) => state.cart,
  ],
  summarizeCart,
);

export function selectCanBook(state: RootState) {
  const { auth, products, orders } = state;
  if (!auth.user || orders.bookingRequestId || orders.hydration !== 'ready') {
    return false;
  }
  if (orders.pendingSave) {
    return true;
  }
  const summary = selectCartSummary(state);
  return !products.loading && summary.valid && summary.totalQuantity > 0;
}
