import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { resetSocialSession } from '../session/lifecycle';
import { createFeedItem, createFeedResponse, jsonResponse } from '../testUtils';
import {
  sharedPostOptions,
  socialFeedOptions,
  toSocialFeedRequest,
} from './feed';

describe('Social feed reads', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  const request = toSocialFeedRequest({ scope: 'following' });

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => harness.destroy());

  it('retries only the failed cursor without replaying the first page', async () => {
    const { queryClient, fetchMock, breadcrumb } = harness;
    const first = createFeedResponse({
      pagination: { olderCursor: 'private-cursor', newerCursor: null },
    });
    const last = createFeedResponse({ items: [] });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(first))
      .mockResolvedValueOnce(jsonResponse({ detail: 'private failure' }, 503))
      .mockResolvedValueOnce(jsonResponse(last));

    const result = await queryClient.infiniteQuery({
      ...socialFeedOptions(request),
      pages: 2,
    });

    expect(result.pageParams).toEqual([undefined, 'private-cursor']);
    expect(result.pages[1]).toEqual(last);
    expect(
      fetchMock.mock.calls.map(([url]) =>
        typeof url === 'string'
          ? new URL(url).searchParams.get('olderThan')
          : undefined,
      ),
    ).toEqual([null, 'private-cursor', 'private-cursor']);
    expect(breadcrumb).not.toHaveBeenCalled();
  });

  it('replaces a cached shared post with null when the API revokes access', async () => {
    const { queryClient, fetchMock } = harness;
    const options = sharedPostOptions('private-comment');
    const post = createFeedItem();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(post))
      .mockResolvedValueOnce(jsonResponse({}, 404));

    const first = await queryClient.query(options);
    await queryClient.invalidateQueries({ queryKey: options.queryKey });
    const second = await queryClient.query(options);

    expect(first).toEqual(post);
    expect(second).toBeNull();
    expect(queryClient.getQueryData(options.queryKey)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects retired feed and shared post keys before looking up a bearer', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const feed = socialFeedOptions(request);
    const post = sharedPostOptions('private-comment');
    resetSocialSession();
    auth.getBearerToken.mockClear();

    const reads = await Promise.allSettled([
      queryClient.infiniteQuery(feed),
      queryClient.query(post),
    ]);

    for (const read of reads) {
      expect(read).toMatchObject({
        status: 'rejected',
        reason: { kind: 'cancellation' },
      });
    }
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
