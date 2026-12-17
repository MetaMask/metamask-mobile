import { addBreadcrumb } from '@sentry/react-native';
import {
  CancelledError,
  type QueryCache,
  type QueryCacheNotifyEvent,
} from '@tanstack/react-query';
import { SocialApiError } from '../client/SocialApiError';

// Only HTTP-backed families. Never forward an arbitrary key segment, even
// under the Social prefix: keys also contain viewer IDs and search terms.
const families = [
  'feed',
  'sharedPost',
  'position',
  'openPositionForAsset',
  'openPositions',
  'closedPositions',
  'holders',
  'markers',
  'traderProfile',
  'leaderboard',
  'following',
  'connections',
  'moderation',
  'gifs',
  'supportedNetworks',
  'quoteTokens',
] as const;

type QueryMeasurement =
  | { cache: 'hit' | 'stale' | 'miss' | 'in_flight' }
  | { retry: 'success' | 'error' };

function record(label: unknown, measurement: QueryMeasurement): void {
  const family = families.find((name) => name === label);
  if (!family) return;
  try {
    addBreadcrumb({
      category: 'social_query',
      data: { family, ...measurement },
    });
  } catch {
    // Cache listeners run synchronously inside the reader's operation.
  }
}

// "failed" schedules backoff, not necessarily a retry. Only count a settled
// second attempt on that same fetch, never a cache patch or replacement
// refetch. Weak membership retains neither promise nor data.
function observeRetry(
  { action, query }: Extract<QueryCacheNotifyEvent, { type: 'updated' }>,
  retrying: WeakSet<Promise<unknown>>,
): void {
  const { promise } = query;
  if (!promise) return;
  if (action.type === 'failed') {
    retrying.add(promise);
  } else if (
    action.type === 'success' &&
    !action.manual &&
    retrying.delete(promise)
  ) {
    record(query.queryKey[3], { retry: 'success' });
  } else if (action.type === 'error' && retrying.delete(promise)) {
    const { error } = action;
    if (
      error instanceof CancelledError ||
      (error instanceof SocialApiError && !error.dispatched)
    ) {
      return;
    }
    record(query.queryKey[3], { retry: 'error' });
  }
}

/** Measure cache availability once per observer's first enabled read.
 * Imperative fresh hits emit no TanStack event and aren't in this sample. */
export function observeSocialQueries(cache: QueryCache): () => void {
  const observed = new WeakSet<object>();
  const retrying = new WeakSet<Promise<unknown>>();
  return cache.subscribe((event) => {
    const { query, type } = event;
    if (query.queryKey[0] !== 'social') return;
    if (type === 'updated') {
      observeRetry(event, retrying);
      return;
    }
    if (type === 'observerRemoved') {
      observed.delete(event.observer);
      return;
    }
    if (type !== 'observerAdded' && type !== 'observerOptionsUpdated') return;
    const { observer } = event;
    if (observed.has(observer) || !observer.hasListeners()) return;
    const { enabled, staleTime } = observer.options;
    if ((typeof enabled === 'function' ? enabled(query) : enabled) === false) {
      return;
    }
    observed.add(observer);
    if (query.state.data === undefined) {
      record(query.queryKey[3], {
        cache: query.state.fetchStatus === 'fetching' ? 'in_flight' : 'miss',
      });
    } else {
      const ttl =
        typeof staleTime === 'function' ? staleTime(query) : staleTime;
      record(query.queryKey[3], {
        cache: query.isStaleByTime(ttl) ? 'stale' : 'hit',
      });
    }
  });
}
