import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { createOpening } from '../../testUtils/packPartnerFixtures';
import { AppState, type AppStateStatus } from 'react-native';
import { act } from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { __setMockNetInfo } from '../../../../../__mocks__/@react-native-community/netinfo';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import type {
  OpenedPack,
  RecentOpeningsRequest,
} from '../../services/clients/CollectiblesApi.types';
import {
  renderHookWithQueryClient,
  type DataHookResult,
} from '../../testUtils/renderPackPartnerHook';
import {
  useCollectiblesOpenings,
  type CollectiblesOpeningsOptions,
} from './useCollectiblesOpenings';

// Fake timers belong here: CV tests cover content/navigation, not polling clocks.
const initialAppState = Object.getOwnPropertyDescriptor(
  AppState,
  'currentState',
);
const read = jest.fn<Promise<OpenedPack[]>, unknown[]>();
const call = jest.fn(async (action: string, ...params: unknown[]) =>
  action === 'CollectiblesApiDataService:getPacks'
    ? { items: await read(...params), nextCursor: null }
    : null,
);
const opening = (n: number): OpenedPack =>
  createOpening({
    packId: String(n),
    opening: { occurredAt: new Date(n).toISOString(), transactionId: null },
  });
const wins = (...values: number[]): OpenedPack[] => values.map(opening);
let onAppState: (status: AppStateStatus) => void;
const remove = jest.fn();
const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};
const renderFeed = (
  filters: RecentOpeningsRequest = {},
  options: CollectiblesOpeningsOptions = {},
): DataHookResult<ReturnType<typeof useCollectiblesOpenings>> & {
  props: {
    filters: RecentOpeningsRequest;
    options: CollectiblesOpeningsOptions;
  };
} => {
  const props = { filters, options };
  const queryClient = createUIQueryClient(
    ['CollectiblesApiDataService'],
    { call, subscribe: jest.fn(), unsubscribe: jest.fn() },
    { defaultOptions: { queries: { gcTime: Infinity, retry: false } } },
  );
  const hook = renderHookWithQueryClient(
    () => useCollectiblesOpenings(props.filters, props.options),
    { queryClient },
  );
  return { ...hook, props };
};
const loaded = async (
  filters?: RecentOpeningsRequest,
  options?: CollectiblesOpeningsOptions,
): Promise<ReturnType<typeof renderFeed>> => {
  const hook = renderFeed(filters, options);
  // Flush query notifications without advancing the polling clock.
  await advance(0);
  expect(hook.result.current.data).toBeDefined();
  return hook;
};

