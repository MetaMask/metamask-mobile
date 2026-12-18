import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { CancelledError, InfiniteQueryObserver } from '@tanstack/react-query';
import { resetSocialSession } from '../session/lifecycle';
import { createGifPageResponse, jsonResponse } from '../testUtils';
import { cachePolicy } from './cachePolicy';
import { gifPagesOptions } from './gifs';

function requestUrl(input: Parameters<typeof fetch>[0]): URL {
  if (typeof input !== 'string') {
    throw new Error('Expected the Social client to pass a URL string');
  }
  return new URL(input);
}

describe('Social GIFs', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => {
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
});
