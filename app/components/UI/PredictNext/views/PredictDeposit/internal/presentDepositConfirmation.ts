import {
  CommonActions,
  NavigationContainerRefContext,
  StackActions,
  type NavigationContainerRef,
  type NavigationState,
  type ParamListBase,
  type PartialState,
} from '@react-navigation/native';
import { providerErrors } from '@metamask/rpc-errors';
import { TransactionStatus } from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import { useContext, useLayoutEffect } from 'react';
import type { Store } from 'redux';
import Routes from '../../../../../../constants/navigation/Routes';
import Engine from '../../../../../../core/Engine';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import type { RootState } from '../../../../../../reducers';
import { selectTransactions } from '../../../../../../selectors/transactionController';
import { ConfirmationLoader } from '../../../../../Views/confirmations/components/confirm/confirm-component';
import type { OpenPayDepositConfirmation } from '../../../funding/payDeposit';
import { showDepositApprovalTimeoutToast } from '../../../notifications/depositToasts';

const log = createProjectLogger('predict-deposit-confirmation');
const CONFIRMATIONS = Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS;
const APPROVAL_WAIT_MS = 5_000;

type RouteTree = NavigationState | PartialState<NavigationState>;
type Container = NavigationContainerRef<ParamListBase>;
type Destination =
  | { navigation: AppNavigationProp; stack?: string }
  | {
      target: string;
      canRetry: () => boolean;
      isFailedConfirmationOpen: () => boolean;
    };

const pendingInitialLaunches = new WeakMap<Container, () => void>();

/** Cancels a launch if its PredictNext root unmounts before navigation starts. */
export const useCancelDepositOnPredictExit = (): void => {
  const container = useContext(NavigationContainerRefContext);
  useLayoutEffect(
    () => (): void => {
      if (container) {
        pendingInitialLaunches.get(container)?.();
      }
    },
    [container],
  );
};

const focusedRoute = (
  state: RouteTree | undefined,
): RouteTree['routes'][number] | undefined =>
  state?.routes[state.index ?? state.routes.length - 1];

const focusedLeafKey = (state: RouteTree | undefined): string | undefined => {
  const route = focusedRoute(state);
  return route?.state ? focusedLeafKey(route.state) : route?.key;
};

/** A route can still be mounted underneath a different confirmation. */
const ownsRoute = (
  state: RouteTree | undefined,
  target: string,
  source: string,
): boolean =>
  state?.key === target
    ? state.routes.some((route) => route.key === source)
    : Boolean(
        state?.routes.some((route) => ownsRoute(route.state, target, source)),
      );

const findFocusedConfirmation = (
  state: RouteTree | undefined,
): { source: string; target: string; params?: object } | undefined => {
  const route = focusedRoute(state);
  if (route?.name === CONFIRMATIONS && state?.key && route.key) {
    return { source: route.key, target: state.key, params: route.params };
  }
  return route?.state ? findFocusedConfirmation(route.state) : undefined;
};

/** Finds the mounted app navigator that owns the Predict root, even from a sibling screen. */
export const findPredictRootNavigator = (
  state: RouteTree | undefined,
): string | undefined => {
  if (state?.key && state.routeNames?.includes(Routes.PREDICT.ROOT)) {
    return state.key;
  }
  for (const route of state?.routes ?? []) {
    const target = findPredictRootNavigator(route.state);
    if (target) {
      return target;
    }
  }
  return undefined;
};

