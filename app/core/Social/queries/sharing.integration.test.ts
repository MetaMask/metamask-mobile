import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import {
  CancelledError,
  InfiniteQueryObserver,
  onlineManager,
} from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import { waitFor } from '@testing-library/react-native';
import { resetSocialSession } from '../session';
import {
  createCopyTradeIntentResponse,
  createGifPageResponse,
  jsonResponse,
} from '../testUtils';
import { cachePolicy } from './cachePolicy';
import {
  createCopyTradeIntent,
  createSocialOgImage,
  gifPagesOptions,
} from './sharing';

function requestUrl(input: Parameters<typeof fetch>[0]): URL {
  if (typeof input !== 'string') {
    throw new Error('Expected the Social client to pass a URL string');
  }
  return new URL(input);
}

describe('Social sharing', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    harness.destroy();
  });

  it('cancels a stale GIF page before looking up a bearer', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const options = gifPagesOptions('otter', 'us');
    resetSocialSession();

    const read = queryClient.infiniteQuery(options);

    await expect(read).rejects.toBeInstanceOf(CancelledError);
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps search, trending and country-specific GIFs separate', async () => {
    const { queryClient, fetchMock } = harness;
    fetchMock.mockImplementation(async () =>
      jsonResponse(createGifPageResponse()),
    );

    for (const options of [
      gifPagesOptions(' ', 'us'),
      gifPagesOptions('  folding otter ', 'us'),
      gifPagesOptions('folding otter', 'us'),
      gifPagesOptions('folding otter', 'fr'),
    ]) {
      await queryClient.infiniteQuery(options);
    }

    const urls = fetchMock.mock.calls.map(([url]) => requestUrl(url));
    expect(urls.map(({ pathname }) => pathname)).toEqual([
      '/api/v1/gifs/trending',
      '/api/v1/gifs/search',
      '/api/v1/gifs/search',
    ]);
    expect(Object.fromEntries(urls[0].searchParams)).toEqual({
      page: '1',
      per_page: '16',
      locale: 'us',
      content_filter: 'medium',
      format_filter: 'gif',
    });
    expect(urls[1].searchParams.get('q')).toBe('folding otter');
    expect(urls[2].searchParams.get('locale')).toBe('fr');
  });

  it('loads in both directions from retained page numbers after eviction', async () => {
    const options = gifPagesOptions('otter', 'us');
    const { fetchMock, queryClient } = harness;
    const last = cachePolicy.gifs.maxPages + 2;
    fetchMock.mockImplementation(async (url) => {
      const page = Number(requestUrl(url).searchParams.get('page'));
      return jsonResponse(
        createGifPageResponse({
          data: { current_page: page, has_next: page < last },
        }),
      );
    });
    const observer = new InfiniteQueryObserver(queryClient, options);

    for (let page = 1; page <= last; page++) {
      await observer.fetchNextPage();
    }
    const forward = observer.getCurrentResult();
    const previous = await observer.fetchPreviousPage();
    const first = await observer.fetchPreviousPage();

    expect(options).toMatchObject(cachePolicy.gifs);
    expect(forward.data?.pageParams).toHaveLength(cachePolicy.gifs.maxPages);
    expect(forward.data?.pageParams[0]).toBe(3);
    expect(forward.hasNextPage).toBe(false);
    expect(previous.data?.pageParams[0]).toBe(2);
    expect(first.data?.pageParams[0]).toBe(1);
    expect(first.hasPreviousPage).toBe(false);
    expect(first.hasNextPage).toBe(true);
  });

  it('posts a card once with a bearer and returns its HTTPS image unchanged', async () => {
    const imageUrl = 'https://social.test/card.png?v=1';
    const body = { kind: 'generic' } as const;
    harness.fetchMock.mockResolvedValue(
      jsonResponse({ id: 'card', imageUrl, width: 1200, height: 630 }, 201),
    );

    const result = await createSocialOgImage(body);

    expect(result).toBe(imageUrl);
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
    expect(harness.fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/api\/v1\/og-images$/u),
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-bearer',
        }),
        body: JSON.stringify(body),
      }),
    );
    expect(JSON.stringify(harness.breadcrumb.mock.calls)).not.toContain(
      imageUrl,
    );
  });

  it('aborts an image request while waiting for authentication', async () => {
    const token = createDeferredPromise<string>();
    harness.auth.getBearerToken.mockReturnValueOnce(token.promise);
    const controller = new AbortController();
    const pending = createSocialOgImage({ kind: 'generic' }, controller.signal);
    await waitFor(() => expect(harness.auth.getBearerToken).toHaveBeenCalled());

    controller.abort();
    token.resolve('test-bearer');

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    expect(harness.fetchMock).not.toHaveBeenCalled();
  });

  it.each([200, 201])(
    'accepts a copy intent response with status %i',
    async (status) => {
      const response = createCopyTradeIntentResponse();
      const {
        origin,
        execution,
        copierAccount: { caip10 },
      } = response;
      const request = { origin, execution, copierAccount: { caip10 } };
      harness.fetchMock.mockResolvedValue(jsonResponse(response, status));

      const result = await createCopyTradeIntent(request);

      expect(result).toEqual(response);
      expect(harness.fetchMock).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/copy-trade-intents$/u),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify(request),
        }),
      );
    },
  );

  it('never queues or replays a rejected write on reconnect', async () => {
    onlineManager.setOnline(false);
    harness.fetchMock.mockResolvedValue(jsonResponse({}, 503));

    await expect(
      createSocialOgImage({ kind: 'generic' }),
    ).rejects.toMatchObject({ httpStatus: 503 });
    onlineManager.setOnline(true);

    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending write on viewer retirement and refuses new writes', async () => {
    const { origin, execution, copierAccount } =
      createCopyTradeIntentResponse();
    const response = createDeferredPromise<Response>();
    harness.fetchMock.mockReturnValue(response.promise);
    const pending = createCopyTradeIntent({ origin, execution, copierAccount });
    await waitFor(() => expect(harness.fetchMock).toHaveBeenCalledTimes(1));

    resetSocialSession();
    response.resolve(jsonResponse(createCopyTradeIntentResponse()));

    await expect(pending).rejects.toMatchObject({ kind: 'cancellation' });
    await expect(createSocialOgImage({ kind: 'generic' })).rejects.toThrow(
      'Social session unavailable',
    );
    expect(harness.fetchMock).toHaveBeenCalledTimes(1);
  });
});
