import { useCallback, useContext } from 'react';
import {
  NavigationContainerRefContext,
  useNavigation,
} from '@react-navigation/native';
import { useSelector, useStore } from 'react-redux';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../reducers';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import { startPayDeposit } from '../../funding/payDeposit';
import type { PredictHex, PredictVenueId } from '../../types';
import { createDepositConfirmation } from './internal/createDepositConfirmation';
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
  const container = useContext(NavigationContainerRefContext);
  const store = useStore<RootState>();
  const environmentResolution = useDepositEnvironment(venueId);
  const fundingWallet = useSelector(selectEvmAddress) as PredictHex | undefined;

  return useCallback(() => {
    const environment =
      environmentResolution.status === 'ready'
        ? environmentResolution.environment
        : undefined;
    if (environment?.transferMode === 'wallet' && fundingWallet) {
      const confirmation = createDepositConfirmation(
        navigation,
        container,
        store,
        stack,
      );
      if (
        startPayDeposit({
          venueId,
          from: fundingWallet,
          network: environment.network,
          presentConfirmation: confirmation.present,
          dismissConfirmation: confirmation.dismiss,
        })
      ) {
        return;
      }
    }
    openDepositScreen();
  }, [
    container,
    environmentResolution,
    fundingWallet,
    navigation,
    openDepositScreen,
    stack,
    store,
    venueId,
  ]);
};
