import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
  useNavigation,
  useRoute,
  RouteProp,
  StackActions,
} from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import Routes from '../../../../constants/navigation/Routes';
import { usePerpsConnection } from '../hooks/usePerpsConnection';
import { usePerpsTrading } from '../hooks/usePerpsTrading';
import { selectPerpsOrderProvider } from '../selectors/perpsController';
import usePerpsToasts from '../hooks/usePerpsToasts';
import PerpsLoader from '../components/PerpsLoader';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import { PERPS_CONSTANTS, PERPS_EVENT_VALUE } from '@metamask/perps-controller';
import { providerErrors } from '@metamask/rpc-errors';
import Engine from '../../../../core/Engine';
import { isVenueBalanceFunded } from '../utils/venueFunding';
import type { PerpsNavigationParamList } from '../types/navigation';
import { withPendingTransactionActiveAbTests } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import {
  failPerpsTradeSheetInteractiveTrace,
  startPerpsTradeSheetInteractiveTrace,
} from '../utils/perpsTradeSheetInteractiveTrace';

type RouteParams = RouteProp<PerpsNavigationParamList, 'PerpsOrderRedirect'>;

/** How long a sheet entry waits for its approval before giving up. */
const SHEET_ENTRY_TIMEOUT_MS = 15_000;

/**
 * PerpsOrderRedirect
 *
 * A redirect screen that handles navigation from Token Details to the Perps order confirmation.
 * This screen:
 * 1. Waits for the WebSocket connection to be established (via PerpsConnectionProvider)
 * 2. Calls depositWithOrder() to create the pending transaction (Arbitrum network check is handled internally by the hook)
 * 3. Navigates to the confirmation screen with the transaction ready
 *
 * This is necessary because Token Details is outside the Perps stack, so the WebSocket
 * is not initialized there. By navigating to this screen first, we ensure the WebSocket
 * is ready before calling depositWithOrder().
 */
