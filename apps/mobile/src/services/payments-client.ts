import type {
  EstablishTrustlineInput,
  EstablishTrustlineResponse,
  PathQuoteInput,
  PathQuoteResponse,
  SendPaymentInput,
  SendPaymentResponse,
  StellarAccountResponse,
  TransactionHistoryResponse,
  TransactionRecord,
  TransactionStatusResponse,
} from '@mixmatch/shared';
import { API_URL, authHeaders, request } from './api-client';

export function sendPayment(input: SendPaymentInput, accessToken: string): Promise<SendPaymentResponse> {
  return request<SendPaymentResponse>('/payments/send', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(input),
  });
}

export function getStellarAccount(accessToken: string): Promise<StellarAccountResponse> {
  return request<StellarAccountResponse>('/payments/account', {
    headers: authHeaders(accessToken),
  });
}

export function getTransactionStatus(id: string, accessToken: string): Promise<TransactionStatusResponse> {
  return request<TransactionStatusResponse>(`/payments/${id}/status`, {
    headers: authHeaders(accessToken),
  });
}

export interface TransactionHistoryParams {
  page?: number;
  limit?: number;
}

export function getTransactionHistory(
  params: TransactionHistoryParams,
  accessToken: string,
): Promise<TransactionHistoryResponse> {
  const query = new URLSearchParams();
  if (params.page) query.set('page', String(params.page));
  if (params.limit) query.set('limit', String(params.limit));
  const qs = query.toString();

  return request<TransactionHistoryResponse>(`/payments/history${qs ? `?${qs}` : ''}`, {
    headers: authHeaders(accessToken),
  });
}

export function reconcileTransaction(id: string, accessToken: string): Promise<TransactionStatusResponse> {
  return request<TransactionStatusResponse>(`/payments/${id}/reconcile`, {
    method: 'POST',
    headers: authHeaders(accessToken),
  });
}

export function establishTrustline(
  input: EstablishTrustlineInput,
  accessToken: string,
): Promise<EstablishTrustlineResponse> {
  return request<EstablishTrustlineResponse>('/payments/trustlines', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(input),
  });
}

export function quotePath(input: PathQuoteInput, accessToken: string): Promise<PathQuoteResponse> {
  return request<PathQuoteResponse>('/payments/quote', {
    method: 'POST',
    headers: authHeaders(accessToken),
    body: JSON.stringify(input),
  });
}

export interface TransactionStreamHandle {
  close: () => void;
}

interface SseEventPayload {
  version?: string;
  event_type?: string;
  transaction?: TransactionRecord;
  data?: TransactionRecord;
}

/**
 * Parses one raw SSE event (the text between two `\n\n` boundaries).
 * Returns `null` for heartbeats, malformed JSON, and events that carry no
 * transaction, so callers only ever see real updates (#1666).
 */
export function parseSseEvent(rawEvent: string): TransactionRecord | null {
  const dataLine = rawEvent.split('\n').find((line) => line.startsWith('data:'));
  if (!dataLine) return null;
  try {
    const payload = JSON.parse(dataLine.slice('data:'.length).trim()) as SseEventPayload;
    // Port #1170: keepalive heartbeat events carry no transaction.
    if (payload.event_type === 'heartbeat' || payload.event_type === 'ping') return null;
    return payload.transaction ?? payload.data ?? null;
  } catch {
    // Ignore malformed chunk; the diagnostics layer logs it (#1674).
    return null;
  }
}

/**
 * Subscribes to `GET /payments/stream` (Server-Sent Events) for real-time
 * transaction status updates, instead of polling `getTransactionStatus`.
 * Authenticates via `?token=` in the URL since `fetch`/`EventSource` can't
 * attach a custom Authorization header to an SSE request.
 *
 * Requires the runtime's `fetch` to support streaming response bodies
 * (`response.body` as a `ReadableStream`) — true on recent Hermes/React
 * Native, but not guaranteed on every device. If the stream can't be
 * opened or drops permanently, `onError` fires; callers should fall back
 * to polling `getTransactionStatus`/`getTransactionHistory` in that case
 * rather than assume the stream will recover on its own.
 */
export function subscribeToTransactionStream(
  accessToken: string,
  onTransaction: (transaction: TransactionRecord) => void,
  onError?: (error: unknown) => void,
): TransactionStreamHandle {
  const controller = new AbortController();
  let closed = false;

  void (async () => {
    try {
      const response = await fetch(`${API_URL}/payments/stream?token=${encodeURIComponent(accessToken)}`, {
        headers: { Accept: 'text/event-stream' },
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Transaction stream request failed: HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const transaction = parseSseEvent(rawEvent);
          if (transaction) {
            onTransaction(transaction);
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
    } catch (error) {
      if (!closed) {
        onError?.(error);
      }
    }
  })();

  return {
    close: () => {
      closed = true;
      controller.abort();
    },
  };
}
