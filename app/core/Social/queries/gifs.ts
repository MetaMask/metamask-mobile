import { infiniteQueryOptions } from '@tanstack/react-query';
import { getSocialScope, socialScopeKey } from '../session';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';

/** Locale is the provider's normalized country code, not the UI language. */
export function gifPagesOptions(
  query: string,
  locale: string,
  scope = getSocialScope(),
) {
  const q = query.trim();
  const params = {
    locale,
    per_page: 16,
    content_filter: 'medium',
    format_filter: 'gif',
    ...(q && { q }),
  };
  return infiniteQueryOptions({
    queryKey: [...socialScopeKey(scope), 'gifs', 'infinite', params] as const,
    ...cachePolicy.gifs,
    retry: false,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const { default: Engine } = await import('#app/core/Engine');
      assertCurrent(scope);
      const input = { ...params, page: pageParam };
      return q
        ? Engine.controllerMessenger.call(
            'SocialDataService:searchGifs',
            scope,
            input,
          )
        : Engine.controllerMessenger.call(
            'SocialDataService:fetchTrendingGifs',
            scope,
            input,
          );
    },
    getNextPageParam: (last, _pages, page) =>
      last.data?.has_next ? page + 1 : undefined,
    getPreviousPageParam: (_first, _pages, page) =>
      page > 1 ? page - 1 : undefined,
  });
}

/** Direct Klipy reads need no Social auth, but search history is viewer-scoped. */
export function klipyGifPagesOptions<TPage extends { hasNext: boolean }>(
  query: string,
  country: string,
  fetchPage: (params: {
    query: string;
    page: number;
    signal: AbortSignal;
  }) => Promise<TPage>,
  scope = getSocialScope(),
) {
  const search = query.trim();
  return infiniteQueryOptions({
    queryKey: [
      ...socialScopeKey(scope),
      'klipy',
      'gifs',
      country,
      search,
    ] as const,
    ...cachePolicy.gifs,
    retry: false,
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) =>
      fetchPage({ query: search, page: pageParam, signal }),
    getNextPageParam: (last, _pages, page) =>
      last.hasNext ? page + 1 : undefined,
    getPreviousPageParam: (_first, _pages, page) =>
      page > 1 ? page - 1 : undefined,
  });
}
