import type { ProfileSearchResult } from '@metamask/profile-controller';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { useProfileController } from '../ManageProfileView/hooks/useProfileController';
import { normalizeProfileSearchQuery } from '../utils/normalizeProfileSearchQuery';

const DEFAULT_DEBOUNCE_MS = 300;

const EMPTY_RESULTS: ProfileSearchResult[] = [];

export interface UseProfileSearchOptions {
  /** Delay between the last keystroke and the request. Defaults to 300ms. */
  debounceMs?: number;
  /** When false, no request is sent and any previous results are cleared. */
  enabled?: boolean;
}

export interface UseProfileSearchResult {
  /**
   * Ranked results for `normalizedQuery`, in API order. Empty while a new
   * query is loading, so these never belong to a query other than
   * `normalizedQuery`.
   */
  results: ProfileSearchResult[];
  /**
   * True while a valid query is debouncing, and until that query's first page
   * arrives. A cleared or disabled field is not loading.
   */
  isLoading: boolean;
  /** True while a following page of `normalizedQuery` is loading. */
  isLoadingMore: boolean;
  /** True when another page of the current results can be fetched. */
  hasMore: boolean;
  /**
   * The failed request for `normalizedQuery`, or null. A failed later page
   * keeps the results already loaded; `loadMore` tries that page again.
   */
  error: Error | null;
  /**
   * The query the current results belong to. A continuous edit keeps the
   * previous query until the new one settles. It is null when the text is
   * empty, shorter than 2 characters, longer than 50, or search is disabled,
   * and it stays null until a query typed after that settles.
   */
  normalizedQuery: string | null;
  /** Fetches the next page. No-op while loading or on the last page. */
  loadMore: () => Promise<void>;
  /** Repeats the first-page request, for example after an error. */
  retry: () => void;
}

interface SearchState {
  results: ProfileSearchResult[];
  /** Query that `results` and `nextCursor` belong to. */
  resultsQuery: string | null;
  nextCursor: string | null;
  isLoading: boolean;
  isLoadingMore: boolean;
  error: Error | null;
  /** Query that `error` belongs to. */
  errorQuery: string | null;
}

const IDLE_STATE: SearchState = {
  results: EMPTY_RESULTS,
  resultsQuery: null,
  nextCursor: null,
  isLoading: false,
  isLoadingMore: false,
  error: null,
  errorQuery: null,
};

const toError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

/**
 * The API omits `next_cursor` with null. A blank cursor would request a page
 * the API rejects, so it is treated as the last page.
 */
const nextCursorOf = (cursor: string | null): string | null => {
  if (!cursor) {
    return null;
  }
  return cursor;
};

/**
 * Searches public profiles by username or display name through
 * `ProfileService:searchProfiles`.
 *
 * The text is debounced, then normalized the way the API does (trim,
 * lowercase, one leading `@` removed). Text outside 2 to 50 characters is not
 * sent, and it clears the results immediately. A query the hook mounts with is
 * searched on mount; later edits wait for the debounce.
 *
 * Pages are 10 results. Pass `loadMore` to the list's end handler; the API
 * stops returning a cursor after 100 results. A response is applied only when
 * its query is still current, so a slow request cannot overwrite a newer one.
 *
 * @param query - The search field text.
 * @param options - Debounce and enablement.
 * @returns The pages loaded so far and the pagination controls.
 */
