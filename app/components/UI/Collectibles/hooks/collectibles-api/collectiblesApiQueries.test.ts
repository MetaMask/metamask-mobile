import { focusManager, onlineManager } from '@tanstack/react-query';
import { createEngineStateHarness } from '../../../../../../tests/component-view/helpers/createEngineStateHarness';
import { useCollectiblesCardStats } from './useCollectiblesCardStats';
import { useCollectiblesPack } from './useCollectiblesPack';
import { useCollectiblesPackCategories } from './useCollectiblesPackCategories';
import { useCollectiblesPackType } from './useCollectiblesPackType';
import { useCollectiblesPackTypeStats } from './useCollectiblesPackTypeStats';
import { useCollectiblesPackTypes } from './useCollectiblesPackTypes';
import { useCollectiblesWalletCardsBalance } from './useCollectiblesWalletCardsBalance';
import { useCollectiblesWalletLeaderboard } from './useCollectiblesWalletLeaderboard';
import { useCollectiblesWalletStats } from './useCollectiblesWalletStats';
import { useCollectiblesWalletsStats } from './useCollectiblesWalletsStats';
import { useCollectiblesPackTypeCards } from './useCollectiblesPackTypeCards';
import type { CollectiblesQueryOptions } from './collectiblesApiQuery.types';
import { createCard } from '../../testUtils/packPartnerFixtures';
import { COLLECTIBLES_API_SCOPE } from '../../services/clients/collectiblesApiScope';
import { act, waitFor } from '@testing-library/react-native';
import { createUIQueryClient } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import {
  renderHookWithQueryClient,
  createTestState,
  type DataHookResult,
} from '../../testUtils/renderPackPartnerHook';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import { useCollectiblesPacks } from './useCollectiblesPacks';
import { useCollectiblesWalletsPokedex } from './useCollectiblesWalletsPokedex';
import { useCollectiblesWalletPacks } from './useCollectiblesWalletPacks';
import { useCollectiblesWalletCards } from './useCollectiblesWalletCards';
import { useCollectiblesCard } from './useCollectiblesCard';

jest.mock('../../../../../hooks/useNetworkTier');
jest.mock('../../providers/pack-partner/hooks/usePackPartnerAccount', () => ({
  usePackPartnerAccount: (): { address: string } => ({ address: 'viewer' }),
}));
jest.mock('../../../../../core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));

// Contract fallback: these generic query options are not all consumed by a screen yet.
// Real-service/HTTP and snapshot behavior is covered in CollectiblesReads.integration.test.
const read = jest.fn<Promise<unknown>, unknown[]>();
const setup = <HookResult>(
  useRead: () => HookResult,
  isUnlocked = true,
): DataHookResult<HookResult> =>
  renderHookWithQueryClient(useRead, {
    state: createTestState({ isUnlocked }),
    queryClient: createUIQueryClient(
      ['CollectiblesApiDataService'],
      { call: read, subscribe: jest.fn(), unsubscribe: jest.fn() },
      { defaultOptions: { queries: { retry: false, gcTime: Infinity } } },
    ),
  });

beforeEach(() => {
  read.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  jest.mocked(useNetworkTier).mockReturnValue(null);
});

it('forwards every public packs filter without choosing an ordering for the screen', async () => {
  const request = {
    sort: 'openedAt',
    order: 'asc',
    cursor: 'older',
    limit: 7,
    packType: 'pack_partner:pokemon_25',
    text: 'Pika',
    category: 'pokemon',
    rarity: 'epic',
    from: '2026-11-01T00:00:00Z',
    to: '2026-11-08T00:00:00Z',
  } as const;

  const { result } = setup(() => useCollectiblesPacks(request));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPacks',
    collectiblesQueryScope(),
    request,
  );
  expect(result.current.data).toEqual({ items: [], nextCursor: null });
});

