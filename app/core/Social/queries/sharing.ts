import { infiniteQueryOptions } from '@tanstack/react-query';
import type { SocialOgImageRequest } from '../client/endpoints';
import type {
  CopyTradeIntentResponse,
  CreateCopyTradeIntentOptions,
} from '../client/types';
import {
  getSocialScope,
  isSocialReady,
  onSocialSessionReset,
} from '../session';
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

// These imperative writes don't change cached resources. Start immediately
// (before swap signing for copy intents), without an offline queue or replay.
async function writeForViewer<TResult>(
  write: (signal: AbortSignal) => Promise<TResult>,
  signal?: AbortSignal,
): Promise<TResult> {
  if (!isSocialReady() || signal?.aborted) {
    throw new Error('Social session unavailable');
  }
  const controller = new AbortController();
  const abort = (): void => controller.abort();
  const release = onSocialSessionReset(abort);
  signal?.addEventListener('abort', abort);
  try {
    const result = await write(controller.signal);
    if (controller.signal.aborted || !isSocialReady()) {
      throw new Error('Social session unavailable');
    }
    return result;
  } finally {
    release();
    signal?.removeEventListener('abort', abort);
  }
}

export const createSocialOgImage = async (
  body: SocialOgImageRequest,
  signal?: AbortSignal,
): Promise<string> =>
  writeForViewer(
    async (active) =>
      socialApiClient.createSocialOgImage(body, requestOptions(active)),
    signal,
  );

export const createCopyTradeIntent = async (
  body: CreateCopyTradeIntentOptions,
): Promise<CopyTradeIntentResponse> =>
  writeForViewer(async (signal) =>
    socialApiClient.createCopyTradeIntent(body, requestOptions(signal)),
  );
