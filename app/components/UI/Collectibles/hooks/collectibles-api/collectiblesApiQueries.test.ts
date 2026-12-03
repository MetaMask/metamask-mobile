import { useCollectiblesCardStats } from './useCollectiblesCardStats';
import { useCollectiblesPack } from './useCollectiblesPack';
import { useCollectiblesPackCategories } from './useCollectiblesPackCategories';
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
import { useCollectiblesSocialFeed } from '../social-api/useCollectiblesSocialFeed';
import { createUIQueryClient } from '@metamask/react-data-query';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import {
  renderHookWithQueryClient,
  type DataHookResult,
} from '../../testUtils/renderPackPartnerHook';
import { collectiblesQueryScope } from '../../services/data-services/collectiblesQueryScope';
import { useCollectiblesPacks } from './useCollectiblesPacks';
import { useCollectiblesWalletsPokedex } from './useCollectiblesWalletsPokedex';
import { useCollectiblesWalletPacks } from './useCollectiblesWalletPacks';
import { useCollectiblesWalletCards } from './useCollectiblesWalletCards';
import { useCollectiblesCard } from './useCollectiblesCard';
import { useCollectiblesPackTypeEpicIntervals } from './useCollectiblesPackTypeEpicIntervals';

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
): DataHookResult<HookResult> =>
  renderHookWithQueryClient(useRead, {
    queryClient: createUIQueryClient(
      ['CollectiblesApiDataService', 'CollectiblesSocialApiDataService'],
      { call: read, subscribe: jest.fn(), unsubscribe: jest.fn() },
      { defaultOptions: { queries: { retry: false, gcTime: Infinity } } },
    ),
  });

beforeEach(() => {
  read.mockReset().mockResolvedValue({ items: [], nextCursor: null });
  jest.mocked(useNetworkTier).mockReturnValue(null);
});

it('forwards Epic interval options while preserving the API response', async () => {
  const request = { packType: 'pack_partner:pokemon_25', limit: 7 };
  const response = { items: [] };
  read.mockResolvedValue(response);

  const { result } = setup(() => useCollectiblesPackTypeEpicIntervals(request));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.data).toEqual(response);
  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getPackTypeEpicIntervals',
    collectiblesQueryScope(),
    request,
  );
});

it.each([
  { enabled: false, network: null },
  { enabled: true, network: 'NONE' as const },
])('does not request Epic intervals with %j', ({ enabled, network }) => {
  jest.mocked(useNetworkTier).mockReturnValue(network);

  setup(() =>
    useCollectiblesPackTypeEpicIntervals(
      { packType: 'pack_partner:pokemon_25' },
      { enabled },
    ),
  );

  expect(read).not.toHaveBeenCalled();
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

  await result.current.fetchNextPage();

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
    'another-wallet',
    { text: 'Pika', category: 'pokemon' },
  );
});

it('forwards the public card offer option independently of ownership', async () => {
  const { result } = setup(() => useCollectiblesCard('card', true));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));

  expect(read).toHaveBeenCalledWith(
    'CollectiblesApiDataService:getCard',
    expect.any(String),
    'card',
    true,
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
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesCardStats({ cardId: 'card' }, options),
  },
  {
    method: 'getPack',
    request: { packId: 'pack' },
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesPack({ packId: 'pack' }, options),
  },
  {
    method: 'getPackTypeStats',
    request: { packType: 'pack_partner:pokemon_25' },
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesPackTypeStats(
        { packType: 'pack_partner:pokemon_25' },
        options,
      ),
  },
  {
    method: 'getWalletStats',
    request: { address: 'alice' },
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesWalletStats({ address: 'alice' }, options),
  },
  {
    method: 'getWalletLeaderboard',
    request: { sort: 'epic', limit: 3, cursor: 'next' },
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesWalletLeaderboard(
        { sort: 'epic', limit: 3, cursor: 'next' },
        options,
      ),
  },
  {
    method: 'getWalletsStats',
    request: { accounts: [{ namespace: 'solana', address: 'alice' }] },
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesWalletsStats(
        { accounts: [{ namespace: 'solana', address: 'alice' }] },
        options,
      ),
  },
  {
    method: 'getPackCategories',
    request: undefined,
    useRead: (options?: CollectiblesQueryOptions) =>
      useCollectiblesPackCategories(options),
  },
  {
    method: 'getPackTypes',
    request: { sort: 'epicRatio', order: 'desc', category: 'pokemon' },
    useRead: (options?: CollectiblesQueryOptions) =>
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
    'alice',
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
    'pack_partner:pokemon_25',
    { limit: 2, cursor: 'start' },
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

it.each(['disabled', 'offline'])(
  'does not refresh a %s public pool',
  async (state) => {
    if (state === 'offline')
      jest.mocked(useNetworkTier).mockReturnValue('NONE');
    const { result } = setup(() =>
      useCollectiblesPackTypeCards(
        'pack_partner:pokemon_25',
        {},
        { enabled: state !== 'disabled' },
      ),
    );

    await act(async () => {
      await result.current.refetch();
    });

    expect(result.current.cards).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  },
);

it('forwards Social feed scope and page size instead of imposing a screen preset', async () => {
  const request = {
    profileId: 'profile',
    scope: 'following' as const,
    limit: 6,
    cursor: 'older',
  };

  const { result } = setup(() => useCollectiblesSocialFeed(request));

  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(read).toHaveBeenCalledWith(
    'CollectiblesSocialApiDataService:getFeed',
    collectiblesQueryScope({ address: 'viewer' }),
    request,
    'older',
  );
});
