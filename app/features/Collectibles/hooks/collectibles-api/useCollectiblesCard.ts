import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import { cardQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

/** Public card detail, independent of the selected account or owned collection. */
export function useCollectiblesCard(
  cardId: string,
  includeOffer = false,
  { enabled = true }: { enabled?: boolean } = {},
) {
  const online = useNetworkTier() !== 'NONE';
  const options = useCollectiblesQueryOptions(enabled && online);
  return useQuery({ ...cardQuery({ cardId, includeOffer }), ...options });
}
