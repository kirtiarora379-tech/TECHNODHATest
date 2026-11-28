import { AUTH_PATHS } from '../constants/api';
import type { AuthUser, LoginCredentials, LoginResponse } from '../types/auth';
import { authorizedClient, publicClient } from './axiosClient';

export const authApi = {
  async login(credentials: LoginCredentials) {
    const { data } = await publicClient.post<LoginResponse>(
      AUTH_PATHS.login,
      credentials,
    );
    return { accessToken: data.accessToken, refreshToken: data.refreshToken };
  },

  async getCurrentUser(): Promise<AuthUser> {
    const { data } = await authorizedClient.get<AuthUser>(AUTH_PATHS.me);
    const { id, username, firstName, lastName, email } = data;
    return { id, username, firstName, lastName, email };
  },
};
