import { useCallback, useState } from 'react';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import { usePerpsTrading } from './usePerpsTrading';
import {
  PERPS_CONSTANTS,
  type Position,
  type TPSLTrackingData,
} from '@metamask/perps-controller';
import usePerpsToasts from './usePerpsToasts';
import { useWatchOnlyGuard } from '../../../hooks/useWatchOnlyGuard';
import {
  isNoPositionFoundError,
  translatePerpsError,
} from '../utils/translatePerpsError';
import { PerpsCacheInvalidator } from '../services/PerpsCacheInvalidator';
import { usePerpsStream } from '../providers/PerpsStreamManager';
import { TraceName } from '../../../../util/trace';
import {
  startPerpsCufTrace,
  endPerpsCufTrace,
  endPerpsCufRequestAfter,
  watchPerpsCufTpSlChanged,
  acceptPerpsCufRequest,
} from '../utils/perpsCufTrace';
import {
  PERPS_CUF_TAG,
  PERPS_CUF_END_REASON,
  PERPS_CUF_STREAM_TIMEOUT_MS,
} from '../constants/perpsCufTags';

const positionsWithTPSLUpdateInFlight = new Set<string>();

const getTPSLUpdateKey = (position: Position): string =>
  `${position.providerId ?? ''}:${position.symbol}`;

interface UseTPSLUpdateOptions {
  onSuccess?: () => void;
  onError?: (error: string) => void;
}

/**
 * Hook for handling TP/SL updates with consistent toast notifications
 * @param options Optional callbacks for success and error cases
 * @returns handleUpdateTPSL function and loading state
 */
