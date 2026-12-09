import {
  StackActions,
  type NavigationContainerRef,
  type NavigationState,
  type ParamListBase,
  type PartialState,
} from '@react-navigation/native';
import { providerErrors } from '@metamask/rpc-errors';
import { TransactionStatus } from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import type { Store } from 'redux';
import Routes from '../../../../../../constants/navigation/Routes';
import Engine from '../../../../../../core/Engine';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../../reducers';
import { selectTransactions } from '../../../../../../selectors/transactionController';
import { navigateWithDetails } from '../../../../../../util/navigation/navUtils';
import { ConfirmationLoader } from '../../../../../Views/confirmations/components/confirm/confirm-component';

const log = createProjectLogger('predict-deposit-confirmation');
const CONFIRMATIONS = Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS;

// Only actual starts supersede a wait. startPayDeposit can accept a repeated
// tap without calling present while it is still setting up the first transfer.
const pendingByStore = new WeakMap<Store<RootState>, () => void>();

type RouteTree = NavigationState | PartialState<NavigationState>;

interface DepositConfirmation {
  present: () => void;
  dismiss: () => void;
}

const focusedRoute = (
  state: RouteTree | undefined,
): RouteTree['routes'][number] | undefined =>
  state?.routes[state.index ?? state.routes.length - 1];

const focusedLeafKey = (state: RouteTree | undefined): string | undefined => {
  const route = focusedRoute(state);
  return route?.state ? focusedLeafKey(route.state) : route?.key;
};

const findFocusedConfirmation = (
  state: RouteTree | undefined,
): { source: string; target: string; params?: object } | undefined => {
  const route = focusedRoute(state);
  if (route?.name === CONFIRMATIONS && state?.key && route.key) {
    return { source: route.key, target: state.key, params: route.params };
  }
  return route?.state ? findFocusedConfirmation(route.state) : undefined;
};

/** Owns confirmation navigation without depending on the Order sheet's mount. */
export const createDepositConfirmation = (
  navigation: AppNavigationProp,
  container: NavigationContainerRef<ParamListBase> | undefined,
  store: Store<RootState>,
  stack?: string,
): DepositConfirmation => {
  const readTree = (): NavigationState | undefined =>
    container ? container.getRootState() : navigation.getState();
  const origin = focusedLeafKey(readTree());
  const isAtOrigin = (): boolean =>
    origin !== undefined &&
    navigation.isFocused() &&
    focusedLeafKey(readTree()) === origin;

  let cancelWait: (() => void) | undefined;
  let presented:
    | { params: { loader: ConfirmationLoader }; earlierKey?: string }
    | undefined;

  const present = (): void => {
    if (cancelWait || !isAtOrigin()) {
      return;
    }
    pendingByStore.get(store)?.();

    const navigate = (): void => {
      const params = { loader: ConfirmationLoader.CustomAmount };
      presented = {
        params,
        earlierKey: findFocusedConfirmation(readTree())?.source,
      };
      if (stack) {
        navigateWithDetails(navigation, [
          stack,
          { screen: CONFIRMATIONS, params },
        ]);
      } else {
        navigation.navigate(CONFIRMATIONS, params);
      }
    };

    // present runs before startPayDeposit adds the new placeholder. Do not
    // reject or wait for any transaction that appears after this snapshot.
    const earlierIds = new Set(
      selectTransactions(store.getState())
        .filter(({ status }) => status === TransactionStatus.unapproved)
        .map(({ id }) => id),
    );
    if (!earlierIds.size) {
      navigate();
      return;
    }

    let stopTransactions: (() => void) | undefined;
    let stopNavigation: (() => void) | undefined;
    const cancel = (): void => {
      cancelWait = undefined;
      pendingByStore.delete(store);
      stopTransactions?.();
      stopNavigation?.();
    };
    cancelWait = cancel;
    pendingByStore.set(store, cancel);

    const checkOrigin = (): void => {
      if (cancelWait === cancel && !isAtOrigin()) {
        cancel();
      }
    };
    const checkTransactions = (): void => {
      checkOrigin();
      if (
        cancelWait === cancel &&
        !selectTransactions(store.getState()).some(
          ({ id, status }) =>
            earlierIds.has(id) && status === TransactionStatus.unapproved,
        )
      ) {
        cancel();
        navigate();
      }
    };

    for (const id of earlierIds) {
      if (cancelWait !== cancel) {
        return;
      }
      try {
        Engine.context.ApprovalController.rejectRequest(
          id,
          providerErrors.userRejectedRequest(),
        );
      } catch {
        log('Failed to reject transaction', id);
      }
    }
    // Rejection can update Redux synchronously. Start listening only if the
    // attempt is still waiting after checking the current state.
    checkTransactions();
    if (cancelWait === cancel) {
      stopTransactions = store.subscribe(checkTransactions);
      stopNavigation = (container ?? navigation).addListener(
        'state',
        checkOrigin,
      );
    }
  };

  const dismiss = (): void => {
    cancelWait?.();
    if (!presented) {
      return;
    }
    const confirmation = findFocusedConfirmation(readTree());
    // Nested navigation can commit on the next render. The params belong to
    // this navigation call, unlike whichever confirmation happens to be on top.
    if (
      confirmation?.params === presented.params &&
      confirmation.source !== presented.earlierKey
    ) {
      const { source, target } = confirmation;
      navigation.dispatch({ ...StackActions.pop(), source, target });
    }
    presented = undefined;
  };

  return { present, dismiss };
};
