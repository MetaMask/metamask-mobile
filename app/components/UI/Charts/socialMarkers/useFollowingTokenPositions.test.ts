import React from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createDeferredPromise } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { type LargestPositionsResponse } from '#app/core/Social';
import {
  resetSocialSession,
  clearSocialTestSession,
  createFeedActor,
  createTraderFeedItem,
  jsonResponse,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import {
  useFollowingTokenPositions,
  type UseFollowingTokenPositionsOptions,
} from './useFollowingTokenPositions';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));

const assetId = 'eip155:8453/erc20:0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const page = (
  profileId: string,
  hasMore = false,
): LargestPositionsResponse => ({
  items: [createTraderFeedItem({ actor: createFeedActor({ profileId }) })],
  pagination: { hasMore },
});

describe('useFollowingTokenPositions', () => {
  let client: QueryClient;
  let fetchMock: jest.SpiedFunction<typeof fetch>;

  const render = (
    initialProps: UseFollowingTokenPositionsOptions = {},
    id = assetId,
  ) =>
    renderHook(
      (props: UseFollowingTokenPositionsOptions) =>
        useFollowingTokenPositions(id, props),
      {
        initialProps,
        wrapper: ({ children }) =>
          React.createElement(QueryClientProvider, { client }, children),
      },
    );

  beforeEach(async () => {
    await setupSocialTestSession();
    jest.mocked(useSelector).mockReturnValue(true);
    client = new QueryClient();
    fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        if (typeof input !== 'string') throw new Error('Expected a URL string');
        const number = new URL(input).searchParams.get('page') ?? '1';
        return jsonResponse(page(number, true));
      });
  });

  afterEach(() => {
    cleanup();
    fetchMock.mockRestore();
    clearSocialTestSession();
    client.clear();
  });

  it('renders the first page while the next is pending and stops at the last page', async () => {
    const next = createDeferredPromise<Response>();
    fetchMock
      .mockResolvedValueOnce(jsonResponse(page('a', true)))
      .mockReturnValueOnce(next.promise);

    const { result } = render();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(result.current.data).toEqual(page('a', true));
    expect(result.current.isLoading).toBe(false);
    await act(async () => next.resolve(jsonResponse(page('b'))));

    await waitFor(() =>
      expect(
        result.current.data?.items.map((item) => item.actor.profileId),
      ).toEqual(['a', 'b']),
    );
    expect(result.current.data?.pagination.hasMore).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    { maxPages: 1, expected: 1 },
    { maxPages: 5, expected: 5 },
    { maxPages: undefined, expected: 25 },
  ])(
    'stops at $expected pages for device cap $maxPages',
    async ({ maxPages, expected }) => {
      const { result } = render({ maxPages });

      await waitFor(() =>
        expect(result.current.data?.items).toHaveLength(expected),
      );

      expect(fetchMock).toHaveBeenCalledTimes(expected);
    },
  );

  it('retains loaded positions after a later page fails and stops paging', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(page('a', true)))
      .mockResolvedValue(jsonResponse({}, 429));

    const { result } = render();

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ httpStatus: 429 }),
    );
    expect(result.current.data).toEqual(page('a', true));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [429, ['1', '2'], 3],
    [403, undefined, 2],
  ] as const)(
    'respects marker access when the page budget grows after a %i refresh error',
    async (status, expectedProfiles, requests) => {
      const { result, rerender } = render({ maxPages: 1 });
      await waitFor(() => expect(result.current.data).toEqual(page('1', true)));
      fetchMock.mockResolvedValueOnce(jsonResponse({}, status));
      await act(async () => client.refetchQueries());
      await waitFor(() =>
        expect(result.current.error).toMatchObject({ httpStatus: status }),
      );

      rerender({ maxPages: 2 });

      await waitFor(() =>
        expect(
          result.current.data?.items.map((item) => item.actor.profileId),
        ).toEqual(expectedProfiles),
      );
      expect(fetchMock).toHaveBeenCalledTimes(requests);
    },
  );

  it('shows no markers when the first page fails', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 429));

    const { result } = render();

    await waitFor(() =>
      expect(result.current.error).toMatchObject({ httpStatus: 429 }),
    );
    expect(result.current.data).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps cached markers offline, but hides them while disabled', async () => {
    const { result, rerender } = render({ maxPages: 1 });
    await waitFor(() => expect(result.current.data).toEqual(page('1', true)));

    rerender({ canFetch: false });
    expect(result.current.data).toEqual(page('1', true));
    rerender({ enabled: false });

    expect(result.current.data).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['disabled', 'signed out'])(
    'stops the auto-pager when %s during a request',
    async (condition) => {
      const next = createDeferredPromise<Response>();
      fetchMock
        .mockResolvedValueOnce(jsonResponse(page('a', true)))
        .mockReturnValueOnce(next.promise);
      const { result, rerender } = render();
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

      if (condition === 'signed out') {
        act(resetSocialSession);
      } else {
        rerender({ enabled: false });
      }
      await act(async () => next.resolve(jsonResponse(page('b', true))));

      await waitFor(() => expect(client.isFetching()).toBe(0));
      expect(result.current.data).toBeUndefined();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it.each(['locked', 'signed out', 'offline', 'disabled', 'missing asset'])(
    'does not send a request when %s',
    (condition) => {
      if (condition === 'locked')
        jest.mocked(useSelector).mockReturnValue(false);
      if (condition === 'signed out') resetSocialSession();

      const { result } = render(
        {
          enabled: condition !== 'disabled',
          canFetch: condition !== 'offline',
        },
        condition === 'missing asset' ? '' : assetId,
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(result.current.data).toBeUndefined();
      expect(result.current.isLoading).toBe(false);
    },
  );
});
