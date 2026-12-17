import { API_URL, ApiError, authHeaders, request } from '../services/api-client';

/** Response mock that carries `status` and `headers` like a real fetch Response (#1669). */
function jsonResponse(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) {
  const status = init.status ?? 200;
  return {
    ok: status < 400,
    status,
    headers: { get: (name: string) => init.headers?.[name] ?? null },
    json: body === undefined ? () => Promise.reject(new Error('not json')) : () => Promise.resolve(body),
  };
}

describe('api-client', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  // #1665: every assignment to globalThis.fetch is undone, so tests stay
  // order-independent no matter how suites are shuffled.
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('returns parsed JSON on success', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse({ hello: 'world' })) as unknown as typeof fetch;

    const result = await request<{ hello: string }>('/ping');

    expect(result).toEqual({ hello: 'world' });
  });

  it('targets the configured API base URL', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse({})) as unknown as typeof fetch;

    await request('/ping');

    const fetchMock = globalThis.fetch as unknown as jest.Mock;
    expect(API_URL).toMatch(/^https?:\/\//);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/ping`);
  });

  it('throws an ApiError with the server message on failure', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(
      jsonResponse({ message: 'Invalid credentials', code: 'UNAUTHORIZED' }, { status: 401 }),
    ) as unknown as typeof fetch;

    await expect(request('/auth/login')).rejects.toMatchObject({
      message: 'Invalid credentials',
      code: 'UNAUTHORIZED',
    });
  });

  it('uses the first message when the server returns an array (class-validator style)', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(
      jsonResponse({ message: ['email must be an email', 'password too short'] }, { status: 400 }),
    ) as unknown as typeof fetch;

    await expect(request('/auth/register')).rejects.toBeInstanceOf(ApiError);
    await expect(request('/auth/register')).rejects.toMatchObject({ message: 'email must be an email' });
  });

  it('falls back to a generic message when the error body has no message', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse(undefined, { status: 500 })) as unknown as typeof fetch;

    await expect(request('/broken')).rejects.toMatchObject({ message: 'Something went wrong' });
  });

  it('rejects when the network itself fails', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('fetch failed')) as unknown as typeof fetch;

    await expect(request('/ping')).rejects.toBeInstanceOf(TypeError);
  });

  it('resolves with undefined when the response body is not JSON', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse(undefined, { status: 200 })) as unknown as typeof fetch;

    await expect(request('/empty')).resolves.toBeUndefined();
  });

  it('merges caller headers into the JSON content type and lets callers override it', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue(jsonResponse({})) as unknown as typeof fetch;

    await request('/traced', {
      headers: { 'X-Trace-Id': 'trace-1', 'Content-Type': 'text/plain' } as HeadersInit,
    });

    const fetchMock = globalThis.fetch as unknown as jest.Mock;
    expect(fetchMock.mock.calls[0][1].headers).toEqual({
      'Content-Type': 'text/plain',
      'X-Trace-Id': 'trace-1',
    });
  });

  it('builds a Bearer authorization header', () => {
    expect(authHeaders('tok-123')).toEqual({ Authorization: 'Bearer tok-123' });
  });
});
