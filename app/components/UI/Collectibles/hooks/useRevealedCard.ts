import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { mockRevealedCard } from '../mocks/revealedCard';
import type { RevealedCardParams } from '../routeNames';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '../services/clients/collectiblesApiScope';
import { collectiblesQueryKeys } from '../services/data-services/collectiblesQueryKeys';

const mockRevealedCardKey = ['collectibles', 'revealedCard', 'mock'] as const;

export function useRevealedCard(params?: RevealedCardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params && 'cardId' in params ? params.cardId : '';
  const isMockPurchase = params && 'mockPurchase' in params;

  return useQuery({
    queryKey: isMockPurchase
      ? mockRevealedCardKey
      : [
          ...collectiblesQueryKeys.api('getCard', collectiblesApiScope, cardId),
          true,
        ],
    enabled: !isMockPurchase && Boolean(cardId) && !isOffline,
    initialData: isMockPurchase ? mockRevealedCard : undefined,
    select: (card: Omit<ApiCard, 'external_id'>) =>
      isMockPurchase || (cardId && card?.cardId === cardId) ? card : undefined,
  });
}
