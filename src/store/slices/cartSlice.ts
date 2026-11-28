import { createSlice } from '@reduxjs/toolkit';
import type { AppDispatch, RootState } from '..';
import type { Quantities } from '../../utils/order';

const initialState: Quantities = {};

const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    quantitySet(
      state,
      { payload }: { payload: { id: number; quantity: number } },
    ) {
      const { id, quantity } = payload;
      if (quantity === 0) {
        delete state[id];
      } else {
        state[id] = quantity;
      }
    },
    clearCart: () => initialState,
  },
});

const { quantitySet } = cartSlice.actions;
export const { clearCart } = cartSlice.actions;

export function changeQuantity(id: number, change: 1 | -1) {
  return (dispatch: AppDispatch, getState: () => RootState) => {
    const { auth, cart, products, orders } = getState();
    if (!auth.user || orders.bookingRequestId || orders.pendingSave) {
      return;
    }
    const quantity = cart[id] ?? 0;
    if (change === 1) {
      const product = products.items.find(item => item.id === id);
      if (!product || quantity >= product.stock) {
        return;
      }
    }
    dispatch(quantitySet({ id, quantity: Math.max(0, quantity + change) }));
  };
}

export default cartSlice.reducer;
