import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from '..';
import { selectPaymentOrder } from './paymentSelectors';

export const selectOrderDetails = createSelector(
  [
    (state: RootState) => state.orders.hydration,
    (state: RootState) => state.orders.hydrationError,
    selectPaymentOrder,
  ],
  (hydration, error, order) => {
    if (hydration === 'failed') {
      return { status: 'failed', error } as const;
    }
    if (hydration !== 'ready') {
      return { status: 'loading' } as const;
    }
    return order
      ? ({ status: 'ready', order } as const)
      : ({ status: 'notFound' } as const);
  },
);
