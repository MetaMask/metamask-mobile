import { infiniteQueryOptions } from '@tanstack/react-query';
import { getSocialScope } from '../session';
import { socialApiClient } from '../client/instance';
import { assertCurrent } from './assertCurrent';
import { cachePolicy } from './cachePolicy';
import { requestOptions, socialRequestPolicy } from './requestPolicy';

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
    queryKey: [...scope, 'gifs', 'infinite', params] as const,
    ...cachePolicy.gifs,
    ...socialRequestPolicy,
    initialPageParam: 1,
    queryFn: async ({ pageParam, signal }) => {
      assertCurrent(scope);
      const read = q
        ? socialApiClient.searchGifs
        : socialApiClient.fetchTrendingGifs;
      return read({ ...params, page: pageParam }, requestOptions(signal));
    },
    getNextPageParam: (last, _pages, page) =>
      last.data?.has_next ? page + 1 : undefined,
    getPreviousPageParam: (_first, _pages, page) =>
      page > 1 ? page - 1 : undefined,
  });
}
