import { useQuery } from '@metamask/react-data-query';
import { walletCardsBalanceQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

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
