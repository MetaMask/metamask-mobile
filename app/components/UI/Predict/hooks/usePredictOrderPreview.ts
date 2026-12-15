import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { OrderPreview, PreviewOrderParams } from '../types';
import { predictQueries } from '../queries';
import {
  parseErrorMessage,
  isPredictNoMatchError,
  reportPredictError,
} from '../utils/predictErrorHandler';
import { PREDICT_ERROR_CODES, PREDICT_CONSTANTS } from '../constants/errors';
import {
  POLYMARKET_EDGE_BLOCK_STATUS,
  PolymarketEdgeBlockedError,
} from '../providers/polymarket/edgeBlock';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';

/**
 * Outcome of an explicit re-fetch for the retry flow. 'no_match' means the
 * book cannot match the order at all (empty book / insufficient depth);
 * 'unavailable' covers transient failures where trying again may succeed.
 */
export type RefetchPreviewResult =
  | { status: 'ok'; preview: OrderPreview }
  | { status: 'no_match' }
  | { status: 'unavailable' };

interface OrderPreviewResult {
  preview?: OrderPreview | null;
  isCalculating: boolean;
  isLoading: boolean;
  error: string | null;
  /** Re-fetches the live book and classifies the outcome for the retry flow. */
  refetchPreview: () => Promise<RefetchPreviewResult>;
}

/**
 * Wraps useQuery with debounced params and custom loading semantics.
 * Debouncing prevents excessive API calls during rapid input; custom
 * isLoading/isCalculating flags are used by all 3 consumers for skeleton/inline states.
 */
export function usePredictOrderPreview(
  params: PreviewOrderParams & {
    autoRefreshTimeout?: number;
  },
): OrderPreviewResult {
  // Destructure params for stable dependencies
  const {
    marketId,
    outcomeId,
    outcomeTokenId,
    side,
    size,
    autoRefreshTimeout,
    positionId,
  } = params;

  // Debounce param changes by 100ms to avoid rapid recalculations
  const [debouncedParams, setDebouncedParams] = useState({
    marketId,
    outcomeId,
    outcomeTokenId,
    side,
    size,
    positionId,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedParams({
        marketId,
        outcomeId,
        outcomeTokenId,
        side,
        size,
        positionId,
      });
    }, 100);
    return () => clearTimeout(timer);
  }, [marketId, outcomeId, outcomeTokenId, side, size, positionId]);

  const isEdgeBlocked = usePredictEdgeBlocked();
  const hasValidSize = !!debouncedParams.size && debouncedParams.size > 0;
  const queryEnabled = hasValidSize && !isEdgeBlocked;

  const query = useQuery({
    ...predictQueries.orderPreview.options(debouncedParams),
    enabled: queryEnabled,
    refetchInterval:
      queryEnabled && autoRefreshTimeout ? autoRefreshTimeout : false,
  });

  const [stickyError, setStickyError] = useState<string | null>(null);

  // Surface a preview error when the query is paused by an active edge block
  // so an already-open order sheet does not sit in its loading state until
  // the latch lapses.
  const edgeBlockedError = useMemo(
    () =>
      hasValidSize && isEdgeBlocked
        ? parseErrorMessage({
            error: new PolymarketEdgeBlockedError(POLYMARKET_EDGE_BLOCK_STATUS),
            defaultCode: PREDICT_ERROR_CODES.PREVIEW_FAILED,
          })
        : null,
    [hasValidSize, isEdgeBlocked],
  );

  const preview = hasValidSize ? (query.data ?? null) : null;
  const parsedError = query.error
    ? parseErrorMessage({
        error: query.error,
        defaultCode: PREDICT_ERROR_CODES.PREVIEW_FAILED,
      })
    : null;
  const error = edgeBlockedError ?? stickyError;
  const isLoading = preview === null && !parsedError && !error;
  const isCalculating = query.isFetching;

  useEffect(() => {
    if (parsedError) {
      setStickyError(parsedError);
    } else if (query.isSuccess) {
      setStickyError(null);
    }
  }, [parsedError, query.isSuccess]);

  useEffect(() => {
    setStickyError(null);
  }, [debouncedParams.size]);

  useEffect(() => {
    if (!query.error) return;

    reportPredictError(query.error, {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        component: 'usePredictOrderPreview',
      },
      context: {
        name: 'usePredictOrderPreview',
        data: {
          method: 'previewOrder',
          action: 'order_preview',
          operation: 'order_management',
          side: debouncedParams.side,
          marketId: debouncedParams.marketId,
          outcomeId: debouncedParams.outcomeId,
        },
      },
    });
  }, [
    query.error,
    debouncedParams.side,
    debouncedParams.marketId,
    debouncedParams.outcomeId,
  ]);

  const { refetch } = query;

  /**
   * Explicitly re-fetches the live book and classifies the outcome for the
   * retry flow. Used to confirm a fresh quote before re-submitting an order.
   * A failed fetch keeps the previous data on the query result, which must
   * never be mistaken for a fresh quote — failures resolve to a non-ok
   * status instead.
   */
  const refetchPreview =
    useCallback(async (): Promise<RefetchPreviewResult> => {
      const result = await refetch();
      if (result.isError) {
        return isPredictNoMatchError(result.error)
          ? { status: 'no_match' }
          : { status: 'unavailable' };
      }
      if (!result.data) {
        return { status: 'unavailable' };
      }
      return { status: 'ok', preview: result.data };
    }, [refetch]);

  return {
    preview,
    isLoading,
    isCalculating,
    error,
    refetchPreview,
  };
}
