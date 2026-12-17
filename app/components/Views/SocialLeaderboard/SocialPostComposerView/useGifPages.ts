import { useEffect, useState } from 'react';
import {
  useInfiniteQuery,
  type QueryKey,
  type UseInfiniteQueryOptions,
} from '@tanstack/react-query';
import type { Gif, GifPage } from './gifPage';

const SEARCH_DEBOUNCE_MS = 300;

export interface UseGifPagesResult<TCode extends string> {
  gifs: Gif[];
  isLoading: boolean;
  error: TCode | null;
  loadMore: () => void;
  loadPrevious: () => void;
  retry: () => void;
}

export function mergeGifPages(pages: GifPage[]): Gif[] {
  const seen = new Set<string>();
  return pages
    .flatMap(({ gifs }) => gifs)
    .filter(({ id }) => {
      if (seen.has(id)) {
        return false;
      }
      seen.add(id);
      return true;
    });
}

export function useGifPages<TPage, TKey extends QueryKey, TCode extends string>(
  query: string,
  enabled: boolean,
  options: UseInfiniteQueryOptions<TPage, unknown, Gif[], TKey, number>,
  toErrorCode: (error: unknown) => TCode,
): UseGifPagesResult<TCode> {
  // Switch keys immediately to detach superseded reads. Only dispatch the
  // new search after the user stops typing; trending needs no delay.
  const search = query.trim();
  const [settled, setSettled] = useState('');
  useEffect(() => {
    if (!enabled || !search) {
      setSettled('');
      return undefined;
    }
    const timer = setTimeout(() => setSettled(search), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, search]);

  const ready = enabled && (!search || search === settled);
  const result = useInfiniteQuery({ ...options, enabled: ready });
  const canPage = ready && !result.isFetching;
  return {
    gifs: result.data ?? [],
    isLoading: enabled && (!ready || result.isLoading),
    error: result.error ? toErrorCode(result.error) : null,
    loadMore: () => {
      if (canPage && result.hasNextPage) {
        result.fetchNextPage({ cancelRefetch: false }).catch(() => undefined);
      }
    },
    loadPrevious: () => {
      if (canPage && result.hasPreviousPage) {
        result
          .fetchPreviousPage({ cancelRefetch: false })
          .catch(() => undefined);
      }
    },
    retry: () => {
      if (canPage) {
        result.refetch().catch(() => undefined);
      }
    },
  };
}
