import type { Position } from '@metamask/social-controllers';
import { tradeTimestampToMs } from '../../../UI/SocialFeed/utils/tradeTimestamp';

/**
 * Matches the server-enforced commentary cutoff for closed positions
 * (TSA-1739 / FF-18).
 */
export const CLOSED_POSITION_COMMENT_CUTOFF_HOURS = 3;
export const CLOSED_POSITION_COMMENT_CUTOFF_MS =
  CLOSED_POSITION_COMMENT_CUTOFF_HOURS * 60 * 60 * 1000;

export const POSITION_CLOSED_CUTOFF_ERROR_CODE =
  'SWAP_COMMENT.POSITION_CLOSED_CUTOFF';

const POSITION_CLOSED_CUTOFF_MESSAGE =
  /more than 3 hours after a position closes/i;

/**
 * Returns `true` when a closed position's `lastTradeAt` is strictly older than
 * the 3-hour commentary cutoff.
 *
 * Boundary semantics match the server (AC2):
 * - `nowMs === closedAtMs + cutoffMs` -> `false` (still eligible)
 * - `nowMs > closedAtMs + cutoffMs`   -> `true`  (past cutoff)
 * - invalid / non-positive `lastTradeAt` -> `false` (fail open)
 */
export const isClosedPositionPastCommentCutoff = (
  position: Pick<Position, 'lastTradeAt'>,
  nowMs: number = Date.now(),
): boolean => {
  const closedAtMs = tradeTimestampToMs(position.lastTradeAt);
  if (!Number.isFinite(closedAtMs) || closedAtMs <= 0) {
    return false;
  }
  return nowMs > closedAtMs + CLOSED_POSITION_COMMENT_CUTOFF_MS;
};

/**
 * Detects the server's `SWAP_COMMENT.POSITION_CLOSED_CUTOFF` rejection across
 * structured `errorCode`/`code` fields or error messages.
 */
export const isPositionClosedCutoffError = (error: unknown): boolean => {
  if (error !== null && typeof error === 'object') {
    const record = error as Record<string, unknown>;
    if (
      record.errorCode === POSITION_CLOSED_CUTOFF_ERROR_CODE ||
      record.code === POSITION_CLOSED_CUTOFF_ERROR_CODE
    ) {
      return true;
    }
  }
  if (error instanceof Error) {
    return (
      error.message.includes(POSITION_CLOSED_CUTOFF_ERROR_CODE) ||
      POSITION_CLOSED_CUTOFF_MESSAGE.test(error.message)
    );
  }
  return false;
};
