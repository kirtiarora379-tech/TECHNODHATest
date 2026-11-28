import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { RootState } from '..';
import { orderApi } from '../../api/orderApi';
import { productApi } from '../../api/productApi';
import {
  InvalidOrderData,
  orderStorage,
  orderStorageMessages,
} from '../../services/orderStorage';
import {
  paymentService,
  PaymentRuleError,
} from '../../services/paymentService';
import { getSession } from '../../services/session';
import type { MockOutcome, Order, RemoteCart } from '../../types/order';
import { createOrder, summarizeCart } from '../../utils/order';
import { getRequestError } from '../../utils/requestError';
import { selectCanBook, selectCartSummary } from '../selectors/cartSelectors';
import {
  selectCanSubmitPayment,
  selectNeedsPaymentCheck,
  selectPaymentOperation,
} from '../selectors/paymentSelectors';
import { catalogRevalidated } from './productSlice';

type PaymentCommand =
  | { mode: 'pay' | 'retry'; orderId: string; outcome: MockOutcome }
  | { mode: 'reconcile'; orderId: string };

interface PaymentOperation {
  requestId?: string;
  mode?: PaymentCommand['mode'];
  error?: string;
  verify?: boolean;
}

interface OrderState {
  items: Order[];
  paymentOperations: Partial<Record<string, PaymentOperation>>;
  hydration: 'idle' | 'loading' | 'ready' | 'failed';
  hydrationRequestId: string | null;
  hydrationError: string | null;
  bookingRequestId: string | null;
  bookingError: string | null;
  pendingSave: Order | null;
  demoCarts: RemoteCart[];
  demoRequestId: string | null;
  demoStatus: 'idle' | 'loading' | 'ready' | 'failed';
}

const initialState: OrderState = {
  items: [],
  paymentOperations: {},
  hydration: 'idle',
  hydrationRequestId: null,
  hydrationError: null,
  bookingRequestId: null,
  bookingError: null,
  pendingSave: null,
  demoCarts: [],
  demoRequestId: null,
  demoStatus: 'idle',
};

const orderThunk = createAsyncThunk.withTypes<{
  state: RootState;
  rejectValue: string;
}>();

export const hydrateOrders = orderThunk<Order[], number>(
  'orders/hydrate',
  async (userId, { rejectWithValue }) => {
    try {
      return await orderStorage.load(userId);
    } catch (error) {
      return rejectWithValue(
        error instanceof InvalidOrderData
          ? orderStorageMessages.malformed
          : orderStorageMessages.load,
      );
    }
  },
  {
    condition: (userId, { getState }) => {
      const { auth, orders } = getState();
      return (
        auth.user?.id === userId &&
        !orders.bookingRequestId &&
        (orders.hydration === 'idle' || orders.hydration === 'failed')
      );
    },
  },
);

export const fetchDemoCarts = orderThunk<RemoteCart[], number>(
  'orders/demoCarts',
  async userId => orderApi.getUserCarts(userId),
  {
    condition: (userId, { getState }) =>
      getState().auth.user?.id === userId && !getState().orders.demoRequestId,
  },
);

export const bookOrder = orderThunk<Order, void>(
  'orders/book',
  async (_, { dispatch, getState, requestId, rejectWithValue }) => {
    const state = getState();
    const userId = state.auth.user?.id;
    const { generation } = getSession();
    const current = () => {
      const next = getState();
      return (
        next.auth.user?.id === userId &&
        next.orders.bookingRequestId === requestId &&
        getSession().generation === generation
      );
    };
    const sessionEnded = () =>
      rejectWithValue('The booking session ended. Please sign in again.');

    if (userId === undefined) {
      return sessionEnded();
    }

    let order = state.orders.pendingSave;
    if (!order) {
      const snapshot = selectCartSummary(state);
      if (!snapshot.valid || !snapshot.totalQuantity) {
        return rejectWithValue('Select an available product before booking.');
      }

      try {
        const latest = await productApi.list();
        if (!current()) {
          return sessionEnded();
        }
        const updated = summarizeCart(latest, state.cart);
        dispatch(catalogRevalidated(latest));
        if (!updated.valid) {
          return rejectWithValue(
            'Stock changed. Adjust the quantities and try again.',
          );
        }
        if (
          updated.items.some(
            (item, index) =>
              item.unitPriceCents !== snapshot.items[index]?.unitPriceCents,
          )
        ) {
          return rejectWithValue(
            'Prices changed. Review the updated total and try again.',
          );
        }
        const serverCartId = await orderApi.create({
          userId,
          products: snapshot.items.map(item => ({
            id: item.productId,
            quantity: item.quantity,
          })),
        });
        if (!current()) {
          return sessionEnded();
        }
        order = createOrder(userId, serverCartId, snapshot);
        dispatch(bookingConfirmed({ requestId, order }));
      } catch (error) {
        return rejectWithValue(
          getRequestError(
            error,
            'Could not confirm your order with DummyJSON. Please try again.',
          ),
        );
      }
    }

    try {
      const saved = await orderStorage.save(order);
      return current() ? saved : sessionEnded();
    } catch (error) {
      return rejectWithValue(
        error instanceof InvalidOrderData
          ? orderStorageMessages.malformed
          : orderStorageMessages.save,
      );
    }
  },
  { condition: (_, { getState }) => selectCanBook(getState()) },
);

