import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNetworkLatency } from '../../../../../../hooks/useNetworkLatency';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import ReactQueryService from '../../../../../../core/ReactQueryService';
import { selectSocialLeaderboardEnabled } from '../../../../../../selectors/featureFlagController/socialLeaderboard';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import type { HardwareTier } from '../../../../../../util/deviceCapability/types';
import { prefetchPaginatedTraderPositions } from '../../../../../../util/social/traderPositionsPagination';
import { prefetchTraderProfileData } from '../../../../../../util/social/traderProfileQueries';

const PREFETCH_INTERVAL_MS = 30_000;
const VISIBILITY_DEBOUNCE_MS = 300;
const SLOW_CELLULAR_PROFILE_LIMIT = 1;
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
  const isSocialV1 = useSelector(selectSocialLeaderboardEnabled);
  const networkTier = useNetworkTier();
  const latency = useNetworkLatency();
  const hardwareTierRef = useRef<HardwareTier | null | undefined>(undefined);
  if (hardwareTierRef.current === undefined) {
    hardwareTierRef.current = getHardwareTier();
  }
  const hardwareTier: HardwareTier | null = hardwareTierRef.current ?? null;
  const isSlowCellular = networkTier === 'SLOW_CELLULAR';
  const skipInitialPrefetch =
    hardwareTier === 'LOW' &&
    (networkTier === 'WIFI' || networkTier === 'FAST_CELLULAR');

  const isSocialV1Ref = useRef(isSocialV1);
  isSocialV1Ref.current = isSocialV1;
  const previouslyVisibleRef = useRef<string[] | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelIdlePrefetchRef = useRef<(() => void) | null>(null);
  const visibleTraderIdsRef = useRef(visibleTraderIds);
  visibleTraderIdsRef.current = visibleTraderIds;
  const hasFocusedRef = useRef(false);

  const shouldPrefetch =
    options.enabled &&
    options.isSectionVisible &&
    isUnlocked &&
    networkTier !== 'NONE' &&
    latency !== 'SLOW' &&
    (!isSlowCellular || hardwareTier === 'MID');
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

  const runPrefetch = useCallback(
    (traderIds: string[]) => {
      if (traderIds.length === 0) {
        return;
      }

      cancelIdlePrefetchRef.current?.();
      cancelIdlePrefetchRef.current = scheduleIdlePrefetch(() => {
        cancelIdlePrefetchRef.current = null;

        if (!shouldPrefetchRef.current) {
          return;
        }

        const ids = isSlowCellular
          ? traderIds.slice(0, SLOW_CELLULAR_PROFILE_LIMIT)
          : traderIds;
        Promise.allSettled(
          ids.map((id) => prefetchTrader(id, isSocialV1Ref.current)),
        ).catch(() => undefined);
      });
    },
    [isSlowCellular],
  );

  const prefetchVisible = useCallback(() => {
    runPrefetch(visibleTraderIdsRef.current);
  }, [runPrefetch]);

  const prefetchNewlyVisible = useCallback(
    (ids: string[]) => {
      const lastVisibleIds = previouslyVisibleRef.current;
      // The first visible IDs establish a baseline for low-end devices.
      if (skipInitialPrefetch && lastVisibleIds === null) {
        if (ids.length > 0) {
          previouslyVisibleRef.current = ids;
        }
        return;
      }

      const previous = new Set(lastVisibleIds);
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
    [runPrefetch, skipInitialPrefetch],
  );

  useEffect(() => {
    if (!shouldPrefetch) {
      cancelPendingPrefetch();
      previouslyVisibleRef.current = null;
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

      const isRefocus = hasFocusedRef.current;
      hasFocusedRef.current = true;

      // Blur clears the visibility baseline. The visibility effect does not
      // run again on refocus, so this focus pass schedules the next preview.
      if (isSlowCellular || (skipInitialPrefetch && isRefocus)) {
        if (skipInitialPrefetch && previouslyVisibleRef.current === null) {
          previouslyVisibleRef.current = [];
        }
        prefetchNewlyVisible(visibleTraderIdsRef.current);
      } else if (!skipInitialPrefetch) {
        prefetchVisible();
      }

      const intervalId = setInterval(() => {
        prefetchVisible();
      }, PREFETCH_INTERVAL_MS);

      return () => {
        clearInterval(intervalId);
        cancelPendingPrefetch();
        previouslyVisibleRef.current = null;
      };
    }, [
      shouldPrefetch,
      skipInitialPrefetch,
      isSlowCellular,
      prefetchVisible,
      prefetchNewlyVisible,
      cancelPendingPrefetch,
    ]),
  );
};

export default usePrefetchTraderProfiles;