describe('useCollectiblesOpenings polling contract', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    read.mockReset().mockResolvedValue(wins(2, 1));
    call.mockClear();
    remove.mockClear();
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'active',
    });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        onAppState = listener;
        return { remove };
      });
    __setMockNetInfo({
      type: 'wifi',
      isInternetReachable: true,
    });
  });
  afterEach(() => {
    if (initialAppState)
      Object.defineProperty(AppState, 'currentState', initialAppState);
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('shows the initial snapshot immediately, newest first, capped at twenty', async () => {
    read.mockResolvedValue(Array.from({ length: 25 }, (_, n) => opening(n)));

    const { result } = await loaded();

    expect(result.current.data?.map(({ packId }) => packId)).toEqual(
      Array.from({ length: 20 }, (_, n) => String(24 - n)),
    );
    expect(call).toHaveBeenCalledWith(
      'CollectiblesApiDataService:getPacks',
      collectiblesQueryScope(),
      { limit: 20, sort: 'openedAt', order: 'desc' },
    );
  });

  it('keeps the last observation when the initial snapshot repeats an opening', async () => {
    const previous = opening(1);
    const latest = {
      ...previous,
      card: { ...previous.card, insuredValue: '42000000' },
    };
    read.mockResolvedValue([previous, latest]);

    const { result } = await loaded();

    expect(result.current.data).toEqual([latest]);
  });

  it('keeps separate openings of the same card', async () => {
    const first = opening(1);
    const second = { ...opening(2), card: first.card };
    read.mockResolvedValue([first, second]);

    const { result } = await loaded();

    expect(result.current.data).toEqual([second, first]);
  });

  it('leaves the API snapshot unchanged when sorting and limiting the feed', async () => {
    const snapshot = wins(1, 3, 2);
    Object.freeze(snapshot);
    read.mockResolvedValue(snapshot);

    const { result } = await loaded({}, { listLimit: 2 });

    expect(result.current.data).toEqual(wins(3, 2));
    expect(snapshot).toEqual(wins(1, 3, 2));
  });

  it('polls each second and inserts at most one queued opening per second', async () => {
    const { result } = await loaded();
    read.mockResolvedValue(wins(5, 4, 3, 2, 1));

    await advance(1_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.pendingCount).toBe(3);
    await advance(1_000);

    expect(result.current.data).toEqual(wins(3, 2, 1));
    expect(result.current.pendingCount).toBe(2);
  });

  it('continues polling while paused and resumes without inserting a burst', async () => {
    const { result } = await loaded();
    act(() => result.current.pause());
    read.mockResolvedValue(wins(5, 4, 3, 2, 1));

    await advance(4_000);
    expect(read).toHaveBeenCalledTimes(5);
    expect(result.current.data).toEqual(wins(2, 1));
    expect(result.current.pendingCount).toBe(3);
    act(() => result.current.resume());
    await advance(999);
    expect(result.current.data).toEqual(wins(2, 1));
    await advance(1);

    expect(result.current.data).toEqual(wins(3, 2, 1));
  });

  it('queues openings without moving the feed while a screen reader is active', async () => {
    const { props, rerender, result } = await loaded(
      {},
      { pauseInsertion: true },
    );
    read.mockResolvedValue(wins(3, 2, 1));

    await advance(2_000);

    expect(read).toHaveBeenCalledTimes(3);
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.data).toEqual(wins(2, 1));

    props.options.pauseInsertion = false;
    rerender({});
    await advance(1_000);

    expect(result.current.data).toEqual(wins(3, 2, 1));
  });

  it('overrides the list bound and both intervals independently', async () => {
    const { result } = await loaded(
      {},
      { listLimit: 2, pollIntervalMs: 500, insertIntervalMs: 2_000 },
    );
    read.mockResolvedValue(wins(7, 6, 5, 4, 3, 2, 1));

    await advance(1_500);
    expect(read).toHaveBeenCalledTimes(4);
    expect(result.current.pendingCount).toBe(2);
    expect(result.current.data).toEqual(wins(2, 1));
    await advance(500);

    expect(result.current.data).toEqual(wins(6, 2));
    expect(call).toHaveBeenCalledWith(
      'CollectiblesApiDataService:getPacks',
      collectiblesQueryScope(),
      { limit: 2, sort: 'openedAt', order: 'desc' },
    );
  });

  it('does not enqueue duplicates or replay discarded older openings', async () => {
    const { result } = await loaded({}, { listLimit: 2 });
    read.mockResolvedValue(wins(5, 4, 3, 2));
    await advance(4_000);

    read.mockResolvedValue(wins(4, 3, 2, 1));
    await advance(3_000);

    expect(result.current.data).toEqual(wins(5, 4));
    expect(result.current.pendingCount).toBe(0);
  });

  it('populates an empty feed while screen-reader insertion is paused', async () => {
    read.mockResolvedValue([]);
    const { result } = await loaded({}, { pauseInsertion: true });
    expect(result.current.data).toEqual([]);
    read.mockResolvedValue(wins(2, 1));

    // Include the query notification scheduled by the poll.
    await advance(1_001);

    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.data).toEqual(wins(2, 1));
    expect(result.current.pendingCount).toBe(0);
    expect(result.current.isPaused).toBe(true);
  });

  it('forwards every filter and count without inventing an API sort option', async () => {
    const filters = {
      packType: 'pokemon_50',
      from: '2026-11-01T00:00:00Z',
      to: '2026-11-05T00:00:00Z',
      rarity: 'epic' as const,
      limit: 42,
      cursor: 'next',
      category: 'pokemon',
    };

    await loaded(filters);

    expect(call).toHaveBeenCalledWith(
      'CollectiblesApiDataService:getPacks',
      collectiblesQueryScope(),
      { ...filters, sort: 'openedAt', order: 'desc' },
    );
  });

  it('keeps the feed on equivalent filters but resets it when the filters change', async () => {
    const { props, rerender, result } = await loaded({ packType: 'a' });
    act(() => result.current.pause());
    props.filters = { packType: 'a' };
    rerender({});
    expect(result.current.isPaused).toBe(true);
    read.mockResolvedValue(wins(9));

    props.filters = { packType: 'b' };
    rerender({});
    await advance(0);
    expect(result.current.data).toEqual(wins(9));

    expect(result.current.isPaused).toBe(false);
    expect(result.current.pendingCount).toBe(0);
  });

  it('does not restore a previous filter insertion pause on return', async () => {
    const { props, result, rerender } = await loaded({ packType: 'a' });
    act(() => result.current.pause());
    props.filters = { packType: 'b' };
    rerender({});

    props.filters = { packType: 'a' };
    rerender({});

    expect(result.current.isPaused).toBe(false);
  });

  it('ignores an in-flight snapshot while disabled', async () => {
    const { props, result, rerender } = await loaded();
    let resolve: (data: OpenedPack[]) => void = () => undefined;
    read.mockImplementationOnce(
      async () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    await advance(1000);
    props.options.enabled = false;
    rerender({});

    await act(async () => resolve(wins(3, 2, 1)));
    await advance(2000);

    expect(result.current.data).toEqual(wins(2, 1));
    expect(result.current.pendingCount).toBe(0);
  });

  it('continues polling when connectivity is unknown', async () => {
    const { rerender } = await loaded();
    act(() => __setMockNetInfo({ type: 'unknown', isInternetReachable: null }));
    rerender({});

    await advance(1000);

    expect(read).toHaveBeenCalledTimes(2);
  });

  it('ignores a late response from a previous filter', async () => {
    let resolveOld: (data: OpenedPack[]) => void = () => undefined;
    read.mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const { props, rerender, result } = renderFeed({ packType: 'old' });
    await advance(0);
    expect(read).toHaveBeenCalledTimes(1);
    props.filters = { packType: 'new' };
    read.mockResolvedValue(wins(9));
    rerender({});
    await advance(0);
    expect(result.current.data).toEqual(wins(9));

    await act(async () => resolveOld(wins(1)));
    await advance(2_000);

    expect(result.current.data).toEqual(wins(9));
  });

  it.each(['disabled', 'background', 'offline', 'unmounted'] as const)(
    'stops polling and insertions when %s',
    async (reason) => {
      const { props, rerender, result, unmount } = await loaded();
      read.mockResolvedValue(wins(3, 2, 1));
      await advance(1_000);
      if (reason === 'disabled') {
        props.options.enabled = false;
        rerender({});
      }
      if (reason === 'background') act(() => onAppState('background'));
      if (reason === 'offline')
        act(() =>
          __setMockNetInfo({
            type: 'none',
            isInternetReachable: false,
          }),
        );
      if (reason === 'offline') rerender({});
      if (reason === 'unmounted') unmount();
      const reads = read.mock.calls.length;

      await advance(5_000);

      expect(read).toHaveBeenCalledTimes(reads);
      if (reason !== 'unmounted')
        expect(result.current.data).toEqual(wins(2, 1));
      else expect(remove).toHaveBeenCalledTimes(1);
    },
  );

  it('does not read on mount in the background', async () => {
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      value: 'background',
    });
    renderFeed();

    await advance(5_000);

    expect(read).not.toHaveBeenCalled();
  });

  it('resumes polling on foreground and preserves the insertion pause', async () => {
    const { result } = await loaded();
    act(() => {
      result.current.pause();
      onAppState('background');
    });
    read.mockResolvedValue(wins(3, 2, 1));

    act(() => onAppState('active'));
    await advance(2_000);

    expect(result.current.data).toEqual(wins(2, 1));
    expect(result.current.pendingCount).toBe(1);
  });

  it('does not overlap slow reads', async () => {
    read.mockReturnValue(new Promise(() => undefined));
    renderFeed();

    await advance(5_000);

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('keeps displayed cards when a refresh fails', async () => {
    const { result } = await loaded();
    read.mockRejectedValue(new Error('offline'));

    await advance(2_000);

    expect(result.current.data).toEqual(wins(2, 1));
  });

  it('stops polling, insertion and manual refresh while locked', async () => {
    const { result, store } = await loaded();
    const harness = createEngineStateHarness(store, 'KeyringController');
    const keyring = store.getState().engine.backgroundState.KeyringController;
    read.mockResolvedValue(wins(3, 2, 1));
    await advance(1000);

    try {
      act(() => harness.publish({ ...keyring, isUnlocked: false }));
      const calls = read.mock.calls.length;
      act(() => result.current.refresh());
      await advance(5000);

      expect(read).toHaveBeenCalledTimes(calls);
      expect(result.current.data).toEqual(wins(2, 1));
    } finally {
      harness.cleanup();
    }
  });

  it('refreshes explicitly without waiting for the polling interval', async () => {
    const { result } = await loaded();
    read.mockResolvedValue(wins(3, 2, 1));

    act(() => result.current.refresh());
    await advance(0);
    expect(result.current.pendingCount).toBe(1);

    expect(read).toHaveBeenCalledTimes(2);
    expect(result.current.data).toEqual(wins(2, 1));
  });

  it('starts a new visit with a fresh snapshot instead of replaying cached openings', async () => {
    const first = await loaded();
    first.unmount();
    read.mockResolvedValue(wins(9, 8));

    const second = renderHookWithQueryClient(() => useCollectiblesOpenings(), {
      queryClient: first.queryClient,
    });
    expect(second.result.current.data).toBeUndefined();
    expect(second.result.current.isPending).toBe(true);
    await advance(0);
    expect(second.result.current.data).toEqual(wins(9, 8));

    expect(second.result.current.pendingCount).toBe(0);
  });

  it('does not show a previous visit snapshot when the initial refresh fails', async () => {
    const first = await loaded();
    first.unmount();
    read.mockRejectedValue(new Error('Network unavailable'));

    const second = renderHookWithQueryClient(() => useCollectiblesOpenings(), {
      queryClient: first.queryClient,
    });
    await advance(0);
    expect(second.result.current.isError).toBe(true);

    expect(second.result.current.data).toBeUndefined();
    expect(second.result.current.isPending).toBe(false);
  });
});
