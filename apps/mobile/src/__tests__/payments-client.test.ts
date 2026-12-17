import { waitFor } from '@testing-library/react-native';
import {
  establishTrustline,
  getStellarAccount,
  getTransactionHistory,
  getTransactionStatus,
  quotePath,
  reconcileTransaction,
  sendPayment,
  subscribeToTransactionStream,
} from '../services/payments-client';

function sseBodyStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(chunks[index]));
      index += 1;
    },
  });
}

const VALID_ADDRESS = 'G'.repeat(56);
const VALID_ISSUER = 'B'.padEnd(56, 'A');

describe('payments-client endpoints', () => {
  let fetchMock: jest.Mock;
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: () => Promise.resolve({}),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sendPayment posts to /payments/send with an auth header', async () => {
    await sendPayment({ destinationPublicKey: VALID_ADDRESS, amount: '10' }, 'tok');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/send');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual({ destinationPublicKey: VALID_ADDRESS, amount: '10' });
  });

  it('getStellarAccount hits /payments/account with an auth header', async () => {
    await getStellarAccount('tok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/account');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('getTransactionStatus hits /payments/:id/status with an auth header', async () => {
    await getTransactionStatus('tx-1', 'tok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/tx-1/status');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('getTransactionHistory omits query params when not provided', async () => {
    await getTransactionHistory({}, 'tok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/payments\/history$/);
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('getTransactionHistory includes page and limit when provided', async () => {
    await getTransactionHistory({ page: 2, limit: 10 }, 'tok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('page=2');
    expect(url).toContain('limit=10');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('reconcileTransaction posts to /payments/:id/reconcile with an auth header', async () => {
    await reconcileTransaction('tx-1', 'tok');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/tx-1/reconcile');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });

  it('establishTrustline posts the input body to /payments/trustlines with an auth header', async () => {
    const input = {
      assetCode: 'USDC',
      assetIssuer: VALID_ISSUER,
      limit: '100',
    };
    await establishTrustline(input, 'tok');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/trustlines');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual(input);
  });

  it('quotePath posts the quote request to /payments/quote with an auth header', async () => {
    const input = {
      source: { assetCode: 'XLM' },
      dest: { assetCode: 'USDC', assetIssuer: VALID_ISSUER },
      amount: '10',
      mode: 'strictSend' as const,
    };
    await quotePath(input, 'tok');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/quote');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(init.body)).toEqual(input);
  });
});

describe('subscribeToTransactionStream', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('authenticates via a ?token= query param and parses SSE events into transaction updates', async () => {
    const transaction = { id: 'tx-1', status: 'SUCCESS' };
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: sseBodyStream([`data: ${JSON.stringify({ transaction })}\n\n`]),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const onTransaction = jest.fn();
    const onError = jest.fn();
    const handle = subscribeToTransactionStream('tok', onTransaction, onError);

    await waitFor(() => expect(onTransaction).toHaveBeenCalledWith(transaction));
    expect(onError).not.toHaveBeenCalled();

    const [url] = fetchMock.mock.calls[0];
    expect(url).toContain('/payments/stream?token=tok');

    handle.close();
  });

  it('parses multiple SSE events split across chunks', async () => {
    const first = { id: 'tx-1', status: 'PENDING' };
    const second = { id: 'tx-1', status: 'SUCCESS' };
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: sseBodyStream([
        `data: ${JSON.stringify({ transaction: first })}\n\n`,
        `data: ${JSON.stringify({ transaction: second })}\n\n`,
      ]),
    }) as unknown as typeof fetch;

    const onTransaction = jest.fn();
    const handle = subscribeToTransactionStream('tok', onTransaction);

    await waitFor(() => expect(onTransaction).toHaveBeenCalledTimes(2));
    expect(onTransaction).toHaveBeenNthCalledWith(1, first);
    expect(onTransaction).toHaveBeenNthCalledWith(2, second);

    handle.close();
  });

  it('reassembles a single event fragmented mid-event and ignores heartbeats and malformed JSON', async () => {
    const transaction = { id: 'tx-1', status: 'PENDING' };
    const fullEvent = `data: ${JSON.stringify({ transaction })}\n\n`;
    const heartbeat = `data: ${JSON.stringify({ event_type: 'heartbeat' })}\n\n`;
    const malformed = 'data: {not-json\n\n';
    // One transaction event delivered as non-aligned slices, with a heartbeat
    // and a malformed event mixed into the same byte sequence (#1667).
    const combined = heartbeat + fullEvent + malformed;
    const slices = [combined.slice(0, 5), combined.slice(5, 40), combined.slice(40)];

    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: sseBodyStream(slices),
    }) as unknown as typeof fetch;

    const onTransaction = jest.fn();
    const onError = jest.fn();
    const handle = subscribeToTransactionStream('tok', onTransaction, onError);

    await waitFor(() => expect(onTransaction).toHaveBeenCalledTimes(1));
    expect(onTransaction).toHaveBeenCalledWith(transaction);
    expect(onError).not.toHaveBeenCalled();

    handle.close();
  });

  it('parses the versioned data envelope as well as the transaction field', async () => {
    const transaction = { id: 'tx-2', status: 'FAILED' };
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => null },
      body: sseBodyStream([`data: ${JSON.stringify({ version: '1.0', event_type: 'transaction_update', data: transaction })}\n\n`]),
    }) as unknown as typeof fetch;

    const onTransaction = jest.fn();
    const handle = subscribeToTransactionStream('tok', onTransaction);

    await waitFor(() => expect(onTransaction).toHaveBeenCalledWith(transaction));

    handle.close();
  });

  it('calls onError when the stream request fails', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, body: null }) as unknown as typeof fetch;

    const onError = jest.fn();
    const handle = subscribeToTransactionStream('bad-token', jest.fn(), onError);

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    handle.close();
  });

  it('does not call onError after close() even if the underlying request later rejects', async () => {
    let rejectFetch!: (error: unknown) => void;
    globalThis.fetch = jest.fn().mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectFetch = reject;
      }),
    ) as unknown as typeof fetch;

    const onError = jest.fn();
    const handle = subscribeToTransactionStream('tok', jest.fn(), onError);
    handle.close();
    rejectFetch(new Error('aborted'));

    await waitFor(() => {
      expect(onError).not.toHaveBeenCalled();
    });
  });
});
