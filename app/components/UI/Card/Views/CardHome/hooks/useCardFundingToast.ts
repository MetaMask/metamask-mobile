import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast, ToastSeverity } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import useMoneyVaultState, {
  getVaultPositionsRefetchInterval,
} from '../../../../Money/hooks/useMoneyVaultState';
import { MoneyVaultStatus } from '../../../../Money/utils/moneyVaultState';
import type { CardFundingStatus } from '../../../../../../core/Engine/controllers/card-controller/services/CardService';

const FAILED_SYNC_LIMIT = 3;

export const cardFundingQueryKey = ['card-funding-status'] as const;

/**
 * Polls card-api while Card home is open. A switching card keeps a toast up.
 * An Exodus card uses the vault move instead, because that card never switches.
 * needs_action opens the link sheet once. failed asks the server to try again,
 * up to three times, and shows no error.
 */
export function useCardFundingToast({
  enabled,
  isExodus,
  openLinkCardSheet,
}: {
  enabled: boolean;
  isExodus: boolean;
  openLinkCardSheet: () => void;
}): void {
  const networkTier = useNetworkTier();
  const hardwareTier = getHardwareTier();
  const { status: vaultStatus } = useMoneyVaultState(false);
  const vaultMoving =
    isExodus &&
    (vaultStatus === MoneyVaultStatus.Upgrading ||
      vaultStatus === MoneyVaultStatus.Downgrading);
  const query = useQuery({
    queryKey: cardFundingQueryKey,
    enabled: enabled && !isExodus,
    queryFn: async () =>
      await Engine.context.CardController.getCardFundingStatus(),
    refetchInterval: (current) =>
      getVaultPositionsRefetchInterval(
        current.state.data?.state === 'switching' || vaultMoving,
        networkTier,
        hardwareTier,
      ),
  });
  const funding = query.data;
  const showToast = funding?.state === 'switching' || vaultMoving;
  const failedSyncs = useRef(0);
  const openedLink = useRef(false);
  const toastVisible = useRef(false);

  useEffect(() => {
    if (funding?.state !== 'failed') {
      failedSyncs.current = 0;
      return;
    }
    if (failedSyncs.current >= FAILED_SYNC_LIMIT) {
      return;
    }
    failedSyncs.current += 1;
    Engine.context.CardController.syncCardFunding().catch(() => undefined);
  }, [funding?.state, query.dataUpdatedAt]);

  useEffect(() => {
    if (funding?.state !== 'needs_action' || openedLink.current) {
      return;
    }
    openedLink.current = true;
    openLinkCardSheet();
  }, [funding?.state, openLinkCardSheet]);

  useEffect(() => {
    if (showToast && !toastVisible.current) {
      toastVisible.current = true;
      toast({
        title: strings('card.card_home.funding_switch_toast'),
        severity: ToastSeverity.Info,
        hasNoTimeout: true,
        showCloseButton: true,
      });
      return;
    }
    if (!showToast && toastVisible.current) {
      toastVisible.current = false;
      toast.dismiss();
    }
  }, [showToast]);
}

export type { CardFundingStatus };
