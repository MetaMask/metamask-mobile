import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletCards } from './collectibles-api/useCollectiblesWalletCards';

export function useCollectionCards() {
  const account = usePackPartnerAccount();
  const address = account?.address ?? '';
  const hasAccount = Boolean(address);

  const { data, isPending, isError } = useCollectiblesWalletCards(
    address,
    {},
    { enabled: hasAccount },
  );

  const categories = [...(data?.categories ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );

  if (!hasAccount) {
    return {
      data: [],
      categories: [],
      isPending: false,
      isError: false,
    };
  }

  return {
    data: data?.items,
    categories,
    isPending,
    isError,
  };
}
