import { useEffect, useMemo, useRef } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { v4 as uuidv4 } from 'uuid';

import Logger from '../../../../../util/Logger';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../../util/trace';

export type WatchlistTimeToContentSource = 'cache' | 'network';

interface UseWatchlistTimeToContentOptions {
  queryKey: QueryKey;
  query: 'watchlist' | 'suggested';
  isReady: boolean;
  isError: boolean;
  enabled: boolean;
}

/**
 * Measures Watchlist time to content and tags the trace with whether the
 * first render was answered by the persisted cache or by the network.
 */
export const useWatchlistTimeToContent = ({
  queryKey,
  query,
  isReady,
  isError,
  enabled,
}: UseWatchlistTimeToContentOptions): void => {
  const queryClient = useQueryClient();
  const traceId = useRef(uuidv4());
  const started = useRef(false);
  const ended = useRef(false);
  // Resolve the source during render, before `useQuery` can start fetching:
  // a fast network response must not be attributed to the persisted cache.
  const source = useMemo<WatchlistTimeToContentSource>(
    () =>
      queryClient.getQueryData(queryKey) === undefined ? 'network' : 'cache',
    [queryClient, queryKey],
  );

  useEffect(() => {
    if (!enabled) {
      return;
    }
    traceId.current = uuidv4();
    ended.current = false;
    trace({
      name: TraceName.WatchlistTimeToContent,
      op: TraceOperation.WatchlistPerformance,
      id: traceId.current,
      tags: { source, query },
    });
    started.current = true;
    Logger.log(`[watchlist-time-to-content] source=${source} query=${query}`);

    return () => {
      if (started.current && !ended.current) {
        endTrace({
          name: TraceName.WatchlistTimeToContent,
          id: traceId.current,
          data: {
            success: false,
            reason: 'unmounted',
            source,
            query,
          },
        });
        started.current = false;
      }
    };
  }, [enabled, query, source]);

  useEffect(() => {
    if (!enabled || ended.current) {
      return;
    }
    if (isReady || isError) {
      endTrace({
        name: TraceName.WatchlistTimeToContent,
        id: traceId.current,
        data: {
          success: isReady,
          source,
          query,
        },
      });
      ended.current = true;
    }
  }, [enabled, isError, isReady, query, source]);
};
