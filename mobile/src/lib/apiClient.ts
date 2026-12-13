import { AxiosError, create as createAxios, type InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { ApiErrorResponse, ApiSuccessResponse, LoginResult } from '@/types/api';
import { useAuthStore } from '@/store/authStore';
import { normalizeServerApiUrl, resolveApiBaseUrlFromContext } from './resolveApiUrl';
import { credentialStorage } from './storage';

const DEFAULT_API_BASE_URL = resolveApiBaseUrlFromContext({
  envUrl: process.env.EXPO_PUBLIC_API_URL,
  extraUrl:
    typeof Constants.expoConfig?.extra?.apiUrl === 'string'
      ? Constants.expoConfig.extra.apiUrl
      : undefined,
  hostUri:
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    null,
  linkingUri: Constants.linkingUri ?? null,
  platformOS: Platform.OS,
  isDevice: Device.isDevice
});

let activeApiBaseUrl = DEFAULT_API_BASE_URL;

export function getApiBaseUrl(): string {
  return activeApiBaseUrl;
}

export function setApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeServerApiUrl(rawUrl);
  if (normalized) {
    activeApiBaseUrl = normalized;
    apiClient.defaults.baseURL = normalized;
  }
  return activeApiBaseUrl;
}

export function resetApiBaseUrl(): string {
  activeApiBaseUrl = DEFAULT_API_BASE_URL;
  apiClient.defaults.baseURL = DEFAULT_API_BASE_URL;
  return activeApiBaseUrl;
}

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
  baseURL: activeApiBaseUrl,
  timeout: 15000,
  headers: {
    Accept: 'application/json'
  }
});

export async function checkServerHealth(): Promise<{ ok: boolean; url: string; message: string }> {
  const baseUrl = getApiBaseUrl();
  try {
    const res = await createAxios({ baseURL: baseUrl, timeout: 4500 }).get<{
      success?: boolean;
      data?: { status?: string; database?: string };
    }>('/health');
    if (res.data?.success) {
      return {
        ok: true,
        url: baseUrl,
        message: `Connected (${res.data.data?.database ?? 'ok'})`
      };
    }
    return { ok: false, url: baseUrl, message: 'Server responded unexpectedly' };
  } catch (err) {
    return {
      ok: false,
      url: baseUrl,
      message:
        err instanceof Error
          ? `${err.message} (${baseUrl})`
          : `Unreachable (${baseUrl})`
    };
  }
}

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

      const res = await createAxios({ baseURL: getApiBaseUrl(), timeout: 10000 }).post<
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
  config.baseURL = getApiBaseUrl();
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
      const target = getApiBaseUrl();
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        `Unable to reach Keyspex Tutorials server at ${target}. Ensure your phone and PC are on the same Wi-Fi and port 4000 is open.`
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