export const useProfileSearch = (
  query: string,
  {
    debounceMs = DEFAULT_DEBOUNCE_MS,
    enabled = true,
  }: UseProfileSearchOptions = {},
): UseProfileSearchResult => {
  const { searchProfiles } = useProfileController();
  const liveQuery = enabled ? normalizeProfileSearchQuery(query) : null;
  const debouncedQuery = useDebouncedValue(liveQuery, debounceMs);
  // The debounce timer keeps the previous text until it fires. Dropping that
  // text here, as soon as the field is invalid, stops a new query from
  // reviving it when the timer is cancelled. A continuous edit never passes
  // through null, so it keeps the previous query until the new one settles.
  const [retainedQuery, setRetainedQuery] = useState<string | null>(liveQuery);
  if (liveQuery === null) {
    if (retainedQuery !== null) {
      setRetainedQuery(null);
    }
  } else if (debouncedQuery === liveQuery && retainedQuery !== liveQuery) {
    setRetainedQuery(liveQuery);
  }
  const normalizedQuery = liveQuery === null ? null : retainedQuery;
  const isDebouncing = liveQuery !== null && liveQuery !== debouncedQuery;

  const [state, setState] = useState<SearchState>(IDLE_STATE);
  const [retryCount, setRetryCount] = useState(0);

  // The cleanup of a request increments this, which orphans that request.
  const requestIdRef = useRef(0);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    const requestId = requestIdRef.current;
    isLoadingMoreRef.current = false;

    if (!normalizedQuery) {
      setState(IDLE_STATE);
      return (): void => {
        requestIdRef.current += 1;
      };
    }

    setState((current) => ({
      ...current,
      isLoading: true,
      isLoadingMore: false,
      error: null,
      errorQuery: null,
    }));

    searchProfiles({ query: normalizedQuery }).then(
      (page) => {
        if (requestId !== requestIdRef.current) return;
        setState({
          results: page.results,
          resultsQuery: normalizedQuery,
          nextCursor: nextCursorOf(page.next_cursor),
          isLoading: false,
          isLoadingMore: false,
          error: null,
          errorQuery: null,
        });
      },
      (error: unknown) => {
        if (requestId !== requestIdRef.current) return;
        setState({
          ...IDLE_STATE,
          error: toError(error),
          errorQuery: normalizedQuery,
        });
      },
    );

    return (): void => {
      requestIdRef.current += 1;
    };
  }, [normalizedQuery, retryCount, searchProfiles]);

  const resultsAreCurrent =
    normalizedQuery !== null && state.resultsQuery === normalizedQuery;
  const error =
    normalizedQuery !== null && state.errorQuery === normalizedQuery
      ? state.error
      : null;
  // A cleared or disabled field is idle even while a request's state is still
  // catching up. A valid query that has not settled yet is loading, including
  // the first query typed into an empty field.
  const isLoading =
    isDebouncing ||
    (normalizedQuery !== null &&
      (state.isLoading || (!resultsAreCurrent && error === null)));

  const { nextCursor } = state;

  const loadMore = useCallback(async (): Promise<void> => {
    if (
      !normalizedQuery ||
      !resultsAreCurrent ||
      !nextCursor ||
      isLoading ||
      isLoadingMoreRef.current
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    isLoadingMoreRef.current = true;
    setState((current) => ({
      ...current,
      isLoadingMore: true,
      error: null,
      errorQuery: null,
    }));

    try {
      const page = await searchProfiles({
        query: normalizedQuery,
        cursor: nextCursor,
      });
      if (requestId !== requestIdRef.current) return;

      setState((current) => {
        const knownIds = new Set(
          current.results.map((result) => result.profile_id),
        );
        return {
          ...current,
          results: [
            ...current.results,
            ...page.results.filter(
              (result) => !knownIds.has(result.profile_id),
            ),
          ],
          nextCursor: nextCursorOf(page.next_cursor),
          isLoadingMore: false,
        };
      });
    } catch (loadMoreError) {
      if (requestId !== requestIdRef.current) return;
      setState((current) => ({
        ...current,
        isLoadingMore: false,
        error: toError(loadMoreError),
        errorQuery: normalizedQuery,
      }));
    } finally {
      if (requestId === requestIdRef.current) {
        isLoadingMoreRef.current = false;
      }
    }
  }, [
    normalizedQuery,
    resultsAreCurrent,
    nextCursor,
    isLoading,
    searchProfiles,
  ]);

  const retry = useCallback(() => {
    setRetryCount((count) => count + 1);
  }, []);

  return {
    results: resultsAreCurrent ? state.results : EMPTY_RESULTS,
    isLoading,
    isLoadingMore: resultsAreCurrent && state.isLoadingMore,
    hasMore: resultsAreCurrent && nextCursor !== null,
    error,
    normalizedQuery,
    loadMore,
    retry,
  };
};