it('passes all requested recipient accounts to the Pokédex', async () => {
  const request = {
    accounts: [
      { namespace: 'solana' as const, address: 'alice' },
      { namespace: 'solana' as const, address: 'bob' },
    ],
    generation: 2,
  };
  read.mockResolvedValue({ entries: [], completedCount: 0, totalCount: 100 });

  const { result } = setup(() => useCollectiblesWalletsPokedex(request));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getWalletsPokedex',
    collectiblesQueryScope(),
    request,
  );
});

it('keeps history filters when requesting the next cursor page', async () => {
  const request = {
    account: { namespace: 'solana' as const, address: 'alice' },
    limit: 3,
    category: 'pokemon',
    status: 'opened' as const,
    cursor: 'start',
  };
  read
    .mockResolvedValueOnce({ items: [], nextCursor: 'next' })
    .mockResolvedValue({ items: [], nextCursor: null });
  const { result } = setup(() => useCollectiblesWalletPacks(request));
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));

  await act(async () => {
    await result.current.fetchNextPage();
  });

  expect(read).toHaveBeenLastCalledWith(
    'CollectiblesApiDataService:getWalletPacks',
    collectiblesQueryScope(),
    request,
    'next',
  );
});

it('isolates filtered holdings from the complete collection query', async () => {
  const { result } = setup(() =>
    useCollectiblesWalletCards('another-wallet', {
      text: 'Pika',
      category: 'pokemon',
    }),
  );

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getWalletCards',
    expect.any(String),
    { address: 'another-wallet', text: 'Pika', category: 'pokemon' },
  );
});

it('forwards the public card offer option independently of ownership', async () => {
  const { result } = setup(() => useCollectiblesCard('card', true));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getCard',
    expect.any(String),
    { cardId: 'card', includeOffer: true },
  );
});

it('does not request a disabled read', () => {
  setup(() =>
    useCollectiblesPacks({ sort: 'insuredValue' }, { enabled: false }),
  );

  expect(read).not.toHaveBeenCalled();
});

