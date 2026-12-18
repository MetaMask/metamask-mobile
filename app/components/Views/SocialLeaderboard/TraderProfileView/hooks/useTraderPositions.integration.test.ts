import { buildSocialIntegrationHarness } from '../../../../../../tests/integration/harnesses/social';
import { createDeferredPromise } from '@metamask/utils';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  getSocialScope,
  invalidateTraderPositions,
  paginatedTraderPositionsOptions,
  prefetchTraderProfileData,
  traderPositionsOptions,
  traderProfileOptions,
} from '#app/core/Social';
import {
  createClosedPositionsResponse,
  createPosition,
  createPositionsResponse,
  createTraderProfileResponse,
  jsonResponse,
} from '#app/core/Social/testUtils';
import { useTraderPositions } from './useTraderPositions';

const trader = 'paper-otter';
const profile = createTraderProfileResponse();
const open = createPositionsResponse({
  pagination: { hasMore: true, nextPage: 3 },
});
const closed = createClosedPositionsResponse();
const another = createPosition({ positionId: 'another' });
const last = createPositionsResponse({
  positions: [...open.positions, another],
});

describe('trader profiles and positions through Mobile React Query', () => {
  let harness: Awaited<ReturnType<typeof buildSocialIntegrationHarness>>;
  beforeEach(async () => {
    harness = await buildSocialIntegrationHarness();
    harness.fetchMock.mockImplementation(async (input) => {
      const url = new URL(
        typeof input === 'string' || input instanceof URL ? input : input.url,
      );
      if (url.pathname.endsWith('/profile')) {
        return jsonResponse(profile);
      }
      if (url.pathname.endsWith('/closed')) {
        return jsonResponse(closed);
      }
      return jsonResponse(url.searchParams.get('page') === '3' ? last : open);
    });
  });
  afterEach(() => harness.destroy());

  it.each([true, false])(
    'skips retired profile prefetches after same-viewer reentry (paginated: %s)',
    async (paginated) => {
      const scope = getSocialScope();
      harness.destroy();
      harness = await buildSocialIntegrationHarness();
      const { queryClient, auth, fetchMock } = harness;

      await prefetchTraderProfileData(queryClient, trader, paginated, scope);

      expect(auth.getBearerToken).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([true, false])(
    'warms the same keys consumed by the hook (paginated: %s)',
    async (paginated) => {
      const { queryClient, fetchMock, wrapper } = harness;
      await prefetchTraderProfileData(queryClient, trader, paginated);

      const { result } = renderHook(
        () => useTraderPositions(trader, { paginated }),
        { wrapper },
      );
      const cachedProfile = await queryClient.query(
        traderProfileOptions(trader),
      );

      expect(cachedProfile).toEqual(profile);
      expect(result.current.openPositions).toEqual(open.positions);
      expect(result.current.closedPositions).toEqual(closed.positions);
      expect(result.current.isLoadingOpen).toBe(false);
      expect(result.current.hasMoreOpen).toBe(paginated);
      expect(result.current.hasMoreClosed).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    },
  );

  it('shares in-flight single reads and forces only the linked wallet open read after a fill', async () => {
    const { queryClient, fetchMock, wrapper } = harness;
    const other = traderPositionsOptions('open', 'other');
    await queryClient.query(other);
    const { result } = renderHook(() => useTraderPositions(trader), {
      wrapper,
    });
    expect(result.current.isLoadingOpen).toBe(true);
    expect(result.current.isLoadingClosed).toBe(true);
    await queryClient.query(traderPositionsOptions('open', trader));
    await waitFor(() =>
      expect(result.current.openPositions).toEqual(open.positions),
    );
    expect(fetchMock).toHaveBeenCalledTimes(3);
    fetchMock.mockResolvedValueOnce(jsonResponse(last));

    await act(async () => {
      await result.current.refetchOpen();
      result.current.loadMoreOpen?.();
    });
    await queryClient.query(other);

    await waitFor(() =>
      expect(result.current.openPositions).toEqual(last.positions),
    );
    expect(result.current.closedPositions).toEqual(closed.positions);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3][0]).toContain(
      `/api/v2/traders/${trader}/positions/open?limit=100&page=1`,
    );
  });

  it('loads explicit page numbers once, drops overlapping rows and resets on pull-to-refresh', async () => {
    const { queryClient, fetchMock, wrapper } = harness;
    const { result } = renderHook(
      () => useTraderPositions(trader, { paginated: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.hasMoreOpen).toBe(true));

    act(() => {
      result.current.loadMoreOpen?.();
      result.current.loadMoreOpen?.();
      result.current.loadMoreClosed?.();
    });

    await waitFor(() =>
      expect(result.current.openPositions).toEqual(last.positions),
    );
    expect(result.current.hasMoreOpen).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][0]).toContain('page=3');
    const { queryKey } = paginatedTraderPositionsOptions('open', trader);
    expect(queryClient.getQueryData(queryKey)?.pageParams).toEqual([1, 3]);
    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() =>
      expect(result.current.openPositions).toEqual(open.positions),
    );
    expect(queryClient.getQueryData(queryKey)?.pageParams).toEqual([1]);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls.map(([input]) => input)).toContainEqual(
      expect.stringContaining(
        `/api/v1/traders/${trader}/positions/closed?sort=latest&limit=100&page=1`,
      ),
    );
  });

  it('discards a late load-more after pull-to-refresh without cancelling a shared service read', async () => {
    const { fetchMock, queryClient, wrapper, messenger } = harness;
    const { result } = renderHook(
      () => useTraderPositions(trader, { paginated: true }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.hasMoreOpen).toBe(true));
    const pending = createDeferredPromise<Response>();
    fetchMock.mockReturnValueOnce(pending.promise);
    act(() => result.current.loadMoreOpen?.());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    const sharedPage = messenger.call(
      'SocialDataService:fetchOpenPositions',
      getSocialScope(),
      { addressOrId: trader, limit: 100, page: 3 },
    );

    await act(async () => {
      await result.current.refetch();
      pending.resolve(jsonResponse(last));
      await sharedPage;
    });

    const { queryKey } = paginatedTraderPositionsOptions('open', trader);
    await expect(sharedPage).resolves.toEqual(last);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(queryClient.getQueryData(queryKey)?.pageParams).toEqual([1]);
    expect(result.current.openPositions).toEqual(open.positions);
  });

  it('invalidates only this viewer and trader across single and infinite lists', async () => {
    const { queryClient, fetchMock } = harness;
    const otherViewer = traderPositionsOptions('closed', trader, {
      generation: 9,
      profileId: 'other',
      ready: true,
    });
    const otherTrader = traderPositionsOptions('open', 'another');
    queryClient.setQueryData(otherViewer.queryKey, closed);
    await queryClient.query(otherTrader);
    await prefetchTraderProfileData(queryClient, trader);
    await prefetchTraderProfileData(queryClient, trader, true);
    fetchMock.mockClear();

    await invalidateTraderPositions(queryClient, trader);

    for (const status of ['open', 'closed'] as const) {
      for (const options of [
        traderPositionsOptions(status, trader),
        paginatedTraderPositionsOptions(status, trader),
      ]) {
        expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(
          true,
        );
      }
    }
    for (const options of [
      otherViewer,
      otherTrader,
      traderProfileOptions(trader),
    ]) {
      expect(queryClient.getQueryState(options.queryKey)?.isInvalidated).toBe(
        false,
      );
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reconciles just page one on a warm return without losing scrolled history', async () => {
    const { queryClient, fetchMock, wrapper } = harness;
    const { queryKey } = paginatedTraderPositionsOptions('open', trader);
    queryClient.setQueryData(queryKey, {
      pages: [createPositionsResponse({ positions: [] }), last],
      pageParams: [1, 3],
    });
    await invalidateTraderPositions(queryClient, trader);
    await prefetchTraderProfileData(queryClient, trader, true);
    fetchMock.mockClear();

    const { result } = renderHook(
      () => useTraderPositions(trader, { paginated: true }),
      { wrapper },
    );

    await waitFor(() =>
      expect(queryClient.getQueryData(queryKey)?.pages).toEqual([open, last]),
    );
    expect(result.current.openPositions).toEqual(last.positions);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])(
    'preserves usable data on transient failures and hides denied data (paginated: %s)',
    async (paginated) => {
      const { fetchMock, wrapper } = harness;
      const { result } = renderHook(
        () => useTraderPositions(trader, { paginated }),
        { wrapper },
      );
      await waitFor(() =>
        expect(result.current.openPositions).toEqual(open.positions),
      );
      fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));

      await act(async () => {
        await result.current.refetchOpen();
      });

      await waitFor(() => expect(result.current.openError).not.toBeNull());
      expect(result.current.error).toBe(result.current.openError);
      expect(result.current.closedError).toBeNull();
      expect(result.current.openPositions).toEqual(open.positions);
      fetchMock.mockResolvedValueOnce(jsonResponse({}, 403));
      await act(async () => {
        await result.current.refetchOpen();
      });
      await waitFor(() => expect(result.current.openPositions).toEqual([]));
      expect(result.current.closedPositions).toEqual(closed.positions);
    },
  );

  it.each([false, true])(
    'does not fetch an empty or disabled target (paginated: %s)',
    async (paginated) => {
      const { fetchMock, wrapper } = harness;
      const { result } = renderHook(
        () => useTraderPositions('', { paginated }),
        { wrapper },
      );
      const disabled = renderHook(
        () => useTraderPositions(trader, { enabled: false, paginated }),
        { wrapper },
      );

      await act(async () => {
        await result.current.refetch();
        await disabled.result.current.refetchOpen();
      });

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.openPositions).toEqual([]);
      expect(disabled.result.current.closedPositions).toEqual([]);
    },
  );
});
