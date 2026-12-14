import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletCards } from './collectibles-api/useCollectiblesWalletCards';

export function useCollectionCards() {
  const account = usePackPartnerAccount();
  const address = account?.address ?? '';
  const hasAccount = Boolean(address);

  const query = useCollectiblesWalletCards(
    address,
    {},
    { enabled: hasAccount },
  );

  const categories = hasAccount
    ? [...(query.data?.categories ?? [])].sort(
        (a, b) => a.sortOrder - b.sortOrder,
      )
    : [];

  return {
    ...query,
    data: hasAccount ? query.data?.items : [],
    categories,
    isPending: hasAccount ? query.isPending : false,
    isError: hasAccount ? query.isError : false,
  };
}