const readCases = [
  {
    method: 'getCardStats',
    request: { cardId: 'card' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesCardStats> =>
      useCollectiblesCardStats({ cardId: 'card' }, options),
  },
  {
    method: 'getPack',
    request: { packId: 'pack' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesPack> =>
      useCollectiblesPack({ packId: 'pack' }, options),
  },
  {
    method: 'getPackType',
    request: { packType: 'pack_partner:onepiece_50' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesPackType> =>
      useCollectiblesPackType('pack_partner:onepiece_50', options),
  },
  {
    method: 'getPackTypeStats',
    request: { packType: 'pack_partner:pokemon_25', window: '24h' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesPackTypeStats> =>
      useCollectiblesPackTypeStats(
        { packType: 'pack_partner:pokemon_25', window: '24h' },
        options,
      ),
  },
  {
    method: 'getWalletStats',
    request: { address: 'alice' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesWalletStats> =>
      useCollectiblesWalletStats({ address: 'alice' }, options),
  },
  {
    method: 'getWalletLeaderboard',
    request: { sort: 'epic', limit: 3, cursor: 'next' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesWalletLeaderboard> =>
      useCollectiblesWalletLeaderboard(
        { sort: 'epic', limit: 3, cursor: 'next' },
        options,
      ),
  },
  {
    method: 'getWalletsStats',
    request: { accounts: [{ namespace: 'solana', address: 'alice' }] },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesWalletsStats> =>
      useCollectiblesWalletsStats(
        { accounts: [{ namespace: 'solana', address: 'alice' }] },
        options,
      ),
  },
  {
    method: 'getPackCategories',
    request: undefined,
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesPackCategories> =>
      useCollectiblesPackCategories(options),
  },
  {
    method: 'getPackTypes',
    request: { sort: 'epicRatio', order: 'desc', category: 'pokemon' },
    useRead: (
      options?: CollectiblesQueryOptions,
    ): ReturnType<typeof useCollectiblesPackTypes> =>
      useCollectiblesPackTypes(
        { sort: 'epicRatio', order: 'desc', category: 'pokemon' },
        options,
      ),
  },
];

describe.each(readCases)(
  '$method query contract',
  ({ method, request, useRead }) => {
    it('forwards the requested filters to the data service', async () => {
      const { result } = setup(() => useRead());

      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(read).toHaveBeenCalledWith(
        `CollectiblesApiDataService:${method}`,
        collectiblesQueryScope(),
        request,
      );
      expect(result.current.data).toEqual({ items: [], nextCursor: null });
    });

    it('does not fetch when the caller disables the query', () => {
      setup(() => useRead({ enabled: false }));

      expect(read).not.toHaveBeenCalled();
    });

    it('does not fetch while offline', () => {
      jest.mocked(useNetworkTier).mockReturnValue('NONE');

      setup(() => useRead());

      expect(read).not.toHaveBeenCalled();
    });
  },
);

it('requests the unfiltered catalogue when no options are supplied', async () => {
  const { result } = setup(() => useCollectiblesPackTypes());

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPackTypes',
    collectiblesQueryScope(),
    {},
  );
});

it('shows the cached catalogue when the screen mounts again', async () => {
  const first = setup(() => useCollectiblesPackTypes());
  await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
  first.unmount();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  const { result } = renderHookWithQueryClient(
    () => useCollectiblesPackTypes(),
    { queryClient: first.queryClient },
  );

  expect(result.current.data).toEqual({ items: [], nextCursor: null });
});

it('reads the last collection balance through the service while offline', async () => {
  jest.mocked(useNetworkTier).mockReturnValue('NONE');
  read.mockResolvedValue({ totalValueUsd: '120' });

  const { result } = setup(() => useCollectiblesWalletCardsBalance('alice'));

  await waitFor(() =>
    expect(result.current.data).toEqual({ totalValueUsd: '120' }),
  );
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getWalletCardsBalance',
    COLLECTIBLES_API_SCOPE,
    { address: 'alice' },
  );
});

it('does not read a disabled collection balance', () => {
  setup(() => useCollectiblesWalletCardsBalance('alice', { enabled: false }));

  expect(read).not.toHaveBeenCalled();
});

it('deduplicates pool cards across cursor pages', async () => {
  const first = createCard({ cardId: 'first' });
  const second = createCard({ cardId: 'second' });
  read
    .mockResolvedValueOnce({ items: [first], nextCursor: 'next' })
    .mockResolvedValue({ items: [first, second], nextCursor: null });
  const { result } = setup(() =>
    useCollectiblesPackTypeCards('pack_partner:pokemon_25', {
      limit: 2,
      cursor: 'start',
    }),
  );
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));

  await act(async () => {
    await result.current.fetchNextPage();
  });

  await waitFor(() => expect(result.current.cards).toEqual([first, second]));
  expect(result.current.hasNextPage).toBe(false);
  expect(read).toHaveBeenLastCalledWith(
    'CollectiblesApiDataService:getPackTypeCards',
    COLLECTIBLES_API_SCOPE,
    { packType: 'pack_partner:pokemon_25', limit: 2, cursor: 'start' },
    'next',
  );
});

it('refreshes the public pool after a card leaves it', async () => {
  read
    .mockResolvedValueOnce({ items: [createCard()], nextCursor: null })
    .mockResolvedValue({ items: [], nextCursor: null });
  const { result } = setup(() =>
    useCollectiblesPackTypeCards('pack_partner:pokemon_25'),
  );
  await waitFor(() => expect(result.current.cards).toHaveLength(1));

  await act(async () => {
    await result.current.refetch();
  });

  await waitFor(() => expect(result.current.cards).toEqual([]));
  expect(result.current.isRefetching).toBe(false);
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:invalidateQueries',
    expect.objectContaining({ exact: true }),
    undefined,
  );
  expect(
    read.mock.calls.filter(
      ([method]) => method === 'CollectiblesApiDataService:getPackTypeCards',
    ),
  ).toHaveLength(2);
});

it.each(['disabled', 'offline', 'locked'])(
  'does not refresh a %s public pool',
  async (state) => {
    if (state === 'offline')
      jest.mocked(useNetworkTier).mockReturnValue('NONE');
    const { result } = setup(
      () =>
        useCollectiblesPackTypeCards(
          'pack_partner:pokemon_25',
          {},
          { enabled: state !== 'disabled' },
        ),
      state !== 'locked',
    );

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.cards).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  },
);

