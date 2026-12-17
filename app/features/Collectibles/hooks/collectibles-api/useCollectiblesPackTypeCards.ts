import { useState } from 'react';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useInfiniteQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import type {
  Page,
  PageRequest,
} from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';
import { packTypeCardsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

/** Public inventory is transient, paginated, and isolated by API pack type. */
export function useCollectiblesPackTypeCards(
  packType: string,
  { cursor, limit }: PageRequest = {},
  { enabled = true }: { enabled?: boolean } = {},
) {
  const online = useNetworkTier() !== 'NONE';
  const options = useCollectiblesQueryOptions(enabled && online);
  const queryClient = useQueryClient();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const descriptor = packTypeCardsQuery({ packType, limit, cursor });
  const query = useInfiniteQuery({ ...descriptor, ...options });
  // A changing live pool can repeat a cardId between cursor pages.
  const pages: InfiniteData<Page<ApiCard>>['pages'] = query.data?.pages ?? [];
  const cards = [
    ...new Map(
      pages.flatMap((page) => page.items).map((card) => [card.cardId, card]),
    ).values(),
  ];
  // Refetch must invalidate the background cache too, not only the UI observer.
  async function refetch() {
    if (!options.enabled) return;
    setIsRefreshing(true);
    try {
      await queryClient.invalidateQueries({
        queryKey: descriptor.queryKey,
        exact: true,
      });
    } finally {
      setIsRefreshing(false);
    }
  }
  // Background cache hydration does not set the UI observer's fetching flag.
  return {
    ...query,
    cards,
    refetch,
    isRefetching: query.isRefetching || isRefreshing,
  };
}
