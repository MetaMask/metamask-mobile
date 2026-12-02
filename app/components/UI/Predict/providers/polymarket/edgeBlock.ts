/**
 * Polymarket "edge blocks".
 *
 * In some regions Polymarket's network edge rejects requests before they reach
 * the API, with HTTP 451 and a body such as `error code: 1026`. This is not an
 * outage and not a bug: it is the answer that Polymarket cannot be used from
 * the current network. Such responses must not be retried, must not open
 * Sentry issues, and should stop further background Predict reads for the
 * rest of the session.
 */

/** HTTP status Polymarket's edge returns for blocked regions. */
export const POLYMARKET_EDGE_BLOCK_STATUS = 451;

const EDGE_BLOCK_BODY_PATTERN = /error code:\s*1026\b/u;

export class PolymarketEdgeBlockedError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Polymarket request blocked in this region (status ${status})`);
    this.name = 'PolymarketEdgeBlockedError';
    this.status = status;
  }
}

/**
 * Whether an error is a Polymarket edge block. Also matches by name so the
 * check survives errors re-created across module boundaries.
 *
 * @param error - The caught error.
 * @returns true when the error is a {@link PolymarketEdgeBlockedError}.
 */
export const isPolymarketEdgeBlockedError = (error: unknown): boolean =>
  error instanceof PolymarketEdgeBlockedError ||
  (error instanceof Error && error.name === 'PolymarketEdgeBlockedError');

/**
 * Whether a response is an edge block: a 451, or any status whose body carries
 * the edge block code.
 *
 * @param status - HTTP status code.
 * @param body - Response body, when it was read.
 * @returns true when the response means the region is blocked at the edge.
 */
export const isPolymarketEdgeBlockResponse = (
  status: number,
  body?: string,
): boolean =>
  status === POLYMARKET_EDGE_BLOCK_STATUS ||
  (body !== undefined && EDGE_BLOCK_BODY_PATTERN.test(body));

let isEdgeBlocked = false;
const listeners = new Set<() => void>();

/** Latches the session edge-blocked flag and notifies subscribers once. */
export const markPolymarketEdgeBlocked = (): void => {
  if (isEdgeBlocked) {
    return;
  }
  isEdgeBlocked = true;
  listeners.forEach((listener) => listener());
};

/** @returns Whether any Polymarket request was edge blocked this session. */
export const isPolymarketEdgeBlocked = (): boolean => isEdgeBlocked;

/**
 * Subscribes to the session edge-blocked flag.
 *
 * @param listener - Called once when the flag latches.
 * @returns Unsubscribe function.
 */
export const subscribePolymarketEdgeBlocked = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Clears the session flag. Tests only. */
export const resetPolymarketEdgeBlockedForTesting = (): void => {
  isEdgeBlocked = false;
  listeners.clear();
};
