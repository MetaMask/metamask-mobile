import type { Position } from '@metamask/social-controllers';

export type OpenSortKey = 'value' | 'pnl' | 'recent';
export type ClosedSortKey = 'value' | 'pnl' | 'recent';
export type SortKey = OpenSortKey | ClosedSortKey;

/** Recent comes first so it is the default; a tap moves on to Value, then P&L %. */
export const OPEN_SORT_CYCLE: readonly OpenSortKey[] = [
  'recent',
  'value',
  'pnl',
];
export const CLOSED_SORT_CYCLE: readonly ClosedSortKey[] = [
  'recent',
  'value',
  'pnl',
];

const getOpenValue = (position: Position): number =>
  position.currentValueUSD ?? 0;

const getClosedValue = (position: Position): number =>
  position.realizedPnl ?? 0;

const getOpenPnl = (position: Position): number => position.pnlPercent ?? 0;

const getClosedPnl = (position: Position): number =>
  position.boughtUsd != null &&
  position.boughtUsd > 0 &&
  position.realizedPnl != null
    ? (position.realizedPnl / position.boughtUsd) * 100
    : 0;

const getRecency = (position: Position): number => position.lastTradeAt ?? 0;

/**
 * `firstTradeAt` (unix seconds) is the position's open time. The Social API
 * does not send it yet, so the type is widened here rather than in
 * `@metamask/social-controllers`.
 */
type PositionWithFirstTradeAt = Position & { firstTradeAt?: number | null };

/**
 * When an open position was opened: its first fill, or the last fill while
 * `firstTradeAt` is unavailable.
 */
export const getPositionOpenedAt = (position: Position): number =>
  (position as PositionWithFirstTradeAt).firstTradeAt ?? getRecency(position);

/**
 * Sort a list of positions for the trader profile view.
 *
 * Pure function — never mutates the input array.
 *
 * @param positions - The positions to sort.
 * @param sortKey - The sort criterion.
 * @param tab - Which tab the positions belong to (decides which field to read).
 * @returns A new array sorted in descending order by the chosen criterion.
 */
export const sortPositions = (
  positions: Position[],
  sortKey: SortKey,
  tab: 'open' | 'closed',
): Position[] => {
  const getScore = (position: Position): number => {
    if (sortKey === 'recent') {
      // Open rows sort by when they were opened; closed rows by when they closed.
      return tab === 'open'
        ? getPositionOpenedAt(position)
        : getRecency(position);
    }
    if (sortKey === 'pnl') {
      return tab === 'open' ? getOpenPnl(position) : getClosedPnl(position);
    }
    return tab === 'open' ? getOpenValue(position) : getClosedValue(position);
  };

  return [...positions].sort((a, b) => getScore(b) - getScore(a));
};
