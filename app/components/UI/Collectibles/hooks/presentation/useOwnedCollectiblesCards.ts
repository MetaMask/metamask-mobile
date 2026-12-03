import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useCollectiblesWalletCards } from '../collectibles-api/useCollectiblesWalletCards';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import type { RootState } from '../../../../../reducers';
import { selectPackPartnerSales } from '../../providers/pack-partner/selectors/packPartner';
import { toErrorState } from '../../providers/pack-partner/services/errors';
import type {
  CollectiblesCard,
  CollectiblesErrorState,
  CollectiblesWalletAccount,
} from '../../types/collectibles';
import { withCardJournal } from '../../providers/pack-partner/utils/operations';
import { usePackPartnerAccount } from '../../providers/pack-partner/hooks/usePackPartnerAccount';
import { useRefreshOwnedCollectiblesCards } from './useRefreshOwnedCollectiblesCards';

const EMPTY_CARDS: CollectiblesCard[] = [];
const OFFLINE_ERROR: CollectiblesErrorState = { code: 'NETWORK_ERROR' };

export interface UseOwnedCollectiblesCardsResult {
  account: CollectiblesWalletAccount | undefined;
  cards: CollectiblesCard[];
  /** A successful read exists, including a cached empty collection. */
  hasLoaded: boolean;
  /** First load, no card read yet. */
  isLoading: boolean;
  /**
   * The owned cards could not be read: the read failed, or the device is
   * offline without a previous read. The list is then unknown, not empty.
   */
  error: CollectiblesErrorState | undefined;
  refetch: () => Promise<void>;
}

/**
 * Cards the selected Solana account owns, newest first. Collectibles
 * API is authoritative: the list is its last read through
 * `CollectiblesApiDataService`. The account's buyback operations are shown on
 * the cards they concern. Offers are a separate read: collection screens
 * compose `useCollectiblesCardOffers`, and card details read one offer.
 *
 * @param options - Options.
 * @param options.enabled - Whether to read; the cached list stays available.
 * @returns The owned cards and their read state.
 */
export const useOwnedCollectiblesCards = ({
  enabled = true,
}: { enabled?: boolean } = {}): UseOwnedCollectiblesCardsResult => {
  const networkTier = useNetworkTier();
  const refetch = useRefreshOwnedCollectiblesCards(enabled);
  const account = usePackPartnerAccount();
  const isOffline = networkTier === 'NONE';
  const isEnabled = enabled && Boolean(account);
  const query = useCollectiblesWalletCards(
    account?.address ?? '',
    {},
    { enabled: isEnabled },
  );
  const sales = useSelector((state: RootState) =>
    selectPackPartnerSales(state, account?.address),
  );
  const ownedCards = account ? query.data?.items : undefined;
  const cards = useMemo(
    () => withCardJournal(ownedCards ?? EMPTY_CARDS, sales),
    [ownedCards, sales],
  );
  const error = useMemo(() => {
    if (query.error) return toErrorState(query.error);
    return isOffline && !ownedCards && !query.isPending
      ? OFFLINE_ERROR
      : undefined;
  }, [query.error, query.isPending, isOffline, ownedCards]);

  return {
    account,
    cards,
    hasLoaded: ownedCards !== undefined,
    isLoading: isEnabled && query.isPending && query.isFetching,
    error: enabled && account ? error : undefined,
    refetch,
  };
};
