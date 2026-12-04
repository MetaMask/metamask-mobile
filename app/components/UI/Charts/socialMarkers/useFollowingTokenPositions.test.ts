import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { fetchFollowingTokenPositions } from './fetchFollowingTokenPositions';
import { useFollowingTokenPositions } from './useFollowingTokenPositions';
import { MAX_FOLLOWING_POSITIONS_PAGES } from './constants';
import type {
  FollowingPositionItem,
  FollowingTokenPositionsResponse,
} from './types';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => true),
}));

jest.mock('./fetchFollowingTokenPositions', () => ({
  fetchFollowingTokenPositions: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockFetch = jest.mocked(fetchFollowingTokenPositions);

const assetId = 'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';

const RESPONSE = {
  items: [],
  pagination: { hasMore: false },
} as FollowingTokenPositionsResponse;

const item = (
  profileId: string,
  positionId = `pos-${profileId}`,
): FollowingPositionItem =>
  ({
    positionId,
    actor: { profileId, address: `0x${profileId}`, name: profileId },
    trades: [],
  }) as unknown as FollowingPositionItem;

const page = (
  profileIds: string[],
  hasMore: boolean,
  nextPage?: number,
): FollowingTokenPositionsResponse => ({
  items: profileIds.map((id) => item(id)),
  pagination: { hasMore, ...(nextPage ? { nextPage } : {}) },
});

/** Serves `pages[n - 1]` for page n (page param defaults to 1). */
const servePages = (pages: FollowingTokenPositionsResponse[]): void => {
  mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) => {
    const response = pages[pageParam - 1];
    if (!response) throw new Error(`unexpected page ${pageParam}`);
    return response;
  });
};

/** Lets a would-be extra page start (and React flush) before asserting. */
const settle = async (): Promise<void> => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
};

const profileIdsOf = (
  data: FollowingTokenPositionsResponse | undefined,
): string[] => data?.items.map((i) => i.actor.profileId) ?? [];

const createWrapper = (): React.FC<{ children: React.ReactNode }> => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return ({ children }) =>
    React.createElement(QueryClientProvider, { client }, children);
};

const renderUseFollowingTokenPositions = (
  id: string = assetId,
  enabled = true,
): ReturnType<
  typeof renderHook<
    ReturnType<typeof useFollowingTokenPositions>,
    { hookEnabled: boolean }
  >
> =>
  renderHook(
    ({ hookEnabled }: { hookEnabled: boolean }) =>
      useFollowingTokenPositions(id, { enabled: hookEnabled }),
    { wrapper: createWrapper(), initialProps: { hookEnabled: enabled } },
  );

