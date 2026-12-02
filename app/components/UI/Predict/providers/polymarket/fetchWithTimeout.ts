import {
  PolymarketEdgeBlockedError,
  POLYMARKET_EDGE_BLOCK_STATUS,
  isPolymarketEdgeBlockResponse,
  markPolymarketEdgeBlocked,
} from './edgeBlock';

export const POLYMARKET_REQUEST_TIMEOUT_MS = 35_000;

/**
 * The geoblock check gates every Predict action, so a dropped connection must
 * not hold it for the full request timeout.
 */
export const POLYMARKET_GEOBLOCK_TIMEOUT_MS = 5_000;

/**
 * Idempotent data-api reads behind the homepage balance and positions. A
 * dropped connection should fail fast instead of keeping the homepage loading.
 */
export const POLYMARKET_READ_TIMEOUT_MS = 15_000;

export interface FetchWithTimeoutOptions {
  /** Overrides {@link POLYMARKET_REQUEST_TIMEOUT_MS}. */
  timeoutMs?: number;
}

export class PolymarketRequestTimeoutError extends Error {
  constructor(cause: unknown) {
    super('Polymarket request timed out', { cause });
    this.name = 'PolymarketRequestTimeoutError';
  }
}

export class PolymarketRequestCancelledError extends Error {
  constructor(cause: unknown) {
    super('Polymarket request cancelled', { cause });
    this.name = 'PolymarketRequestCancelledError';
  }
}

export const isExpectedPolymarketRequestAbort = (error: unknown): boolean =>
  error instanceof PolymarketRequestTimeoutError ||
  error instanceof PolymarketRequestCancelledError ||
  (error instanceof Error &&
    (error.name === 'PolymarketRequestTimeoutError' ||
      error.name === 'PolymarketRequestCancelledError'));

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  { timeoutMs = POLYMARKET_REQUEST_TIMEOUT_MS }: FetchWithTimeoutOptions = {},
): Promise<Response> {
  const controller = new AbortController();
  let didTimeout = false;
  let didCallerAbort = init.signal?.aborted ?? false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const abortFromCaller = () => {
    if (didTimeout) {
      return;
    }
    didCallerAbort = true;
    if (timeout) {
      clearTimeout(timeout);
    }
    controller.abort(init.signal?.reason);
  };

  if (didCallerAbort) {
    abortFromCaller();
  } else {
    init.signal?.addEventListener('abort', abortFromCaller, { once: true });
    timeout = setTimeout(() => {
      didTimeout = true;
      init.signal?.removeEventListener('abort', abortFromCaller);
      controller.abort();
    }, timeoutMs);
  }

  let response: Response;
  try {
    response = await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (didTimeout) {
      throw new PolymarketRequestTimeoutError(error);
    }
    if (didCallerAbort) {
      throw new PolymarketRequestCancelledError(error);
    }
    throw error;
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
    init.signal?.removeEventListener('abort', abortFromCaller);
  }

  await throwIfEdgeBlocked(response);
  return response;
}

/**
 * Throws {@link PolymarketEdgeBlockedError} and latches the session flag when
 * Polymarket's edge rejected the request for the current region. Only a 451,
 * or a 403 whose body carries the edge block code, is inspected; the body is
 * read from a clone so callers can still consume the original response.
 *
 * @param response - The fetch response.
 */
async function throwIfEdgeBlocked(response: Response): Promise<void> {
  const status = response?.status;
  if (status !== POLYMARKET_EDGE_BLOCK_STATUS && status !== 403) {
    return;
  }

  let body: string | undefined;
  if (status === 403 && typeof response.clone === 'function') {
    try {
      body = await response.clone().text();
    } catch {
      body = undefined;
    }
  }

  if (isPolymarketEdgeBlockResponse(status, body)) {
    markPolymarketEdgeBlocked();
    throw new PolymarketEdgeBlockedError(status);
  }
}
