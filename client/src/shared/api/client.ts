import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { ApiFailure, ApiSuccess, ErrorCode, PageMeta } from '../types';
import { getAccessToken, sessionForRequest, setAccessToken, type AuthSession } from '../auth/session';

export interface ApiResult<T> {
  data: T;
  meta?: PageMeta;
}

export class ApiClientError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, string>;
  readonly status: number;

  constructor(code: ErrorCode, message: string, status: number, details?: Record<string, string>) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type ApiConfig<D = unknown> = AxiosRequestConfig<D> & {
  authSession?: AuthSession;
  skipAuthRefresh?: boolean;
  authRetried?: boolean;
};

interface ApiClient extends Omit<AxiosInstance, 'get' | 'post' | 'put' | 'patch' | 'delete'> {
  get<T = unknown>(url: string, config?: ApiConfig): Promise<ApiResult<T>>;
  post<T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>): Promise<ApiResult<T>>;
  put<T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>): Promise<ApiResult<T>>;
  patch<T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>): Promise<ApiResult<T>>;
  delete<T = unknown>(url: string, config?: ApiConfig): Promise<ApiResult<T>>;
  getBlob(url: string, config?: ApiConfig): Promise<Blob>;
}

const instance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api'),
  withCredentials: true,
});
const refreshRequests: Partial<Record<AuthSession, Promise<string>>> = {};

function refreshAccessToken(session: AuthSession): Promise<string> {
  const requestInFlight = refreshRequests[session];
  if (requestInFlight) return requestInFlight;
  const refreshPath = session === 'staff' ? '/auth/admin/refresh' : '/auth/refresh';
  const refreshRequest = request<{ token: string }>({
    method: 'POST',
    url: refreshPath,
    authSession: session,
    skipAuthRefresh: true,
  }).then(({ data }) => {
    setAccessToken(session, data.token);
    return data.token;
  }).finally(() => {
    delete refreshRequests[session];
  });
  refreshRequests[session] = refreshRequest;
  return refreshRequest;
}

instance.interceptors.request.use((config) => {
  const authSession = (config as InternalAxiosRequestConfig & { authSession?: AuthSession }).authSession;
  const session = authSession ?? sessionForRequest(config.url, window.location.pathname);
  const token = session ? getAccessToken(session) : null;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

instance.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError<ApiFailure>(error)) return Promise.reject(error);
    const status = error.response?.status ?? 0;
    const failure = error.response?.data;
    const requestConfig = error.config as (InternalAxiosRequestConfig & {
      authSession?: AuthSession;
      skipAuthRefresh?: boolean;
      authRetried?: boolean;
    }) | undefined;
    const session = requestConfig?.authSession
      ?? sessionForRequest(requestConfig?.url, window.location.pathname);
    if (status === 401 && session && requestConfig && !requestConfig.skipAuthRefresh
      && !requestConfig.authRetried) {
      requestConfig.authRetried = true;
      try {
        const token = await refreshAccessToken(session);
        requestConfig.headers.Authorization = `Bearer ${token}`;
        return await instance(requestConfig);
      } catch (refreshError) {
        if (!(refreshError instanceof ApiClientError) || refreshError.status !== 401) {
          console.error('Unable to refresh the current session.');
        }
        setAccessToken(session, null);
      }
      const loginPath = session === 'staff' ? '/admin/login' : '/login';
      const activeSession = sessionForRequest('/auth/me', window.location.pathname);
      if (session === activeSession && window.location.pathname !== loginPath) {
        window.location.assign(loginPath);
      }
    }
    if (failure && 'error' in failure) {
      return Promise.reject(new ApiClientError(
        failure.error.code,
        failure.error.message,
        status,
        failure.error.details,
      ));
    }
    return Promise.reject(new ApiClientError('INTERNAL', error.message || 'The request failed.', status));
  },
);

function unwrap<T>(response: AxiosResponse<ApiSuccess<T> | ApiFailure>): ApiResult<T> {
  const body = response.data;
  if (!body.success) {
    throw new ApiClientError(body.error.code, body.error.message, response.status, body.error.details);
  }
  return { data: body.data, ...(body.meta ? { meta: body.meta } : {}) };
}

function request<T, D = unknown>(config: ApiConfig<D>): Promise<ApiResult<T>> {
  return instance.request<ApiSuccess<T> | ApiFailure>(config).then(unwrap);
}

export const api = Object.assign(instance, {
  get: <T = unknown>(url: string, config?: ApiConfig) => request<T>({ ...config, method: 'GET', url }),
  post: <T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>) => request<T, D>({ ...config, method: 'POST', url, data }),
  put: <T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>) => request<T, D>({ ...config, method: 'PUT', url, data }),
  patch: <T = unknown, D = unknown>(url: string, data?: D, config?: ApiConfig<D>) => request<T, D>({ ...config, method: 'PATCH', url, data }),
  delete: <T = unknown>(url: string, config?: ApiConfig) => request<T>({ ...config, method: 'DELETE', url }),
  getBlob: async (url: string, config?: ApiConfig) => (await instance.get<Blob>(url, { ...config, responseType: 'blob' })).data,
}) as ApiClient;
