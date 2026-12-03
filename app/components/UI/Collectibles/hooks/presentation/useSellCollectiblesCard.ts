import { useCallback } from 'react';
import { usePackPartnerSellCard } from '../../providers/pack-partner/hooks/usePackPartnerCommands';
import { strings } from '../../../../../../locales/i18n';
import type {
  CollectiblesNftStandard,
  CollectiblesSaleResult,
  CollectiblesWalletAccount,
} from '../../types/collectibles';
import { formatUsdcAmount } from '../../providers/pack-partner/utils/format';
import { getErrorMessageFromUnknown } from '../../utils/errorMessages';
import { showErrorToast, showSuccessToast } from '../../utils/toasts';

export interface UseSellCardResult {
  /**
   * Sells the card back for at least `expectedAmount`, the USDC base-units
   * offer shown to the user. A lower or zero offer fails with `OFFER_CHANGED`
   * and refreshes the offer read. `nftStandard` is the card's standard, a hint
   * for the Snap's validation. Shows the result toast; resolves `undefined`
   * on failure.
   */
  sellCard: (
    cardId: string,
    expectedAmount: string,
    nftStandard?: CollectiblesNftStandard,
  ) => Promise<CollectiblesSaleResult | undefined>;
  isSelling: boolean;
}

/** UI adapter: sells through the controller, then reports the result with the shared MetaMask toast. */
export const useSellCollectiblesCard = (
  account: CollectiblesWalletAccount | undefined,
): UseSellCardResult => {
  const { mutateAsync, isPending: isSelling } = usePackPartnerSellCard();

  const sellCard = useCallback(
    async (
      cardId: string,
      expectedAmount: string,
      nftStandard?: CollectiblesNftStandard,
    ): Promise<CollectiblesSaleResult | undefined> => {
      if (!account) {
        return undefined;
      }
      try {
        const result = await mutateAsync({
          account,
          cardId,
          expectedAmount,
          ...(nftStandard ? { nftStandard } : {}),
        });
        showSuccessToast(
          strings('collectibles.toast.sold', {
            amount: formatUsdcAmount(result.amount),
          }),
        );
        return result;
      } catch (error) {
        showErrorToast(
          strings('collectibles.toast.sell_failed'),
          getErrorMessageFromUnknown(error),
        );
        return undefined;
      }
    },
    [account, mutateAsync],
  );

  return { sellCard, isSelling };
};
