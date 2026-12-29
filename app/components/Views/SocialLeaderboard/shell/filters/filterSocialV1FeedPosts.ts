import type {
  SocialV1FeedItem,
  SocialV1FeedPost,
} from '../../../../UI/SocialFeed/types';
import { derivePositionCostUsd } from '../../../../UI/SocialFeed/utils/toSocialV1FeedItem';
import {
  matchesShellAssetType,
  matchesShellTraderCohort,
  type ShellFilterAssetClass,
} from './matchShellFilters';
import type { SocialShellFilters } from './types';

export const feedItemAssetClass = (
  item: SocialV1FeedItem,
): ShellFilterAssetClass =>
  item.variant.startsWith('perps') ? 'perps' : 'spot';

/**
 * Open and closed are the feed variants. `spotShare` is a composer preview
 * and matches neither, so a position filter drops it.
 */
export const matchesPositionStatus = (
  variant: SocialV1FeedItem['variant'],
  filters: SocialShellFilters,
): boolean => {
  if (filters.positionStatus === 'open') {
    return variant === 'spotOpen' || variant === 'perpsOpen';
  }
  if (filters.positionStatus === 'closed') {
    return variant === 'spotClosed' || variant === 'perpsClosed';
  }
  return true;
};

/**
 * Compares the win rate as the stat line shows it, rounded to a whole percent,
 * so a trader shown at 50% stays under 50%+. A trader with no reported win
 * rate cannot be shown to clear the threshold, so they are dropped once one
 * is set.
 */
export const matchesMinWinRate = (
  winRatePercent: number | null | undefined,
  filters: SocialShellFilters,
): boolean => {
  if (filters.minWinRate === 'all') {
    return true;
  }
  return (
    winRatePercent != null &&
    Math.round(winRatePercent) >= Number(filters.minWinRate)
  );
};

/**
 * Size is the card's Cost / Margin row: cost on spot, margin on a perp. A post
 * without it, such as a pending composer post, is dropped once a threshold is
 * set.
 */
export const matchesMinPositionSize = (
  post: SocialV1FeedPost,
  filters: SocialShellFilters,
): boolean => {
  if (filters.minPositionSize === 'all') {
    return true;
  }
  const costUsd = post.position ? derivePositionCostUsd(post.position) : null;
  return costUsd != null && costUsd >= Number(filters.minPositionSize);
};

/**
 * Client-side feed filter on posts already loaded. Type, 30-day cohort,
 * position status, minimum win rate, and minimum position size honor payload
 * fields. Market cap, verification, and 24h volume are not applied — those
 * controls are hidden.
 */
export const filterSocialV1FeedPosts = (
  posts: readonly SocialV1FeedPost[],
  filters: SocialShellFilters,
): SocialV1FeedPost[] =>
  posts.filter(
    (post) =>
      matchesShellAssetType(feedItemAssetClass(post.item), filters) &&
      matchesPositionStatus(post.item.variant, filters) &&
      matchesMinWinRate(post.item.author.winRatePercent, filters) &&
      matchesMinPositionSize(post, filters) &&
      matchesShellTraderCohort({
        traderCohort: filters.traderCohort,
        pnl30d: post.item.author.pnl30d,
      }),
  );
