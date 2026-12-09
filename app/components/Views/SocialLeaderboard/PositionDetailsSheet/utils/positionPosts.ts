import type {
  AuthorComment,
  Position,
  Trade,
} from '@metamask/social-controllers';
import {
  formatTradeDayLabel,
  getTradeDayKey,
} from '../../../../UI/SocialFeed/utils/formatters';

const byTimestampDesc = (a: { timestamp: number }, b: { timestamp: number }) =>
  b.timestamp - a.timestamp;

/**
 * Every author comment on the position's fills, newest first. A comment is
 * listed once even if two fills carry it (a Hyperliquid flip's legs share a
 * transaction).
 */
export const getPositionPosts = (
  position: Position | undefined,
): AuthorComment[] => {
  const seen = new Set<string>();
  const posts: AuthorComment[] = [];
  for (const trade of position?.trades ?? []) {
    for (const comment of trade.comments ?? []) {
      if (!seen.has(comment.uid)) {
        seen.add(comment.uid);
        posts.push(comment);
      }
    }
  }
  return posts.sort(byTimestampDesc);
};

/** The position's fills, newest first. */
export const getPositionTransactions = (
  position: Position | undefined,
): Trade[] => [...(position?.trades ?? [])].sort(byTimestampDesc);

export interface PositionTransactionDay {
  dayKey: string;
  dayLabel: string;
  trades: Trade[];
}

/**
 * The position's fills grouped under their calendar day, newest day first.
 * Fills keep the newest-first order from {@link getPositionTransactions}, and
 * the day label matches the trader profile's trades list (e.g. `Nov 28 2026`).
 */
export const getPositionTransactionDays = (
  position: Position | undefined,
): PositionTransactionDay[] => {
  const days: PositionTransactionDay[] = [];
  for (const trade of getPositionTransactions(position)) {
    const dayKey = getTradeDayKey(trade.timestamp);
    const last = days[days.length - 1];
    if (last?.dayKey === dayKey) {
      last.trades.push(trade);
    } else {
      days.push({
        dayKey,
        dayLabel: formatTradeDayLabel(trade.timestamp),
        trades: [trade],
      });
    }
  }
  return days;
};
