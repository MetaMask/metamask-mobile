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
import {
  resolveVenueImplementation,
  selectActiveVenue,
} from '../../implementation';
import type { PredictHex, PredictVenueId } from '../../types';
import {
  findPredictRootNavigator,
  presentDepositConfirmation,
} from './internal/presentDepositConfirmation';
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
    if (environment?.transferMode === 'wallet' && fundingWallet && container) {
      const deposit = {
        venueId,
        from: fundingWallet,
        network: environment.network,
      };
      const retry = (isFailedConfirmationOpen: () => boolean): void => {
        // The toast can outlive the caller. Use the app tree at tap time,
        // and never send the shared Confirmations route into Predict Legacy.
        const canRetry = (): boolean => {
          const state = store.getState();
          const active = resolveVenueImplementation(selectActiveVenue(state));
          return (
            active.status === 'ready' &&
            active.implementation === 'next' &&
            active.venueId === venueId &&
            selectEvmAddress(state)?.toLowerCase() ===
              fundingWallet.toLowerCase()
          );
        };
        if (!container.isReady() || !canRetry()) {
          return;
        }
        const target = findPredictRootNavigator(container.getRootState());
        if (target) {
          startPayDeposit({
            ...deposit,
            presentConfirmation: async (earlierIds) =>
              presentDepositConfirmation(
                container,
                { target, canRetry, isFailedConfirmationOpen },
                store,
                earlierIds,
              ),
            retry,
          });
        }
      };
      if (
        startPayDeposit({
          ...deposit,
          presentConfirmation: async (earlierIds) =>
            presentDepositConfirmation(
              container,
              { navigation, stack },
              store,
              earlierIds,
            ),
          retry,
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
