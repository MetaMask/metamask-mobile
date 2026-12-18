import type { InfiniteData } from '@tanstack/react-query';
import {
  ensureSocialSession,
  gifPagesOptions,
  useSocialReady,
  useSocialScope,
  useSocialSessionPending,
  type GifPageResponse,
} from '#app/core/Social';
import I18n from '../../../../../locales/i18n';
import { mapGifPage, toGifLocale, type Gif } from './gifPage';
import {
  mergeGifPages,
  useGifPages,
  type UseGifPagesResult,
} from './useGifPages';

const selectGifs = ({ pages }: InfiniteData<GifPageResponse>): Gif[] =>
  mergeGifPages(pages.map(mapGifPage));

export function useGifs(
  query: string,
  enabled: boolean,
): UseGifPagesResult<'request_failed'> {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const pending = useSocialSessionPending();
  const result = useGifPages(
    query,
    enabled && ready,
    {
      ...gifPagesOptions(query, toGifLocale(I18n.locale), scope),
      select: selectGifs,
    },
    () => 'request_failed' as const,
  );
  if (enabled && !ready) {
    return {
      ...result,
      gifs: [],
      isLoading: pending,
      error: pending ? null : 'request_failed',
      retry: () => {
        ensureSocialSession().catch(() => undefined);
      },
    };
  }
  return result;
}
