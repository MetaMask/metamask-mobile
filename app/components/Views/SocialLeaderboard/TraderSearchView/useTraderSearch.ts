import type { ProfileSearchResult } from '@metamask/profile-controller';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import {
  useFollowToggleMany,
  type UseFollowToggleManyResult,
} from '../../../hooks/useFollowToggle';
import { useSocialBlockLists } from '../../../UI/SocialFeed/hooks/useSocialBlockLists';
import { useProfileSearch } from '../hooks/useProfileSearch';
import { normalizeProfileSearchQuery } from '../utils/normalizeProfileSearchQuery';
import {
  TRADER_SEARCH_DEBOUNCE_MS,
  TRADER_SEARCH_SLOW_NETWORK_DEBOUNCE_MS,
} from './constants';
import type { TraderSearchItem, TraderSearchStatus } from './types';

/**
 * What {@link useTraderSearch} returns: the rows to show, the state to render,
 * and the actions the screen can take.
 */
export interface UseTraderSearchResult {
  status: TraderSearchStatus;
  /** Matches for the current query, with the viewer's follow state. */
  items: TraderSearchItem[];
  /**
   * True while `items` still belong to the previous query because the next
   * one is loading. The items stay actionable; they are replaced when the new
   * results arrive.
   */
  isRefreshing: boolean;
  /** True while a following page is being fetched. */
  isFetchingNextPage: boolean;
  /** Requests the next page. No-op when there is none or one is in flight. */
  loadMore: () => void;
  /** Runs the current search again after a failure. */
  retry: () => void;
  /** True while the device has no usable connection. No search runs then. */
  isOffline: boolean;
  toggleFollow: UseFollowToggleManyResult['toggleFollow'];
}

const EMPTY_ITEMS: TraderSearchItem[] = [];
const EMPTY_RESULTS: ProfileSearchResult[] = [];

/**
 * Searches traders by handle or display name.
 *
 * Fetching, debouncing and pagination come from `useProfileSearch`. This hook
 * adds what the search screen needs on top: a debounce chosen from the network
 * tier, the viewer's follow state, blocked profiles removed, the previous
 * query's results kept on screen while the next query loads, and a single
 * `status` to render.
 */
export const useTraderSearch = (rawQuery: string): UseTraderSearchResult => {
  const networkTier = useNetworkTier();
  const isOffline = networkTier === 'NONE';
  const debounceMs =
    networkTier === 'SLOW_CELLULAR'
      ? TRADER_SEARCH_SLOW_NETWORK_DEBOUNCE_MS
      : TRADER_SEARCH_DEBOUNCE_MS;

  const { results, isLoading, isLoadingMore, error, loadMore, retry } =
    useProfileSearch(rawQuery, { debounceMs, enabled: !isOffline });

  const { blockedProfileIds } = useSocialBlockLists();
  const { isFollowing, isFollowReady, toggleFollow } = useFollowToggleMany();

  const isQueryActive = normalizeProfileSearchQuery(rawQuery) !== null;

  // The profile search empties `results` as soon as the query changes, until
  // the new first page arrives. The last settled results fill that gap, and
  // are dropped as soon as they no longer apply: the field is too short, the
  // query finished with nothing, or it failed.
  const [lastSettledResults, setLastSettledResults] =
    useState<ProfileSearchResult[]>(EMPTY_RESULTS);
  useEffect(() => {
    if (!isQueryActive) {
      setLastSettledResults(EMPTY_RESULTS);
    } else if (results.length > 0) {
      setLastSettledResults(results);
    } else if (!isLoading) {
      setLastSettledResults(EMPTY_RESULTS);
    }
  }, [isLoading, isQueryActive, results]);

  const isWaitingForResults = isQueryActive && isLoading && !error;
  const shownResults =
    results.length === 0 && isWaitingForResults ? lastSettledResults : results;

  const items = useMemo(() => {
    if (!isQueryActive || shownResults.length === 0) {
      return EMPTY_ITEMS;
    }
    return shownResults
      .filter((result) => !blockedProfileIds.has(result.profile_id))
      .map((result) => ({
        profileId: result.profile_id,
        username: result.username,
        displayName: result.display_name,
        avatarUrl: result.avatar_url,
        isFollowing: isFollowing(result.profile_id),
        isFollowReady: isFollowReady(result.profile_id),
      }));
  }, [
    blockedProfileIds,
    isFollowReady,
    isFollowing,
    isQueryActive,
    shownResults,
  ]);

  // While the next query is debouncing or loading, the rows on screen still
  // belong to the previous one, whether or not `results` has been cleared yet.
  const isRefreshing = items.length > 0 && isWaitingForResults;

  const handleLoadMore = useCallback(() => {
    loadMore().catch(() => undefined);
  }, [loadMore]);

  let status: TraderSearchStatus;
  if (!isQueryActive) {
    status = 'idle';
  } else if (items.length > 0) {
    status = 'results';
  } else if (isOffline || error) {
    status = 'error';
  } else if (isLoading) {
    status = 'loading';
  } else {
    status = 'empty';
  }

  return {
    status,
    items,
    isRefreshing,
    isFetchingNextPage: isLoadingMore,
    loadMore: handleLoadMore,
    retry,
    isOffline,
    toggleFollow,
  };
};

export default useTraderSearch;
