import type { InfiniteData } from '@tanstack/react-query';
import { klipyGifPagesOptions, useSocialScope } from '#app/core/Social';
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
  const scope = useSocialScope();
  return useGifPages(
    query,
    enabled,
    {
      ...klipyGifPagesOptions(
        query,
        toKlipyLocale(locale),
        async (params) => fetchKlipyGifs({ ...params, locale }),
        scope,
      ),
      select: selectGifs,
    },
    (error) => (error instanceof KlipyApiError ? error.code : 'request_failed'),
  );
}
