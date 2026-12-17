import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import type { CardParams } from '#app/components/UI/Collectibles/routeNames';
import { cardQuery } from '#app/components/UI/Collectibles/services/data-services/collectiblesQueryKeys';

export function useRevealedCard(params?: CardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params?.cardId ?? '';

  return useQuery({
    ...cardQuery({ cardId, includeOffer: true }),
    enabled: Boolean(cardId) && !isOffline,
    select: (card) => (card.cardId === cardId ? card : undefined),
    // ReactQueryService keeps unused queries for 24 hours; use react-query's default.
    gcTime: 5 * 60_000,
  });
}
