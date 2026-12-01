import { useSyncExternalStore } from 'react';
/**
 * Session-wide store of follower avatar images resolved to `data:` URIs
 * (ASSETS-4102).
 *
 * RN downloads each remote avatar once and hands the WebView a `data:` URI so
 * the chart CSP can stay `img-src 'self' data:`. The TDP (and its chart) mount
 * and unmount as the user navigates, so per-mount state would forget what was
 * already resolved. Following the `failedPerpsIconUrls` pattern, this is a
 * module-level store with listeners, read via `useSyncExternalStore`: every
 * mount reads the cache on its first render, and a download that finishes
 * after its screen unmounted still publishes for whoever is mounted next.
 *
 * Each publish swaps in a new immutable snapshot so React (and React Compiler)
 * see a changed reference. Resolved downloads are batched: they collect in a
 * pending buffer and are published together at most once per
 * {@link AVATAR_DATA_URI_EMIT_INTERVAL_MS}, so paging in hundreds of traders
 * re-renders (and re-posts the chart's avatar table) a handful of times
 * instead of once per image. Failed downloads are not cached, so a later
 * `ensureAvatarDataUris` call retries them.
 *
 * The cache is bounded to {@link MAX_CACHED_AVATAR_DATA_URIS} entries
 * (least-recently requested evicted first) so browsing many tokens in one
 * session doesn't grow memory without limit. Requesting a cached URL marks it
 * as recently used without publishing a new snapshot.
 */

/** Remote URL → resolved `data:` URI. */
export type AvatarDataUriSnapshot = Readonly<Record<string, string>>;

const EMPTY_SNAPSHOT: AvatarDataUriSnapshot = Object.freeze({});

let snapshot: AvatarDataUriSnapshot = EMPTY_SNAPSHOT;
/** URLs with a download in progress, so concurrent mounts don't refetch. */
const inflight = new Set<string>();
const listeners = new Set<() => void>();
/** Bumped by `clearAvatarDataUris` so stale in-flight results are dropped. */
let generation = 0;

/**
 * Max avatars kept in memory. Above the per-chart download cap
 * (`DEFAULT_MAX_AVATAR_IMAGES`) so the chart on screen never evicts its own
 * faces.
 */
export const MAX_CACHED_AVATAR_DATA_URIS = 200;

/** Cached URLs, least-recently requested first (Map keeps insertion order). */
const recency = new Map<string, true>();

const touch = (url: string): void => {
  recency.delete(url);
  recency.set(url, true);
};

/** Batching window for publishing resolved avatars to subscribers. */
export const AVATAR_DATA_URI_EMIT_INTERVAL_MS = 100;

/** Resolved but not yet published (URL → data URI). */
let pending: Record<string, string> = {};
let flushTimer: ReturnType<typeof setTimeout> | null = null;

const emit = (): void => {
  listeners.forEach((listener) => {
    listener();
  });
};

const cancelScheduledFlush = (): void => {
  if (flushTimer === null) return;
  clearTimeout(flushTimer);
  flushTimer = null;
};

/**
 * Publishes every pending avatar in one snapshot + one emit. Safe to call at
 * any time (no-op when nothing is pending); also cancels the scheduled flush.
 */
export const flushAvatarDataUris = (): void => {
  cancelScheduledFlush();
  const entries = pending;
  pending = {};
  if (Object.keys(entries).length === 0) return;
  const next: Record<string, string> = { ...snapshot, ...entries };
  for (const url of Object.keys(entries)) touch(url);
  // Evict least-recently requested entries past the cap.
  for (const url of recency.keys()) {
    if (recency.size <= MAX_CACHED_AVATAR_DATA_URIS) break;
    recency.delete(url);
    delete next[url];
  }
  snapshot = next;
  emit();
};

const scheduleFlush = (): void => {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(
    flushAvatarDataUris,
    AVATAR_DATA_URI_EMIT_INTERVAL_MS,
  );
};

export const subscribeAvatarDataUris = (
  onStoreChange: () => void,
): (() => void) => {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    // Last subscriber gone (chart unmounted): commit the pending batch now so
    // the next mount reads it on its first render and no timer lingers.
    if (listeners.size === 0) flushAvatarDataUris();
  };
};

export const getAvatarDataUrisSnapshot = (): AvatarDataUriSnapshot => snapshot;

const fetchAsDataUri = async (url: string): Promise<string | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = (): void =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = (): void => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    // Network/decoding failure: not cached, so the overlay shows initials and
    // a later ensureAvatarDataUris call retries.
    return null;
  }
};

/**
 * Starts downloads for URLs that are neither cached nor in flight. Idempotent,
 * so it is safe to call on every mount / URL-set change.
 */
const resolveOne = async (url: string): Promise<void> => {
  const startedIn = generation;
  inflight.add(url);
  const dataUri = await fetchAsDataUri(url);
  if (startedIn !== generation) return; // store was cleared meanwhile
  inflight.delete(url);
  if (!dataUri) return;
  pending[url] = dataUri;
  scheduleFlush();
};

export const ensureAvatarDataUris = (urls: readonly string[]): void => {
  for (const url of urls) {
    if (snapshot[url]) {
      touch(url);
      continue;
    }
    if (pending[url] || inflight.has(url)) continue;
    // Never rejects (fetchAsDataUri swallows failures); catch for lint.
    resolveOne(url).catch(() => undefined);
  }
};

/** Re-renders when a batch of avatars resolves; returns the full snapshot. */
export const useAvatarDataUris = (): AvatarDataUriSnapshot =>
  useSyncExternalStore(
    subscribeAvatarDataUris,
    getAvatarDataUrisSnapshot,
    getAvatarDataUrisSnapshot,
  );

/**
 * Resets the store (drops pending results and cancels the batch timer, so no
 * timer outlives it). Unit tests call this so cases don't leak.
 */
export const clearAvatarDataUris = (): void => {
  generation += 1;
  inflight.clear();
  cancelScheduledFlush();
  pending = {};
  recency.clear();
  if (snapshot === EMPTY_SNAPSHOT) return;
  snapshot = EMPTY_SNAPSHOT;
  emit();
};
