import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import {
  arePolymarketRequestsPaused,
  isPolymarketPauseError,
} from '../providers/polymarket/edgeBlock';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { PREDICT_CONSTANTS } from '../constants/errors';
import { ensureError } from '../utils/predictErrorHandler';
import { PriceQuery, GetPriceResponse, Side } from '../types';

export interface UsePredictPricesOptions {
  queries: PriceQuery[];
  enabled?: boolean;
  /**
   * optional polling interval in milliseconds.
   * if provided, prices will be refetched at this interval.
   */
  pollingInterval?: number;
}

export interface UsePredictPricesResult {
  prices: GetPriceResponse;
  isFetching: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

/**
 * Hook to fetch and manage current prices for multiple tokens
 */
export const usePredictPrices = (
  options: UsePredictPricesOptions,
): UsePredictPricesResult => {
  const {
    queries = [],
    enabled: isRequested = true,
    pollingInterval,
  } = options;
  // Subscribing restarts polling automatically once a 15-minute edge block lapses.
  const isEdgeBlocked = usePredictEdgeBlocked();
  const enabled = isRequested && !isEdgeBlocked;

  const [prices, setPrices] = useState<GetPriceResponse>({
    providerId: '',
    results: [],
  });
  const [isFetching, setIsFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const pollingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const fetchGenerationRef = useRef(0);
  const isFetchInFlightRef = useRef(false);
  // Read through a ref so toggling polling (e.g. when a live socket connects)
  // does not rebuild `fetchPrices` and fire an extra request.
  const pollingIntervalRef = useRef(pollingInterval);

  useEffect(
    () => () => {
      isMountedRef.current = false;
      if (pollingTimeoutRef.current) {
        clearTimeout(pollingTimeoutRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!enabled && isMountedRef.current) {
      setPrices({ providerId: '', results: [] });
      setError(null);
      setIsFetching(false);
      if (pollingTimeoutRef.current) {
        clearTimeout(pollingTimeoutRef.current);
      }
    }
  }, [enabled]);

  // Memoize so the (potentially large) serialization only runs when the
  // queries array identity actually changes, not on every re-render driven
  // by live price ticks.
  const queriesKey = useMemo(() => JSON.stringify(queries), [queries]);

  const fetchPrices = useCallback(async () => {
    const generation = ++fetchGenerationRef.current;

    // After an edge block every further /prices request would fail the same
    // way, so polling stops until the block expires.
    if (!enabled || arePolymarketRequestsPaused()) {
      return;
    }

    if (!queries?.length) {
      if (isMountedRef.current) {
        setPrices({ providerId: '', results: [] });
        setError(null);
        setIsFetching(false);
      }
      return;
    }

    if (isMountedRef.current) {
      setIsFetching(true);
      setError(null);
    }

    isFetchInFlightRef.current = true;

    try {
      if (!Engine || !Engine.context) {
        throw new Error('Engine not initialized');
      }

      const controller = Engine.context.PredictController;
      if (!controller) {
        throw new Error('Predict controller not available');
      }

      const fetchedPrices = await controller.getPrices({
        queries,
      });

      if (isMountedRef.current && generation === fetchGenerationRef.current) {
        setPrices(fetchedPrices);
        setError(null);
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to fetch prices';

      DevLogger.log('usePredictPrices: Error fetching prices', err);

      // An edge block is the region's answer, not a bug: no Sentry error.
      const isEdgeBlockedError = isPolymarketPauseError(err);

      if (!isEdgeBlockedError) {
        Logger.error(ensureError(err), {
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            component: 'usePredictPrices',
          },
          context: {
            name: 'usePredictPrices',
            data: {
              method: 'loadPrices',
              action: 'prices_load',
              operation: 'data_fetching',
              queriesCount: queries.length,
            },
          },
        });
      }

      if (isMountedRef.current && generation === fetchGenerationRef.current) {
        setError(errorMessage);
      }
    } finally {
      const isCurrentFetch =
        isMountedRef.current && generation === fetchGenerationRef.current;

      if (isCurrentFetch) {
        isFetchInFlightRef.current = false;
        setIsFetching(false);
        const currentPollingInterval = pollingIntervalRef.current;
        if (
          currentPollingInterval &&
          enabled &&
          !arePolymarketRequestsPaused()
        ) {
          pollingTimeoutRef.current = setTimeout(() => {
            pollingTimeoutRef.current = null;
            void fetchPrices();
          }, currentPollingInterval);
        }
      }
    }
    // eslint-disable-next-line react-compiler/react-compiler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, queriesKey]);

  useEffect(() => {
    if (pollingTimeoutRef.current) {
      clearTimeout(pollingTimeoutRef.current);
      pollingTimeoutRef.current = null;
    }
    isFetchInFlightRef.current = false;
    void fetchPrices();
  }, [fetchPrices]);

  // Polling turning off only cancels the next tick. Polling turning on fetches
  // now unless a request is already in flight, whose completion schedules the
  // next tick.
  useEffect(() => {
    const previousPollingInterval = pollingIntervalRef.current;
    pollingIntervalRef.current = pollingInterval;

    if (previousPollingInterval === pollingInterval) {
      return;
    }

    if (pollingTimeoutRef.current) {
      clearTimeout(pollingTimeoutRef.current);
      pollingTimeoutRef.current = null;
    }

    if (pollingInterval && enabled && !isFetchInFlightRef.current) {
      void fetchPrices();
    }
    // Only a change of interval should run this; `fetchPrices` changing is
    // handled by the effect above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollingInterval]);

  return {
    prices,
    isFetching,
    error,
    refetch: fetchPrices,
  };
};

export { Side };
