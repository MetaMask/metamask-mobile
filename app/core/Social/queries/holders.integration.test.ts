import { buildSocialIntegrationHarness } from '../../../../tests/integration/harnesses/social';
import { useInfiniteQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { resetSocialSession } from '../session/lifecycle';
import {
  createFeedActor,
  createTraderFeedItem,
  jsonResponse,
} from '../testUtils';
import { cachePolicy } from './cachePolicy';
import {
  followingTokenPositionsOptions,
  selectFollowingTokenPositions,
  tokenHoldersOptions,
} from './holders';
import { markerPrefix } from './rankings';

const assetId = 'eip155:999/perp:BTC';
const encodedAsset = 'eip155%3A999%2Fperp%3ABTC';
const empty = { items: [], pagination: { hasMore: false } };

describe('asset rankings', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;

  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
  });

  afterEach(() => harness.destroy());

  it('reads anonymous holders without looking up a token or reusing the signed-in cache', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const signedInKey = tokenHoldersOptions(assetId).queryKey;
    resetSocialSession();
    auth.getBearerToken.mockClear();
    fetchMock.mockResolvedValue(jsonResponse(empty));

    const options = tokenHoldersOptions(assetId);
    const response = await queryClient.infiniteQuery(options);

    expect(options.queryKey).not.toEqual(signedInKey);
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty(
      'Authorization',
    );
    expect(response.pages).toEqual([empty]);
  });

  it('shares the authenticated first page between prefetch and the opening tab', async () => {
    const { queryClient, wrapper, fetchMock } = harness;
    const page = {
      items: [createTraderFeedItem()],
      pagination: { hasMore: true },
    };
    fetchMock.mockResolvedValue(jsonResponse(page));
    const options = tokenHoldersOptions(assetId);

    const prefetch = queryClient.infiniteQuery({ ...options, pages: 1 });
    const { result } = renderHook(
      () => useInfiniteQuery(tokenHoldersOptions(assetId)),
      { wrapper },
    );
    await prefetch;

    await waitFor(() => expect(result.current.data?.pages).toEqual([page]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/positions\/eip155%3A999%2Fperp%3ABTC$/u),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: expect.stringMatching(/^Bearer /u),
        }),
      }),
    );
    expect(options).toMatchObject(cachePolicy.holders);
    expect(tokenHoldersOptions('another-asset').queryKey).not.toEqual(
      options.queryKey,
    );
  });

  it('uses numbered page parameters in both directions after eviction', async () => {
    const { wrapper, fetchMock } = harness;
    fetchMock.mockImplementation(async () =>
      jsonResponse({ items: [], pagination: { hasMore: true } }),
    );
    // Exercise eviction before the server's page 25 ceiling.
    const { result } = renderHook(
      () => useInfiniteQuery({ ...tokenHoldersOptions(assetId), maxPages: 2 }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.data?.pageParams).toEqual([1]));

    await act(async () => {
      await result.current.fetchNextPage();
      await result.current.fetchNextPage();
      await result.current.fetchNextPage();
      await result.current.fetchPreviousPage();
    });

    await waitFor(() =>
      expect(result.current.data?.pageParams).toEqual([2, 3]),
    );
    expect(
      fetchMock.mock.calls.map(([url]) =>
        typeof url === 'string'
          ? new URL(url).searchParams.get('page')
          : undefined,
      ),
    ).toEqual([null, '2', '3', '4', '2']);
  });

  it('stops at the server cap even when the response advertises another page', async () => {
    const { queryClient, fetchMock } = harness;
    fetchMock.mockImplementation(async () =>
      jsonResponse({ items: [], pagination: { hasMore: true } }),
    );

    const data = await queryClient.infiniteQuery({
      ...tokenHoldersOptions(assetId),
      pages: 26,
    });

    expect(data.pageParams).toHaveLength(25);
    expect(fetchMock).toHaveBeenCalledTimes(25);
  });

  it('never dispatches a marker request without a bearer', async () => {
    const { queryClient, auth, fetchMock } = harness;
    auth.getBearerToken.mockRejectedValueOnce(new Error('no token'));

    const read = queryClient.infiniteQuery(
      followingTokenPositionsOptions(assetId),
    );

    await expect(read).rejects.toMatchObject({ kind: 'auth' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses stale marker and holder options after the viewer retires', async () => {
    const { queryClient, auth, fetchMock } = harness;
    const holders = tokenHoldersOptions(assetId);
    const markers = followingTokenPositionsOptions(assetId);
    resetSocialSession();
    auth.getBearerToken.mockClear();

    const reads = [
      queryClient.infiniteQuery(holders),
      queryClient.infiniteQuery(markers),
    ];

    await expect(Promise.allSettled(reads)).resolves.toEqual(
      reads.map(() => ({
        status: 'rejected',
        reason: expect.objectContaining({ kind: 'cancellation' }),
      })),
    );
    expect(auth.getBearerToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('follows nextPage, retains the largest position per trader and invalidates markers independently', async () => {
    const { queryClient, fetchMock } = harness;
    const first = createTraderFeedItem();
    const duplicate = { ...first, positionId: 'another-position' };
    const second = createTraderFeedItem({
      actor: createFeedActor({ profileId: 'second' }),
    });
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({
          items: [first],
          pagination: { hasMore: true, nextPage: 3 },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...empty, items: [duplicate, second] }),
      );
    const markers = followingTokenPositionsOptions(assetId);
    const holders = tokenHoldersOptions(assetId);
    queryClient.setQueryData(holders.queryKey, {
      pages: [empty],
      pageParams: [1],
    });

    const data = await queryClient.infiniteQuery({ ...markers, pages: 5 });
    await queryClient.invalidateQueries({ queryKey: markerPrefix() });

    expect(markers).toMatchObject(cachePolicy.markers);
    expect(fetchMock.mock.calls[1][0]).toContain(
      `/positions/${encodedAsset}/followed-by-me?page=3`,
    );
    expect(selectFollowingTokenPositions(data).items).toEqual([first, second]);
    expect(data.pages[1].items).toEqual([duplicate, second]);
    expect(queryClient.getQueryState(markers.queryKey)?.isInvalidated).toBe(
      true,
    );
    expect(queryClient.getQueryState(holders.queryKey)?.isInvalidated).toBe(
      false,
    );
  });
});
