import {
  PolymarketEdgeBlockedError,
  POLYMARKET_EDGE_BLOCK_STATUS,
  isPolymarketEdgeBlockResponse,
  markPolymarketEdgeBlocked,
  arePolymarketRequestsPaused,
  isPredictWalletLocked,
  polymarketPauseError,
  pendingPolymarketCheck,
} from './edgeBlock';

export const POLYMARKET_GEOBLOCK_URL = 'https://polymarket.com/api/geoblock';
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

/**
 * Largest 403 body worth reading to look for the edge block code. The code
 * appears at the start of the edge payload, so a body above this is a normal
 * error response and must not pay a full read.
 */
const EDGE_BLOCK_PROBE_MAX_BYTES = 2_048;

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
  const polymarket = isPolymarketHost(input);
  const initialCheck = pendingPolymarketCheck();
  if (
    initialCheck &&
    polymarket &&
    input !== POLYMARKET_GEOBLOCK_URL &&
    !isPredictWalletLocked()
  ) {
    await initialCheck;
  }
  if (
    polymarket &&
    arePolymarketRequestsPaused() &&
    (isPredictWalletLocked() || input !== POLYMARKET_GEOBLOCK_URL)
  ) {
    throw polymarketPauseError();
  }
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

  if (polymarket) {
    await throwIfEdgeBlocked(response);
  }
  return response;
}

function extractHostname(input: RequestInfo | URL): string | undefined {
  let rawUrl: string;
  if (typeof input === 'string') {
    rawUrl = input;
  } else if (input instanceof URL) {
    return input.hostname.toLowerCase();
  } else {
    rawUrl = input.url;
  }

  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * Only Polymarket hosts participate in edge-block latching; MetaMask's own
 * relayer (`CLOB_RELAYER`) shares `fetchWithTimeout` and must not trip the
 * Polymarket edge-block latch or report as a Polymarket edge block.
 */
function isPolymarketHost(input: RequestInfo | URL): boolean {
  const hostname = extractHostname(input);
  if (!hostname) {
    return false;
  }
  return hostname === 'polymarket.com' || hostname.endsWith('.polymarket.com');
}

/**
 * Throws {@link PolymarketEdgeBlockedError} and latches the block when
 * Polymarket's edge rejected the request for the current region.
 *
 * Polymarket answers a 451 with the edge code, so the status alone settles it.
 * A 403 is only inspected when its body carries the edge code, and the body is
 * read from a clone so callers can still consume the original response.
 *
 * The clone is skipped when the response declares a `Content-Length` above
 * {@link EDGE_BLOCK_PROBE_MAX_BYTES}: the edge code is a few bytes at the start
 * of the payload, so a legitimate 403 (auth, rate limit) with a known large
 * body — an HTML error page, say — pays no extra full-body read. Responses
 * without a `Content-Length` header (such as chunked transfers) are still read.
 *
 * @param response - The fetch response.
 */
async function throwIfEdgeBlocked(response: Response): Promise<void> {
  const status = response?.status;

  if (status === POLYMARKET_EDGE_BLOCK_STATUS) {
    markPolymarketEdgeBlocked();
    throw new PolymarketEdgeBlockedError(status);
  }

  if (status !== 403 || typeof response.clone !== 'function') {
    return;
  }

  if (declaredBodySize(response) > EDGE_BLOCK_PROBE_MAX_BYTES) {
    return;
  }

  let body: string | undefined;
  try {
    body = await response.clone().text();
  } catch {
    body = undefined;
  }

  if (isPolymarketEdgeBlockResponse(status, body)) {
    markPolymarketEdgeBlocked();
    throw new PolymarketEdgeBlockedError(status);
  }
}

/**
 * The body length a response declares, or 0 when it declares nothing.
 *
 * @param response - The fetch response.
 * @returns The declared byte length.
 */
function declaredBodySize(response: Response): number {
  const header = response?.headers?.get?.('content-length');
  const declared =
    header === null || header === undefined ? Number.NaN : Number(header);
  return Number.isFinite(declared) && declared > 0 ? declared : 0;
}