/** Opens one confirmation after the launch-time approvals clear. */
export const presentDepositConfirmation = async (
  container: Container,
  destination: Destination,
  store: Store<RootState>,
  earlierSessionIds: readonly string[],
): Promise<OpenPayDepositConfirmation | undefined> => {
  const readTree = (): NavigationState | undefined => container.getRootState();
  const origin = container.isReady() ? focusedLeafKey(readTree()) : undefined;
  const isAtOrigin = (): boolean =>
    container.isReady() &&
    origin !== undefined &&
    focusedLeafKey(readTree()) === origin &&
    (!('target' in destination) ||
      findPredictRootNavigator(readTree()) === destination.target);
  if (
    !isAtOrigin() ||
    ('navigation' in destination && !destination.navigation.isFocused())
  ) {
    return undefined;
  }

  const isUnapproved = ({ status }: { status: TransactionStatus }): boolean =>
    status === TransactionStatus.unapproved;
  const sessionIds = new Set(earlierSessionIds);
  const earlierIds = new Set(
    selectTransactions(store.getState())
      .filter(isUnapproved)
      .map(({ id }) => id),
  );
  return new Promise((resolve) => {
    let stopTransactions: (() => void) | undefined;
    const cleanup: (() => void)[] = [];
    let dispatched = false;
    let finished = false;
    const params = { loader: ConfirmationLoader.CustomAmount };
    const earlier = findFocusedConfirmation(readTree());

    const finish = (confirmation?: OpenPayDepositConfirmation): void => {
      if (!finished) {
        finished = true;
        stopTransactions?.();
        if (pendingInitialLaunches.get(container) === finish) {
          pendingInitialLaunches.delete(container);
        }
        cleanup.forEach((unsubscribe) => unsubscribe());
        resolve(confirmation);
      }
    };

    cleanup.push(
      container.addListener('state', () => {
        if (!dispatched) {
          if (!isAtOrigin()) {
            finish();
          }
          return;
        }
        const route = findFocusedConfirmation(readTree());
        if (
          !route ||
          route.params !== params ||
          route.source === earlier?.source
        ) {
          finish();
          return;
        }
        const { source, target } = route;
        const isFocused = (): boolean => {
          const focused =
            container.isReady() && findFocusedConfirmation(readTree());
          return Boolean(
            focused && focused.source === source && focused.params === params,
          );
        };
        finish({
          isOpen: () =>
            isFocused() &&
            (!('target' in destination) || destination.canRetry()),
          dismiss: () => {
            if (container.isReady() && ownsRoute(readTree(), target, source)) {
              container.dispatch({ ...StackActions.pop(), source, target });
            }
          },
        });
      }),
    );

    const open = (): void => {
      stopTransactions?.();
      stopTransactions = undefined;
      dispatched = true;
      // Open over the stack's initial screen even when Predict is not mounted.
      // Making confirmation the initial screen would also copy its params.
      const predictParams = { screen: CONFIRMATIONS, params, initial: false };
      const before = container.getState();
      try {
        if (
          'target' in destination &&
          earlier &&
          destination.isFailedConfirmationOpen()
        ) {
          // Navigating to the focused screen reuses its key. Replace only the
          // failed attempt's own confirmation so Back skips the failed form.
          container.dispatch({
            ...StackActions.replace(CONFIRMATIONS, params),
            source: earlier.source,
            target: earlier.target,
          });
        } else if ('target' in destination) {
          container.dispatch({
            ...CommonActions.navigate(Routes.PREDICT.ROOT, predictParams),
            target: destination.target,
          });
        } else if (destination.stack) {
          destination.navigation.dispatch(
            CommonActions.navigate(destination.stack, predictParams),
          );
        } else {
          destination.navigation.dispatch(
            StackActions.push(CONFIRMATIONS, params),
          );
        }
      } catch (error) {
        log('Failed to open deposit confirmation', error);
        finish();
        return;
      }
      // An unhandled action has no state event. Nested navigation can first
      // update the parent, then apply its screen params during the commit.
      if (container.getState() === before) {
        finish();
      }
    };

    const checkTransactions = (): void => {
      if (finished || dispatched) {
        return;
      }
      if (
        !isAtOrigin() ||
        ('target' in destination && !destination.canRetry())
      ) {
        finish();
        return;
      }
      if (
        !selectTransactions(store.getState()).some(
          (transaction) =>
            earlierIds.has(transaction.id) && isUnapproved(transaction),
        )
      ) {
        open();
      }
    };

    if ('navigation' in destination) {
      pendingInitialLaunches.set(container, finish);
    }
    if (earlierIds.size) {
      stopTransactions = store.subscribe(checkTransactions);
      const deadline = setTimeout(() => {
        if (!dispatched && !finished) {
          finish();
          showDepositApprovalTimeoutToast();
        }
      }, APPROVAL_WAIT_MS);
      cleanup.push(() => clearTimeout(deadline));
    }
    for (const id of earlierIds) {
      if (finished || dispatched) {
        break;
      }
      // Startup handles its own earlier sessions, including approvals the
      // controller has not exposed yet. Do not reject those IDs twice.
      if (!sessionIds.has(id)) {
        try {
          Engine.context.ApprovalController.rejectRequest(
            id,
            providerErrors.userRejectedRequest(),
          );
        } catch {
          log('Failed to reject transaction', id);
        }
      }
    }
    checkTransactions();
  });
};
