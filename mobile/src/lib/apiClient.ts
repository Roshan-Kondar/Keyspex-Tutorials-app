import { AxiosError, create as createAxios, type InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { ApiErrorResponse, ApiSuccessResponse, LoginResult } from '@/types/api';
import { useAuthStore } from '@/store/authStore';
import { credentialStorage } from './storage';

function resolveDefaultApiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().replace(/\/+$/, '');
  }
  const extraUrl = Constants.expoConfig?.extra?.apiUrl;
  if (typeof extraUrl === 'string' && extraUrl.trim().length > 0) {
    return extraUrl.trim().replace(/\/+$/, '');
  }
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000/api/v1';
  }
  return 'http://localhost:4000/api/v1';
}

export const API_BASE_URL = resolveDefaultApiUrl();

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: { path?: string; message: string }[];

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: { path?: string; message: string }[]
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const apiClient = createAxios({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    Accept: 'application/json'
  }
});

let inFlightRefresh: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const { refreshToken } = await credentialStorage.getTokens();
      if (!refreshToken) {
        return null;
      }

      const res = await createAxios({ baseURL: API_BASE_URL, timeout: 10000 }).post<
        ApiSuccessResponse<LoginResult>
      >('/auth/refresh', { refreshToken });

      const { accessToken, refreshToken: nextRefresh, user } = res.data.data;
      await credentialStorage.saveTokens(accessToken, nextRefresh);
      useAuthStore.getState().setSession(user);
      return accessToken;
    } catch {
      await credentialStorage.clearTokens();
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

apiClient.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const { accessToken } = await credentialStorage.getTokens();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

interface RetryConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorResponse>) => {
    const original = error.config as RetryConfig | undefined;
    const status = error.response?.status ?? 0;

    if (
      status === 401 &&
      original &&
      !original._retried &&
      !original.url?.includes('/auth/login') &&
      !original.url?.includes('/auth/refresh')
    ) {
      original._retried = true;
      const newAccessToken = await refreshAccessToken();
      if (newAccessToken) {
        original.headers.Authorization = `Bearer ${newAccessToken}`;
        return apiClient(original);
      }
    }

    const payload = error.response?.data;
    if (payload && payload.success === false && payload.error) {
      throw new ApiClientError(
        status,
        payload.error.code,
        payload.error.message,
        payload.error.details
      );
    }

    if (!error.response) {
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        'Unable to reach Keyspex Tutorials server. Check your connection and try again.'
      );
    }

    throw new ApiClientError(
      status,
      'REQUEST_FAILED',
      error.message || 'Request failed'
    );
  }
);

export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ApiClientError) {
    if (err.details && err.details.length > 0) {
      return `${err.message}: ${err.details.map((d) => d.message).join(', ')}`;
    }
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}
