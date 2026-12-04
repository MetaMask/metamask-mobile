import { useQuery } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { mockRevealedCard } from '../mocks/revealedCard';
import type { RevealedCardParams } from '../routeNames';
import type { ApiCard } from '../services/clients/CollectiblesApiCard.schema';
import { COLLECTIBLES_API_SCOPE as collectiblesApiScope } from '../services/clients/collectiblesApiScope';
import { collectiblesQueryKeys } from '../services/data-services/collectiblesQueryKeys';

export function useRevealedCard(params?: RevealedCardParams) {
  const isOffline = useNetworkTier() === 'NONE';
  const cardId = params && 'cardId' in params ? params.cardId : '';
  const canFetch = Boolean(cardId) && !isOffline;
  const query = useQuery<ApiCard>({
    queryKey: [
      ...collectiblesQueryKeys.api('getCard', collectiblesApiScope, cardId),
      true,
    ],
    enabled: canFetch,
  });

  const card: Omit<ApiCard, 'external_id'> | undefined =
    params && 'mockPurchase' in params
      ? mockRevealedCard
      : query.data?.cardId === cardId
        ? query.data
        : undefined;
  const isLoading = !card && !isOffline && query.isFetching;

  return {
    card,
    isLoading,
    isError: !card && !isLoading,
    canRetry: canFetch && !query.isPaused,
    refetch: query.refetch,
  };
}
