import { createDeferredPromise } from '@metamask/utils';
import { buildCollectiblesPersistenceHarness } from '../../testUtils/collectiblesStorage';
import { COLLECTIBLES_API_SCOPE as environment } from '../clients/collectiblesApiScope';
import fixture from '../clients/fixtures/devnet.json';
import type { PackCatalogueRequest } from '../clients/CollectiblesApi.types';
import { collectiblesQueryKeys } from './collectiblesQueryKeys';
import { catalogueStaleTime } from '../../Collectibles.constants';

const response = (body: unknown, status = 200): Response =>
  ({ ok: status < 400, status, json: async () => body }) as Response;

describe('Collectibles reads through the unified data service', () => {
  let h: ReturnType<typeof buildCollectiblesPersistenceHarness>;
  beforeEach(() => {
    h = buildCollectiblesPersistenceHarness();
  });
  afterEach(() => h.cleanup());

  it('recovers the catalogue after the API rate-limits a read', async () => {
    const catalogue = { items: [], categories: [], from: null, to: null };
    h.fetchMock
      .mockResolvedValueOnce(response({}, 429))
      .mockResolvedValueOnce(response(catalogue));

    const result = await h.service.getPackTypes(environment, {});

    expect(result).toEqual(catalogue);
    expect(h.fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops retrying a balance read after two retries', async () => {
    h.fetchMock.mockResolvedValue(response({}, 503));

    await expect(
      h.service.getWalletCardsBalance(environment, { address: 'wallet' }),
    ).rejects.toMatchObject({ httpStatus: 503 });

    expect(h.fetchMock).toHaveBeenCalledTimes(3);
  });

  it('propagates a cancelled openings read immediately', async () => {
    const cancelled = Object.assign(new Error('Read cancelled'), {
      name: 'AbortError',
    });
    h.fetchMock.mockRejectedValue(cancelled);

    await expect(h.service.getPacks(environment, {})).rejects.toBe(cancelled);

    expect(h.fetchMock).toHaveBeenCalledTimes(1);
  });

  it('discards queued offer reads when the wallet resets', async () => {
    const active = createDeferredPromise();
    const release = createDeferredPromise();
    h.fetchMock.mockImplementation(async () => {
      if (h.fetchMock.mock.calls.length === 4) active.resolve();
      await release.promise;
      return response(fixture.card);
    });
    const offers = Promise.allSettled(
      ['a', 'b', 'c', 'd', 'queued'].map(async (card) =>
        h.service.getBuybackOffer(environment, { cardId: card }),
      ),
    );
    await active.promise;

    await h.service.clearCache();
    release.resolve();
    await h.service.getBuybackOffer(environment, { cardId: 'fresh' });

    expect(await offers).toEqual(
      Array(5).fill(expect.objectContaining({ status: 'rejected' })),
    );
    expect(h.fetchMock).toHaveBeenCalledTimes(5);
    expect(h.fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/cards/queued'),
      expect.anything(),
    );
  });

  it('propagates a forbidden wallet history request immediately', async () => {
    h.fetchMock.mockResolvedValue(response({}, 403));

    await expect(
      h.service.getWalletPacks(environment, {
        account: { namespace: 'solana', address: 'wallet' },
      }),
    ).rejects.toMatchObject({ httpStatus: 403 });

    expect(h.fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    { name: 'omitted catalogue options', request: {} },
    {
      name: 'explicit catalogue filters and offset timestamps',
      request: {
        sort: 'price',
        order: 'desc',
        text: '  Pokémon  ',
        category: 'pokemon',
        from: '2026-11-25T01:00:00+01:00',
        to: '2026-11-26T01:00:00+01:00',
      },
    },
  ] satisfies { name: string; request: PackCatalogueRequest }[])(
    'preserves $name through the service and HTTP client',
    async ({ request }) => {
      h.fetchMock.mockResolvedValue(
        response({ items: [], categories: [], from: null, to: null }),
      );

      await h.messenger.call(
        'CollectiblesApiDataService:getPackTypes',
        environment,
        request,
      );

      const url = new URL(h.fetchMock.mock.calls[0][0] as string);
      expect(url.pathname).toBe('/v1/pack-types');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        sort: 'featured',
        ...request,
      });
    },
  );

  it('keeps the statistics interval out of the pack detail request', async () => {
    const { pack } = fixture.catalogue.items[1];
    const { packType } = pack;
    const packStats = fixture.packStats.byType['pack_partner:pokemon_50'];
    const period = {
      from: '2026-11-25T01:00:00+01:00',
      to: '2026-11-26T01:00:00+01:00',
    };
    h.fetchMock
      .mockResolvedValueOnce(response(packStats))
      .mockResolvedValueOnce(response(pack));

    const stats = await h.service.getPackTypeStats(environment, {
      packType,
      ...period,
    });
    const detail = await h.service.getPackType(environment, { packType });

    expect(stats).toEqual(packStats);
    expect(detail).toEqual(pack);
    const [statsUrl, detailUrl] = h.fetchMock.mock.calls.map(
      ([url]) => new URL(url as string),
    );
    expect(statsUrl.pathname).toBe(
      `/v1/pack-types/${encodeURIComponent(packType)}/stats`,
    );
    expect(Object.fromEntries(statsUrl.searchParams)).toEqual(period);
    expect(detailUrl.pathname).toBe(
      `/v1/pack-types/${encodeURIComponent(packType)}`,
    );
    expect(detailUrl.search).toBe('');
  });

  describe('pack type caching', () => {
    const { catalogue } = fixture;
    const { pack } = catalogue.items[1];
    const request = { packType: pack.packType };
    const refreshed = { ...pack, name: 'Updated pack name' };

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => jest.useRealTimers());

    it('serves the pack from a filtered 24h catalogue until its five minutes expire', async () => {
      h.fetchMock
        .mockResolvedValueOnce(response(catalogue))
        .mockResolvedValueOnce(response(refreshed));
      await h.service.getPackTypes(environment, {
        sort: 'volume',
        window: '24h',
        category: pack.categoryId,
      });

      const startedAt = Date.now();
      jest.setSystemTime(startedAt + 5 * 60_000 - 1);
      expect(await h.service.getPackType(environment, request)).toEqual(pack);
      expect(h.fetchMock).toHaveBeenCalledTimes(1);

      jest.setSystemTime(startedAt + 5 * 60_000);
      expect(await h.service.getPackType(environment, request)).toEqual(
        refreshed,
      );
      expect(h.fetchMock).toHaveBeenCalledTimes(2);
      expect(h.fetchMock.mock.calls[1][0]).toContain(
        `/v1/pack-types/${encodeURIComponent(pack.packType)}`,
      );
    });

    it('serves a repeated catalogue read from the cache until it is stale', async () => {
      const listing = { sort: 'volume' } as const;
      h.fetchMock.mockResolvedValue(response(catalogue));

      await h.service.getPackTypes(environment, listing);
      jest.advanceTimersByTime(catalogueStaleTime - 1);
      await h.service.getPackTypes(environment, listing);

      expect(h.fetchMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1);
      await h.service.getPackTypes(environment, listing);

      expect(h.fetchMock).toHaveBeenCalledTimes(2);
    });

    it('keeps each catalogue sort cached when switching between them', async () => {
      h.fetchMock.mockResolvedValue(response(catalogue));

      await h.service.getPackTypes(environment, { sort: 'volume' });
      await h.service.getPackTypes(environment, { sort: 'price' });
      await h.service.getPackTypes(environment, { sort: 'volume' });

      expect(h.fetchMock).toHaveBeenCalledTimes(2);
    });

    it('refreshes pack statistics on the next read after two seconds', async () => {
      const stats = fixture.packStats.byType['pack_partner:pokemon_50'];
      const latest = { ...stats, openedCount: stats.openedCount + 1 };
      h.fetchMock
        .mockResolvedValueOnce(response(stats))
        .mockResolvedValueOnce(response(latest));

      await h.service.getPackTypeStats(environment, request);
      jest.advanceTimersByTime(1_999);
      expect(await h.service.getPackTypeStats(environment, request)).toEqual(
        stats,
      );
      expect(h.fetchMock).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1);
      expect(await h.service.getPackTypeStats(environment, request)).toEqual(
        latest,
      );
      expect(h.fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fetches a pack independently for another API', async () => {
      h.fetchMock
        .mockResolvedValueOnce(response(catalogue))
        .mockResolvedValueOnce(response(refreshed));
      await h.service.getPackTypes(environment, { sort: 'price' });

      const detail = await h.service.getPackType('other-api', request);

      expect(detail).toEqual(refreshed);
      expect(h.fetchMock).toHaveBeenCalledTimes(2);
    });

    it('fetches an invalidated detail even after another catalogue response', async () => {
      h.fetchMock
        .mockResolvedValueOnce(response(pack))
        .mockResolvedValueOnce(response(catalogue))
        .mockResolvedValueOnce(response(refreshed));
      await h.service.getPackType(environment, request);
      await h.service.invalidateQueries({
        queryKey: collectiblesQueryKeys.api(
          'getPackType',
          environment,
          request,
        ),
        refetchType: 'none',
      });
      jest.advanceTimersByTime(1);
      await h.service.getPackTypes(environment, {});

      const detail = await h.service.getPackType(environment, request);

      expect(detail).toEqual(refreshed);
      expect(h.fetchMock).toHaveBeenCalledTimes(3);
    });

    it('keeps a newer detail when an earlier catalogue request finishes later', async () => {
      const catalogueStarted = createDeferredPromise();
      const catalogueResponse = createDeferredPromise<Response>();
      h.fetchMock
        .mockImplementationOnce(async () => {
          catalogueStarted.resolve();
          return catalogueResponse.promise;
        })
        .mockResolvedValueOnce(response(refreshed));
      const listing = h.service.getPackTypes(environment, { sort: 'price' });
      await catalogueStarted.promise;
      jest.advanceTimersByTime(1);

      await h.service.getPackType(environment, request);
      catalogueResponse.resolve(response(catalogue));
      await listing;

      expect(await h.service.getPackType(environment, request)).toEqual(
        refreshed,
      );
      expect(h.fetchMock).toHaveBeenCalledTimes(2);
    });
  });

  it('propagates a missing pack type without retrying or substituting a fixture', async () => {
    h.fetchMock
      .mockResolvedValueOnce(response(fixture.catalogue))
      .mockResolvedValueOnce(response({}, 404));
    await h.service.getPackTypes(environment, {});

    await expect(
      h.service.getPackType(environment, { packType: 'pack_partner:missing' }),
    ).rejects.toMatchObject({ httpStatus: 404 });
    expect(h.fetchMock).toHaveBeenCalledTimes(2);
  });

  it('uses the server total without fetching every card for the portfolio', async () => {
    h.fetchMock.mockResolvedValue(
      response({ totalInsuredValue: '99000000', asOf: '2026-11-26T12:00:00Z' }),
    );

    const total = await h.messenger.call(
      'CollectiblesApiDataService:getWalletCardsBalance',
      environment,
      { address: 'wallet' },
    );

    expect(total).toEqual({
      totalInsuredValue: '99000000',
      asOf: '2026-11-26T12:00:00Z',
    });
    expect(h.fetchMock).toHaveBeenCalledTimes(1);
    expect(h.fetchMock).toHaveBeenCalledWith(
      'https://collectibles.test/v1/wallets/wallet/cards/balance',
      expect.anything(),
    );
  });

  it('keeps the cursor for the next page of the public pool', async () => {
    h.fetchMock.mockResolvedValue(
      response({ items: [fixture.card], nextCursor: 'page2' }),
    );

    const page = await h.service.getPackTypeCards(environment, {
      packType: 'pack_partner:pokemon_25',
    });

    expect(page).toMatchObject({
      items: [{ cardId: fixture.card.cardId }],
      nextCursor: 'page2',
    });
  });

  it('combines name, category and pack type on the indexed openings route', async () => {
    h.fetchMock.mockResolvedValue(
      response({ items: fixture.openedPacks, nextCursor: null }),
    );

    const openings = await h.service.getPacks(environment, {
      sort: 'openedAt',
      order: 'desc',
      packType: 'pack_partner:pokemon_25',
      text: 'Pokémon',
      category: 'pokemon',
      limit: 3,
    });

    expect(
      Array.isArray(openings) ? openings[0] : openings.items[0],
    ).toMatchObject({
      packId: fixture.openedPacks[0].packId,
    });
    const url = h.fetchMock.mock.calls[0][0];
    expect(url).toContain('packType=pack_partner%3Apokemon_25');
    expect(url).toContain('category=pokemon');
    expect(url).toContain('text=Pok%C3%A9mon');
  });

  it('invalidates an observed wallet balance when an opening settles', async () => {
    const reply = (value: string): Response =>
      response({ totalInsuredValue: value, asOf: '2026-11-26T12:00:00Z' });
    h.fetchMock
      .mockResolvedValueOnce(reply('0'))
      .mockResolvedValueOnce(reply('5000000'));
    await h.service.getWalletCardsBalance(environment, { address: 'wallet' });

    await h.service.invalidateQueries({
      queryKey: [
        'CollectiblesApiDataService:getWalletCardsBalance',
        environment,
        { address: 'wallet' },
      ],
    });

    await expect(
      h.service.getWalletCardsBalance(environment, { address: 'wallet' }),
    ).resolves.toMatchObject({ totalInsuredValue: '5000000' });
  });
  it('does not replace the complete offline snapshot with a filtered response', async () => {
    const complete = {
      items: [fixture.card],
      nextCursor: null,
      totalInsuredValue: '99000000',
      asOf: '2026-12-01T00:00:00Z',
    };
    h.fetchMock
      .mockResolvedValueOnce(response(complete))
      .mockResolvedValueOnce(
        response({ ...complete, items: [], totalInsuredValue: '0' }),
      );
    await h.service.getWalletCards(environment, { address: 'wallet' });

    const filtered = await h.service.getWalletCards(environment, {
      address: 'wallet',
      text: 'missing',
      category: 'pokemon',
    });

    expect(filtered.items).toEqual([]);
    expect(
      await h.service.getWalletCards(environment, { address: 'wallet' }),
    ).toEqual(complete);
    const stored = await h.storageService.getItem(
      'CollectiblesApiDataService',
      `ownedCards:${environment}:wallet`,
    );
    expect(stored.result).toMatchObject({ collection: complete });
    expect(h.fetchMock.mock.calls[1][0]).toContain(
      'text=missing&category=pokemon',
    );
  });

  it('keeps inventory page size when loading a cursor through the messenger', async () => {
    h.fetchMock.mockResolvedValue(response({ items: [], nextCursor: null }));

    await h.messenger.call(
      'CollectiblesApiDataService:getPackTypeCards',
      environment,
      { packType: 'pack_partner:pokemon_25', limit: 5 },
      'older',
    );

    expect(h.fetchMock.mock.calls[0][0]).toContain('cursor=older&limit=5');
  });

  it.each([
    [
      'getPackCategories',
      undefined,
      'pack-categories',
      { categories: [], categoryByPackType: {} },
    ],
    [
      'getCardStats',
      { cardId: 'a/b' },
      'cards/a%2Fb/stats',
      { lastOpening: null },
    ],
    ['getPack', { packId: 'a/b' }, 'packs/a%2Fb', fixture.openedPacks[0]],
    [
      'getWalletStats',
      { address: 'wallet' },
      'wallets/wallet/stats',
      { ...fixture.walletSummary, buybackCount: 0, buybackAmounts: [] },
    ],
    [
      'getWalletLeaderboard',
      { sort: 'epic', limit: 2, cursor: 'older' },
      'wallets/leaderboard?sort=epic&limit=2&cursor=older',
      { items: [{ address: 'wallet', score: '4' }], nextCursor: null },
    ],
  ] as const)(
    'exposes %s through the registered service without mapping its response',
    async (method, request, path, body) => {
      h.fetchMock.mockResolvedValue(response(body));

      const result = await h.ui.query({
        queryKey: [
          `CollectiblesApiDataService:${method}`,
          environment,
          request ?? null,
        ],
      });

      expect(result).toEqual(body);
      expect(h.fetchMock.mock.calls[0][0]).toBe(
        `https://collectibles.test/v1/${path}`,
      );
    },
  );
});
