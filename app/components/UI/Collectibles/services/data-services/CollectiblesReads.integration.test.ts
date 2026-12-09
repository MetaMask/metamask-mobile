import { createDeferredPromise } from '@metamask/utils';
import { buildCollectiblesPersistenceHarness } from '../../testUtils/collectiblesStorage';
import { COLLECTIBLES_API_SCOPE as environment } from '../clients/collectiblesApiScope';
import fixture from '../clients/fixtures/devnet.json';
import type { PackCatalogueRequest } from '../clients/CollectiblesApi.types';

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
      h.service.getWalletCardsBalance(environment, 'wallet'),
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
        h.service.getBuybackOffer(environment, card),
      ),
    );
    await active.promise;

    await h.service.clearCache();
    release.resolve();
    await h.service.getBuybackOffer(environment, 'fresh');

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
      expect(Object.fromEntries(url.searchParams)).toEqual(request);
    },
  );

  it('uses the server total without fetching every card for the portfolio', async () => {
    h.fetchMock.mockResolvedValue(
      response({ totalInsuredValue: '99000000', asOf: '2026-11-26T12:00:00Z' }),
    );

    const total = await h.messenger.call(
      'CollectiblesApiDataService:getWalletCardsBalance',
      environment,
      'wallet',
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

    const page = await h.service.getPackTypeCards(
      environment,
      'pack_partner:pokemon_25',
    );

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
    await h.service.getWalletCardsBalance(environment, 'wallet');

    await h.service.invalidateQueries({
      queryKey: [
        'CollectiblesApiDataService:getWalletCardsBalance',
        environment,
        'wallet',
      ],
    });

    await expect(
      h.service.getWalletCardsBalance(environment, 'wallet'),
    ).resolves.toMatchObject({ totalInsuredValue: '5000000' });
  });
  it('does not replace the complete offline snapshot with a filtered response', async () => {
    const complete = {
      items: [{ ...fixture.card, categoryId: 'pokemon' }],
      categories: [{ id: 'pokemon', name: 'Pokémon', sortOrder: 1 }],
      nextCursor: null,
      totalInsuredValue: '99000000',
      asOf: '2026-12-01T00:00:00Z',
    };
    h.fetchMock
      .mockResolvedValueOnce(response(complete))
      .mockResolvedValueOnce(response({ ...complete, items: [] }));
    await h.service.getWalletCards(environment, 'wallet');

    const filtered = await h.service.getWalletCards(environment, 'wallet', {
      text: 'missing',
      category: 'pokemon',
    });

    expect(filtered).toEqual({ ...complete, items: [] });
    expect(await h.service.getWalletCards(environment, 'wallet')).toEqual(
      complete,
    );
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
      'pack_partner:pokemon_25',
      { limit: 5 },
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
