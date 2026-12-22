import React, { useState } from 'react';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../hooks/useNetworkTier';
import {
  getHardwareTier,
  type HardwareTier,
} from '../../../../util/deviceCapability';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { HomeBannerRow, VerifiedArt } from '../components/HomeBannerRow';
import { portfolioQueryFamilies } from '../queries/portfolioQueries';
import type { VenueActionGuard } from '../venueRestrictions';
import type { KalshiActivationStatusRead } from './useKalshiActivationStatus';
import type { KalshiActivationSetup } from './useKalshiActivationSetup';
import { useKalshiWalletActivation } from './useKalshiWalletActivation';
import { KalshiWalletActivationSheet } from './KalshiWalletActivationSheet';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';

const ActivationCardContent = ({
  setup,
  open,
  setOpen,
  onOpenPress,
  networkTier,
  hardwareTier,
  onActivationConfirmed,
}: {
  setup: KalshiActivationSetup;
  open: boolean;
  setOpen: (open: boolean) => void;
  onOpenPress: () => void;
  networkTier: NetworkTier | null;
  hardwareTier: HardwareTier | null;
  /** Applies the activation the flow confirmed to Home's status. */
  onActivationConfirmed: () => void;
}) => {
  const activation = useKalshiWalletActivation({
    client: setup.client,
    walletAddress: setup.walletAddress,
    network: setup.mode.network,
    pollIntervalMs:
      hardwareTier === 'LOW' ||
      networkTier === 'SLOW_CELLULAR' ||
      networkTier === 'NONE'
        ? 5_000
        : 2_000,
    canPoll: () => networkTier !== 'NONE',
    onActivated: () => {
      for (const queryKey of portfolioQueryFamilies(KALSHI_VENUE_ID)) {
        Engine.context.PredictPortfolioService.invalidateQueries({
          queryKey,
        }).catch((error: unknown) => {
          Logger.error(
            ensureError(
              error,
              'KalshiWalletActivationCard.invalidatePortfolioReads',
            ),
            'PredictNext: failed to refresh portfolio reads',
          );
        });
      }
      // Keep the sheet on its done step until the user closes it. When it is
      // already closed, apply the confirmed activation so the card goes now.
      // The flow's own poll saw `active`; no second read decides it.
      if (!open) {
        onActivationConfirmed();
      }
    },
  });
  const handleDismiss = () => {
    setOpen(false);
    if (activation.state.step === 'done') {
      onActivationConfirmed();
    }
  };
  const shownAddress =
    activation.pinnedDestination?.walletAddress ?? setup.walletAddress;
  return (
    <>
      <HomeBannerRow
        testID={TestIds.CARD}
        art={<VerifiedArt />}
        title={strings('predict_next.wallet_activation.card.title')}
        description={strings('predict_next.wallet_activation.card.description')}
        actionLabel={strings('predict_next.wallet_activation.card.action')}
        onPress={onOpenPress}
      />
      {open && (
        <KalshiWalletActivationSheet
          activation={activation}
          walletAddress={shownAddress}
          accountName={setup.accountName}
          onDismiss={handleDismiss}
        />
      )}
    </>
  );
};

type SetupGuard = Pick<VenueActionGuard, 'guard'>;

interface KalshiWalletActivationCardProps {
  /** The activation's setup data. The card renders only once it is known. */
  setup: KalshiActivationSetup;
  /** Wallet activation is Account Setup: where the Venue is blocked, the
   * card's action shows the unavailable sheet instead. Entering Home never
   * opens the sheet; it opens only from the card's action. */
  setupGuard: SetupGuard;
  /** Home's onboarding status read. The card shows while it says
   * `approved`, and applies a confirmed activation to it. */
  activationStatus: KalshiActivationStatusRead;
}

/**
 * Home's wallet activation card, which replaces the verified banner while the
 * payout wallet is not activated. It is persistent (no close control) and the
 * whole row opens the activation sheet, so it stays the way back into setup
 * until Kalshi reports the wallet active.
 */
export const KalshiWalletActivationCard = ({
  setup,
  setupGuard,
  activationStatus: status,
}: KalshiWalletActivationCardProps) => {
  const networkTier = useNetworkTier();
  const hardwareTier = getHardwareTier();
  const [open, setOpen] = useState(false);
  return (
    <ActivationCardContent
      setup={setup}
      open={open}
      setOpen={setOpen}
      onOpenPress={() => setupGuard.guard('setup', () => setOpen(true))}
      networkTier={networkTier}
      hardwareTier={hardwareTier}
      onActivationConfirmed={status.confirmActive}
    />
  );
};
