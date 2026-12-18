import type { InfiniteData } from '@tanstack/react-query';
import { cachePolicy, useSocialScope } from '#app/core/Social';
import I18n from '../../../../../locales/i18n';
import {
  fetchKlipyGifs,
  KlipyApiError,
  toKlipyLocale,
  type KlipyApiErrorCode,
  type KlipyGif,
  type KlipyGifPage,
} from './klipyClient';
import {
  mergeGifPages,
  useGifPages,
  type UseGifPagesResult,
} from './useGifPages';

const selectGifs = ({ pages }: InfiniteData<KlipyGifPage>): KlipyGif[] =>
  mergeGifPages(pages);

export function useKlipyGifs(
  query: string,
  enabled: boolean,
): UseGifPagesResult<KlipyApiErrorCode> {
  const locale = I18n.locale;
  const search = query.trim();
  // The direct provider needs no Social auth, but its search history must
  // still be retired with the viewer who entered it.
  const scope = useSocialScope();
  return useGifPages(
    search,
    enabled,
    {
      ...cachePolicy.gifs,
      queryKey: [
        ...scope,
        'klipy',
        'gifs',
        toKlipyLocale(locale),
        search,
      ] as const,
      retry: false,
      initialPageParam: 1,
      queryFn: async ({ pageParam, signal }) =>
        fetchKlipyGifs({ query: search, locale, page: pageParam, signal }),
      getNextPageParam: (last, _pages, page) =>
        last.hasNext ? page + 1 : undefined,
      getPreviousPageParam: (_first, _pages, page) =>
        page > 1 ? page - 1 : undefined,
      select: selectGifs,
    },
    (error) => (error instanceof KlipyApiError ? error.code : 'request_failed'),
  );
}
