import type { CouponInstance, Order } from './types';

const TOKEN_KEY = 'ai-token';
const ADMIN_TOKEN_KEY = 'ai-admin-token';

export class ApiError extends Error {
  status: number;
  retryAfter?: number;
  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

export function getAdminToken(): string {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAdminToken(token: string | null) {
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  timeoutMs?: number;
}

async function request<T>(path: string, options: RequestOptions, token: string): Promise<T> {
  const { method = 'GET', body, timeoutMs = 20000 } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    window.clearTimeout(timer);
    if ((error as Error).name === 'AbortError') throw new ApiError(0, '请求超时，请稍后重试');
    throw new ApiError(0, '网络连接暂时不可用，请检查网络后重试');
  }
  window.clearTimeout(timer);

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const data = (payload || {}) as { message?: string; retryAfter?: number };
    throw new ApiError(response.status, data.message || '请求暂时无法完成，请稍后重试', data.retryAfter);
  }
  return payload as T;
}

export function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return request<T>(path, options, getToken());
}

/** 管理后台接口：使用独立的管理员令牌，不携带普通用户令牌 */
export function apiAdmin<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return request<T>(path, options, getAdminToken());
}

export function errorMessage(error: unknown, fallback = '操作未能完成，请稍后重试'): string {
  if (error instanceof ApiError) return error.message || fallback;
  if (error instanceof Error) return error.message || fallback;
  return fallback;
}

export interface CouponMineResponse {
  coupons: CouponInstance[];
  benefits: import('./types').BenefitCard[];
}

export interface OrdersResponse {
  orders: Order[];
}

export interface OrderResponse {
  order: Order;
  payment?: import('./types').PaymentInfo | null;
  paid?: boolean;
  message?: string;
}
