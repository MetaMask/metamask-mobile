/**
 * Bounded retry policy for venue fee quotes.
 *
 * A Lighter quote needs the account's venue identity and its signer before it
 * can read the account's fee tier, and both settle shortly after the screens
 * that ask for a quote mount. A small bounded retry covers that window
 * without turning a venue that cannot be quoted into an endless request
 * loop; a quote that never settles stays explicitly unavailable rather than
 * degrading into a zero.
 */
export const FEE_QUOTE_MAX_ATTEMPTS = 3;
export const FEE_QUOTE_RETRY_DELAY_MS = 2000;

/**
 * Waits out one retry interval. Callers re-check their own cancellation
 * after the wait resolves, so an abandoned loop stops without extra
 * signalling.
 *
 * @param delayMs - How long to wait before the next attempt.
 * @returns Resolves when the interval elapsed.
 */
export async function waitForRetry(delayMs: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, delayMs);
  });
}
