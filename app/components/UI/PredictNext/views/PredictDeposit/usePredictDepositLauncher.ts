import { useCallback } from 'react';
import {
  StackActions,
  useNavigation,
  type NavigationState,
  type PartialState,
} from '@react-navigation/native';
import { useSelector } from 'react-redux';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import { ConfirmationLoader } from '../../../../Views/confirmations/components/confirm/confirm-component';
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

interface PresentedConfirmation {
  /** The confirmation route's key. */
  source: string;
  /** The key of the stack that holds it. */
  target: string;
}

/** The confirmation route on the focused path below `state`, if any. */
const findFocusedConfirmation = (
  state: NavigationState | PartialState<NavigationState> | undefined,
): PresentedConfirmation | undefined => {
  if (!state?.key) {
    return undefined;
  }
  const route = state.routes[state.index ?? state.routes.length - 1];
  if (route?.name === Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS) {
    return route.key ? { source: route.key, target: state.key } : undefined;
  }
  return findFocusedConfirmation(route?.state);
};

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
    // A confirmation already on screen before this deposit, never popped.
    let earlierConfirmation: string | undefined;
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
        presentConfirmation: () => {
          earlierConfirmation = findFocusedConfirmation(
            navigation.getState(),
          )?.source;
          navigateToConfirmation({
            loader: ConfirmationLoader.CustomAmount,
            ...(stack ? { stack } : {}),
          });
        },
        // Pops the confirmation route itself: `goBack()` from a caller outside
        // the PredictNext stack (the Order sheet) pops the Predict route. It is
        // looked up here, not when presenting, because a push through `stack`
        // reaches the nested stack on its next render.
        dismissConfirmation: () => {
          const confirmation = findFocusedConfirmation(navigation.getState());
          if (confirmation && confirmation.source !== earlierConfirmation) {
            navigation.dispatch({ ...StackActions.pop(), ...confirmation });
          }
        },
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
