import { hasUnconfirmedSubmission } from '../utils/perpsBatchFeedback';
import { useCallback, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';

import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Engine from '../../../../core/Engine';
import { recordPerpsAction } from '../utils/perpsActivityStorage';
import {
  getBatchOperationStatus,
  type Position,
  type ClosePositionsParams,
  type ClosePositionsResult,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import { useNavigateToPerpsHome } from '../utils/perpsModeSwitch';
import { useWatchOnlyGuard } from '../../../hooks/useWatchOnlyGuard';

export interface UsePerpsCloseAllPositionsOptions {
  /** Callback invoked when closing succeeds */
  onSuccess?: (result: ClosePositionsResult) => void;
  /** Callback invoked when closing fails */
  onError?: (error: Error) => void;
  /** Callback invoked when the batch was sent but not confirmed by the venue */
  onUnconfirmed?: () => void;
  /** Whether to navigate back on success (default: true) */
  navigateBackOnSuccess?: boolean;
  /** Additional metadata for logging */
  calculations?: {
    totalMargin?: string;
    totalPnl?: string;
    totalFees?: string;
    receiveAmount?: string;
  };
}

export interface UsePerpsCloseAllPositionsReturn {
  /** Whether closing is in progress */
  isClosing: boolean;
  /** Number of positions to close */
  positionCount: number;
  /** Close all positions */
  handleCloseAll: () => Promise<void>;
  /** Keep positions and navigate back */
  handleKeepPositions: () => void;
  /** Last error that occurred */
  error: Error | null;
}

/**
 * With several venues registered the controller refuses a batch that names no
 * venue, so positions spanning venues are listed one by one with their own
 * venue. An untagged position means a single-venue provider, which routes on
 * its own.
 *
 * @param positions - The positions the sheet lists.
 * @returns The `closePositions` request.
 */
export const buildClosePositionsParams = (
  positions: Position[],
): ClosePositionsParams => {
  const symbols = positions.map((position) => position.symbol);
  const providerIds = positions.map((position) => position.providerId);
  if (!providerIds.every((id): id is PerpsProviderType => id !== undefined)) {
    return { symbols };
  }
  const venues = new Set(providerIds);
  if (venues.size > 1) {
    return {
      targets: positions.map((position, index) => ({
        symbol: position.symbol,
        providerId: providerIds[index],
      })),
    };
  }
  const [providerId] = venues;
  return { providerId, symbols };
};

/**
 * Hook for managing close all positions business logic
 *
 * Handles:
 * - Closing state management
 * - Controller interaction
 * - Error handling
 * - Success/partial success/failure logic
 * - Navigation
 * - Performance logging
 *
 * @param positions - Array of positions to close
 * @param options - Configuration options
 * @returns Close all positions state and handlers
 */
export const usePerpsCloseAllPositions = (
  positions: Position[] | null,
  options?: UsePerpsCloseAllPositionsOptions,
): UsePerpsCloseAllPositionsReturn => {
  const navigation = useNavigation<AppNavigationProp>();
  const navigateToPerpsHome = useNavigateToPerpsHome();
  const [isClosing, setIsClosing] = useState(false);
  const { guard: guardWatchOnly } = useWatchOnlyGuard();
  const [error, setError] = useState<Error | null>(null);

  const {
    onSuccess,
    onError,
    onUnconfirmed,
    navigateBackOnSuccess = true,
    calculations,
  } = options || {};

  const positionCount = positions?.length || 0;

  const handleCloseAll = useCallback(async () => {
    if (guardWatchOnly()) {
      return;
    }
    if (!positions || positions.length === 0) {
      DevLogger.log('[usePerpsCloseAllPositions] No positions to close');
      return;
    }

    const startTime = Date.now();
    setIsClosing(true);
    setError(null);

    DevLogger.log('[usePerpsCloseAllPositions] Starting close all positions', {
      positionCount: positions.length,
      totalMargin: calculations?.totalMargin,
      totalPnl: calculations?.totalPnl,
      estimatedTotalFees: calculations?.totalFees,
      estimatedReceiveAmount: calculations?.receiveAmount,
    });

    try {
      const result = await Engine.context.PerpsController.closePositions(
        buildClosePositionsParams(positions),
      );
      const status = result.status ?? getBatchOperationStatus(result);

      const executionTime = Date.now() - startTime;

      DevLogger.log('[usePerpsCloseAllPositions] Close result', {
        success: result.success,
        successCount: result.successCount,
        failureCount: result.failureCount,
        executionTimeMs: executionTime,
      });

      // A partial close still counts as an executed action.
      if (result.successCount > 0) {
        recordPerpsAction();
      }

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

      // If complete failure, throw error to trigger catch block
      if (status === 'none' && result.failureCount === 0 && !result.error) {
        throw new Error(strings('perps.position.no_positions'));
      }
      if (status === 'none') {
        throw new Error(
          strings('perps.close_all_modal.error_message', {
            count: result.failureCount || positionCount,
          }),
        );
      }
    } catch (err) {
      const executionTime = Date.now() - startTime;
      const errorObj = err instanceof Error ? err : new Error(String(err));
      setError(errorObj);

      DevLogger.log('[usePerpsCloseAllPositions] Close failed', {
        error: errorObj.message,
        errorStack: errorObj.stack,
        executionTimeMs: executionTime,
      });

      // Invoke error callback if provided
      if (onError) {
        onError(errorObj);
      }
    } finally {
      setIsClosing(false);
    }
  }, [
    guardWatchOnly,
    positionCount,
    positions,
    calculations,
    onSuccess,
    onError,
    onUnconfirmed,
    navigateBackOnSuccess,
    navigation,
    navigateToPerpsHome,
  ]);

  const handleKeepPositions = useCallback(() => {
    DevLogger.log('[usePerpsCloseAllPositions] User chose to keep positions');
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigateToPerpsHome();
    }
  }, [navigation, navigateToPerpsHome]);

  return {
    isClosing,
    positionCount,
    handleCloseAll,
    handleKeepPositions,
    error,
  };
};
