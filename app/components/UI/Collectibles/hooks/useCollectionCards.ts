import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import { useWalletCards } from './collectibles-api/useWalletCards';

export function useCollectionCards() {
  const account = usePackPartnerAccount();
  const address = account?.address ?? '';
  const hasAccount = Boolean(address);

  const query = useWalletCards(address, { enabled: hasAccount });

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
