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

  return {
    ...query,
    data: hasAccount ? query.data?.items : [],
    needsSolanaAccount: !hasAccount,
    categories: hasAccount ? (query.data?.categories ?? []) : [],
    isPending: hasAccount ? query.isPending : false,
    isError: hasAccount ? query.isError : false,
  };
}
