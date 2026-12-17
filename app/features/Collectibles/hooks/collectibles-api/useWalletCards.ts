import { useQuery } from '@metamask/react-data-query';
import { walletCardsQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function useWalletCards(address: string, { enabled = true } = {}) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...walletCardsQuery({ address }),
    ...options,
    networkMode: 'always',
  });
}