describe('useFollowingTokenPositions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseSelector.mockReturnValue(true);
    mockFetch.mockResolvedValue(RESPONSE);
  });

  it('fetches the first page for the asset with the query signal', async () => {
    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() => expect(result.current.data).toEqual(RESPONSE));
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith(assetId, expect.any(AbortSignal), 1);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('pages in the background until hasMore is false, growing data per page', async () => {
    let releasePage2: () => void = () => undefined;
    const page2Gate = new Promise<void>((resolve) => {
      releasePage2 = resolve;
    });
    const pages = [
      page(['a', 'b'], true, 2),
      page(['c'], true, 3),
      page(['d'], false),
    ];
    mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) => {
      if (pageParam === 2) await page2Gate;
      return pages[pageParam - 1];
    });

    const { result } = renderUseFollowingTokenPositions();

    // Page 1 is usable while page 2 is still in flight.
    await waitFor(() =>
      expect(profileIdsOf(result.current.data)).toEqual(['a', 'b']),
    );
    expect(result.current.isLoading).toBe(false);

    releasePage2();
    await waitFor(() =>
      expect(profileIdsOf(result.current.data)).toEqual(['a', 'b', 'c', 'd']),
    );
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls.map((call) => call[2])).toEqual([1, 2, 3]);
    mockFetch.mock.calls.forEach((call) =>
      expect(call[1]).toBeInstanceOf(AbortSignal),
    );
    expect(result.current.data?.pagination.hasMore).toBe(false);
  });

  it('falls back to pages.length + 1 when nextPage is missing', async () => {
    servePages([page(['a'], true), page(['b'], false)]);

    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() =>
      expect(profileIdsOf(result.current.data)).toEqual(['a', 'b']),
    );
    expect(mockFetch.mock.calls.map((call) => call[2])).toEqual([1, 2]);
  });

  it(`stops at ${MAX_FOLLOWING_POSITIONS_PAGES} pages even if the API reports more`, async () => {
    mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) =>
      page([`p${pageParam}`], true, pageParam + 1),
    );

    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() =>
      expect(result.current.data?.items).toHaveLength(
        MAX_FOLLOWING_POSITIONS_PAGES,
      ),
    );
    // Give a would-be extra page a chance to start.
    await settle();
    expect(mockFetch).toHaveBeenCalledTimes(MAX_FOLLOWING_POSITIONS_PAGES);
    expect(mockFetch).not.toHaveBeenCalledWith(
      assetId,
      expect.anything(),
      MAX_FOLLOWING_POSITIONS_PAGES + 1,
    );
  });

  it('dedupes traders repeated across pages, keeping the first occurrence', async () => {
    const pageOne = page(['a', 'b'], true, 2);
    const pageTwo: FollowingTokenPositionsResponse = {
      items: [item('b', 'pos-b-dup'), item('c')],
      pagination: { hasMore: false },
    };
    servePages([pageOne, pageTwo]);

    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() =>
      expect(profileIdsOf(result.current.data)).toEqual(['a', 'b', 'c']),
    );
    expect(result.current.data?.items[1].positionId).toBe('pos-b');
  });

  it('keeps page 1 and stops paging when page 2 fails', async () => {
    mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) => {
      if (pageParam === 1) return page(['a'], true, 2);
      throw new Error(
        'Following token positions request failed with status 500',
      );
    });

    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    await settle();

    expect(profileIdsOf(result.current.data)).toEqual(['a']);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('stops paging once disabled', async () => {
    let releasePage2: () => void = () => undefined;
    const page2Gate = new Promise<void>((resolve) => {
      releasePage2 = resolve;
    });
    mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) => {
      if (pageParam === 2) await page2Gate;
      return page([`p${pageParam}`], true, pageParam + 1);
    });

    const { result, rerender } = renderUseFollowingTokenPositions();
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));

    rerender({ hookEnabled: false });
    await act(async () => {
      releasePage2();
    });
    await settle();

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(result.current.data).toBeUndefined();
  });

  it('stops at the caller-supplied maxPages', async () => {
    mockFetch.mockImplementation(async (_id, _signal, pageParam = 1) =>
      page([`p${pageParam}`], true, pageParam + 1),
    );

    const { result } = renderHook(
      () => useFollowingTokenPositions(assetId, { maxPages: 1 }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.data?.items).toHaveLength(1));
    await settle();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('sends no request when canFetch is false (offline)', async () => {
    const { result } = renderHook(
      () => useFollowingTokenPositions(assetId, { canFetch: false }),
      { wrapper: createWrapper() },
    );
    await settle();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('does not fetch when disabled by the caller', () => {
    const { result } = renderUseFollowingTokenPositions(assetId, false);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
    expect(result.current.isLoading).toBe(false);
  });

  it('does not fetch while the wallet is locked', () => {
    mockUseSelector.mockReturnValue(false);

    const { result } = renderUseFollowingTokenPositions();

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.current.data).toBeUndefined();
  });

  it('does not fetch without an asset id', () => {
    renderUseFollowingTokenPositions('');

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('surfaces the error and no data when the first page fails', async () => {
    const failure = new Error('boom');
    mockFetch.mockRejectedValue(failure);

    const { result } = renderUseFollowingTokenPositions();

    await waitFor(() => expect(result.current.error).toBe(failure));
    expect(result.current.data).toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
