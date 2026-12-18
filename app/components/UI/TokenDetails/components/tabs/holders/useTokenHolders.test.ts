import React from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { tokenHoldersOptions, type FeedItem } from '#app/core/Social';
import {
  clearSocialTestSession,
  createTokenHoldersPage,
  jsonResponse,
  resetSocialSession,
  setupSocialTestSession,
} from '#app/core/Social/testUtils';
import type { CaipAssetType } from '@metamask/utils';
import { useSelector } from 'react-redux';
import { useTokenHolders } from './useTokenHolders';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(() => true),
}));

const mockUseSelector = jest.mocked(useSelector);
const TOKEN_HOLDERS_FIXTURE = createTokenHoldersPage();
let mockFetchPage: jest.SpiedFunction<typeof fetch>;

const assetId: CaipAssetType =
  'eip155:1/erc20:0x6982508145454ce325ddbe47a25d4ec3d2311933';

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(QueryClientProvider, { client }, children);

/** A fixture row, optionally reshaped to exercise one field. */
const holder = (
  index: number,
  overrides: Partial<FeedItem> = {},
): FeedItem => ({
  ...TOKEN_HOLDERS_FIXTURE.items[index],
  ...overrides,
});

const page = (items: FeedItem[], hasMore = false): Response =>
  jsonResponse({
    items,
    pagination: { hasMore },
  });

const renderTokenHolders = (
  options: Parameters<typeof useTokenHolders>[0] = { assetId },
) => renderHook(() => useTokenHolders(options), { wrapper });

describe('useTokenHolders', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await setupSocialTestSession();
    resetSocialSession();
    client = new QueryClient();
    mockUseSelector.mockReturnValue(true);
    mockFetchPage = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(page(TOKEN_HOLDERS_FIXTURE.items));
  });

  afterEach(() => {
    cleanup();
    clearSocialTestSession();
    mockFetchPage.mockRestore();
    client.clear();
  });

  it('requests the holders of the asset it was given', async () => {
    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockFetchPage).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`/positions/${encodeURIComponent(assetId)}$`, 'u'),
      ),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('leaves exited positions out: a holders list is current holdings', async () => {
    mockFetchPage.mockResolvedValue(
      page([
        holder(0, { positionId: 'open-1', isOpen: true }),
        holder(1, { positionId: 'closed-1', isOpen: false }),
        holder(2, { positionId: 'open-2', isOpen: true }),
      ]),
    );

    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.rows.map((row) => row.core.positionId)).toStrictEqual(
      ['open-1', 'open-2'],
    );
  });

  it('keeps the order the route returned rather than re-sorting by value', async () => {
    mockFetchPage.mockResolvedValue(
      page([
        holder(0, { positionId: 'small', currentValueUSD: 10 }),
        holder(1, { positionId: 'large', currentValueUSD: 9_000_000 }),
      ]),
    );

    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.rows.map((row) => row.core.positionId)).toStrictEqual(
      ['small', 'large'],
    );
  });

  it('stays idle while the wallet is locked', () => {
    mockUseSelector.mockReturnValue(false);

    const { result } = renderTokenHolders();

    expect(mockFetchPage).not.toHaveBeenCalled();
    expect(result.current.rows).toStrictEqual([]);
    expect(result.current.isLoading).toBe(false);
  });

  it('stays idle while disabled', () => {
    const { result } = renderTokenHolders({ assetId, enabled: false });

    expect(mockFetchPage).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('reports a failed request without forwarding the server response', async () => {
    mockFetchPage.mockResolvedValue(
      jsonResponse({ message: 'private detail' }, 429),
    );

    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(result.current.error).not.toContain('private detail');
    expect(result.current.rows).toStrictEqual([]);
    expect(mockFetchPage).toHaveBeenCalledTimes(1);
  });

  it('does not offer another page once the route says there are no more', async () => {
    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('appends the next page and stops when the route says so', async () => {
    mockFetchPage
      .mockResolvedValueOnce(page([holder(0, { positionId: 'page-1' })], true))
      .mockResolvedValueOnce(page([holder(1, { positionId: 'page-2' })]));

    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    act(() => result.current.loadMore());

    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    expect(result.current.rows.map((row) => row.core.positionId)).toStrictEqual(
      ['page-1', 'page-2'],
    );
    expect(result.current.hasNextPage).toBe(false);
    expect(mockFetchPage).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(`${encodeURIComponent(assetId)}?page=2`),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('ignores loadMore when no page remains', async () => {
    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    act(() => result.current.loadMore());

    expect(mockFetchPage).toHaveBeenCalledTimes(1);
  });

  it('drops paged-in rows on refresh, so the list returns to the first page', async () => {
    mockFetchPage
      .mockResolvedValueOnce(page([holder(0, { positionId: 'page-1' })], true))
      .mockResolvedValueOnce(page([holder(1, { positionId: 'page-2' })]))
      .mockResolvedValue(page([holder(0, { positionId: 'page-1-again' })]));

    const { result } = renderTokenHolders();

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.rows).toHaveLength(2));

    await act(async () => {
      await result.current.refresh();
    });

    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(result.current.rows[0].core.positionId).toBe('page-1-again');
  });

  it('restarts at page one on refresh after the head was evicted', async () => {
    client.setQueryData(tokenHoldersOptions(assetId).queryKey, {
      pages: [TOKEN_HOLDERS_FIXTURE],
      pageParams: [8],
    });
    const { result } = renderHook(() => useTokenHolders({ assetId }), {
      wrapper,
    });

    await act(async () => result.current.refresh());

    expect(mockFetchPage).toHaveBeenCalledTimes(1);
    expect(mockFetchPage.mock.calls[0][0]).not.toContain('?page=');
    expect(
      client.getQueryData(tokenHoldersOptions(assetId).queryKey)?.pageParams,
    ).toEqual([1]);
  });
});
