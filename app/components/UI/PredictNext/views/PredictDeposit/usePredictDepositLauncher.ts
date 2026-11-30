import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../../Views/confirmations/hooks/useConfirmNavigation';
import { startPayDeposit } from '../../funding/payDeposit';
import type { PredictHex, PredictVenueId } from '../../types';
import { useDepositEnvironment } from './internal/DepositEnvironment';

export interface PredictDepositLauncherOptions {
  /** Opens `PredictDepositScreen` from the caller's navigator. */
  openDepositScreen: () => void;
  /** The navigator that owns the PredictNext stack, for callers outside it. */
  stack?: string;
}

/**
 * Add funds for a Kalshi Venue. A production catalog (wallet transfers on
 * Base mainnet) opens the MetaMask Pay deposit screen: the keypad, Pay with,
 * and Add funds on one screen. A sandbox catalog keeps `PredictDepositScreen`,
 * because MetaMask Pay has no testnet tokens. So does a catalog still
 * loading, or a wallet without the deposit chain: that screen explains why
 * a deposit cannot start.
 */
export const usePredictDepositLauncher = (
  venueId: PredictVenueId,
  { openDepositScreen, stack }: PredictDepositLauncherOptions,
): (() => void) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { navigateToConfirmation } = useConfirmNavigation();
  const environmentResolution = useDepositEnvironment(venueId);
  const fundingWallet = useSelector(selectEvmAddress) as PredictHex | undefined;

  return useCallback(() => {
    const environment =
      environmentResolution.status === 'ready'
        ? environmentResolution.environment
        : undefined;
    if (
      environment?.transferMode === 'wallet' &&
      fundingWallet &&
      startPayDeposit({
        venueId,
        from: fundingWallet,
        network: environment.network,
        presentConfirmation: () =>
          navigateToConfirmation({
            loader: ConfirmationLoader.CustomAmount,
            launchedFrom: ConfirmationLaunchSource.PredictNextDeposit,
            ...(stack ? { stack } : {}),
          }),
        dismissConfirmation: () => navigation.goBack(),
      })
    ) {
      return;
    }
    openDepositScreen();
  }, [
    environmentResolution,
    fundingWallet,
    navigateToConfirmation,
    navigation,
    openDepositScreen,
    stack,
    venueId,
  ]);
};
