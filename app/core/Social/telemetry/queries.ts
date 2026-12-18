import { addBreadcrumb } from '@sentry/react-native';
import type { QueryCache } from '@tanstack/react-query';
import { SOCIAL_DATA_SERVICE_NAME, socialReads } from '../queries/socialQuery';

// Never emit caller-supplied key segments (viewer IDs, search terms, etc.).
const families = new Map(
  Object.entries(socialReads).map(([method, family]) => [
    `${SOCIAL_DATA_SERVICE_NAME}:${method}`,
    family,
  ]),
);

function record(
  family: string,
  cache: 'hit' | 'stale' | 'miss' | 'in_flight',
): void {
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
    const [action] = query.queryKey;
    const family = typeof action === 'string' && families.get(action);
    if (!family) return;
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
        family,
        query.state.fetchStatus === 'fetching' ? 'in_flight' : 'miss',
      );
    } else {
      const ttl =
        typeof staleTime === 'function' ? staleTime(query) : staleTime;
      record(family, query.isStaleByTime(ttl) ? 'stale' : 'hit');
    }
  });
}
