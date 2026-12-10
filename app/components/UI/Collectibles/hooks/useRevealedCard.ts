import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import type { CardParams } from '../routeNames';
import { cardQuery } from '../services/data-services/collectiblesQueryKeys';

export function useRevealedCard(params?: CardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params && 'cardId' in params ? params.cardId : '';

  return useQuery({
    ...cardQuery({ cardId, includeOffer: true }),
    enabled: Boolean(cardId) && !isOffline,
    select: (card) => (card.cardId === cardId ? card : undefined),
  });
}
