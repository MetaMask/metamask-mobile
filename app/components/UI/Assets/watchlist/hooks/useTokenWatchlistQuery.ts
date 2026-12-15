import { useMemo } from 'react';
import {
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useSelector } from 'react-redux';

import { selectAssetsBySelectedAccountGroup } from '../../../../../selectors/assets/assets-list';
import { selectTokenWatchlistEnabled } from '../../../Assets/selectors/featureFlags';
import { selectSelectedAccountGroupId } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { readFromTokenWatchList, type WatchlistBlob } from '../storage';
import {
  addBalanceToTokens,
  buildAssetsByAssetId,
  type AssetsByChain,
  type WatchlistTokenWithBalance,
} from '../utils/addBalanceToTokens';
import { getTokens, type WatchlistTokenMetadata } from '../utils/getTokens';
import { tokenWatchlistQueryKeys } from '../../../../../core/ReactQueryService/watchlistQueryKeys';
import { useWatchlistTimeToContent } from './useWatchlistTimeToContent';

export const WATCHLIST_QUERY_STALE_TIME_MS = 60_000;

export interface UseTokenWatchlistQueryOptions {
  /** When provided, bypass the stored watchlist and hydrate these IDs instead. */
  suggestedTokens?: readonly string[];
  /** When hydrating suggested tokens, vary the cache key if SpaceX is included. */
  suggestedIncludeSpaceX?: boolean;
  /** When true, use existing query cache without starting remote hydration. */
  skipRemoteFetch?: boolean;
  /** When false, do not fetch or subscribe to the query. */
  enabled?: boolean;
}

/**
 * Reads the watchlist IDs (or `suggestedTokens`), hydrates them via the
 * Token API, then layers on the user's wallet balance from controller state.
 * Disabled when the watchlist feature flag is off.
 */
export const useTokenWatchlistQuery = (
  options: UseTokenWatchlistQueryOptions = {},
): UseQueryResult<WatchlistTokenWithBalance[], Error> => {
  const {
    suggestedTokens,
    suggestedIncludeSpaceX = false,
    skipRemoteFetch = false,
    enabled = true,
  } = options;

  const isWatchlistEnabled = useSelector(selectTokenWatchlistEnabled);
  const accountGroupId = useSelector(selectSelectedAccountGroupId);

  const assetsByChain = useSelector(
    selectAssetsBySelectedAccountGroup,
  ) as AssetsByChain;

  const assetsByAssetId = useMemo(
    () => buildAssetsByAssetId(assetsByChain),
    [assetsByChain],
  );

  const queryClient = useQueryClient();

  const queryKey = useMemo(
    () =>
      suggestedTokens
        ? tokenWatchlistQueryKeys.suggestedFor(
            suggestedIncludeSpaceX,
            accountGroupId,
          )
        : tokenWatchlistQueryKeys.hydratedFor(accountGroupId),
    [accountGroupId, suggestedIncludeSpaceX, suggestedTokens],
  );

  const queryEnabled = isWatchlistEnabled && enabled && !skipRemoteFetch;
  const query = useQuery({
    queryKey,
    staleTime: WATCHLIST_QUERY_STALE_TIME_MS,
    enabled: queryEnabled,
    queryFn: async (): Promise<WatchlistTokenMetadata[]> => {
      if (suggestedTokens) {
        return getTokens(suggestedTokens);
      }
      // Starred IDs come from the blob cache. fetchQuery returns cached data
      // straight away (staleTime: Infinity); if the cache is empty it does one
      // GET, saves it in the blob cache, and shares any GET already in flight.
      const { assets } = await queryClient.fetchQuery({
        queryKey: tokenWatchlistQueryKeys.blob,
        queryFn: async () => readFromTokenWatchList(),
        staleTime: Infinity,
      });
      if (!assets.length) {
        return [];
      }
      const tokens = await getTokens(assets);

      // Re-check against the blob cache: a remove during a slow getTokens must
      // not bring back a token the user already unstarred.
      const latestAssets =
        queryClient.getQueryData<WatchlistBlob>(tokenWatchlistQueryKeys.blob)
          ?.assets ?? assets;
      if (!latestAssets.length) {
        return [];
      }

      const byId = new Map(
        tokens.map((token) => [String(token.assetId).toLowerCase(), token]),
      );
      return latestAssets
        .map((id) => byId.get(id.toLowerCase()))
        .filter(
          (token): token is WatchlistTokenMetadata => token !== undefined,
        );
    },
    select: (tokens: WatchlistTokenMetadata[]) =>
      addBalanceToTokens(tokens, assetsByAssetId),
  });

  useWatchlistTimeToContent({
    queryKey,
    query: suggestedTokens ? 'suggested' : 'watchlist',
    isReady: query.data !== undefined,
    isError: query.isError,
    enabled: queryEnabled,
  });

  return query;
};
