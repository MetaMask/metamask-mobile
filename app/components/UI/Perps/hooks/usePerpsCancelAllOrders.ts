import { hasUnconfirmedSubmission } from '../utils/perpsBatchFeedback';
import { useCallback, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Engine from '../../../../core/Engine';
import {
  getBatchOperationStatus,
  type Order,
  type CancelOrdersParams,
  type CancelOrdersResult,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import { useNavigateToPerpsHome } from '../utils/perpsModeSwitch';
import { useWatchOnlyGuard } from '../../../hooks/useWatchOnlyGuard';

export interface UsePerpsCancelAllOrdersOptions {
  /** Callback invoked when cancellation succeeds */
  onSuccess?: (result: CancelOrdersResult) => void;
  /** Callback invoked when cancellation fails */
  onError?: (error: Error) => void;
  /** Callback invoked when the batch was sent but not confirmed by the venue */
  onUnconfirmed?: () => void;
  /** Whether to navigate back on success (default: true) */
  navigateBackOnSuccess?: boolean;
  /**
   * Restricts cancellation to exactly the passed orders. Without it the whole
   * book is cancelled provider-side, which would over-cancel a filtered view
   * and skips the TP/SL orders that a scoped caller may have listed.
   */
  isFiltered?: boolean;
}

export interface UsePerpsCancelAllOrdersReturn {
  /** Whether cancellation is in progress */
  isCanceling: boolean;
  /** Number of orders to cancel */
  orderCount: number;
  /** Cancel all orders */
  handleCancelAll: () => Promise<void>;
  /** Keep orders and navigate back */
  handleKeepOrders: () => void;
  /** Last error that occurred */
  error: Error | null;
}

/**
 * With several venues registered the controller refuses a batch that names no
 * venue, so orders spanning venues are listed one by one with their own venue.
 * An untagged order means a single-venue provider, which routes on its own.
 *
 * @param orders - The orders the sheet lists.
 * @param isFiltered - Whether to cancel exactly the listed orders.
 * @returns The `cancelOrders` request.
 */
export const buildCancelOrdersParams = (
  orders: Order[],
  isFiltered: boolean,
): CancelOrdersParams => {
  const providerIds = orders.map((order) => order.providerId);
  if (!providerIds.every((id): id is PerpsProviderType => id !== undefined)) {
    // Scope by orderId rather than symbol: a single market can hold both a
    // long and a short order, and the side filter can select only one of them.
    return isFiltered
      ? { orderIds: orders.map((order) => order.orderId) }
      : { cancelAll: true };
  }
  const venues = new Set(providerIds);
  if (venues.size > 1) {
    return {
      orders: orders.map((order, index) => ({
        orderId: order.orderId,
        providerId: providerIds[index],
      })),
    };
  }
  const [providerId] = venues;
  return isFiltered
    ? { providerId, orderIds: orders.map((order) => order.orderId) }
    : { providerId, cancelAll: true };
};

/**
 * Hook for managing cancel all orders business logic
 *
 * Handles:
 * - Cancellation state management
 * - Controller interaction
 * - Error handling
 * - Success/partial success/failure logic
 * - Navigation
 *
 * @param orders - Array of orders to cancel
 * @param options - Configuration options
 * @returns Cancel all orders state and handlers
 */
export const usePerpsCancelAllOrders = (
  orders: Order[] | null,
  options?: UsePerpsCancelAllOrdersOptions,
): UsePerpsCancelAllOrdersReturn => {
  const navigation = useNavigation<AppNavigationProp>();
  const navigateToPerpsHome = useNavigateToPerpsHome();
  const [isCanceling, setIsCanceling] = useState(false);
  const { guard: guardWatchOnly } = useWatchOnlyGuard();
  const [error, setError] = useState<Error | null>(null);

  const {
    onSuccess,
    onError,
    onUnconfirmed,
    navigateBackOnSuccess = true,
    isFiltered = false,
  } = options || {};

  const orderCount = orders?.length || 0;

  const handleCancelAll = useCallback(async () => {
    if (guardWatchOnly()) {
      return;
    }
    if (!orders || orders.length === 0) {
      DevLogger.log('[usePerpsCancelAllOrders] No orders to cancel');
      return;
    }

    setIsCanceling(true);
    setError(null);

    DevLogger.log('[usePerpsCancelAllOrders] Starting cancel all orders', {
      orderCount: orders.length,
      isFiltered,
    });

    try {
      // A filtered view must cancel exactly what it lists.
      const result = await Engine.context.PerpsController.cancelOrders(
        buildCancelOrdersParams(orders, isFiltered),
      );
      const status = result.status ?? getBatchOperationStatus(result);

      DevLogger.log('[usePerpsCancelAllOrders] Cancel result', {
        success: result.success,
        successCount: result.successCount,
        failureCount: result.failureCount,
      });

      if (hasUnconfirmedSubmission(result)) {
        onUnconfirmed?.();
        return;
      }

      // Invoke success callback if provided
      if (onSuccess) {
        onSuccess(result);
      }

      if (navigateBackOnSuccess && status === 'all') {
        if (navigation.canGoBack()) {
          navigation.goBack();
        } else {
          navigateToPerpsHome();
        }
      }

      // Nothing cancelled reports as a failure of every order the sheet listed.
      // `failureCount` is 0 when the request matched no cancelable order at all,
      // so fall back to the listed count rather than returning quietly — a
      // silent return reads to the user as a dead button.
      if (status === 'none') {
        throw new Error(
          strings('perps.cancel_all_modal.error_message', {
            count: result.failureCount || orders.length,
          }),
        );
      }
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      setError(errorObj);

      DevLogger.log('[usePerpsCancelAllOrders] Cancel failed', {
        error: errorObj.message,
      });

      // Invoke error callback if provided
      if (onError) {
        onError(errorObj);
      }
    } finally {
      setIsCanceling(false);
    }
  }, [
    guardWatchOnly,
    orders,
    isFiltered,
    onSuccess,
    onError,
    onUnconfirmed,
    navigateBackOnSuccess,
    navigation,
    navigateToPerpsHome,
  ]);

  const handleKeepOrders = useCallback(() => {
    DevLogger.log('[usePerpsCancelAllOrders] User chose to keep orders');
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigateToPerpsHome();
    }
  }, [navigation, navigateToPerpsHome]);

  return {
    isCanceling,
    orderCount,
    handleCancelAll,
    handleKeepOrders,
    error,
  };
};
