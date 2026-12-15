import { useQuery } from '@metamask/react-data-query';
import { walletCardsQuery } from '../../services/data-services/collectiblesQueryKeys';
import { useCollectiblesQueryOptions } from './useCollectiblesQueryOptions';

export function useWalletCards(address: string, { enabled = true } = {}) {
  const options = useCollectiblesQueryOptions(enabled);

  return useQuery({
    ...walletCardsQuery({ address }),
    ...options,
    networkMode: 'always',
  });
}
