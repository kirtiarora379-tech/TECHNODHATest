export interface LoginCredentials {
  username: string;
  password: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUser {
  id: number;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
}

export type LoginResponse = AuthUser & SessionTokens;

export interface RefreshRequest {
  refreshToken: string;
}
