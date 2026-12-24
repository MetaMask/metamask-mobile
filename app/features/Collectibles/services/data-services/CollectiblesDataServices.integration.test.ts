import { buildCollectiblesStorageHarness } from '../../testUtils/collectiblesStorage';
import { InfiniteQueryObserver, onlineManager } from '@tanstack/query-core';
import { Messenger } from '@metamask/messenger';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { HttpError } from '@metamask/controller-utils';
import { CollectiblesApiDataService } from './CollectiblesApiDataService';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';
import { MockCollectiblesApiClient } from '../clients/MockCollectiblesApiClient';
import { COLLECTIBLES_API_SCOPE } from '../clients/collectiblesApiScope';
import { collectiblesQueryFamilies } from './collectiblesQueryPolicies';
import { collectiblesQueryScope } from './collectiblesQueryScope';

/** Real messenger, BaseDataService and UI proxy; only unavailable backend clients are mocked. */
describe('Collectibles data service integration', () => {
  const cleanups: (() => void)[] = [];
  let wasOnline: boolean;
  beforeEach(() => {
    wasOnline = onlineManager.isOnline();
  });
  afterEach(() => {
    cleanups
      .splice(0)
      .reverse()
      .forEach((cleanup) => cleanup());
    onlineManager.setOnline(wasOnline);
    jest.restoreAllMocks();
  });

  const setup = (): {
    collectiblesApi: MockCollectiblesApiClient;
    api: CollectiblesApiDataService;
    ui: ReturnType<typeof createUIQueryClient>;
  } => {
    const clients = {
      collectiblesApi: new MockCollectiblesApiClient(),
    };
    const messenger = new Messenger({
      namespace: 'CollectiblesApiDataService',
    });
    const api = new CollectiblesApiDataService({
      messenger,
      client: clients.collectiblesApi,
      storage: buildCollectiblesStorageHarness().storageService,
    });
    const ui = createUIQueryClient(
      ['CollectiblesApiDataService'] as const,
      messenger,
    );
    cleanups.push(() => {
      ui.clear();
      api.destroy();
    });
    return { ...clients, api, ui };
  };

  it('refreshes Epic intervals through the Messenger query bridge on invalidation', async () => {
    const { ui, collectiblesApi } = setup();
    const request = { packType: 'pack_partner:pokemon_25', limit: 2 };
    const key = collectiblesQueryKeys.api(
      'getPackTypeEpicIntervals',
      'devnet:public',
      request,
    );
    const read = jest.spyOn(collectiblesApi, 'getPackTypeEpicIntervals');
    const initial = await ui.query<
      Awaited<
        ReturnType<CollectiblesApiDataService['getPackTypeEpicIntervals']>
      >
    >({ queryKey: key });
    const changed = { items: [] };
    read.mockResolvedValue(changed);

    await ui.invalidateQueries({ queryKey: key });
    const result = await ui.query({ queryKey: key });

    expect(initial.items.map(({ status }) => status)).toEqual([
      'ongoing',
      'completed',
    ]);
    expect(initial.items[0].endPack).toBeNull();
    expect(initial.items[1].endPack).toMatchObject({
      packId: initial.items[0].startPackId,
      opening: { occurredAt: initial.items[0].startOpenedAt },
      card: { rarity: 'epic', metadata: expect.any(Object) },
    });
    expect(result).toEqual(changed);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith(request);
  });

  it.each([
    { packType: 'pack_partner:pokemon_25', limit: 1 },
    { packType: 'pack_partner:pokemon_50', limit: 20 },
  ])('isolates Epic interval cache entries for %j', async (otherRequest) => {
    const { api, collectiblesApi } = setup();
    const request = { packType: 'pack_partner:pokemon_25', limit: 20 };
    const read = jest.spyOn(collectiblesApi, 'getPackTypeEpicIntervals');

    await api.getPackTypeEpicIntervals('devnet:public', request);
    await api.getPackTypeEpicIntervals('devnet:public', request);
    await api.getPackTypeEpicIntervals('devnet:public', otherRequest);

    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith(otherRequest);
  });

  it('retries a transient Epic interval read failure through the shared read policy', async () => {
    const { api, collectiblesApi } = setup();
    const expected = { items: [] };
    const read = jest
      .spyOn(collectiblesApi, 'getPackTypeEpicIntervals')
      .mockRejectedValueOnce(new HttpError(503, 'Temporarily unavailable'))
      .mockResolvedValue(expected);

    const result = await api.getPackTypeEpicIntervals('devnet:public', {
      packType: 'pack_partner:pokemon_25',
    });

    expect(result).toEqual(expected);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('propagates rejected Epic interval reads without retrying HTTP 400', async () => {
    const { api, collectiblesApi } = setup();
    const failure = new HttpError(400, 'Limit out of range');
    const read = jest
      .spyOn(collectiblesApi, 'getPackTypeEpicIntervals')
      .mockRejectedValue(failure);

    const result = api.getPackTypeEpicIntervals('devnet:public', {
      packType: 'pack_partner:pokemon_25',
      limit: 101,
    });

    await expect(result).rejects.toBe(failure);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reports a lost connection instead of pausing background reads indefinitely', async () => {
    const { collectiblesApi, api } = setup();
    const failure = new Error('Connection lost');
    jest.spyOn(collectiblesApi, 'getPackTypeStats').mockRejectedValue(failure);
    onlineManager.setOnline(false);
    const request = { packType: 'pack_partner:pokemon_25' };

    const results = await Promise.allSettled([
      api.getPackTypeStats('devnet:alice', request),
    ]);

    expect(results).toEqual([{ status: 'rejected', reason: failure }]);
  });

  it('shares the background query between UI and direct reads and isolates account/environment keys', async () => {
    const { collectiblesApi, api, ui } = setup();
    const read = jest.spyOn(collectiblesApi, 'getPackTypeStats');
    const request = { packType: 'pack_partner:pokemon_25' };
    const viewer = { address: 'alice' };
    const scope = collectiblesQueryScope(viewer);
    const key = collectiblesQueryKeys.api('getPackTypeStats', scope, request);

    const [uiResult, serviceResult] = await Promise.all([
      ui.query({ queryKey: key }),
      api.getPackTypeStats(scope, request),
    ]);
    expect(uiResult).toEqual(serviceResult);
    expect(read).toHaveBeenCalledTimes(1);

    await api.getPackTypeStats(collectiblesQueryScope(), request);
    await api.getPackTypeStats(
      collectiblesQueryScope(viewer, 'other-api'),
      request,
    );
    expect(read).toHaveBeenCalledTimes(3);
    await ui.invalidateQueries({ queryKey: key });
    await api.getPackTypeStats(scope, request);
    expect(read).toHaveBeenCalledTimes(4);
  });

  it('isolates requested wallets within the shared public cache', async () => {
    const { collectiblesApi, api } = setup();
    const read = jest.spyOn(collectiblesApi, 'getWalletStats');
    const scope = collectiblesQueryScope();

    await api.getWalletStats(scope, { address: 'alice' });
    await api.getWalletStats(scope, { address: 'bob' });
    await api.getWalletStats(scope, { address: 'alice' });

    expect(read.mock.calls).toEqual([
      [{ address: 'alice' }],
      [{ address: 'bob' }],
    ]);
  });

  it('refreshes the offer and card detail for the affected card', async () => {
    const { api, collectiblesApi } = setup();
    const card = await collectiblesApi.getCard();
    const read = jest
      .spyOn(collectiblesApi, 'getCard')
      .mockResolvedValue({ ...card, buyback: undefined });
    const scope = COLLECTIBLES_API_SCOPE;
    await api.getCard(scope, card.cardId, true);
    await api.getCard(scope, 'other-card');
    expect(await api.getBuybackOffer(scope, card.cardId)).toEqual({
      status: 'unknown',
    });
    read
      .mockClear()
      .mockResolvedValue({ ...card, buyback: { status: 'unavailable' } });

    await Promise.all(
      collectiblesQueryFamilies
        .offerChanged(scope, card.cardId)
        .map(async (queryKey) => api.invalidateQueries({ queryKey })),
    );

    expect(await api.getBuybackOffer(scope, card.cardId)).toEqual({
      status: 'unavailable',
    });
    expect((await api.getCard(scope, card.cardId, true)).buyback).toEqual({
      status: 'unavailable',
    });
    expect((await api.getCard(scope, 'other-card')).buyback).toBeUndefined();
    expect(read.mock.calls).toEqual([
      [card.cardId, true],
      [card.cardId, true],
    ]);
  });

  it('refreshes the Pokédex and summary for the same wallet group', async () => {
    const { api, collectiblesApi } = setup();
    const accounts = [{ namespace: 'solana' as const, address: 'wallet' }];
    const scope = collectiblesQueryScope(accounts[0]);
    const pokedexRequest = { accounts, generation: 1 };
    const [dex, stats] = await Promise.all([
      api.getWalletsPokedex(scope, pokedexRequest),
      api.getWalletsStats(scope, { accounts }),
    ]);
    const dexRead = jest
      .spyOn(collectiblesApi, 'getWalletsPokedex')
      .mockResolvedValue({ ...dex, completedCount: dex.completedCount + 1 });
    const statsRead = jest
      .spyOn(collectiblesApi, 'getWalletsStats')
      .mockResolvedValue({
        ...stats,
        pokedexCompletedCount: stats.pokedexCompletedCount + 1,
      });

    await api.invalidateQueries();

    expect(dexRead).toHaveBeenCalledWith(pokedexRequest);
    expect(statsRead).toHaveBeenCalledWith({ accounts });
    expect(
      (await api.getWalletsPokedex(scope, pokedexRequest)).completedCount,
    ).toBe(dex.completedCount + 1);
    expect(
      (await api.getWalletsStats(scope, { accounts })).pokedexCompletedCount,
    ).toBe(stats.pokedexCompletedCount + 1);
  });

  it('fetches a fresh balance when an opening settles during a balance read', async () => {
    const { api, collectiblesApi } = setup();
    const scope = COLLECTIBLES_API_SCOPE;
    const balance = await collectiblesApi.getWalletCardsBalance();
    const started = createDeferredPromise();
    const original = createDeferredPromise<typeof balance>();
    const updated = { ...balance, totalInsuredValue: '25000000' };
    const read = jest
      .spyOn(collectiblesApi, 'getWalletCardsBalance')
      .mockImplementationOnce(async () => {
        started.resolve();
        return original.promise;
      })
      .mockResolvedValue(updated);
    const initialRead = api.getWalletCardsBalance(scope, 'wallet');
    await started.promise;

    const refresh = api.invalidateQueries({
      queryKey: [
        'CollectiblesApiDataService:getWalletCardsBalance',
        scope,
        'wallet',
      ],
      exact: true,
    });
    original.resolve(balance);
    await refresh;

    expect(await initialRead).toEqual(balance);
    expect(await api.getWalletCardsBalance(scope, 'wallet')).toEqual(updated);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('forwards catalogue options and preserves the API response for UI reads', async () => {
    const { ui, collectiblesApi } = setup();
    const request = {
      category: 'pokemon',
      text: 'Pokémon',
      sort: 'price',
      order: 'desc',
      window: '7d',
    } as const;
    const read = jest.spyOn(collectiblesApi, 'getPackTypes');

    const result = await ui.query<
      Awaited<ReturnType<CollectiblesApiDataService['getPackTypes']>>
    >({
      queryKey: collectiblesQueryKeys.api(
        'getPackTypes',
        'devnet:public',
        request,
      ),
    });

    expect(read).toHaveBeenCalledWith(request);
    expect(
      result.items.find(({ pack }) => pack.external_id === 'pokemon_50'),
    ).toMatchObject({
      pack: {
        external_id: 'pokemon_50',
        price: '50000000',
        priceAmount: '50000000',
        odds: { common: 0.79, epic: 0.02 },
        tierRanges: { common: { start: '30000000', end: '60000000' } },
      },
      stats: { openedCount: 3, volumeUsd: '0' },
    });
  });

  it('uses cursor pages in the background and the UI without embedding a query function', async () => {
    const { collectiblesApi, ui } = setup();
    const read = jest.spyOn(collectiblesApi, 'getWalletPacks');
    const request = {
      account: { namespace: 'solana' as const, address: 'viewer' },
      limit: 1,
      category: 'pokemon',
      text: 'Core',
    };
    read.mockResolvedValueOnce({
      items: [],
      nextCursor: 'older',
    });
    read.mockResolvedValueOnce({ items: [], nextCursor: null });
    const key = collectiblesQueryKeys.api(
      'getWalletPacks',
      'devnet:viewer',
      request,
    );

    const observer = new InfiniteQueryObserver(ui, {
      queryKey: key,
      initialPageParam: null,
      getNextPageParam: (
        page: Awaited<ReturnType<typeof collectiblesApi.getWalletPacks>>,
      ): string | null => page.nextCursor,
    });
    const unsubscribe = observer.subscribe(() => undefined);
    cleanups.push(unsubscribe);
    await observer.refetch();
    const result = await observer.fetchNextPage();
    expect(result.data?.pages).toEqual([
      { items: [], nextCursor: 'older' },
      { items: [], nextCursor: null },
    ]);
    expect(read).toHaveBeenNthCalledWith(2, { ...request, cursor: 'older' });
  });

  it('clears pending server reads on wallet reset without allowing an old result to refill the cache', async () => {
    const { collectiblesApi, api } = setup();
    const pending =
      createDeferredPromise<
        Awaited<ReturnType<typeof collectiblesApi.getPackTypeStats>>
      >();
    const read = jest
      .spyOn(collectiblesApi, 'getPackTypeStats')
      .mockReturnValueOnce(pending.promise);
    const request = { packType: 'pack_partner:test-pack' };
    const oldRead = api
      .getPackTypeStats('devnet:alice', request)
      .catch(() => undefined);
    await api.clearCache();
    pending.resolve(
      await new MockCollectiblesApiClient().getPackTypeStats(request),
    );
    await oldRead;

    await api.getPackTypeStats('devnet:alice', request);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
