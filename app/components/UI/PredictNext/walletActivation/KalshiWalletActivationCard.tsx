import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  BannerBase,
  BannerBaseActionButtonLayout,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import Engine from '../../../../core/Engine';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../hooks/useNetworkTier';
import {
  selectEvmAddress,
  selectInternalEvmAccounts,
} from '../../../../selectors/accountsController';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import {
  getHardwareTier,
  type HardwareTier,
} from '../../../../util/deviceCapability';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import type { KalshiOnboardingClient } from '../adapters/remote/KalshiOnboardingClient';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import { portfolioQueryFamilies } from '../queries/portfolioQueries';
import { selectPredictConfig } from '../selectors/predictConfig';
import type { PredictVenueId } from '../types';
import type { VenueActionGuard } from '../venueRestrictions';
import { createKalshiActivationClient } from './createKalshiActivationClient';
import type { KalshiPayoutDestinationMode } from './kalshiPayoutDestination';
import { useKalshiPayoutDestinationMode } from './useKalshiPayoutDestinationMode';
import type { KalshiActivationStatusRead } from './useKalshiActivationStatus';
import { useKalshiWalletActivation } from './useKalshiWalletActivation';
import { KalshiWalletActivationSheet } from './KalshiWalletActivationSheet';
import { KalshiWalletActivationTestIds as TestIds } from './KalshiWalletActivation.testIds';

const ActivationCardContent = ({
  client,
  walletAddress,
  mode,
  accountName,
  open,
  setOpen,
  onOpenPress,
  networkTier,
  hardwareTier,
  onActivationConfirmed,
}: {
  client: KalshiOnboardingClient;
  walletAddress: string;
  mode: KalshiPayoutDestinationMode;
  accountName?: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  onOpenPress: () => void;
  networkTier: NetworkTier | null;
  hardwareTier: HardwareTier | null;
  /** Applies the activation the flow confirmed to Home's status. */
  onActivationConfirmed: () => void;
}) => {
  const activation = useKalshiWalletActivation({
    client,
    walletAddress,
    network: mode.network,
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
    activation.pinnedDestination?.walletAddress ?? walletAddress;
  return (
    <>
      <BannerBase
        title={strings('predict_next.wallet_activation.card.title')}
        description={strings('predict_next.wallet_activation.card.description')}
        actionButtonLabel={strings(
          'predict_next.wallet_activation.card.action',
        )}
        actionButtonLayout={BannerBaseActionButtonLayout.End}
        actionButtonOnPress={onOpenPress}
        className="bg-section"
        testID={TestIds.CARD}
      />
      {open && (
        <KalshiWalletActivationSheet
          activation={activation}
          walletAddress={shownAddress}
          accountName={accountName}
          onDismiss={handleDismiss}
        />
      )}
    </>
  );
};

type SetupGuard = Pick<VenueActionGuard, 'isBlocked' | 'isSettled' | 'guard'>;

interface KalshiWalletActivationCardProps {
  venueId: PredictVenueId;
  /** Wallet activation is Account Setup: where the Venue is blocked, the
   * card's action shows the unavailable sheet and the sheet never opens on
   * its own. It opens on its own only once the block is settled. */
  setupGuard: SetupGuard;
  /** Home's onboarding status read. The card shows while it says
   * `approved`, and applies a confirmed activation to it. */
  activationStatus: KalshiActivationStatusRead;
}

const KalshiCard = ({
  venueId,
  setupGuard,
  activationStatus: status,
}: KalshiWalletActivationCardProps) => {
  const config = useSelector(selectPredictConfig);
  const signedIn = useSelector(selectIsSignedIn);
  const unlocked = useSelector(selectIsUnlocked);
  const accounts = useSelector(selectInternalEvmAccounts);
  const selectedAddress = useSelector(selectEvmAddress);
  const destination = useKalshiPayoutDestinationMode(venueId);
  const networkTier = useNetworkTier();
  const hardwareTier = getHardwareTier();
  const [open, setOpen] = useState(false);
  const prompted = useRef(false);
  const account = accounts.find(
    (item) => item.address.toLowerCase() === selectedAddress?.toLowerCase(),
  );
  const mode = destination.status === 'ready' ? destination.mode : undefined;
  const walletAddress =
    mode?.kind === 'demo'
      ? mode.address
      : account
        ? toChecksumHexAddress(account.address)
        : undefined;
  const enabled = Boolean(
    resolveVenueAuthProfile(config) &&
      signedIn &&
      unlocked &&
      mode &&
      walletAddress,
  );
  const client = useMemo(
    () => (enabled ? createKalshiActivationClient() : undefined),
    [enabled],
  );
  // Prompt once per Home mount, and only for an approval Home found when it
  // gained focus. An approval the poll finds mid-visit shows the card as the
  // entry point without opening setup over what the user is doing. After
  // "Not now" the card remains as the entry point, so returning to Home does
  // not reopen the sheet.
  const { isBlocked, isSettled, guard } = setupGuard;
  useEffect(() => {
    if (status.status !== 'approved' || prompted.current) return;
    if (status.source === 'poll') {
      prompted.current = true;
      return;
    }
    if (status.source !== 'focus' || !isSettled || isBlocked) return;
    prompted.current = true;
    setOpen(true);
  }, [isBlocked, isSettled, status.status, status.source]);
  if (!client || !walletAddress || !mode || status.status !== 'approved')
    return null;
  return (
    <ActivationCardContent
      client={client}
      walletAddress={walletAddress}
      mode={mode}
      accountName={
        mode.kind === 'production' ? account?.metadata.name : undefined
      }
      open={open}
      setOpen={setOpen}
      onOpenPress={() => guard('setup', () => setOpen(true))}
      networkTier={networkTier}
      hardwareTier={hardwareTier}
      onActivationConfirmed={status.confirmActive}
    />
  );
};

export const KalshiWalletActivationCard = ({
  venueId,
  setupGuard,
  activationStatus,
}: KalshiWalletActivationCardProps) =>
  venueId === KALSHI_VENUE_ID ? (
    <KalshiCard
      venueId={venueId}
      setupGuard={setupGuard}
      activationStatus={activationStatus}
    />
  ) : null;
