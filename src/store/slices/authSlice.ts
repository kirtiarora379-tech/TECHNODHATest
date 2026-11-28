import { createAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { authApi } from '../../api/authApi';
import { cartDraft } from '../../services/cartDraft';
import {
  clearSession,
  getSession,
  requireCurrentSession,
  restoreTokens,
  saveTokens,
  SessionEndedError,
  stageTokens,
} from '../../services/session';
import type { AuthUser, LoginCredentials } from '../../types/auth';
import { getAuthError } from '../../utils/errorHandler';
import type { Quantities } from '../../utils/order';

interface AuthState {
  user: AuthUser | null;
  initialization: 'pending' | 'ready' | 'failed' | 'cleanupFailed';
  operation: 'idle' | 'restoring' | 'loggingIn' | 'loggingOut';
  error: string | null;
}

const initialState: AuthState = {
  user: null,
  initialization: 'pending',
  operation: 'idle',
  error: null,
};

const authThunk = createAsyncThunk.withTypes<{
  state: { auth: AuthState };
  rejectValue: string;
}>();

const loginType = 'auth/login';
const loginPending = createAction(`${loginType}/pending`);
const loginFulfilled = createAction<AuthUser>(`${loginType}/fulfilled`);
const loginRejected = createAction<string | undefined>(`${loginType}/rejected`);

export function login(credentials: LoginCredentials) {
  // Close over credentials so Redux lifecycle actions have an empty meta.arg.
  return authThunk<AuthUser, void>(
    loginType,
    async (_, { dispatch, rejectWithValue }) => {
      const { generation } = getSession();
      try {
        const tokens = await authApi.login(credentials);
        stageTokens(tokens, generation);
        const user = await authApi.getCurrentUser();
        requireCurrentSession(generation);
        const currentTokens = getSession().tokens;
        if (!currentTokens) {
          throw new SessionEndedError();
        }
        await cartDraft.clear();
        await saveTokens(currentTokens, generation);
        return user;
      } catch (error) {
        if (getSession().generation === generation && getSession().tokens) {
          try {
            await clearSession();
          } catch (cleanupError) {
            dispatch(sessionCleanupFinished(getAuthError(cleanupError)));
            return rejectWithValue(getAuthError(cleanupError));
          }
        }
        return rejectWithValue(getAuthError(error, true));
      }
    },
    {
      condition: (_, { getState }) => {
        const { operation, initialization, user } = getState().auth;
        return operation === 'idle' && initialization === 'ready' && !user;
      },
    },
  )();
}

export const restoreSession = authThunk<
  AuthUser | null,
  void,
  { fulfilledMeta: { cart?: Quantities } }
>(
  'auth/restore',
  async (_, { fulfillWithValue, rejectWithValue }) => {
    const { generation } = getSession();
    try {
      if (!(await restoreTokens(generation))) {
        return fulfillWithValue(null, {});
      }
      const user = await authApi.getCurrentUser();
      requireCurrentSession(generation);
      const cart = await cartDraft.load(user.id);
      requireCurrentSession(generation);
      return fulfillWithValue(user, { cart });
    } catch (error) {
      if (error instanceof SessionEndedError) {
        return fulfillWithValue(null, {});
      }
      return rejectWithValue(getAuthError(error));
    }
  },
  {
    condition: (_, { getState }) => {
      const { operation, initialization } = getState().auth;
      return (
        operation === 'idle' &&
        (initialization === 'pending' || initialization === 'failed')
      );
    },
  },
);

export const logout = authThunk<void, void>(
  'auth/logout',
  async (_, { rejectWithValue }) => {
    try {
      await clearSession();
    } catch (error) {
      return rejectWithValue(getAuthError(error));
    }
  },
  { condition: (_, { getState }) => getState().auth.operation === 'idle' },
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearError(state) {
      state.error = null;
    },
    sessionInvalidated(state) {
      state.user = null;
      state.initialization = 'ready';
      state.operation = 'loggingOut';
      state.error = 'Your session ended. Please sign in again.';
    },
    sessionCleanupFinished(state, { payload }: { payload: string | null }) {
      state.operation = 'idle';
      if (payload) {
        state.initialization = 'cleanupFailed';
        state.error = payload;
      }
    },
  },
  extraReducers: builder => {
    builder
      .addCase(loginPending, state => {
        state.operation = 'loggingIn';
        state.error = null;
      })
      .addCase(loginFulfilled, (state, { payload }) => {
        if (state.operation === 'loggingIn') {
          state.user = payload;
          state.operation = 'idle';
        }
      })
      .addCase(loginRejected, (state, { payload }) => {
        if (state.operation === 'loggingIn') {
          state.operation = 'idle';
          state.error = payload ?? 'Sign-in failed. Please try again.';
        }
      })
      .addCase(restoreSession.pending, state => {
        state.operation = 'restoring';
        state.error = null;
      })
      .addCase(restoreSession.fulfilled, (state, { payload }) => {
        if (state.operation === 'restoring') {
          state.user = payload;
          state.operation = 'idle';
          state.initialization = 'ready';
        }
      })
      .addCase(restoreSession.rejected, (state, { payload }) => {
        if (state.operation === 'restoring') {
          state.operation = 'idle';
          state.initialization = 'failed';
          state.error = payload ?? 'Could not check your session.';
        }
      })
      .addCase(logout.pending, state => {
        state.operation = 'loggingOut';
        state.user = null;
        state.error = null;
      })
      .addCase(logout.fulfilled, state => {
        state.operation = 'idle';
        state.initialization = 'ready';
      })
      .addCase(logout.rejected, (state, { payload }) => {
        state.operation = 'idle';
        state.initialization = 'cleanupFailed';
        state.error = payload ?? 'Could not remove your saved session.';
      });
  },
});

export const { clearError, sessionInvalidated, sessionCleanupFinished } =
  authSlice.actions;
export default authSlice.reducer;
