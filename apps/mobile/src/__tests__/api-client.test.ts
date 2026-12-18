import {
  ApiError,
  authHeaders,
  parseErrorBody,
  parseRetryAfter,
  request,
  TimeoutError,
  type ParsedErrorBody,
} from '../services/api-client';

describe('api-client', () => {
  it('returns parsed JSON on success', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ hello: 'world' }),
    }) as unknown as typeof fetch;

    const result = await request<{ hello: string }>('/ping');

    expect(result).toEqual({ hello: 'world' });
  });

  it('throws an ApiError with the server message on failure', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: () => Promise.resolve({ message: 'Invalid credentials', code: 'UNAUTHORIZED' }),
    }) as unknown as typeof fetch;

    await expect(request('/auth/login')).rejects.toMatchObject({
      message: 'Invalid credentials',
      code: 'UNAUTHORIZED',
      status: 401,
    });
  });

  it('uses the first message when the server returns an array (class-validator style)', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: () => Promise.resolve({ message: ['email must be an email', 'password too short'] }),
    }) as unknown as typeof fetch;

    await expect(request('/auth/register')).rejects.toBeInstanceOf(ApiError);
    await expect(request('/auth/register')).rejects.toMatchObject({ message: 'email must be an email' });
  });

  it('falls back to a generic message when the error body has no message', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve(undefined),
    }) as unknown as typeof fetch;

    await expect(request('/broken')).rejects.toMatchObject({ message: 'Something went wrong' });
  });

  it('carries the HTTP status on ApiError', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: () => Promise.resolve({ code: 'CONFLICT', message: 'Already exists' }),
    }) as unknown as typeof fetch;

    await expect(request('/thing')).rejects.toMatchObject({
      status: 409,
      code: 'CONFLICT',
      message: 'Already exists',
    });
  });

  it('parses Retry-After headers into ApiError.retryAfter', async () => {
    const headers = {
      get: (name: string) => (name.toLowerCase() === 'retry-after' ? '30' : null),
    };
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers,
      json: () => Promise.resolve({ message: 'Too many requests' }),
    }) as unknown as typeof fetch;

    await expect(request('/limited')).rejects.toMatchObject({
      status: 429,
      retryAfter: 30,
    });
  });

  it('times out a hung request with a TimeoutError', async () => {
    globalThis.fetch = jest.fn(
      (_url: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ) as unknown as typeof fetch;

    await expect(request('/slow', { timeoutMs: 10 })).rejects.toBeInstanceOf(TimeoutError);
  });

  it('forwards a caller abort signal', async () => {
    const controller = new AbortController();
    globalThis.fetch = jest.fn(
      (_url: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ) as unknown as typeof fetch;

    const pending = request('/slow', { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('builds a Bearer authorization header', () => {
    expect(authHeaders('tok-123')).toEqual({ Authorization: 'Bearer tok-123' });
  });
});

describe('parseErrorBody', () => {
  const cases: Array<[string, unknown, Partial<ParsedErrorBody>]> = [
    [
      'domain error',
      { code: 'BAD_THING', message: 'Domain message' },
      { message: 'Domain message', code: 'BAD_THING' },
    ],
    [
      'Nest validation array',
      { message: ['first issue', 'second issue'] },
      { message: 'first issue' },
    ],
    [
      'FastAPI HTTPException',
      { detail: 'Not found' },
      { message: 'Not found' },
    ],
    [
      'FastAPI 422 validation array',
      { detail: [{ loc: ['body', 'email'], msg: 'value is not a valid email', type: 'value_error' }] },
      { message: 'value is not a valid email' },
    ],
    [
      'slowapi error',
      { error: 'Rate limit exceeded' },
      { message: 'Rate limit exceeded' },
    ],
    ['empty body', undefined, { message: 'Something went wrong' }],
  ];

  it.each(cases)('normalises %s', (_label, input, expected) => {
    expect(parseErrorBody(input)).toMatchObject(expected);
  });
});

describe('parseRetryAfter', () => {
  it('parses delta seconds', () => {
    expect(parseRetryAfter('12')).toBe(12);
  });

  it('parses HTTP dates relative to now', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const retryAt = new Date(now + 45_000).toUTCString();
    expect(parseRetryAfter(retryAt, now)).toBe(45);
  });

  it('returns undefined for junk values', () => {
    expect(parseRetryAfter('not-a-date')).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});
