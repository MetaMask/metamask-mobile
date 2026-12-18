import { usePackPartnerAccount } from '#app/features/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount';
import { useWalletCards } from '#app/features/Collectibles/hooks/collectibles-api/useWalletCards';

export function useCollectionCards() {
  const account = usePackPartnerAccount();
  const address = account?.address ?? '';
  const hasAccount = Boolean(address);

  const query = useWalletCards(address, {}, { enabled: hasAccount });

  return {
    ...query,
    data: hasAccount ? query.data?.items : [],
    categories: hasAccount ? (query.data?.categories ?? []) : [],
    isPending: hasAccount ? query.isPending : false,
    isError: hasAccount ? query.isError : false,
  };
}
