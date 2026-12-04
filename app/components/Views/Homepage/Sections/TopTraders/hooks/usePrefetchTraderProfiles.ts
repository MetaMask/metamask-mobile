import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNetworkLatency } from '../../../../../../hooks/useNetworkLatency';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import ReactQueryService from '../../../../../../core/ReactQueryService';
import { selectIsSocialV1Enabled } from '../../../../../../selectors/featureFlagController/socialV1';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import type {
  HardwareTier,
  LatencyBucket,
  NetworkTier,
} from '../../../../../../util/deviceCapability/types';
import { prefetchPaginatedTraderPositions } from '../../../../../../util/social/traderPositionsPagination';
import { prefetchTraderProfileData } from '../../../../../../util/social/traderProfileQueries';

const PREFETCH_INTERVAL_MS = 30_000;
const VISIBILITY_DEBOUNCE_MS = 300;
/** Bounds the idle wait so optional profile prefetch still runs within 1–2s. */
const PREFETCH_IDLE_TIMEOUT_MS = 1_500;

interface IdleCallbackHost {
  requestIdleCallback?: (
    callback: () => void,
    options?: { timeout?: number },
  ) => number;
  cancelIdleCallback?: (handle: number) => void;
}

/**
 * Unknown hardware, unknown network, and unknown latency stay on the product
 * prefetch path. Known low-end hardware skips optional prefetch on Wi-Fi and
 * fast cellular. Known offline, slow-cellular, and slow latency stay off.
 */
const allowsOptionalTopTraderPrefetch = (
  hardwareTier: HardwareTier | null,
  networkTier: NetworkTier | null,
  latency: LatencyBucket,
): boolean => {
  switch (hardwareTier) {
    case null:
    case 'LOW':
    case 'MID':
    case 'HIGH':
      break;
    default: {
      const unhandledHardwareTier: never = hardwareTier;
      return unhandledHardwareTier;
    }
  }

  if (networkTier === 'NONE' || networkTier === 'SLOW_CELLULAR') {
    return false;
  }

  if (latency === 'SLOW') {
    return false;
  }

  return !(
    hardwareTier === 'LOW' &&
    (networkTier === 'WIFI' || networkTier === 'FAST_CELLULAR')
  );
};

/**
 * Defers optional profile prefetch until the JS thread is idle, with a 1–2s
 * bound. Falls back to a macrotask where requestIdleCallback is unavailable.
 * The returned cancel stops a task that has not started.
 */
const scheduleIdlePrefetch = (task: () => void): (() => void) => {
  let cancelled = false;
  const run = () => {
    if (cancelled) {
      return;
    }
    task();
  };

  const idleHost = globalThis as typeof globalThis & IdleCallbackHost;
  if (typeof idleHost.requestIdleCallback === 'function') {
    const idleCallbackId = idleHost.requestIdleCallback(run, {
      timeout: PREFETCH_IDLE_TIMEOUT_MS,
    });
    return () => {
      cancelled = true;
      idleHost.cancelIdleCallback?.(idleCallbackId);
    };
  }

  const timeoutId = setTimeout(run, 0);
  return () => {
    cancelled = true;
    clearTimeout(timeoutId);
  };
};

const prefetchTrader = (traderId: string, isSocialV1: boolean) => {
  const { queryClient } = ReactQueryService;

  if (!isSocialV1) {
    return prefetchTraderProfileData(queryClient, traderId);
  }

  return Promise.allSettled([
    prefetchTraderProfileData(queryClient, traderId, {
      includePositions: false,
    }),
    prefetchPaginatedTraderPositions(queryClient, traderId),
  ]);
};

export interface UsePrefetchTraderProfilesOptions {
  enabled: boolean;
  isSectionVisible: boolean;
}

export const usePrefetchTraderProfiles = (
  visibleTraderIds: string[],
  options: UsePrefetchTraderProfilesOptions,
) => {
  const isUnlocked = useSelector(selectIsUnlocked);
  const isSocialV1 = useSelector(selectIsSocialV1Enabled);
  const networkTier = useNetworkTier();
  const latency = useNetworkLatency();
  const hardwareTierRef = useRef<HardwareTier | null | undefined>(undefined);
  if (hardwareTierRef.current === undefined) {
    hardwareTierRef.current = getHardwareTier();
  }
  const hardwareTier: HardwareTier | null = hardwareTierRef.current ?? null;

  const isSocialV1Ref = useRef(isSocialV1);
  isSocialV1Ref.current = isSocialV1;
  const previouslyVisibleRef = useRef<string[]>([]);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelIdlePrefetchRef = useRef<(() => void) | null>(null);
  const visibleTraderIdsRef = useRef(visibleTraderIds);
  visibleTraderIdsRef.current = visibleTraderIds;

  const shouldPrefetch =
    options.enabled &&
    options.isSectionVisible &&
    isUnlocked &&
    allowsOptionalTopTraderPrefetch(hardwareTier, networkTier, latency);
  const shouldPrefetchRef = useRef(shouldPrefetch);
  shouldPrefetchRef.current = shouldPrefetch;

  const cancelPendingPrefetch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    cancelIdlePrefetchRef.current?.();
    cancelIdlePrefetchRef.current = null;
  }, []);

  const runPrefetch = useCallback((traderIds: string[]) => {
    if (traderIds.length === 0) {
      return;
    }

    cancelIdlePrefetchRef.current?.();
    cancelIdlePrefetchRef.current = scheduleIdlePrefetch(() => {
      cancelIdlePrefetchRef.current = null;

      if (!shouldPrefetchRef.current) {
        return;
      }

      Promise.allSettled(
        traderIds.map((id) => prefetchTrader(id, isSocialV1Ref.current)),
      ).catch(() => undefined);
    });
  }, []);

  const prefetchVisible = useCallback(() => {
    runPrefetch(visibleTraderIdsRef.current);
  }, [runPrefetch]);

  const prefetchNewlyVisible = useCallback(
    (ids: string[]) => {
      const previous = new Set(previouslyVisibleRef.current);
      const newlyVisible = ids.filter((id) => !previous.has(id));
      previouslyVisibleRef.current = ids;

      if (newlyVisible.length === 0) {
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(() => {
        runPrefetch(newlyVisible);
        debounceTimerRef.current = null;
      }, VISIBILITY_DEBOUNCE_MS);
    },
    [runPrefetch],
  );

  useEffect(() => {
    if (!shouldPrefetch) {
      cancelPendingPrefetch();
      previouslyVisibleRef.current = [];
      return;
    }

    prefetchNewlyVisible(visibleTraderIds);
  }, [
    visibleTraderIds,
    shouldPrefetch,
    prefetchNewlyVisible,
    cancelPendingPrefetch,
  ]);

  useFocusEffect(
    useCallback(() => {
      if (!shouldPrefetch) {
        return undefined;
      }

      prefetchVisible();

      const intervalId = setInterval(() => {
        prefetchVisible();
      }, PREFETCH_INTERVAL_MS);

      return () => {
        clearInterval(intervalId);
        cancelPendingPrefetch();
        previouslyVisibleRef.current = [];
      };
    }, [shouldPrefetch, prefetchVisible, cancelPendingPrefetch]),
  );
};

export default usePrefetchTraderProfiles;
