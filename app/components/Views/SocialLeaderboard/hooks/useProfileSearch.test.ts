import type {
  ProfileSearchResult,
  SearchProfilesResponse,
} from '@metamask/profile-controller';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  useProfileSearch,
  type UseProfileSearchResult,
} from './useProfileSearch';

const mockSearchProfiles = jest.fn();

jest.mock('../ManageProfileView/hooks/useProfileController', () => ({
  useProfileController: (): { searchProfiles: typeof mockSearchProfiles } => ({
    searchProfiles: mockSearchProfiles,
  }),
}));

const profile = (id: string): ProfileSearchResult => ({
  profile_id: id,
  username: id,
  display_name: `Display ${id}`,
  avatar_url: null,
  verified: false,
});

const page = (
  ids: string[],
  nextCursor: string | null = null,
): SearchProfilesResponse => ({
  results: ids.map(profile),
  next_cursor: nextCursor,
});

interface Deferred<Value> {
  promise: Promise<Value>;
  resolve: (value: Value) => void;
  reject: (reason: unknown) => void;
}

const createDeferred = <Value>(): Deferred<Value> => {
  let resolve!: (value: Value) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

interface RenderedSearch {
  result: { current: UseProfileSearchResult };
  rerender: (props: { query: string }) => void;
  unmount: () => void;
}

const renderSearch = (initialQuery: string): RenderedSearch =>
  renderHook(({ query }) => useProfileSearch(query, { debounceMs: 0 }), {
    initialProps: { query: initialQuery },
  });

describe('useProfileSearch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchProfiles.mockResolvedValue(page([]));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not search for a query that is too short', async () => {
    const { result } = renderSearch('a');

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockSearchProfiles).not.toHaveBeenCalled();
    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.results).toEqual([]);
  });

  it('searches with the normalized query and returns the first page', async () => {
    mockSearchProfiles.mockResolvedValue(page(['alice', 'alicia'], 'cursor-1'));

    const { result } = renderSearch('  @Alice ');

    await waitFor(() => expect(result.current.results).toHaveLength(2));

    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);
    expect(mockSearchProfiles).toHaveBeenCalledWith({ query: 'alice' });
    expect(result.current.normalizedQuery).toBe('alice');
    expect(result.current.hasMore).toBe(true);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('treats a blank cursor as the last page', async () => {
    mockSearchProfiles.mockResolvedValue(page(['alice'], ''));

    const { result } = renderSearch('alice');

    await waitFor(() => expect(result.current.results).toHaveLength(1));

    expect(result.current.hasMore).toBe(false);
  });

  it('reports no more pages when next_cursor is null', async () => {
    mockSearchProfiles.mockResolvedValue(page(['alice']));

    const { result } = renderSearch('alice');

    await waitFor(() => expect(result.current.results).toHaveLength(1));

    expect(result.current.hasMore).toBe(false);
  });

  it('is loading until the first page resolves', async () => {
    const deferred = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles.mockReturnValue(deferred.promise);

    const { result } = renderSearch('alice');

    await waitFor(() => expect(result.current.isLoading).toBe(true));
    await waitFor(() => expect(mockSearchProfiles).toHaveBeenCalled());

    await act(async () => {
      deferred.resolve(page(['alice']));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.results).toHaveLength(1);
  });

  it('loads the next page with the cursor and appends without duplicates', async () => {
    mockSearchProfiles
      .mockResolvedValueOnce(page(['a1', 'a2'], 'cursor-1'))
      .mockResolvedValueOnce(page(['a2', 'a3']));

    const { result } = renderSearch('alice');
    await waitFor(() => expect(result.current.results).toHaveLength(2));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(mockSearchProfiles).toHaveBeenLastCalledWith({
      query: 'alice',
      cursor: 'cursor-1',
    });
    expect(result.current.results.map((r) => r.profile_id)).toEqual([
      'a1',
      'a2',
      'a3',
    ]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('ignores loadMore on the last page', async () => {
    mockSearchProfiles.mockResolvedValue(page(['a1']));

    const { result } = renderSearch('alice');
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);
  });

  it('does not request the same page twice while one is in flight', async () => {
    const deferred = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles
      .mockResolvedValueOnce(page(['a1'], 'cursor-1'))
      .mockReturnValueOnce(deferred.promise);

    const { result } = renderSearch('alice');
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    await act(async () => {
      // The first page stays pending so the second call can be ignored.
      result.current.loadMore().catch(() => undefined);
      await result.current.loadMore();
    });

    expect(mockSearchProfiles).toHaveBeenCalledTimes(2);
    expect(result.current.isLoadingMore).toBe(true);

    await act(async () => {
      deferred.resolve(page(['a2']));
    });

    expect(result.current.results).toHaveLength(2);
  });

  it('keeps loaded results and the cursor when loading more fails', async () => {
    mockSearchProfiles
      .mockResolvedValueOnce(page(['a1'], 'cursor-1'))
      .mockRejectedValueOnce(new Error('throttled'))
      .mockResolvedValueOnce(page(['a2']));

    const { result } = renderSearch('alice');
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.error?.message).toBe('throttled');
    expect(result.current.results).toHaveLength(1);
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.results).toHaveLength(2);
  });

  it('exposes an error when the first page fails and retries it', async () => {
    mockSearchProfiles
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page(['alice']));

    const { result } = renderSearch('alice');

    await waitFor(() => expect(result.current.error?.message).toBe('offline'));
    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(false);

    act(() => {
      result.current.retry();
    });

    await waitFor(() => expect(result.current.results).toHaveLength(1));
    expect(result.current.error).toBeNull();
  });

  it('wraps non-Error rejections', async () => {
    mockSearchProfiles.mockRejectedValueOnce('boom');

    const { result } = renderSearch('alice');

    await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));
    expect(result.current.error?.message).toBe('boom');
  });

  it('drops a slow response for a query that is no longer current', async () => {
    const slow = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce(page(['bob']));

    const { result, rerender } = renderSearch('alice');
    await waitFor(() => expect(mockSearchProfiles).toHaveBeenCalledTimes(1));

    rerender({ query: 'bob' });
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    await act(async () => {
      slow.resolve(page(['alice']));
    });

    expect(result.current.results.map((r) => r.profile_id)).toEqual(['bob']);
  });

  it('clears results when the query becomes too short', async () => {
    mockSearchProfiles.mockResolvedValue(page(['alice'], 'cursor-1'));

    const { result, rerender } = renderSearch('alice');
    await waitFor(() => expect(result.current.results).toHaveLength(1));

    rerender({ query: '' });

    await waitFor(() => expect(result.current.results).toEqual([]));
    expect(result.current.hasMore).toBe(false);
    expect(result.current.normalizedQuery).toBeNull();
  });

  it('does not search when disabled', async () => {
    const { result } = renderHook(() =>
      useProfileSearch('alice', { debounceMs: 0, enabled: false }),
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockSearchProfiles).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it('keeps the current results until a new query finishes debouncing', async () => {
    jest.useFakeTimers();
    mockSearchProfiles.mockResolvedValueOnce(page(['alice']));
    const { result, rerender } = renderHook(
      ({ query }) => useProfileSearch(query, { debounceMs: 300 }),
      { initialProps: { query: 'alice' } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.results.map((entry) => entry.profile_id)).toEqual([
      'alice',
    ]);

    const bobPage = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles.mockReturnValueOnce(bobPage.promise);
    rerender({ query: 'bob' });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.normalizedQuery).toBe('alice');
    expect(result.current.results.map((entry) => entry.profile_id)).toEqual([
      'alice',
    ]);

    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });

    expect(mockSearchProfiles).toHaveBeenLastCalledWith({ query: 'bob' });
    expect(result.current.normalizedQuery).toBe('bob');
    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      bobPage.resolve(page(['bob']));
    });

    expect(result.current.results.map((entry) => entry.profile_id)).toEqual([
      'bob',
    ]);
    expect(result.current.isLoading).toBe(false);
  });

  it('drops an in-flight page when the query is cleared', async () => {
    jest.useFakeTimers();
    const deferred = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles.mockReturnValue(deferred.promise);
    const { result, rerender } = renderHook(
      ({ query }) => useProfileSearch(query, { debounceMs: 300 }),
      { initialProps: { query: 'alice' } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);

    rerender({ query: '' });

    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.hasMore).toBe(false);

    await act(async () => {
      deferred.resolve(page(['alice'], 'cursor-1'));
      await Promise.resolve();
    });
    await act(async () => {
      jest.advanceTimersByTime(300);
    });

    expect(result.current.results).toEqual([]);
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);
  });

  it('does not revive a cleared query when a new one is typed before the debounce', async () => {
    jest.useFakeTimers();
    mockSearchProfiles.mockResolvedValueOnce(page(['alice']));
    const { result, rerender } = renderHook(
      ({ query }) => useProfileSearch(query, { debounceMs: 300 }),
      { initialProps: { query: 'alice' } },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);

    rerender({ query: '' });
    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(false);

    mockSearchProfiles.mockResolvedValueOnce(page(['bob']));
    rerender({ query: 'bob' });

    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.results).toEqual([]);
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(mockSearchProfiles).toHaveBeenCalledTimes(2);
    expect(mockSearchProfiles).toHaveBeenLastCalledWith({ query: 'bob' });
    expect(result.current.results.map((entry) => entry.profile_id)).toEqual([
      'bob',
    ]);
    expect(result.current.isLoading).toBe(false);
  });

  it('does not restore a disabled query when search is re-enabled with different text', async () => {
    jest.useFakeTimers();
    mockSearchProfiles.mockResolvedValueOnce(page(['alice']));
    const { result, rerender } = renderHook(
      ({ query, enabled }: { query: string; enabled: boolean }) =>
        useProfileSearch(query, { debounceMs: 300, enabled }),
      { initialProps: { query: 'alice', enabled: true } },
    );

    await act(async () => {
      await Promise.resolve();
    });

    rerender({ query: 'alice', enabled: false });
    expect(result.current.results).toEqual([]);
    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.isLoading).toBe(false);

    mockSearchProfiles.mockResolvedValueOnce(page(['bob']));
    rerender({ query: 'bob', enabled: true });

    expect(result.current.normalizedQuery).toBeNull();
    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);

    await act(async () => {
      jest.advanceTimersByTime(300);
      await Promise.resolve();
    });

    expect(mockSearchProfiles).toHaveBeenCalledTimes(2);
    expect(mockSearchProfiles).toHaveBeenLastCalledWith({ query: 'bob' });
    expect(result.current.normalizedQuery).toBe('bob');
  });

  it('is loading while the first valid query is debouncing', async () => {
    jest.useFakeTimers();
    mockSearchProfiles.mockResolvedValueOnce(page(['alice']));
    const { result, rerender } = renderHook(
      ({ query }) => useProfileSearch(query, { debounceMs: 300 }),
      { initialProps: { query: '' } },
    );

    expect(result.current.isLoading).toBe(false);
    expect(mockSearchProfiles).not.toHaveBeenCalled();

    rerender({ query: 'alice' });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.normalizedQuery).toBeNull();
    expect(result.current.results).toEqual([]);
    expect(mockSearchProfiles).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(299);
    });
    expect(mockSearchProfiles).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });

    expect(mockSearchProfiles).toHaveBeenCalledTimes(1);
    expect(mockSearchProfiles).toHaveBeenCalledWith({ query: 'alice' });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.results).toHaveLength(1);
  });

  it('ignores a response that arrives after unmount', async () => {
    const deferred = createDeferred<SearchProfilesResponse>();
    mockSearchProfiles.mockReturnValue(deferred.promise);

    const { unmount } = renderSearch('alice');
    await waitFor(() => expect(mockSearchProfiles).toHaveBeenCalled());

    unmount();

    await expect(
      act(async () => {
        deferred.resolve(page(['alice']));
      }),
    ).resolves.not.toThrow();
  });
});
