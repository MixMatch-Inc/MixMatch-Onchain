import type { AuthTokenResponse, TransactionRecord } from '@mixmatch/shared';

/** Shared address fixtures used by the payment-form and history-list suites (#1671). */
export const VALID_ADDRESS = 'G'.padEnd(56, 'A');
export const VALID_ISSUER = 'G'.padEnd(56, 'B');

/** Builds a complete `TransactionRecord`; overrides replace top-level fields. */
export function buildTransaction(overrides: Partial<TransactionRecord> = {}): TransactionRecord {
  return {
    id: 'tx-1',
    idempotencyKey: 'key-1',
    stellarAccountId: 'acct-1',
    destinationPublicKey: VALID_ADDRESS,
    amount: '10',
    memo: null,
    assetCode: null,
    assetIssuer: null,
    receiveAssetCode: null,
    receiveAssetIssuer: null,
    destAmount: null,
    status: 'SUCCESS',
    stellarTxHash: 'hash',
    failureCode: null,
    failureReason: null,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/** Builds an `AuthTokenResponse` fixture whose user carries `role`, matching `AuthUser` (#1670). */
export function buildAuth(overrides: Partial<AuthTokenResponse> = {}): AuthTokenResponse {
  return {
    user: {
      id: '1',
      email: 'alice@test.com',
      role: 'USER',
      createdAt: '2025-01-01T00:00:00.000Z',
      updatedAt: '2025-01-01T00:00:00.000Z',
    },
    accessToken: 'token-abc',
    ...overrides,
  };
}
