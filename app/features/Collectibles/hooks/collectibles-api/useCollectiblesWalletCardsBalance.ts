import { useQuery } from '@metamask/react-data-query';
import { walletCardsBalanceQuery } from '#app/features/Collectibles/services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from '#app/features/Collectibles/hooks/collectibles-api/useCollectiblesQueryOptions';

export function useCollectiblesWalletCardsBalance(
  address: string,
  {
    enabled = true,
    subscribed,
  }: { enabled?: boolean; subscribed?: boolean } = {},
) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...walletCardsBalanceQuery(address),
    ...options,
    subscribed,
    networkMode: 'always',
  });
}
