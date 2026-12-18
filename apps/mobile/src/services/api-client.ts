export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000';

export interface ApiErrorOptions {
  code?: string;
  status?: number;
  retryAfter?: number;
}

export class ApiError extends Error {
  code?: string;
  status?: number;
  retryAfter?: number;

  constructor(
    message: string,
    codeOrOptions?: string | ApiErrorOptions,
    status?: number,
    retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
    if (typeof codeOrOptions === 'string') {
      this.code = codeOrOptions;
      this.status = status;
      this.retryAfter = retryAfter;
    } else if (codeOrOptions) {
      this.code = codeOrOptions.code;
      this.status = codeOrOptions.status;
      this.retryAfter = codeOrOptions.retryAfter;
    }
  }
}

export class NetworkError extends Error {
  cause?: unknown;

  constructor(cause?: unknown) {
    super('Network request failed');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

export type UnauthorizedHandler = () => void;

const unauthorizedHandlers = new Set<UnauthorizedHandler>();

/** Registers a callback invoked whenever any API call returns 401 (#1563). */
export function registerUnauthorizedHandler(handler: UnauthorizedHandler): () => void {
  unauthorizedHandlers.add(handler);
  return () => {
    unauthorizedHandlers.delete(handler);
  };
}

function notifyUnauthorized(): void {
  for (const handler of [...unauthorizedHandlers]) {
    try {
      handler();
    } catch {
      // One failing handler must not stop the others from clearing state.
    }
  }
}

export class NetworkError extends Error {
  cause?: unknown;

  constructor(cause?: unknown) {
    super('Network request failed');
    this.name = 'NetworkError';
    this.cause = cause;
  }
}

interface ParsedErrorBody {
  message: string;
  code?: string;
  retryAfter?: number;
}

function firstNonEmptyString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim().length > 0) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstNonEmptyString(item);
      if (found) return found;
    }
  }
  return undefined;
}

function messageFromDetail(detail: unknown): string | undefined {
  if (typeof detail === 'string') return detail.trim() ? detail : undefined;
  if (Array.isArray(detail)) {
    for (const item of detail) {
      const found = messageFromDetail(item);
      if (found) return found;
    }
    return undefined;
  }
  if (detail && typeof detail === 'object') {
    const record = detail as Record<string, unknown>;
    for (const key of ['msg', 'message', 'detail', 'error']) {
      const found = firstNonEmptyString(record[key]);
      if (found) return found;
    }
  }
  return undefined;
}

export function parseRetryAfter(value: unknown, now: number = Date.now()): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.ceil(value);
  }
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) return Math.ceil(Number(trimmed));
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return Math.max(0, Math.ceil((timestamp - now) / 1000));
  }
  return undefined;
}

function parseErrorBody(data: unknown): ParsedErrorBody {
  if (!data || typeof data !== 'object') {
    return { message: FALLBACK_MESSAGE };
  }
  const body = data as Record<string, unknown>;
  const message =
    firstNonEmptyString(body.message) ??
    messageFromDetail(body.detail) ??
    firstNonEmptyString(body.error) ??
    FALLBACK_MESSAGE;
  const code = typeof body.code === 'string' ? body.code : undefined;
  const retryAfter = parseRetryAfter(body.retryAfter ?? body.retry_after);
  return { message, code, retryAfter };
}

function readHeader(response: Response, name: string): string | undefined {
  const headers = response.headers as unknown as { get?: (key: string) => string | null } | undefined;
  if (!headers || typeof headers.get !== 'function') return undefined;
  return headers.get(name) ?? undefined;
}

export function rateLimitMessage(retryAfter?: number): string {
  if (retryAfter !== undefined && retryAfter > 0) {
    const unit = retryAfter === 1 ? 'second' : 'seconds';
    return `Too many requests. Please try again in ${retryAfter} ${unit}.`;
  }
  return 'Too many requests. Please wait a moment and try again.';
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
    });
  } catch (err) {
    throw new NetworkError(err);
  }

  const data: unknown = await response.json().catch(() => undefined);

  if (!response.ok) {
    const err = data as { message?: string | string[]; detail?: unknown; code?: string } | undefined;
    const message = Array.isArray(err?.message)
      ? err?.message[0]
      : err?.message ?? (typeof err?.detail === 'string' ? err.detail : undefined);

    if (response.status === 401) {
      notifyUnauthorized();
    }

    throw new ApiError(message ?? 'Something went wrong', {
      code: err?.code,
      status: response.status,
    });
  }

  return data as T;
}

export function authHeaders(accessToken: string): HeadersInit {
  return { Authorization: `Bearer ${accessToken}` };
}
