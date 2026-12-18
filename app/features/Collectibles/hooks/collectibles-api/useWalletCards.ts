import { useQuery } from '@metamask/react-data-query';
import type { CollectiblesListFilters } from '#app/features/Collectibles/services/clients/CollectiblesApi.types';
import { walletCardsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function useWalletCards(
  address: string,
  filters: CollectiblesListFilters = {},
  { enabled = true } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...walletCardsQuery({ address, ...filters }),
    ...options,
    networkMode: 'always',
  });
}
