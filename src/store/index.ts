import {
  combineReducers,
  configureStore,
  type Middleware,
  type UnknownAction,
} from '@reduxjs/toolkit';
import { setInvalidSessionHandler } from '../api/axiosClient';
import { cartDraft } from '../services/cartDraft';
import { getAuthError } from '../utils/errorHandler';
import auth, {
  restoreSession,
  sessionCleanupFinished,
  sessionInvalidated,
} from './slices/authSlice';

import cart, { clearCart } from './slices/cartSlice';
import orders, { bookOrder, resetOrders } from './slices/orderSlice';
import products from './slices/productSlice';

const combined = combineReducers({
  auth,
  cart,
  orders,
  products,
});
export type RootState = ReturnType<typeof combined>;

export function rootReducer(
  state: RootState | undefined,
  action: UnknownAction,
): RootState {
  if (
    state &&
    clearCart.match(action) &&
    (state.orders.bookingRequestId || state.orders.pendingSave)
  ) {
    return state;
  }
  const next = combined(state, action);
  if (state?.auth.user?.id !== next.auth.user?.id) {
    return {
      ...next,
      cart:
        restoreSession.fulfilled.match(action) && next.auth.user
          ? action.meta.cart ?? {}
          : cart(next.cart, clearCart()),
      orders: orders(next.orders, resetOrders()),
    };
  }
  if (
    bookOrder.fulfilled.match(action) &&
    state?.orders.bookingRequestId === action.meta.requestId &&
    next.auth.user?.id === action.payload.userId
  ) {
    return { ...next, cart: cart(next.cart, clearCart()) };
  }
  return next;
}

export const persistCart: Middleware<{}, RootState> =
  ({ getState }) =>
  next =>
  action => {
    const before = getState();
    const result = next(action);
    const after = getState();
    const userId = after.auth.user?.id;
    if (
      userId !== undefined &&
      before.auth.user?.id === userId &&
      before.cart !== after.cart
    ) {
      cartDraft.save(userId, after.cart).catch(() => {});
    }
    return result;
  };

export const store = configureStore({
  reducer: rootReducer,
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware().concat(persistCart),
});

setInvalidSessionHandler(cleanup => {
  store.dispatch(sessionInvalidated());
  cleanup.then(
    () => store.dispatch(sessionCleanupFinished(null)),
    error => store.dispatch(sessionCleanupFinished(getAuthError(error))),
  );
});

export type AppDispatch = typeof store.dispatch;