export function usePerpsTPSLUpdate(options?: UseTPSLUpdateOptions) {
  const { updatePositionTPSL } = usePerpsTrading();
  const [isUpdating, setIsUpdating] = useState(false);
  const stream = usePerpsStream();

  const { showToast, PerpsToastOptions } = usePerpsToasts();
  const { guard: guardWatchOnly } = useWatchOnlyGuard();

  const handleUpdateTPSL = useCallback(
    async (
      position: Position,
      takeProfitPrice: string | undefined,
      stopLossPrice: string | undefined,
      trackingData?: TPSLTrackingData,
    ): Promise<{ success: boolean }> => {
      if (guardWatchOnly()) {
        return { success: false };
      }
      const updateKey = getTPSLUpdateKey(position);
      if (positionsWithTPSLUpdateInFlight.has(updateKey)) {
        showToast(
          PerpsToastOptions.positionManagement.tpsl.updateTPSLInProgress,
        );
        return { success: false };
      }
      setIsUpdating(true);
      DevLogger.log('usePerpsTPSLUpdate: Setting isUpdating to true');

      // The TP/SL screen dismisses on tap, so the pending toast is the only
      // feedback until the venue confirms. Every path below replaces it.
      showToast(PerpsToastOptions.positionManagement.tpsl.updateTPSLInProgress);

      // Confirmation CUF: ends when the live positions stream delivers the
      // backend-confirmed TP/SL change (that delivery runs the CUF dispatcher).
      // The optimistic cache patch renders sooner but does not end the span, so
      // this measures gesture -> confirmed live data, not the optimistic guess.
      const tpslCufOpId = startPerpsCufTrace({
        name: TraceName.PerpsUpdateTPSLToConfirmation,
      });
      watchPerpsCufTpSlChanged(tpslCufOpId, position);
      let controllerSettled = false;
      endPerpsCufRequestAfter(
        tpslCufOpId,
        () => controllerSettled,
        PERPS_CUF_STREAM_TIMEOUT_MS,
      );

      // The venue filled, closed or liquidated the position before this
      // request landed, so there is nothing left to attach TP/SL to. Reconcile
      // the stale local state and say so instead of raising a generic error.
      const reconcileAlreadyClosed = () => {
        endPerpsCufTrace({
          id: tpslCufOpId,
          data: {
            [PERPS_CUF_TAG.SUCCESS]: false,
            [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.ALREADY_CLOSED,
          },
        });
        showToast(
          PerpsToastOptions.positionManagement.closePosition
            .positionAlreadyClosed,
        );
        // The position is gone, so its margin and balance moved with it — the
        // controller pairs these two everywhere it closes.
        PerpsCacheInvalidator.invalidate('positions');
        PerpsCacheInvalidator.invalidate('accountState');
      };

      try {
        positionsWithTPSLUpdateInFlight.add(updateKey);
        const result = await updatePositionTPSL({
          symbol: position.symbol,
          takeProfitPrice,
          stopLossPrice,
          trackingData,
          position,
          ...(position.providerId ? { providerId: position.providerId } : {}),
          // Bind the mutation to the position the user edited. The provider
          // rechecks it against authoritative data before protection writes.
          expectedPosition: {
            size: position.size,
            entryPrice: position.entryPrice,
          },
        });
        controllerSettled = true;

        if (result.success) {
          // Controller accepted the update: open the gate before the optimistic
          // render so a TP/SL change can complete the CUF as a success. A failed
          // request never reaches here, so it can't be recorded as a success.
          acceptPerpsCufRequest(tpslCufOpId);

          DevLogger.log('Position TP/SL updated successfully:', result);

          // Apply optimistic update immediately for better UX
          // This updates the UI before the WebSocket confirms the change
          stream.positions.updatePositionTPSLOptimistic(
            position.symbol,
            takeProfitPrice,
            stopLossPrice,
            // Scope the optimistic paint to the venue the user edited
            // (TAT-4407): a same-symbol position on the other venue keeps its
            // own TP/SL until its venue confirms.
            position.providerId,
          );

          showToast(
            PerpsToastOptions.positionManagement.tpsl.updateTPSLSuccess,
          );

          // Call success callback if provided
          options?.onSuccess?.();

          return { success: true };
        }
        DevLogger.log('Failed to update position TP/SL:', result.error);

        if (isNoPositionFoundError(result)) {
          reconcileAlreadyClosed();
          return { success: false };
        }

        endPerpsCufTrace({
          id: tpslCufOpId,
          data: {
            [PERPS_CUF_TAG.SUCCESS]: false,
            [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.REQUEST_FAILED,
          },
        });

        const errorMessage = translatePerpsError(result);

        showToast(
          PerpsToastOptions.positionManagement.tpsl.updateTPSLError(
            errorMessage,
          ),
        );

        // Call error callback if provided
        options?.onError?.(errorMessage);

        return { success: false };
      } catch (error) {
        if (isNoPositionFoundError(error)) {
          reconcileAlreadyClosed();
          return { success: false };
        }

        endPerpsCufTrace({
          id: tpslCufOpId,
          data: {
            [PERPS_CUF_TAG.SUCCESS]: false,
            [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.EXCEPTION,
          },
        });
        DevLogger.log('Error updating position TP/SL:', error);

        Logger.error(ensureError(error, 'usePerpsTPSLUpdate.handle'), {
          tags: {
            feature: PERPS_CONSTANTS.FeatureName,
            component: 'usePerpsTPSLUpdate',
            action: 'position_tpsl_update',
            operation: 'position_management',
          },
          context: {
            name: 'usePerpsTPSLUpdate',
            data: {
              symbol: position.symbol,
              size: position.size,
              entryPrice: position.entryPrice,
              unrealizedPnl: position.unrealizedPnl,
              leverage: position.leverage,
              takeProfitPrice,
              stopLossPrice,
              rawError:
                error instanceof Error
                  ? undefined
                  : error === undefined
                    ? 'undefined'
                    : String(error),
            },
          },
        });

        const errorMessage = translatePerpsError(error);

        showToast(
          PerpsToastOptions.positionManagement.tpsl.updateTPSLError(
            errorMessage,
          ),
        );

        // Call error callback if provided
        options?.onError?.(errorMessage);

        return { success: false };
      } finally {
        positionsWithTPSLUpdateInFlight.delete(updateKey);
        DevLogger.log('usePerpsTPSLUpdate: Setting isUpdating to false');
        setIsUpdating(false);
      }
    },
    [
      updatePositionTPSL,
      guardWatchOnly,
      showToast,
      PerpsToastOptions.positionManagement.tpsl,
      PerpsToastOptions.positionManagement.closePosition,
      options,
      stream,
    ],
  );

  return { handleUpdateTPSL, isUpdating };
}