const PerpsOrderRedirect: React.FC = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const route = useRoute<RouteParams>();
  const {
    direction,
    asset,
    leverage,
    transactionActiveAbTests,
    stayOnCurrentScreen,
    source,
    copyTradeOrigin,
    isCopyTrade,
  } = route.params;
  const orderSource = source ?? PERPS_EVENT_VALUE.SOURCE.ASSET_DETAIL_SCREEN;

  const { isConnected, isInitialized } = usePerpsConnection();
  const { depositWithOrder } = usePerpsTrading();
  const orderProvider = useSelector(selectPerpsOrderProvider);
  const { showToast, PerpsToastOptions } = usePerpsToasts();

  const hasStartedRef = useRef(false);
  const hasBlurredRef = useRef(false);
  const hasOpenedSheetRef = useRef(false);
  const hasSheetEntrySettledRef = useRef(false);
  // A sheet entry opens the confirmation sheet right away, with its own
  // loader, instead of waiting for the connection and the deposit transaction.
  // Lighter has no deposit transaction and keeps its balance order route.
  const opensSheetFirst =
    Boolean(stayOnCurrentScreen) && !isVenueBalanceFunded(orderProvider);

  const confirmationParams = useMemo(
    () => ({
      direction,
      asset,
      leverage,
      source: orderSource,
      useBottomSheet: true,
      forceBottomSheet: true,
      ...(opensSheetFirst ? { dismissibleLoader: true } : {}),
      ...(stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
      ...(copyTradeOrigin ? { copyTradeOrigin } : {}),
      ...(isCopyTrade ? { isCopyTrade: true } : {}),
    }),
    [
      direction,
      asset,
      leverage,
      orderSource,
      opensSheetFirst,
      stayOnCurrentScreen,
      copyTradeOrigin,
      isCopyTrade,
    ],
  );

  // Pushed rather than replacing this screen, so the deposit below keeps
  // running here while the sheet shows its loader.
  useEffect(() => {
    if (!opensSheetFirst || hasOpenedSheetRef.current) {
      return;
    }
    hasOpenedSheetRef.current = true;
    startPerpsTradeSheetInteractiveTrace(orderSource);
    navigation.dispatch(
      StackActions.push(
        Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
        confirmationParams,
      ),
    );
  }, [opensSheetFirst, orderSource, navigation, confirmationParams]);

  // This screen is only a host: once the sheet above it closes, leave too.
  useEffect(() => {
    if (!opensSheetFirst) {
      return;
    }
    const unsubscribeBlur = navigation.addListener('blur', () => {
      hasBlurredRef.current = true;
    });
    const unsubscribeFocus = navigation.addListener('focus', () => {
      if (hasBlurredRef.current) {
        hasBlurredRef.current = false;
        if (!hasSheetEntrySettledRef.current) {
          hasSheetEntrySettledRef.current = true;
          failPerpsTradeSheetInteractiveTrace('dismissed_before_interactive');
        }
        navigation.goBack();
      }
    });
    return () => {
      unsubscribeBlur();
      unsubscribeFocus();
    };
  }, [opensSheetFirst, navigation]);

  // Leaves a failed entry: the sheet above this screen first, when it is open.
  const dismissAfterFailure = useCallback(() => {
    if (hasOpenedSheetRef.current) {
      navigation.dispatch(StackActions.popToTop());
      return;
    }
    navigation.goBack();
  }, [navigation]);

  // Derived so the sheet-first path keeps one timer: `isConnected` flipping
  // must not clear and restart the 15s deadline.
  const needsEntryTimeout =
    Boolean(stayOnCurrentScreen) && (opensSheetFirst || !isConnected);

  useEffect(() => {
    // Venue-balance entries keep their original connection-only timeout. The
    // sheet-first entry instead gets one deadline for its entire preparation.
    if (!needsEntryTimeout) {
      return;
    }
    const timeoutId = setTimeout(() => {
      if (opensSheetFirst) {
        if (hasSheetEntrySettledRef.current) {
          return;
        }
        hasSheetEntrySettledRef.current = true;
        failPerpsTradeSheetInteractiveTrace('transaction_creation_timeout');
      } else if (hasStartedRef.current) {
        return;
      }
      showToast(
        PerpsToastOptions.accountManagement.oneClickTrade.txCreationFailed,
      );
      dismissAfterFailure();
    }, SHEET_ENTRY_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [
    needsEntryTimeout,
    opensSheetFirst,
    dismissAfterFailure,
    showToast,
    PerpsToastOptions,
  ]);

  useEffect(() => {
    // Wait for WebSocket to be ready
    if (!isConnected || !isInitialized) return;
    // A dismissed or timed-out sheet must not start new transaction work.
    if (hasSheetEntrySettledRef.current) return;
    // Prevent double execution
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;

    if (!opensSheetFirst) {
      startPerpsTradeSheetInteractiveTrace(orderSource);
    }

    // Venue-balance orders (Lighter) have no deposit transaction; they open the
    // same sheet, funded from the venue.
    if (isVenueBalanceFunded(orderProvider)) {
      navigation.dispatch(
        StackActions.replace(Routes.PERPS.BALANCE_ORDER, {
          direction,
          asset,
          leverage,
          providerId: orderProvider,
          source: orderSource,
          transactionActiveAbTests,
          ...(stayOnCurrentScreen ? { stayOnCurrentScreen: true } : {}),
          ...(copyTradeOrigin ? { copyTradeOrigin } : {}),
          ...(isCopyTrade ? { isCopyTrade: true } : {}),
        }),
      );
      return;
    }

    Logger.log('[PerpsOrderRedirect] Starting depositWithOrder', {
      direction,
      asset,
    });

    const runDepositFlow = async (): Promise<void> => {
      try {
        const deposit = await withPendingTransactionActiveAbTests(
          transactionActiveAbTests,
          async () => depositWithOrder(),
        );
        if (hasSheetEntrySettledRef.current) {
          // This call site never passes providerId, so depositWithOrder's
          // `result` is already the transaction id (not a user-action promise
          // from depositWithConfirmation). Reject without awaiting so a
          // hanging confirmation result cannot stall cleanup.
          void deposit.result
            .then((transactionId) => {
              Engine.rejectPendingApproval(
                transactionId,
                providerErrors.userRejectedRequest(),
                { ignoreMissing: true, logErrors: false },
              );
            })
            .catch(() => undefined);
          return;
        }
        hasSheetEntrySettledRef.current = true;
        Logger.log(
          '[PerpsOrderRedirect] depositWithOrder resolved, navigating to confirmation',
        );
        // The open sheet picks the new approval up on its own.
        if (hasOpenedSheetRef.current) {
          return;
        }
        // Replace current screen with confirmation (no back to loader)
        navigation.dispatch(
          StackActions.replace(
            Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
            confirmationParams,
          ),
        );
      } catch (error: unknown) {
        if (hasSheetEntrySettledRef.current) {
          return;
        }
        hasSheetEntrySettledRef.current = true;
        failPerpsTradeSheetInteractiveTrace('transaction_creation_failed');
        const err = ensureError(error, 'PerpsOrderRedirect.depositWithOrder');
        Logger.error(err, {
          tags: {
            feature: PERPS_CONSTANTS.FeatureName,
            component: 'PerpsOrderRedirect',
            action: 'financial_deposit',
            operation: 'financial_operations',
          },
          context: { name: 'PerpsOrderRedirect.depositWithOrder', data: {} },
        });
        showToast(
          PerpsToastOptions.accountManagement.oneClickTrade.txCreationFailed,
        );
        // Go back to token details on failure
        dismissAfterFailure();
      }
    };

    runDepositFlow().catch((error: unknown) => {
      Logger.error(ensureError(error, 'PerpsOrderRedirect.runDepositFlow'), {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
          component: 'PerpsOrderRedirect',
          action: 'financial_deposit',
          operation: 'financial_operations',
        },
        context: { name: 'PerpsOrderRedirect.runDepositFlow', data: {} },
      });
    });
  }, [
    isConnected,
    isInitialized,
    direction,
    asset,
    leverage,
    stayOnCurrentScreen,
    copyTradeOrigin,
    isCopyTrade,
    orderSource,
    opensSheetFirst,
    confirmationParams,
    dismissAfterFailure,
    transactionActiveAbTests,
    depositWithOrder,
    orderProvider,
    navigation,
    showToast,
    PerpsToastOptions,
  ]);

  // The sheet above carries the loader.
  if (opensSheetFirst) {
    return null;
  }

  // Lighter keeps the balance order route. The redirect arrives through the
  // transparent Perps modal stack, and its pending indicator does not fill the
  // page or take touches, so the feed stays usable until the sheet replaces
  // this screen.
  if (stayOnCurrentScreen) {
    return (
      <Box className="flex-1 items-center pt-20" pointerEvents="box-none">
        <Box pointerEvents="none">
          <PerpsLoader message="Preparing order..." fullScreen={false} />
        </Box>
      </Box>
    );
  }

  // Match PerpsLoader connecting layout so both loaders look the same: top-aligned, centered, pt-20
  return (
    <Box
      className="flex-1 bg-default pt-20"
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Start}
    >
      <PerpsLoader message="Preparing order..." fullScreen={false} />
    </Box>
  );
};

export default PerpsOrderRedirect;
