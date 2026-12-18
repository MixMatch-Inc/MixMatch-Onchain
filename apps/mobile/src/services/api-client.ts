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
