import { useCallback, useState } from 'react';
import { useQuery } from '@metamask/react-data-query';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { collectiblesQueryPolicies } from '../../services/data-services/collectiblesQueryPolicies';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import type {
  CollectiblesBuyback,
  CollectiblesWalletAccount,
} from '../../types/collectibles';

export type BuybackDisplay =
  | { status: 'checking' }
  | { status: 'available'; amount: string; expiresAt?: number }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'pending'; hasFailed: boolean };

/**
 * What the buyback offer box shows for an offer and its read state.
 *
 * @param buyback - PackPartner's current offer, once read.
 * @param state - Read and sale state of the offer.
 * @param state.hasFailed - Whether the last read or sale failed.
 * @param state.isChecking - Whether the offer is being read.
 * @param state.isSalePending - Whether a sale was submitted and is not confirmed.
 * @returns The display state of the offer box.
 */
export const getBuybackDisplay = (
  buyback: CollectiblesBuyback | undefined,
  {
    hasFailed,
    isChecking = false,
    isSalePending = false,
  }: { hasFailed: boolean; isChecking?: boolean; isSalePending?: boolean },
): BuybackDisplay => {
  if (isSalePending) {
    return { status: 'pending', hasFailed };
  }
  if (isChecking) {
    return { status: 'checking' };
  }
  if (hasFailed) {
    return { status: 'error' };
  }
  if (buyback?.status === 'available' && buyback.amount) {
    return {
      status: 'available',
      amount: buyback.amount,
      ...(buyback.expiresAt === undefined
        ? {}
        : { expiresAt: buyback.expiresAt }),
    };
  }
  if (buyback?.status === 'unavailable') {
    return { status: 'unavailable' };
  }
  return { status: 'checking' };
};

export interface UseCollectiblesBuybackOfferResult {
  /** PackPartner's current offer, once read. */
  offer: CollectiblesBuyback | undefined;
  isChecking: boolean;
  /**
   * The offer read failed. A failed read never means the card has no offer.
   * A pending sale is not a failure: its outcome is checked on demand.
   */
  hasFailed: boolean;
  /** Reads the offer again, or checks the pending sale without signing. */
  retry: () => Promise<void>;
}

/**
 * PackPartner's buyback offer for a card, read through
 * `CollectiblesApiDataService`. A pending sale is not read as an offer: its
 * retry checks the account's pending sales by memo (`checkSales`).
 *
 * @param params - Parameters.
 * @param params.account - Account owning the card.
 * @param params.cardId - Card ID supplied by the API.
 * @param params.enabled - Whether the offer is shown.
 * @param params.isSalePending - Whether a sale of the card is pending.
 * @returns The offer and its read state.
 */
export const useCollectiblesBuybackOffer = ({
  account,
  cardId,
  enabled,
  isSalePending = false,
}: {
  account: CollectiblesWalletAccount | undefined;
  cardId: string | undefined;
  enabled: boolean;
  isSalePending?: boolean;
}): UseCollectiblesBuybackOfferResult => {
  const networkTier = useNetworkTier();
  const isEnabled =
    enabled && Boolean(account && cardId) && networkTier !== 'NONE';
  const descriptor = collectiblesQueryPolicies.getBuybackOffer(
    COLLECTIBLES_API_SCOPE,
    cardId ?? '',
  );
  const { data, isFetching, isError, refetch } = useQuery<CollectiblesBuyback>({
    queryKey: descriptor.queryKey,
    enabled: isEnabled && !isSalePending,
  });
  const address = account?.address;
  const [isCheckingSale, setIsCheckingSale] = useState(false);
  const retry = useCallback(async (): Promise<void> => {
    if (!isEnabled || !address) return;
    if (isSalePending) {
      setIsCheckingSale(true);
      try {
        // Never throws: an unresolved sale simply stays pending.
        await Engine.context.CollectiblesController.checkSales({ address });
      } finally {
        setIsCheckingSale(false);
      }
      return;
    }
    await refetch();
  }, [isEnabled, isSalePending, address, refetch]);

  return {
    offer: isEnabled ? data : undefined,
    isChecking: isEnabled && (isSalePending ? isCheckingSale : isFetching),
    hasFailed: isEnabled && !isSalePending && isError,
    retry,
  };
};
