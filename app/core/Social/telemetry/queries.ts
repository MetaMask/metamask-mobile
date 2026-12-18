import { addBreadcrumb } from '@sentry/react-native';
import type { QueryCache } from '@tanstack/react-query';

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

function record(
  label: unknown,
  cache: 'hit' | 'stale' | 'miss' | 'in_flight',
): void {
  const family = families.find((name) => name === label);
  if (!family) return;
  try {
    addBreadcrumb({
      category: 'social_query',
      data: { family, cache },
    });
  } catch {
    // Cache listeners run synchronously inside the reader's operation.
  }
}

/** Measure cache availability once per observer's first enabled read.
 * Imperative fresh hits emit no TanStack event and aren't in this sample. */
export function observeSocialQueries(cache: QueryCache): () => void {
  const observed = new WeakSet<object>();
  return cache.subscribe((event) => {
    const { query, type } = event;
    if (query.queryKey[0] !== 'social') return;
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
      record(
        query.queryKey[3],
        query.state.fetchStatus === 'fetching' ? 'in_flight' : 'miss',
      );
    } else {
      const ttl =
        typeof staleTime === 'function' ? staleTime(query) : staleTime;
      record(query.queryKey[3], query.isStaleByTime(ttl) ? 'stale' : 'hit');
    }
  });
}
