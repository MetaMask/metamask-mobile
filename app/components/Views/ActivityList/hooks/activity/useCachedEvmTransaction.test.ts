import { renderHook } from '@testing-library/react-hooks';
import type { InfiniteData } from '@tanstack/react-query';
import type { V5MultiAccountTransactionsResponse } from '@metamask/core-backend';
import {
  activityQueryKey,
  useCachedEvmTransaction,
} from './useCachedEvmTransaction';

const mockGetQueriesData = jest.fn();

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => ({
    getQueriesData: mockGetQueriesData,
  }),
}));

describe('useCachedEvmTransaction', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns undefined for non-EVM chains', () => {
    const { result } = renderHook(() =>
      useCachedEvmTransaction({
        chainId: 'solana:mainnet',
        txHash: '0xabc',
      }),
    );

    expect(result.current).toBeUndefined();
    expect(mockGetQueriesData).not.toHaveBeenCalled();
  });

  it('returns a cached transaction from the activity list query cache', () => {
    const transaction = {
      tx: {
        chainId: 'eip155:1',
        id: '0xABC',
      },
    };
    mockGetQueriesData.mockReturnValue([
      [
        ['accounts', 'transactions', 'v5MultiAccount'],
        {
          pages: [{ data: [transaction] }],
        } as InfiniteData<V5MultiAccountTransactionsResponse>,
      ],
    ]);

    const { result } = renderHook(() =>
      useCachedEvmTransaction({
        chainId: 'eip155:1',
        txHash: '0xabc',
      }),
    );

    expect(mockGetQueriesData).toHaveBeenCalledWith({
      queryKey: activityQueryKey,
    });
    expect(result.current).toBe(transaction);
  });

  it('skips a cached row that has no v5 tx instead of throwing', () => {
    mockGetQueriesData.mockReturnValue([
      [
        ['accounts', 'transactions', 'v5MultiAccount'],
        {
          pages: [
            {
              data: [
                { hash: '0xabc' },
                { tx: { chainId: 'eip155:1', id: '0xdef' } },
              ],
            },
          ],
        } as unknown as InfiniteData<V5MultiAccountTransactionsResponse>,
      ],
    ]);

    const { result } = renderHook(() =>
      useCachedEvmTransaction({
        chainId: 'eip155:1',
        txHash: '0xdef',
      }),
    );

    expect(result.current).toEqual({
      tx: { chainId: 'eip155:1', id: '0xdef' },
    });
  });

  it('returns the first match for a duplicated chainId + hash, as the old scan did', () => {
    const first = { tx: { chainId: 'eip155:1', id: '0xABC' } };
    const duplicate = { tx: { chainId: 'eip155:1', id: '0xabc' } };
    mockGetQueriesData.mockReturnValue([
      [
        ['accounts', 'transactions', 'v5MultiAccount'],
        { pages: [{ data: [first, duplicate] }] },
      ],
    ]);

    const { result } = renderHook(() =>
      useCachedEvmTransaction({ chainId: 'eip155:1', txHash: '0xabc' }),
    );

    expect(result.current).toBe(first);
  });

  it('reuses one index across hooks reading the same cache entry', () => {
    // Two hooks resolve a row for the same list row (content + NFT image), so
    // the page flatten must not run once per hook mount.
    const data = {
      pages: [{ data: [{ tx: { chainId: 'eip155:1', id: '0xabc' } }] }],
    };
    mockGetQueriesData.mockReturnValue([
      [['accounts', 'transactions', 'v5MultiAccount'], data],
    ]);
    const flatMapSpy = jest.spyOn(data.pages, 'flatMap');

    const first = renderHook(() =>
      useCachedEvmTransaction({ chainId: 'eip155:1', txHash: '0xabc' }),
    );
    const second = renderHook(() =>
      useCachedEvmTransaction({ chainId: 'eip155:1', txHash: '0xabc' }),
    );

    expect(first.result.current).toBe(second.result.current);
    // No per-call array flattening is left; the WeakMap index is reused.
    expect(flatMapSpy).not.toHaveBeenCalled();
  });

  it('rebuilds the index when the cache entry object changes', () => {
    const oldData = {
      pages: [{ data: [{ tx: { chainId: 'eip155:1', id: '0xaaa' } }] }],
    };
    mockGetQueriesData.mockReturnValue([
      [['accounts', 'transactions', 'v5MultiAccount'], oldData],
    ]);

    const { result, rerender } = renderHook(() =>
      useCachedEvmTransaction({ chainId: 'eip155:1', txHash: '0xbbb' }),
    );
    expect(result.current).toBeUndefined();

    const newData = {
      pages: [{ data: [{ tx: { chainId: 'eip155:1', id: '0xbbb' } }] }],
    };
    mockGetQueriesData.mockReturnValue([
      [['accounts', 'transactions', 'v5MultiAccount'], newData],
    ]);

    rerender();

    expect(result.current).toEqual({
      tx: { chainId: 'eip155:1', id: '0xbbb' },
    });
  });
});
