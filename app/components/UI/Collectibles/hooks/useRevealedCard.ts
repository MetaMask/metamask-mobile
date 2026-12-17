import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '#app/hooks/useNetworkTier';
import type { CardParams } from '#app/components/UI/Collectibles/routeNames';
import type { ApiCard } from '#app/components/UI/Collectibles/services/clients/CollectiblesApiCard.schema';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '#app/components/UI/Collectibles/services/clients/collectiblesApiScope';
import { collectiblesQueryKeys } from '#app/components/UI/Collectibles/services/data-services/collectiblesQueryKeys';
import { mockRevealedCard } from '#app/components/UI/Collectibles/mocks/revealedCard';
import { getCollectiblesMockPurchaseMode } from '#app/components/UI/Collectibles/utils/mockPurchase';

export function useRevealedCard(params?: CardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params?.cardId ?? '';
  const isMockCard =
    getCollectiblesMockPurchaseMode() === 'success' &&
    cardId === mockRevealedCard.cardId;

  const query = useQuery({
    queryKey: [
      ...collectiblesQueryKeys.api('getCard', collectiblesApiScope, cardId),
      true,
    ],
    enabled: Boolean(cardId) && !isOffline && !isMockCard,
    select: (card: ApiCard) => (card.cardId === cardId ? card : undefined),
  });

  if (isMockCard) {
    const data: ApiCard = {
      ...mockRevealedCard,
      external_id: mockRevealedCard.cardId,
    };
    return {
      ...query,
      data,
      isEnabled: true,
      isFetching: false,
      isPaused: false,
    };
  }

  return query;
}
