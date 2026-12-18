import { ApiError, NetworkError, TimeoutError } from './api-client';

const FALLBACK = 'Something went wrong. Please try again.';

/**
 * Maps any thrown error to user-facing copy (#1673). Server-provided field
 * messages are shown verbatim only for validated request errors; transport
 * and auth/rate-limit failures get friendly wording instead of raw strings.
 */
export function errorCopy(err: unknown, fallback: string = FALLBACK): string {
  if (err instanceof NetworkError) {
    return 'You appear to be offline. Check your connection and try again.';
  }
  if (err instanceof TimeoutError) {
    return 'The request timed out. Please try again.';
  }
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Your session has expired. Please sign in again.';
    if (err.status === 403) return 'You do not have access to do that.';
    if (err.status === 429) {
      return err.retryAfter && err.retryAfter > 0
        ? `Too many attempts. Please try again in ${err.retryAfter} seconds.`
        : 'Too many attempts. Please wait a moment and try again.';
    }
    if ((err.status ?? 500) >= 500) return 'MixMatch is having trouble right now. Please try again shortly.';
    return err.message || fallback;
  }
  return fallback;
}
