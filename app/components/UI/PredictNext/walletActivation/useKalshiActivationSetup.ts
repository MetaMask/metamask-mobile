import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  selectEvmAddress,
  selectInternalEvmAccounts,
} from '../../../../selectors/accountsController';
import {
  createKalshiOnboardingClient,
  selectCanReadKalshiOnboarding,
} from '../accountReadiness';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import type { KalshiPayoutDestinationMode } from './kalshiPayoutDestination';
import type { KalshiActivationApi } from './useKalshiWalletActivation';
import { useKalshiPayoutDestinationMode } from './useKalshiPayoutDestinationMode';

export interface KalshiActivationSetup {
  client: KalshiActivationApi;
  walletAddress: string;
  mode: KalshiPayoutDestinationMode;
  accountName?: string;
}

type ActivationSetupResult =
  | { status: 'loading' }
  | { status: 'unavailable'; retry?: () => void }
  | { status: 'ready'; setup: KalshiActivationSetup };

/**
 * What the activation card needs to run the wallet activation: the client, the
 * address to register and the payout destination mode. It needs a signed-in,
 * unlocked user and a resolved payout environment. Only a failed catalog
 * request offers a retry. Missing account data cannot be fixed by a refetch.
 */
export const useKalshiActivationSetup = (): ActivationSetupResult => {
  const canReadOnboarding = useSelector(selectCanReadKalshiOnboarding);
  const accounts = useSelector(selectInternalEvmAccounts);
  const selectedAddress = useSelector(selectEvmAddress);
  const destination = useKalshiPayoutDestinationMode(KALSHI_VENUE_ID);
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
  const enabled = Boolean(canReadOnboarding && mode && walletAddress);
  const client = useMemo(
    () => (enabled ? createKalshiOnboardingClient() : undefined),
    [enabled],
  );
  if (destination.status !== 'ready') {
    return destination;
  }
  if (!client || !walletAddress || !mode) {
    return { status: 'unavailable' };
  }
  return {
    status: 'ready',
    setup: {
      client,
      walletAddress,
      mode,
      accountName:
        mode.kind === 'production' ? account?.metadata.name : undefined,
    },
  };
};
