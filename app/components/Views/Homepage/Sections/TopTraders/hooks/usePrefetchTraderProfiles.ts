import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import ReactQueryService from '../../../../../../core/ReactQueryService';
import { selectIsSocialV1Enabled } from '../../../../../../selectors/featureFlagController/socialV1';
import { selectIsUnlocked } from '../../../../../../selectors/keyringController';
import { prefetchPaginatedTraderPositions } from '../../../../../../util/social/traderPositionsPagination';
import { prefetchTraderProfileData } from '../../../../../../util/social/traderProfileQueries';

const PREFETCH_INTERVAL_MS = 30_000;
const VISIBILITY_DEBOUNCE_MS = 300;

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
  const isSocialV1Ref = useRef(isSocialV1);
  isSocialV1Ref.current = isSocialV1;
  const previouslyVisibleRef = useRef<string[]>([]);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deferredPrefetchRef = useRef<ReturnType<typeof setImmediate> | null>(
    null,
  );
  const visibleTraderIdsRef = useRef(visibleTraderIds);
  visibleTraderIdsRef.current = visibleTraderIds;

  const shouldPrefetch =
    options.enabled && options.isSectionVisible && isUnlocked;
  const shouldPrefetchRef = useRef(shouldPrefetch);
  shouldPrefetchRef.current = shouldPrefetch;

  const cancelPendingPrefetch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (deferredPrefetchRef.current !== null) {
      clearImmediate(deferredPrefetchRef.current);
      deferredPrefetchRef.current = null;
    }
  }, []);

  const runPrefetch = useCallback((traderIds: string[]) => {
    if (traderIds.length === 0) {
      return;
    }

    if (deferredPrefetchRef.current !== null) {
      clearImmediate(deferredPrefetchRef.current);
      deferredPrefetchRef.current = null;
    }
    deferredPrefetchRef.current = setImmediate(() => {
      deferredPrefetchRef.current = null;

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