export const runPayment = orderThunk<Order, PaymentCommand>(
  'orders/payment',
  async (command, { dispatch, getState, requestId, rejectWithValue }) => {
    const userId = getState().auth.user?.id;
    if (userId === undefined) {
      return rejectWithValue('Sign in to continue with this order.');
    }

    try {
      if (command.mode === 'reconcile') {
        return await orderStorage.update(userId, command.orderId, order =>
          paymentService.reconcile(order),
        );
      }

      const processing = await orderStorage.update(
        userId,
        command.orderId,
        order => paymentService.begin(order, command.mode, command.outcome),
      );
      dispatch(paymentPersisted({ order: processing, requestId }));
      const attempt =
        processing.paymentHistory[processing.paymentHistory.length - 1];

      await paymentService.waitForResponse(attempt);
      return await orderStorage.update(userId, command.orderId, order =>
        paymentService.reconcile(order, Date.now(), attempt.id),
      );
    } catch (error) {
      if (error instanceof PaymentRuleError) {
        return rejectWithValue(error.message);
      }
      return rejectWithValue(
        command.mode === 'reconcile'
          ? 'Could not confirm the saved payment status. Check again before making another payment.'
          : 'Could not save the payment state. Check payment status before trying again.',
      );
    }
  },
  {
    condition: (command, { getState }) => {
      const state = getState();
      return command.mode === 'reconcile'
        ? !selectPaymentOperation(state, command.orderId)?.requestId &&
            selectNeedsPaymentCheck(state, command.orderId)
        : selectCanSubmitPayment(state, command.orderId, command.mode);
    },
  },
);

function replacePaymentOrder(
  state: OrderState,
  order: Order,
  requestId: string,
) {
  if (state.paymentOperations[order.id]?.requestId === requestId) {
    const index = state.items.findIndex(
      item => item.id === order.id && item.userId === order.userId,
    );
    if (index !== -1) {
      state.items[index] = order;
    }
  }
}

const orderSlice = createSlice({
  name: 'orders',
  initialState,
  reducers: {
    resetOrders: () => initialState,
    paymentPersisted(
      state,
      { payload }: { payload: { order: Order; requestId: string } },
    ) {
      replacePaymentOrder(state, payload.order, payload.requestId);
    },
    bookingConfirmed(
      state,
      { payload }: { payload: { requestId: string; order: Order } },
    ) {
      if (state.bookingRequestId === payload.requestId) {
        state.pendingSave = payload.order;
      }
    },
  },
  extraReducers: builder => {
    builder
      .addCase(runPayment.pending, (state, { meta }) => {
        state.paymentOperations[meta.arg.orderId] = {
          requestId: meta.requestId,
          mode: meta.arg.mode,
        };
      })
      .addCase(runPayment.fulfilled, (state, { meta, payload }) => {
        const { orderId } = meta.arg;
        if (state.paymentOperations[orderId]?.requestId === meta.requestId) {
          replacePaymentOrder(state, payload, meta.requestId);
          delete state.paymentOperations[orderId];
        }
      })
      .addCase(runPayment.rejected, (state, { meta, payload }) => {
        const { orderId } = meta.arg;
        if (state.paymentOperations[orderId]?.requestId === meta.requestId) {
          state.paymentOperations[orderId] = {
            error:
              payload ??
              'Payment status could not be confirmed. Check again before trying to pay.',
            verify: true,
          };
        }
      })
      .addCase(hydrateOrders.pending, (state, { meta }) => {
        state.hydration = 'loading';
        state.hydrationRequestId = meta.requestId;
        state.hydrationError = null;
      })
      .addCase(hydrateOrders.fulfilled, (state, { meta, payload }) => {
        if (state.hydrationRequestId === meta.requestId) {
          state.items = payload;
          state.hydration = 'ready';
          state.hydrationRequestId = null;
        }
      })
      .addCase(hydrateOrders.rejected, (state, { meta, payload }) => {
        if (state.hydrationRequestId === meta.requestId) {
          state.hydration = 'failed';
          state.hydrationError = payload ?? orderStorageMessages.load;
          state.hydrationRequestId = null;
        }
      })
      .addCase(bookOrder.pending, (state, { meta }) => {
        state.bookingRequestId = meta.requestId;
        state.bookingError = null;
      })
      .addCase(bookOrder.fulfilled, (state, { meta, payload }) => {
        if (state.bookingRequestId === meta.requestId) {
          state.bookingRequestId = null;
          state.pendingSave = null;
          if (!state.items.some(item => item.id === payload.id)) {
            state.items.unshift(payload);
          }
        }
      })
      .addCase(bookOrder.rejected, (state, { meta, payload }) => {
        if (state.bookingRequestId === meta.requestId) {
          state.bookingRequestId = null;
          state.bookingError = payload ?? 'Could not book this order.';
        }
      })
      .addCase(fetchDemoCarts.pending, (state, { meta }) => {
        state.demoRequestId = meta.requestId;
        state.demoStatus = 'loading';
      })
      .addCase(fetchDemoCarts.fulfilled, (state, { meta, payload }) => {
        if (state.demoRequestId === meta.requestId) {
          state.demoRequestId = null;
          state.demoStatus = 'ready';
          state.demoCarts = payload;
        }
      })
      .addCase(fetchDemoCarts.rejected, (state, { meta }) => {
        if (state.demoRequestId === meta.requestId) {
          state.demoRequestId = null;
          state.demoStatus = 'failed';
        }
      });
  },
});

const { bookingConfirmed, paymentPersisted } = orderSlice.actions;
export const { resetOrders } = orderSlice.actions;
export default orderSlice.reducer;
