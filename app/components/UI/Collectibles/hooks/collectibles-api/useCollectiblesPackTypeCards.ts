import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';
import type { PageRequest } from '../../services/clients/CollectiblesApi.types';
import { getNextPackTypeCardsCursor } from '../../services/data-services/collectiblesQueryPolicies';
import { collectiblesQueryKeys } from '../../services/data-services/collectiblesQueryKeys';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { useMemo, useCallback, useState } from 'react';
import {
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';
import { useInfiniteQuery } from '@metamask/react-data-query';
import type { CollectiblesPackTypeCardsPage } from '../../types/collectibles';

type PackTypeCardsResult = Omit<
  UseInfiniteQueryResult<InfiniteData<CollectiblesPackTypeCardsPage>>,
  'refetch'
> & {
  cards: CollectiblesPackTypeCardsPage['items'];
  refetch: () => Promise<void>;
};

/** Public inventory is transient, paginated, and isolated by API pack type. */
export const useCollectiblesPackTypeCards = (
  packType: string,
  { cursor, limit }: PageRequest = {},
  { enabled = true }: { enabled?: boolean } = {},
): PackTypeCardsResult => {
  const networkTier = useNetworkTier();
  const queryOptions = useCollectiblesQueryOptions(
    enabled && networkTier !== 'NONE',
  );
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const queryKey = collectiblesQueryKeys.api(
    'getPackTypeCards',
    COLLECTIBLES_API_SCOPE,
    { packType, limit, cursor },
  );
  const query = useInfiniteQuery<CollectiblesPackTypeCardsPage>({
    queryKey,
    initialPageParam: cursor ?? null,
    getNextPageParam: getNextPackTypeCardsCursor,
    ...queryOptions,
  });
  // A changing live pool can repeat a cardId between cursor pages.
  const cards = useMemo(
    () => [
      ...new Map(
        query.data?.pages
          .flatMap((page) => page.items)
          .map((card) => [card.cardId, card]),
      ).values(),
    ],
    [query.data],
  );
  // Refetch must invalidate the background cache too, not only the UI observer.
  const refetch = useCallback(async () => {
    if (!queryOptions.enabled) return;
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        queryKey: collectiblesQueryKeys.api(
          'getPackTypeCards',
          COLLECTIBLES_API_SCOPE,
          { packType, limit, cursor },
        ),
        exact: true,
      });
    } finally {
      setIsRefreshing(false);
    }
  }, [queryOptions.enabled, queryClient, packType, limit, cursor]);
  // Background cache hydration does not set the UI observer’s fetching flag.
  return {
    ...query,
    cards,
    refetch,
    isRefetching: query.isRefetching || isRefreshing,
  };
};