const authenticatedReads = [
  ...readCases.map(({ method, useRead }) => ({
    method,
    useRead: (): ReturnType<typeof useRead> => useRead(),
  })),
  {
    method: 'getCard',
    useRead: (): ReturnType<typeof useCollectiblesCard> =>
      useCollectiblesCard('card'),
  },
  {
    method: 'getPacks',
    useRead: (): ReturnType<typeof useCollectiblesPacks> =>
      useCollectiblesPacks({}),
  },
  {
    method: 'getPackTypeCards',
    useRead: (): ReturnType<typeof useCollectiblesPackTypeCards> =>
      useCollectiblesPackTypeCards('pack_partner:pokemon_25'),
  },
  {
    method: 'getWalletPacks',
    useRead: (): ReturnType<typeof useCollectiblesWalletPacks> =>
      useCollectiblesWalletPacks({
        account: { namespace: 'solana', address: 'alice' },
      }),
  },
  {
    method: 'getWalletCards',
    useRead: (): ReturnType<typeof useCollectiblesWalletCards> =>
      useCollectiblesWalletCards('alice'),
  },
  {
    method: 'getWalletCardsBalance',
    useRead: (): ReturnType<typeof useCollectiblesWalletCardsBalance> =>
      useCollectiblesWalletCardsBalance('alice'),
  },
  {
    method: 'getWalletsPokedex',
    useRead: (): ReturnType<typeof useCollectiblesWalletsPokedex> =>
      useCollectiblesWalletsPokedex({
        accounts: [{ namespace: 'solana', address: 'alice' }],
      }),
  },
];

describe.each(authenticatedReads)(
  '$method authenticated lifecycle',
  ({ useRead }) => {
    it('waits for unlock before requesting data', async () => {
      const { result, store } = setup(() => useRead(), false);
      const keyring = store.getState().engine.backgroundState.KeyringController;
      const harness = createEngineStateHarness(store, 'KeyringController');
      try {
        expect(read).not.toHaveBeenCalled();
        expect(result.current.fetchStatus).toBe('idle');

        act(() => harness.publish({ ...keyring, isUnlocked: true }));

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(read).toHaveBeenCalledTimes(1);
      } finally {
        harness.cleanup();
      }
    });

    it('ignores focus and reconnect before React commits the locked tree', async () => {
      const { result, unmount } = setup(() => useRead());
      const wasFocused = focusManager.isFocused();
      const wasOnline = onlineManager.isOnline();
      try {
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        read.mockClear();

        // AppState/NetInfo can notify TanStack while React still sees unlocked.
        await act(async () => {
          focusManager.setFocused(false);
          onlineManager.setOnline(false);
          focusManager.setFocused(true);
          onlineManager.setOnline(true);
        });

        expect(read).not.toHaveBeenCalled();
      } finally {
        unmount();
        focusManager.setFocused(wasFocused);
        onlineManager.setOnline(wasOnline);
      }
    });
  },
);

describe('shared API polling', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('refetches at the interval requested by the caller', async () => {
    setup(() =>
      useCollectiblesPack({ packId: 'pack' }, { refetchInterval: 2500 }),
    );
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    read.mockClear();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(2499);
    });
    expect(read).not.toHaveBeenCalled();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1);
    });

    expect(read).toHaveBeenCalledTimes(1);
  });

  it('stops polling when the wallet locks', async () => {
    const { store } = setup(() =>
      useCollectiblesPack({ packId: 'pack' }, { refetchInterval: 2500 }),
    );
    const keyring = store.getState().engine.backgroundState.KeyringController;
    const harness = createEngineStateHarness(store, 'KeyringController');
    try {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      expect(read).toHaveBeenCalledTimes(1);
      read.mockClear();

      act(() => harness.publish({ ...keyring, isUnlocked: false }));
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5000);
      });

      expect(read).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });
});
