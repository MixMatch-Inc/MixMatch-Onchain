import { parseSseEvent } from '../services/payments-client';

// #1666: these tests import the parser the stream actually uses, so deleting
// heartbeat handling or the versioned data envelope from
// `payments-client.ts` fails them instead of a local copy of the logic.
describe('payments SSE event parser', () => {
  const transaction = { id: 'tx-1', status: 'SUCCESS', amount: '100.0' };

  it('ignores heartbeat and ping events', () => {
    expect(parseSseEvent(`data: ${JSON.stringify({ version: '1.0', event_type: 'heartbeat' })}\n\n`)).toBeNull();
    expect(parseSseEvent(`data: ${JSON.stringify({ version: '1.0', event_type: 'ping' })}\n\n`)).toBeNull();
  });

  it('returns the transaction from a transaction_update event', () => {
    const raw = `data: ${JSON.stringify({ version: '1.0', event_type: 'transaction_update', transaction })}\n\n`;
    expect(parseSseEvent(raw)).toEqual(transaction);
  });

  it('returns the transaction from the versioned data envelope', () => {
    const raw = `data: ${JSON.stringify({ version: '1.0', event_type: 'transaction_update', data: transaction })}\n\n`;
    expect(parseSseEvent(raw)).toEqual(transaction);
  });

  it('returns null when the payload carries no transaction', () => {
    const raw = `data: ${JSON.stringify({ version: '1.0', event_type: 'something_else' })}\n\n`;
    expect(parseSseEvent(raw)).toBeNull();
  });

  it('returns null for malformed JSON payloads', () => {
    expect(parseSseEvent('data: {not-json\n\n')).toBeNull();
  });

  it('returns null for events without a data line', () => {
    expect(parseSseEvent(':keepalive comment\n\n')).toBeNull();
  });
});
