import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { usePerpsLiveFills } from './stream';
import {
  PERPS_CONSTANTS,
  type OrderFill,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { mergeOrderFills } from '../utils/transactionTransforms';
import { matchesPerpsProvider } from '../utils/marketUtils';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { ensureError } from '../../../../util/errorUtils';
import { usePerpsConnection } from './usePerpsConnection';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';

interface UsePerpsMarketFillsParams {
  /**
   * Market symbol to filter fills for (e.g., "BTC", "ETH", "HYPE")
   */
  symbol: string;
  /**
   * Venue of the market. When set, fills tagged to a different venue are
   * excluded; untagged fills are kept.
   */
  providerId?: PerpsProviderType;
  /**
   * Throttle interval for WebSocket updates in milliseconds
   * @default 0 (instant updates)
   */
  throttleMs?: number;
  /**
   * When false, skips the REST history fetch (live fills still stream).
   * @default true
   */
  enabled?: boolean;
}

type RestHistoryStatus = 'pending' | 'loading' | 'ready' | 'error';

interface UsePerpsMarketFillsReturn {
  /**
   * Array of fills for the specified market, sorted by timestamp descending
   */
  fills: OrderFill[];
  /**
   * True while waiting for initial WebSocket data
   */
  isInitialLoading: boolean;
  /** Current state of the historical REST backfill. */
  restHistoryStatus: RestHistoryStatus;
  /**
   * Refresh function to manually refetch REST data
   */
  refresh: () => Promise<void>;
  /**
   * True while refreshing REST data
   */
  isRefreshing: boolean;
}

/**
 * Hook for fetching market-specific fills with combined WebSocket + REST data
 *
 * Combines two data sources:
 * 1. WebSocket (via usePerpsLiveFills) - Real-time updates, limited to 100 fills total
 * 2. REST API (via getOrderFills) - Historical fills from last 3 months (up to 2000 fills)
 *
 * WebSocket data displays immediately for instant feedback.
 * REST data loads in background and merges silently for complete history.
 * Live fills take precedence over REST fills (fresher data).
 *
 * @param params - Configuration options including symbol filter
 * @returns Object containing fills array, loading states, and refresh function
 */
export const usePerpsMarketFills = ({
  symbol,
  providerId,
  throttleMs = 0,
  enabled = true,
}: UsePerpsMarketFillsParams): UsePerpsMarketFillsReturn => {
  // Get current selected account address for debugging context
  const selectedAddress = useSelector(selectSelectedInternalAccountByScope)(
    'eip155:1',
  )?.address;

  // Use ref to access address in callback without adding as dependency
  const addressRef = useRef(selectedAddress);
  addressRef.current = selectedAddress;

  const { isConnected, isInitialized, isConnecting } = usePerpsConnection();

  // WebSocket fills for real-time updates
  const { fills: liveFills, isInitialLoading } = usePerpsLiveFills({
    throttleMs,
  });

  // REST API fills state for complete history
  const [restFills, setRestFills] = useState<OrderFill[]>([]);
  const [restHistoryStatus, setRestHistoryStatus] =
    useState<RestHistoryStatus>('pending');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Account switches and refresh can overlap in-flight REST fetches. Track the
  // latest request so only the current one may write state — same pattern as
  // usePerpsMarketData and usePerpsMarketForAsset.
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  // Fetch historical fills via REST API (limited to last 3 months for performance)
  const fetchRestFills = useCallback(async (isRefresh = false) => {
    const requestId = ++requestIdRef.current;
    const isCurrentRequest = () =>
      requestIdRef.current === requestId && isMountedRef.current;

    const controller = Engine.context.PerpsController;
    if (!controller) {
      if (!isCurrentRequest()) {
        return;
      }
      setRestHistoryStatus('error');
      return;
    }

    if (!isRefresh) {
      if (!isCurrentRequest()) {
        return;
      }
      setRestHistoryStatus('loading');
    }

    try {
      if (!controller.getActiveProviderOrNull()) {
        if (!isCurrentRequest()) {
          return;
        }
        setRestHistoryStatus('pending');
        return;
      }

      // Use time-filtered API to limit data fetched for active traders.
      // Route through the controller so the MarketDataService request-coalesce
      // layer absorbs rapid market-switch bursts. Explicit refresh bypasses
      // the cache so pull-to-refresh hits the network.
      const startTime = Date.now() - PERPS_CONSTANTS.FillsLookbackMs;

      const fills = await controller.getOrderFills(
        {
          aggregateByTime: false,
          startTime,
        },
        { forceRefresh: isRefresh },
      );
      if (!isCurrentRequest()) {
        return;
      }
      setRestFills(fills);
      setRestHistoryStatus('ready');
    } catch (err) {
      if (!isCurrentRequest()) {
        return;
      }
      const error = ensureError(err, 'usePerpsMarketFills.fetchFills');
      setRestHistoryStatus('error');

      // Get the current account for debugging context
      const accountAddress = addressRef.current ?? 'unknown';

      // Log error to Sentry but don't fail - WebSocket fills still work
      Logger.error(error, {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
        },
        extra: {
          hook: 'usePerpsMarketFills',
          method: 'fetchRestFills',
          message: `[usePerpsMarketFills] Failed to fetch REST fills for account ${accountAddress}: ${err}`,
        },
      });
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Fetch historical fills on mount, when account changes, and when the Perps
  // connection becomes ready (background, non-blocking).
  // Clear stale fills and refetch when account changes to prevent data leakage.
  useEffect(() => {
    if (!enabled || !isConnected || !isInitialized || isConnecting) {
      // Invalidate any request from the previous connection context before
      // clearing its data.
      requestIdRef.current += 1;
      setRestFills([]);
      setRestHistoryStatus('pending');
      return;
    }

    setRestFills([]);
    void fetchRestFills();
  }, [
    fetchRestFills,
    enabled,
    selectedAddress,
    isConnected,
    isInitialized,
    isConnecting,
  ]);

  // Refresh function for manual refetch
  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      await fetchRestFills(true);
    } finally {
      setIsRefreshing(false);
    }
  }, [fetchRestFills]);

  // Merge REST + WebSocket fills with deduplication, filtered by symbol and venue
  const fills = useMemo(() => {
    const isMarketFill = (fill: OrderFill): boolean =>
      fill.symbol === symbol &&
      matchesPerpsProvider(fill.providerId, providerId);
    return mergeOrderFills(
      restFills.filter(isMarketFill),
      liveFills.filter(isMarketFill),
    );
  }, [restFills, liveFills, symbol, providerId]);

  return {
    fills,
    isInitialLoading,
    restHistoryStatus,
    refresh,
    isRefreshing,
  };
};
