import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { toChecksumHexAddress } from '@metamask/controller-utils';
import {
  selectEvmAddress,
  selectInternalEvmAccounts,
} from '../../../../selectors/accountsController';
import { selectIsSignedIn } from '../../../../selectors/identity';
import { selectIsUnlocked } from '../../../../selectors/keyringController';
import { KALSHI_VENUE_ID } from '../adapters/remote/KalshiRemoteAdapter';
import { resolveVenueAuthProfile } from '../config/predictConfig';
import { selectPredictConfig } from '../selectors/predictConfig';
import { createKalshiActivationClient } from './createKalshiActivationClient';
import type { KalshiPayoutDestinationMode } from './kalshiPayoutDestination';
import type { KalshiActivationApi } from './useKalshiWalletActivation';
import { useKalshiPayoutDestinationMode } from './useKalshiPayoutDestinationMode';

export interface KalshiActivationSetup {
  client: KalshiActivationApi;
  walletAddress: string;
  mode: KalshiPayoutDestinationMode;
  accountName?: string;
}

/**
 * What the activation card needs to run the wallet activation: the client, the
 * address to register and the payout destination mode. It needs a signed-in,
 * unlocked user and a resolved payout environment, so it is `undefined` until
 * Account Readiness can tell the account is set up and the environment is
 * known. Home and the verified banner share it, so the card and the banner it
 * replaces agree on when the card can show.
 *
 * @returns The activation's setup data, or `undefined` while it is unknown.
 */
export const useKalshiActivationSetup = ():
  | KalshiActivationSetup
  | undefined => {
  const config = useSelector(selectPredictConfig);
  const signedIn = useSelector(selectIsSignedIn);
  const unlocked = useSelector(selectIsUnlocked);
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
  if (!client || !walletAddress || !mode) {
    return undefined;
  }
  return {
    client,
    walletAddress,
    mode,
    accountName:
      mode.kind === 'production' ? account?.metadata.name : undefined,
  };
};
