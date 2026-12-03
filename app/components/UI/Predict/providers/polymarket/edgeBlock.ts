/**
 * Polymarket "edge blocks".
 *
 * In some regions Polymarket's network edge rejects requests before they reach
 * the API, with HTTP 451 and a body such as `error code: 1026`. This is not an
 * outage and not a bug: it is the answer that Polymarket cannot be used from
 * the current network. Such responses must not be retried, must not open
 * Sentry issues, and should stop further background Predict reads.
 */

/** HTTP status Polymarket's edge returns for blocked regions. */
export const POLYMARKET_EDGE_BLOCK_STATUS = 451;

/**
 * How long a block suppresses further Polymarket reads.
 *
 * Long enough to stop the retry and polling storm this flag exists for, short
 * enough that leaving the region (travel, VPN, a different Wi-Fi) recovers
 * without restarting the app: once it lapses the next eligibility refresh and
 * price poll probe Polymarket again and either succeed or re-latch.
 */
export const POLYMARKET_EDGE_BLOCK_TTL_MS = 15 * 60 * 1000;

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
let edgeBlockedUntil = 0;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/**
 * Clears the block immediately instead of waiting for
 * {@link POLYMARKET_EDGE_BLOCK_TTL_MS} to lapse, and notifies subscribers. The
 * expiry timer calls this too, so a lapse and an explicit clear behave the same.
 */
export const clearPolymarketEdgeBlocked = (): void => {
  if (expiryTimer) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
  if (!isEdgeBlocked) {
    return;
  }
  isEdgeBlocked = false;
  edgeBlockedUntil = 0;
  listeners.forEach((listener) => listener());
};

const armExpiryTimer = (): void => {
  if (expiryTimer) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
  if (!isEdgeBlocked) {
    return;
  }
  const timer = setTimeout(
    () => {
      expiryTimer = null;
      clearPolymarketEdgeBlocked();
    },
    Math.max(edgeBlockedUntil - Date.now(), 0),
  );
  // Under Node (tests) a live timer keeps the process open; React Native's
  // timer has no `unref`, so this is a no-op on device.
  (timer as unknown as { unref?: () => void }).unref?.();
  expiryTimer = timer;
};

/**
 * Latches the block for {@link POLYMARKET_EDGE_BLOCK_TTL_MS} and notifies
 * subscribers. A repeat latch while a block is still live is a no-op, so the
 * timer is never extended by further blocked responses.
 */
export const markPolymarketEdgeBlocked = (): void => {
  if (isEdgeBlocked && edgeBlockedUntil > Date.now()) {
    return;
  }
  isEdgeBlocked = true;
  edgeBlockedUntil = Date.now() + POLYMARKET_EDGE_BLOCK_TTL_MS;
  armExpiryTimer();
  listeners.forEach((listener) => listener());
};

/** @returns Whether Polymarket blocked this network within the last TTL. */
export const isPolymarketEdgeBlocked = (): boolean =>
  isEdgeBlocked && edgeBlockedUntil > Date.now();

/**
 * Subscribes to the block state. Also re-arms the expiry timer, so a lapse
 * always notifies subscribers even if the latch was restored without one.
 *
 * @param listener - Called when a block latches and when it lapses.
 * @returns Unsubscribe function.
 */
export const subscribePolymarketEdgeBlocked = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  if (isEdgeBlocked && !expiryTimer) {
    armExpiryTimer();
  }
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Clears the block and drops subscribers. Tests only, so a suite cannot leave
 * the module-level state or a pending timer behind for the next one.
 */
export const resetPolymarketEdgeBlockedForTesting = (): void => {
  if (expiryTimer) {
    clearTimeout(expiryTimer);
    expiryTimer = null;
  }
  isEdgeBlocked = false;
  edgeBlockedUntil = 0;
  listeners.clear();
};
