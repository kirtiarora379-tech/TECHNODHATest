import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { productApi } from '../../api/productApi';
import type { Product } from '../../types/product';
import { getRequestError } from '../../utils/requestError';
import type { RootState } from '..';

interface ProductState {
  items: Product[];
  loaded: boolean;
  loading: boolean;
  error: string | null;
}

const initialState: ProductState = {
  items: [],
  loaded: false,
  loading: false,
  error: null,
};

export const fetchProducts = createAsyncThunk.withTypes<{
  state: RootState;
  rejectValue: string;
}>()(
  'products/fetch',
  async (_, { rejectWithValue }) => {
    try {
      return await productApi.list();
    } catch (error) {
      return rejectWithValue(
        getRequestError(error, 'Could not load products. Please try again.'),
      );
    }
  },
  {
    condition: (_, { getState }) => {
      const { products, orders } = getState();
      return !products.loading && !orders.bookingRequestId;
    },
  },
);

const productSlice = createSlice({
  name: 'products',
  initialState,
  reducers: {
    catalogRevalidated(state, { payload }: { payload: Product[] }) {
      state.items = payload;
      state.loaded = true;
      state.error = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(fetchProducts.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchProducts.fulfilled, (state, { payload }) => {
        state.items = payload;
        state.loading = false;
        state.loaded = true;
      })
      .addCase(fetchProducts.rejected, (state, { payload }) => {
        state.loading = false;
        state.error = payload ?? 'Could not load products.';
      });
  },
});

export const { catalogRevalidated } = productSlice.actions;
export default productSlice.reducer;
