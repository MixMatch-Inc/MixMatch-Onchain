import { ApiError, authHeaders, request } from '../services/api-client';

describe('api-client', () => {
  it('returns parsed JSON on success', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ hello: 'world' }),
    }) as unknown as typeof fetch;

    const result = await request<{ hello: string }>('/ping');

    expect(result).toEqual({ hello: 'world' });
  });

  it('throws an ApiError with the server message on failure', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ message: 'Invalid credentials', code: 'UNAUTHORIZED' }),
    }) as unknown as typeof fetch;

    await expect(request('/auth/login')).rejects.toMatchObject({
      message: 'Invalid credentials',
      code: 'UNAUTHORIZED',
    });
  });

  it('uses the first message when the server returns an array (class-validator style)', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ message: ['email must be an email', 'password too short'] }),
    }) as unknown as typeof fetch;

    await expect(request('/auth/register')).rejects.toBeInstanceOf(ApiError);
    await expect(request('/auth/register')).rejects.toMatchObject({ message: 'email must be an email' });
  });

  it('falls back to a generic message when the error body has no message', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: () => Promise.resolve(undefined),
    }) as unknown as typeof fetch;

    await expect(request('/broken')).rejects.toMatchObject({ message: 'Something went wrong' });
  });

  it('turns a 429 with Retry-After seconds into a friendly rate-limit error', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '30' : null) },
      json: () => Promise.resolve({ detail: 'Rate limit exceeded' }),
    }) as unknown as typeof fetch;

    await expect(request('/payments/send')).rejects.toMatchObject({
      status: 429,
      retryAfter: 30,
      message: 'Too many requests. Please try again in 30 seconds.',
    });
  });

  it('parses a Retry-After HTTP date header', async () => {
    const now = Date.now();
    const retryAt = new Date(now + 45_000).toUTCString();
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? retryAt : null) },
      json: () => Promise.resolve(undefined),
    }) as unknown as typeof fetch;

    await expect(request('/payments/send')).rejects.toMatchObject({
      status: 429,
    });
    await expect(request('/payments/send')).rejects.toMatchObject({
      message: expect.stringMatching(/try again in \d+ seconds/i),
    });
  });

  it('handles a slowapi {"error": ...} body on 429 without a Retry-After header', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ error: 'Rate limit exceeded' }),
    }) as unknown as typeof fetch;

    await expect(request('/auth/login')).rejects.toMatchObject({
      status: 429,
      message: 'Too many requests. Please wait a moment and try again.',
    });
  });

  it('builds a Bearer authorization header', () => {
    expect(authHeaders('tok-123')).toEqual({ Authorization: 'Bearer tok-123' });
  });
});
