import { logger } from './logger';

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

export class ApiError extends Error {
  code?: string;
  status?: number;

  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/** Transport-level failure (offline, DNS, aborted) distinct from API errors (#1673). */
export class NetworkError extends Error {
  cause?: unknown;

  constructor(cause?: unknown) {
    super('Network request failed');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

export function authHeaders(accessToken: string): HeadersInit {
  return { Authorization: `Bearer ${accessToken}` };
}

type RefreshProvider = () => Promise<string | null>;

let refreshProvider: RefreshProvider | null = null;
let refreshing: Promise<string | null> | null = null;

/** Registers (or clears) the session hook consulted on a 401 (#1675). */
export function registerAuthRefresh(provider: RefreshProvider | null): void {
  refreshProvider = provider;
}

/** Single-flight refresh: concurrent 401s share one rotation attempt (#1675). */
function refreshOnce(): Promise<string | null> {
  if (!refreshProvider) return Promise.resolve(null);
  refreshing ??= refreshProvider().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function request<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch (err) {
    logger.debug('network request failed', { path });
    throw new NetworkError(err);
  }

  if (response.status === 401 && retry && !path.startsWith('/auth/')) {
    const rotatedToken = await refreshOnce();
    if (rotatedToken) {
      const headers = {
        'Content-Type': 'application/json',
        ...options.headers,
        Authorization: `Bearer ${rotatedToken}`,
      };
      return request<T>(path, { ...options, headers }, false);
    }
  }

  const data: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const err = data as { message?: string | string[]; code?: string } | undefined;
    const message = Array.isArray(err?.message) ? err?.message[0] : err?.message;
    logger.debug('request rejected', { path, status: response.status });
    throw new ApiError(message ?? 'Something went wrong', err?.code, response.status);
  }

  return data as T;
}
