const WALLET_BUSY_RETRY_ATTEMPTS = 5;
const WALLET_BUSY_RETRY_DELAY_MS = 3000;
const WALLET_BUSY_ERROR_MARKER = 'wallet busy';

/**
 * Polymarket's relayer answers `wallet busy` while an earlier action for the
 * same deposit wallet is still settling. A rejected action did not reach the
 * chain, so retrying the whole submit is safe: the caller re-signs with a fresh
 * relayer nonce.
 */
export function isWalletBusyError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.toLowerCase().includes(WALLET_BUSY_ERROR_MARKER)
  );
}

export async function withWalletBusyRetry<T>(
  action: () => Promise<T>,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < WALLET_BUSY_RETRY_ATTEMPTS; attempt++) {
    try {
      return await action();
    } catch (error) {
      lastError = error;
      if (
        !isWalletBusyError(error) ||
        attempt === WALLET_BUSY_RETRY_ATTEMPTS - 1
      ) {
        throw error;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, WALLET_BUSY_RETRY_DELAY_MS),
      );
    }
  }

  throw lastError;
}
