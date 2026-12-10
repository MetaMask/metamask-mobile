import { useNavigation } from '@react-navigation/native';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionMeta,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { createProjectLogger } from '@metamask/utils';
import { useEffect, useMemo, useRef } from 'react';
import { AppState, AppStateStatus, Linking } from 'react-native';
import { useSelector } from 'react-redux';

import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import NavigationService from '../../../../../core/NavigationService';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectUnapprovedTransactions } from '../../../../../selectors/transactionController';
import {
  PAY_PREWARM_ORDER_TYPES,
  PAY_TRANSACTION_TYPES,
} from '../../constants/confirmations';

const log = createProjectLogger('stale-pay-approval-cleanup');

type RouteTree = string | { readonly [key: string]: RouteTree };

function collectRouteNames(node: RouteTree): string[] {
  if (typeof node === 'string') {
    return [node];
  }
  return Object.values(node).flatMap(collectRouteNames);
}

/**
 * Routes where a pending Pay confirmation is actively being reviewed or edited.
 * Leaving all of these indicates the user abandoned the confirmation flow.
 */
const ACTIVE_CONFIRMATION_FLOW_ROUTES = new Set<string>([
  ...collectRouteNames(Routes.RAMP),
  Routes.BRIDGE.HARDWARE_WALLETS_SWAPS,
  Routes.BRIDGE.HW_QR_SCANNER,
  Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET,
  Routes.CONFIRMATION_PAY_WITH_MODAL,
  Routes.CONFIRMATION_PAY_WITH_NETWORK_MODAL,
  Routes.CONFIRMATION_REQUEST_MODAL,
  Routes.CONFIRMATION_SWITCH_ACCOUNT_TYPE,
  Routes.EDIT_NETWORK,
  Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
  Routes.FULL_SCREEN_CONFIRMATIONS.NO_HEADER,
  Routes.MONEY.SPLASH,
  Routes.PERPS.MODALS.CROSS_MARGIN_WARNING,
  Routes.PERPS.TPSL,
  Routes.SHEET.TOOLTIP_MODAL,
]);

function isRouteInActiveConfirmationFlow(routeName?: string): boolean {
  return (
    routeName !== undefined && ACTIVE_CONFIRMATION_FLOW_ROUTES.has(routeName)
  );
}

function rejectStalePayApprovals(transactions: TransactionMeta[]): void {
  if (transactions.length === 0) {
    return;
  }

  log('Rejecting stale pay approvals', {
    count: transactions.length,
    transactionIds: transactions.map((tx) => tx.id),
  });

  for (const transaction of transactions) {
    Engine.rejectPendingApproval(
      transaction.id,
      providerErrors.userRejectedRequest({
        data: {
          cause: 'useStalePayApprovalCleanup',
          transactionId: transaction.id,
        },
        message: 'Automatically rejected stale pay pending approval',
      }),
      {
        ignoreMissing: true,
        logErrors: false,
      },
    );
  }
}

/**
 * Rejects abandoned unapproved Pay transactions so they cannot linger in
 * `ApprovalController` and hijack a subsequent confirmation screen.
 */
export function useStalePayApprovalCleanup(): void {
  const navigation = useNavigation<AppNavigationProp>();
  const unapprovedTransactions = useSelector(selectUnapprovedTransactions);

  const unapprovedPayTransactions = useMemo(
    () =>
      unapprovedTransactions.filter((tx) =>
        hasTransactionType(tx, PAY_TRANSACTION_TYPES),
      ),
    [unapprovedTransactions],
  );

  const unapprovedPayTransactionsRef = useRef(unapprovedPayTransactions);
  unapprovedPayTransactionsRef.current = unapprovedPayTransactions;

  const wasInConfirmationFlowRef = useRef(
    isRouteInActiveConfirmationFlow(NavigationService.getCurrentRoute()?.name),
  );

  useEffect(() => {
    const nonPrewarmPayTransactions = unapprovedPayTransactions.filter(
      (tx) => !hasTransactionType(tx, PAY_PREWARM_ORDER_TYPES),
    );

    if (nonPrewarmPayTransactions.length === 0) {
      return;
    }

    const currentRouteName = NavigationService.getCurrentRoute()?.name;
    if (
      !currentRouteName ||
      isRouteInActiveConfirmationFlow(currentRouteName)
    ) {
      return;
    }

    // Defer one tick so flows that add a transaction immediately before
    // navigating to a confirmation route are already on that route.
    const timeoutId = setTimeout(() => {
      const latestRouteName = NavigationService.getCurrentRoute()?.name;
      if (
        !latestRouteName ||
        isRouteInActiveConfirmationFlow(latestRouteName)
      ) {
        return;
      }

      rejectStalePayApprovals(
        unapprovedPayTransactionsRef.current.filter(
          (tx) => !hasTransactionType(tx, PAY_PREWARM_ORDER_TYPES),
        ),
      );
    }, 0);

    return () => {
      clearTimeout(timeoutId);
    };
  }, [unapprovedPayTransactions]);

  useEffect(() => {
    const unsubscribe = navigation.addListener?.('state', () => {
      const currentRouteName = NavigationService.getCurrentRoute()?.name;
      const isInConfirmationFlow =
        isRouteInActiveConfirmationFlow(currentRouteName);

      if (wasInConfirmationFlowRef.current && !isInConfirmationFlow) {
        rejectStalePayApprovals(unapprovedPayTransactionsRef.current);
      }

      wasInConfirmationFlowRef.current = isInConfirmationFlow;
    });

    return () => {
      unsubscribe?.();
    };
  }, [navigation]);

  useEffect(() => {
    let deeplinkReceivedWhileBackgrounded = false;
    let previousAppState: AppStateStatus = AppState.currentState;

    const urlSubscription = Linking.addEventListener('url', () => {
      if (previousAppState === 'background') {
        deeplinkReceivedWhileBackgrounded = true;
      }
    });

    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        if (nextAppState === 'background') {
          deeplinkReceivedWhileBackgrounded = false;
          previousAppState = nextAppState;
          return;
        }

        const isReturningFromBackground =
          previousAppState === 'background' && nextAppState === 'active';
        previousAppState = nextAppState;

        if (!isReturningFromBackground) {
          return;
        }

        const pendingPayTransactions = unapprovedPayTransactionsRef.current;
        if (pendingPayTransactions.length === 0) {
          deeplinkReceivedWhileBackgrounded = false;
          return;
        }

        const isInConfirmationFlow = isRouteInActiveConfirmationFlow(
          NavigationService.getCurrentRoute()?.name,
        );

        if (isInConfirmationFlow && !deeplinkReceivedWhileBackgrounded) {
          deeplinkReceivedWhileBackgrounded = false;
          return;
        }

        deeplinkReceivedWhileBackgrounded = false;
        rejectStalePayApprovals(pendingPayTransactions);
      },
    );

    return () => {
      appStateSubscription.remove();
      urlSubscription.remove();
    };
  }, []);
}
