import { buildCollectiblesStorageHarness } from '../../testUtils/collectiblesStorage';
import { InfiniteQueryObserver, onlineManager } from '@tanstack/query-core';
import { Messenger } from '@metamask/messenger';
import { createUIQueryClient } from '@metamask/react-data-query';
import { createDeferredPromise } from '@metamask/utils';
import { CollectiblesApiDataService } from './CollectiblesApiDataService';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';
import { MockCollectiblesApiClient } from '../clients/MockCollectiblesApiClient';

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
    const key = collectiblesQueryKeys.api(
      'getPackTypeStats',
      'devnet:alice',
      request,
    );

    const [uiResult, serviceResult] = await Promise.all([
      ui.query({ queryKey: key }),
      api.getPackTypeStats('devnet:alice', request),
    ]);
    expect(uiResult).toEqual(serviceResult);
    expect(read).toHaveBeenCalledTimes(1);

    await api.getPackTypeStats('devnet:bob', request);
    await api.getPackTypeStats('mainnet:alice', request);
    expect(read).toHaveBeenCalledTimes(3);
    await ui.invalidateQueries({ queryKey: key });
    await api.getPackTypeStats('devnet:alice', request);
    expect(read).toHaveBeenCalledTimes(4);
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
      result.items.find(({ external_id }) => external_id === 'pokemon_50'),
    ).toMatchObject({
      external_id: 'pokemon_50',
      price: '50000000',
      priceAmount: '50000000',
      odds: { common: 0.8, epic: 0.01 },
      tierRanges: { common: { start: '30000000', end: '60000000' } },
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
