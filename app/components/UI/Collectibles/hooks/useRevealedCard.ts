import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import type { RevealedCardParams } from '../routeNames';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '../services/clients/collectiblesApiScope';
import { collectiblesQueryKeys } from '../services/data-services/collectiblesQueryKeys';

export function useRevealedCard(params?: RevealedCardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params && 'cardId' in params ? params.cardId : '';

  return useQuery({
    queryKey: collectiblesQueryKeys.api('getCard', collectiblesApiScope, {
      cardId,
      includeOffer: true,
    }),
    enabled: Boolean(cardId) && !isOffline,
    select: (card: ApiCard) => (card.cardId === cardId ? card : undefined),
  });
}
