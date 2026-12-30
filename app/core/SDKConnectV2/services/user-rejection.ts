import { errorCodes } from '@metamask/rpc-errors';

/**
 * Known user-rejection error codes across ecosystems.
 * - 4001: EVM standard (EIP-1193)
 * - 5000: Solana wallet standard (user rejected)
 */
const REJECTION_CODES: ReadonlySet<number> = new Set([
  errorCodes.provider.userRejectedRequest, // 4001
  5000, // Solana wallet-standard user rejection
]);

/**
 * Message patterns that indicate a user rejection even when the original
 * error code has been lost. The SnapKeyring strips the 4001 code from
 * approval rejections and re-throws a plain Error, which serializeError
 * then wraps with the fallback code -32603. We match on the message to
 * recover the user-rejection intent.
 */
const REJECTION_MESSAGE_PATTERNS: readonly string[] = [
  'request rejected by user or snap',
  'user rejected',
];

/**
 * @param message - An error message that may describe a user rejection.
 * @returns True when the message matches a known rejection phrase.
 */
export function isRejectionMessage(message: unknown): boolean {
  if (typeof message !== 'string') return false;
  const lower = message.toLowerCase();
  return REJECTION_MESSAGE_PATTERNS.some((pattern) => lower.includes(pattern));
}

/**
 * A user rejection of the connection itself, as opposed to a transport or
 * protocol failure. Matches the codes and message patterns used for RPC
 * rejections.
 *
 * @param error - The error thrown by the wallet client.
 * @returns True when the error is a user rejection.
 */
export function isUserRejectionError(error: unknown): boolean {
  if (typeof error === 'string') {
    return isRejectionMessage(error);
  }
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { code?: unknown; message?: unknown };
  if (
    typeof candidate.code === 'number' &&
    REJECTION_CODES.has(candidate.code)
  ) {
    return true;
  }
  return isRejectionMessage(candidate.message);
}
