import { useCallback, useContext } from 'react';
import {
  NavigationContainerRefContext,
  useNavigation,
} from '@react-navigation/native';
import { useSelector, useStore } from 'react-redux';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../reducers';
import { selectEvmAddress } from '../../../../../selectors/accountsController';
import { startPayDeposit } from '../../funding/payDeposit';
import { selectActiveVenue } from '../../implementation';
import { selectPredictAvailability } from '../../availability/selectPredictAvailability';
import { resolveVenueCapabilities } from '../../capabilities/venueCapabilities';
import { isPredictNextDepositAvailable } from '../../funding/usePredictNextDepositAvailable';
import { marketDataQueries } from '../../queries/marketDataQueries';
import {
  evaluateVenueRestrictions,
  selectPredictUserLocation,
} from '../../venueRestrictions';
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

/** A toast can outlive its screen. Read the same funding rules as Add funds,
 * and require enough current location information to rule out a venue block. */
const canRetryDeposit = (
  state: RootState,
  queryClient: QueryClient,
  venueId: PredictVenueId,
  wallet: PredictHex,
): boolean => {
  if (selectEvmAddress(state)?.toLowerCase() !== wallet.toLowerCase()) {
    return false;
  }
  const catalog = queryClient.getQueryState(
    marketDataQueries.getVenueCatalog(venueId).queryKey,
  );
  if (catalog?.status !== 'success' || catalog.isInvalidated) {
    return false;
  }
  const capabilities = resolveVenueCapabilities(venueId, {
    data: catalog.data,
    isError: false,
    retry: () => undefined,
  });
  const location = selectPredictUserLocation(state);
  if (
    !location ||
    capabilities.status !== 'ready' ||
    capabilities.descriptor.environment !== 'production' ||
    !isPredictNextDepositAvailable(
      venueId,
      selectActiveVenue(state),
      selectPredictAvailability(state),
      capabilities,
    )
  ) {
    return false;
  }
  const { restrictions } = capabilities.descriptor;
  if (
    !location.region &&
    restrictions.some(
      (rule) =>
        rule.effect === 'deny' &&
        rule.country === location.country &&
        rule.region &&
        !rule.categories,
    )
  ) {
    return false;
  }
  return evaluateVenueRestrictions(restrictions, location).status === 'allowed';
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
  const container = useContext(NavigationContainerRefContext);
  const store = useStore<RootState>();
  const queryClient = useQueryClient();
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
        ...(environmentResolution.status === 'ready' &&
        environmentResolution.amountPolicy
          ? { amountPolicy: environmentResolution.amountPolicy }
          : {}),
      };
      const retry = (isFailedConfirmationOpen: () => boolean): void => {
        // The toast can outlive the caller. Use the app tree at tap time,
        // and never send the shared Confirmations route into Predict Legacy.
        const canRetry = (): boolean =>
          canRetryDeposit(
            store.getState(),
            queryClient,
            venueId,
            fundingWallet,
          );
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
    queryClient,
    stack,
    store,
    venueId,
  ]);
};
