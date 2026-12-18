import type { OpenedPack, Page } from './CollectiblesApi.types';
import { MockCollectiblesApiClient } from './MockCollectiblesApiClient';
import fixture from './fixtures/devnet.json';

describe('MockCollectiblesApiClient', () => {
  it('provides at least fifteen distinct packs for catalogue screens', async () => {
    const api = new MockCollectiblesApiClient();

    const catalogue = await api.getPackTypes({});

    expect(catalogue.items.length).toBeGreaterThanOrEqual(15);
    expect(new Set(catalogue.items.map(({ pack }) => pack.packType)).size).toBe(
      catalogue.items.length,
    );
  });

  it('resolves every catalogue pack through the detail endpoint', async () => {
    const api = new MockCollectiblesApiClient();
    const catalogue = await api.getPackTypes({});

    const details = await Promise.all(
      catalogue.items.map(async ({ pack }) =>
        api.getPackType({ packType: pack.packType }),
      ),
    );

    expect(details).toEqual(catalogue.items.map(({ pack }) => pack));
  });

  it('keeps each pack statistics consistent with its catalogue entry', async () => {
    const api = new MockCollectiblesApiClient();
    const catalogue = await api.getPackTypes({});

    const stats = await Promise.all(
      catalogue.items.map(async ({ pack }) =>
        api.getPackTypeStats({ packType: pack.packType }),
      ),
    );

    stats.forEach((value, index) => {
      expect(value).toMatchObject(catalogue.items[index].stats);
    });
  });

  it('assigns every catalogue pack to an exposed category', async () => {
    const api = new MockCollectiblesApiClient();
    const catalogue = await api.getPackTypes({});

    const result = await api.getCategories();

    expect(result.categoryByPackType).toEqual(
      Object.fromEntries(
        catalogue.items.map(({ pack }) => [pack.packType, pack.categoryId]),
      ),
    );
    expect(result.categories).toContainEqual(
      expect.objectContaining({ id: 'comics', name: 'Comics' }),
    );
    for (const { pack } of catalogue.items) {
      expect(result.categories).toContainEqual(
        expect.objectContaining({ id: pack.categoryId, name: pack.category }),
      );
    }
  });

  it('returns the matching wallet card from getCard', async () => {
    const api = new MockCollectiblesApiClient();
    const {
      items: [walletCard],
    } = await api.getWalletCards();

    const detail = await api.getCard(walletCard.cardId);

    expect(detail).toEqual(walletCard);
  });

  it('uses the shared categories and order in the catalogue', async () => {
    const api = new MockCollectiblesApiClient();

    const { items, categories } = await api.getPackTypes({});
    const shared = await api.getCategories();

    const catalogueIds = new Set(items.map(({ pack }) => pack.categoryId));
    expect(categories).toEqual(
      shared.categories.filter(({ id }) => catalogueIds.has(id)),
    );
  });

  it.each(['anime', 'dragon-ball-z', 'soccer', 'others'])(
    'provides a published preview SVG for %s',
    async (id) => {
      const api = new MockCollectiblesApiClient();

      const { categories } = await api.getCategories();

      expect(
        categories.find((category) => category.id === id)?.iconUrl,
      ).toMatch(
        new RegExp(
          `^https://raw\\.githubusercontent\\.com/MetaMask/metamask-mobile/[a-f0-9]{40}/assets/collectibles/packCategoryIcons/${id}\\.svg$`,
          'u',
        ),
      );
    },
  );

  it.each(fixture.openedPacks)(
    'returns the opened card for $card.name',
    async ({ card }) => {
      const api = new MockCollectiblesApiClient();

      const detail = await api.getCard(card.cardId);

      expect(detail).toMatchObject({
        cardId: card.cardId,
        imageUrl: card.imageUrl,
      });
    },
  );

  it('never prepares a signable purchase', async () => {
    const api = new MockCollectiblesApiClient();

    const purchase = await api.preparePurchase();

    expect(api.signingEnabled).toBe(false);
    expect(purchase.transactions).toEqual([]);
  });

  it('never provides signed buyback bytes', async () => {
    const api = new MockCollectiblesApiClient();

    const buyback = await api.prepareBuyback();

    expect(buyback.transaction).toBe('');
    expect(buyback.amount).toBe('0');
  });

  it('never reports a fixture submission as confirmed', async () => {
    const api = new MockCollectiblesApiClient();

    const receipt = await api.submit();

    expect(receipt.status).toBe('pending');
    expect(receipt.signature).toBe('');
  });

  it.each([
    ['openedAt', true],
    ['insuredValue', false],
  ] as const)(
    'uses the API response shape for sort=%s',
    async (sort, paginated) => {
      const api = new MockCollectiblesApiClient();

      const packs = await api.getPacks({ sort });

      if (paginated)
        expect(packs).toEqual({
          items: expect.any(Array),
          nextCursor: expect.any(String),
        });
      else expect(packs).toEqual(expect.any(Array));
    },
  );
});

describe('Collectibles preview scenarios', () => {
  it('covers both sides of the trending badge threshold in sales order', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getPackTypes({
      sort: 'openedCount',
      order: 'desc',
    });

    expect(items.slice(0, 5).map((item) => item.stats.openedCount)).toEqual([
      56432, 32981, 25730, 20000, 19999,
    ]);
  });

  it('ranks volume independently of the number of openings', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getPackTypes({ sort: 'volume' });

    expect(items[0].pack.code).toBe('onepiece_50');
  });

  it('filters category and name before sorting prices', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getPackTypes({
      category: 'pokemon',
      text: 'pokémon',
      sort: 'price',
      order: 'asc',
    });

    expect(items.map((item) => item.pack.code)).toEqual([
      'pokemon_25',
      'pokemon_50',
      'pokemon_100',
      'pokemon_250',
      'pokemon_500',
      'pokemon_1000',
    ]);
  });

  it('returns the same buyback offers in collection and card detail', async () => {
    const api = new MockCollectiblesApiClient();
    const { items } = await api.getWalletCards();
    const eligible = items.filter(
      (card) => card.buyback?.status === 'available',
    );

    const details = await Promise.all(
      eligible.map(async ({ cardId }) => api.getCard(cardId)),
    );

    expect(details).toEqual(eligible);
  });

  it('exposes six positive, unexpired buyback offers', async () => {
    const api = new MockCollectiblesApiClient();

    const { items, asOf } = await api.getWalletCards();
    const eligible = items.filter(
      (card) => card.buyback?.status === 'available',
    );

    expect(eligible).toHaveLength(6);
    for (const card of eligible) {
      expect(Number(card.buyback?.amount)).toBeGreaterThan(0);
      expect(card.buyback?.expiresAt).toBeGreaterThan(Date.parse(asOf));
    }
  });

  it('includes all buyback statuses in the collection', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getWalletCards();

    expect(new Set(items.map((card) => card.buyback?.status))).toEqual(
      new Set(['available', 'unknown', 'unavailable']),
    );
  });

  describe('Just Opened', () => {
    const request = { sort: 'openedAt' } as const;

    async function readPage(
      api: MockCollectiblesApiClient,
      cursor?: string,
    ): Promise<Page<OpenedPack>> {
      const result = await api.getPacks({ ...request, cursor });
      if (Array.isArray(result)) throw new Error('Expected paginated openings');
      return result;
    }

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('starts with 20 distinct pulls', async () => {
      const api = new MockCollectiblesApiClient();

      const first = await readPage(api);

      expect(new Set(first.items.map(({ packId }) => packId)).size).toBe(20);
    });

    it('releases one pull every five seconds in newest-first order', async () => {
      const api = new MockCollectiblesApiClient();
      const first = await readPage(api);

      for (let count = 1; count <= fixture.openedPacks.length; count += 1) {
        jest.advanceTimersByTime(5000);
        const refreshed = await readPage(api);
        expect(
          refreshed.items.slice(0, count + 1).map(({ packId }) => packId),
        ).toEqual([
          ...fixture.openedPacks
            .slice(0, count)
            .reverse()
            .map(({ packId }) => packId),
          first.items[0].packId,
        ]);
      }
    });

    it('continues from the previous cursor after polling adds new pulls', async () => {
      const api = new MockCollectiblesApiClient();
      const first = await readPage(api);
      if (first.nextCursor === null) throw new Error('Expected a cursor');
      const next = await readPage(api, first.nextCursor);

      jest.advanceTimersByTime(15000);
      const refreshed = await readPage(api, first.nextCursor);

      expect(
        next.items[0].opening.occurredAt < first.items[19].opening.occurredAt,
      ).toBe(true);
      expect(refreshed).toEqual(next);
    });
  });

  describe('wallet opening', () => {
    const request = {
      account: { namespace: 'solana', address: 'viewer' },
      limit: 1,
    } as const;

    it('returns the same pack through the detail endpoint', async () => {
      const api = new MockCollectiblesApiClient();
      const {
        items: [pack],
      } = await api.getWalletPacks(request);

      const detail = await api.getPack({ packId: pack.packId });

      expect(detail).toEqual(pack);
    });

    it('reports the wallet opening in the card stats', async () => {
      const api = new MockCollectiblesApiClient();
      const {
        items: [pack],
      } = await api.getWalletPacks(request);

      const stats = await api.getCardStats({ cardId: pack.card?.cardId ?? '' });

      expect(stats.lastOpening?.packId).toBe(pack.packId);
    });

    it('returns an opened receipt with the wallet card ID', async () => {
      const api = new MockCollectiblesApiClient();
      const {
        items: [pack],
      } = await api.getWalletPacks(request);

      const receipt = await api.open(pack.packId);

      expect(receipt).toMatchObject({
        status: 'opened',
        cardId: pack.card?.cardId,
      });
    });
  });

  it('ranks Greatest Hits by insured value within the selected rarity', async () => {
    const api = new MockCollectiblesApiClient();

    const hits = await api.getPacks({
      sort: 'insuredValue',
      rarity: 'epic',
      limit: 3,
      window: '30d',
    });
    if (!Array.isArray(hits)) throw new Error('Expected ranked hits');

    expect(hits.map((item) => item.card.rarity)).toEqual([
      'epic',
      'epic',
      'epic',
    ]);
    const values = hits.map((item) => Number(item.card.insuredValue));
    expect(values).toEqual([...values].sort((a, b) => b - a));
  });

  it('starts the interval chart at the current pack counter', async () => {
    const api = new MockCollectiblesApiClient();
    const request = { packType: 'pack_partner:pokemon_25' };

    const { items } = await api.getPackTypeEpicIntervals(request);
    const stats = await api.getPackTypeStats(request);

    expect(items).toHaveLength(20);
    expect(items[0]).toMatchObject({
      status: 'ongoing',
      pullCount: stats.pulledSinceLastEpic,
    });
    for (const [index, interval] of items.slice(1).entries()) {
      expect(interval.endPack).toMatchObject({
        packId: items[index].startPackId,
        opening: { occurredAt: items[index].startOpenedAt },
      });
    }
  });

  it.each(fixture.openedPacks)(
    'uses the matching Epic for $packType when limiting the history',
    async ({ packType, packId, packName, chainId, opening, card }) => {
      const api = new MockCollectiblesApiClient();

      const { items } = await api.getPackTypeEpicIntervals({
        packType,
        limit: 2,
      });

      expect(items).toHaveLength(2);
      expect(items[1].endPack).toEqual({
        packId,
        packType,
        packName,
        chainId,
        opening: { occurredAt: opening.occurredAt },
        card,
      });
    },
  );

  it('returns no intervals without an Epic for the requested pack type', async () => {
    const api = new MockCollectiblesApiClient();

    const result = await api.getPackTypeEpicIntervals({
      packType: 'pack_partner:sports_25',
    });

    expect(result.items).toEqual([]);
  });

  it('links each interval to a distinct Epic opening with the same card and timestamp', async () => {
    const api = new MockCollectiblesApiClient();
    const packType = 'pack_partner:pokemon_25';

    const { items } = await api.getPackTypeEpicIntervals({ packType });
    const starts = await Promise.all(
      items.map(async ({ startPackId }) =>
        api.getPack({ packId: startPackId }),
      ),
    );

    expect(new Set(starts.map((pack) => pack.card?.cardId)).size).toBe(
      items.length,
    );
    for (const [index, item] of items.entries()) {
      expect(starts[index].opening?.occurredAt).toBe(item.startOpenedAt);
      if (item.status === 'completed') {
        expect(item.endPack).toMatchObject({
          packId: starts[index - 1].packId,
          opening: { occurredAt: starts[index - 1].opening?.occurredAt },
          card: starts[index - 1].card,
        });
        expect(item.startOpenedAt < item.endPack.opening.occurredAt).toBe(true);
      }
    }
  });

  it('resolves a historical Epic card by the ID embedded in the interval', async () => {
    const api = new MockCollectiblesApiClient();
    const { items } = await api.getPackTypeEpicIntervals({
      packType: 'pack_partner:pokemon_25',
    });
    const historical = items[2];
    if (historical.status !== 'completed')
      throw new Error('Expected a completed interval');

    const card = await api.getCard(historical.endPack.card.cardId);

    expect(card).toMatchObject(historical.endPack.card);
  });

  it('returns an empty history for a negative interval limit', async () => {
    const api = new MockCollectiblesApiClient();

    const result = await api.getPackTypeEpicIntervals({
      packType: 'pack_partner:pokemon_25',
      limit: -1,
    });

    expect(result.items).toEqual([]);
  });

  it('returns no intervals when the pack has an Epic sample but no current count', async () => {
    const api = new MockCollectiblesApiClient();
    const packType = 'pack_partner:pokemon_25';
    const stats = await api.getPackTypeStats({ packType });
    jest
      .spyOn(api, 'getPackTypeStats')
      .mockResolvedValueOnce({ ...stats, pulledSinceLastEpic: null });

    const result = await api.getPackTypeEpicIntervals({ packType });

    expect(result.items).toEqual([]);
  });

  it('paginates the sports pool without exposing an owner offer', async () => {
    const api = new MockCollectiblesApiClient();
    const packType = 'pack_partner:sports_25';

    const first = await api.getPackTypeCards(packType, undefined, 2);
    const second = await api.getPackTypeCards(
      packType,
      first.nextCursor ?? undefined,
      2,
    );

    expect(first.items).toHaveLength(2);
    expect(second.items[0].cardId).not.toBe(first.items[0].cardId);
    expect(first.items[0].buyback).toBeUndefined();
  });

  describe('wallet buyback history', () => {
    const request = {
      account: { namespace: 'solana', address: 'viewer' },
      status: 'bought_back',
    } as const;

    it('agrees with the buyback totals in the wallet stats', async () => {
      const api = new MockCollectiblesApiClient();
      const stats = await api.getWalletStats();

      const { items } = await api.getWalletPacks(request);

      expect(items.map((pack) => pack.buyback?.amount)).toEqual(
        stats.buybackAmounts.map(({ amount }) => amount),
      );
      expect(items).toHaveLength(stats.buybackCount);
    });

    it('excludes the sold card from the current collection', async () => {
      const api = new MockCollectiblesApiClient();
      const {
        items: [soldPack],
      } = await api.getWalletPacks(request);

      const wallet = await api.getWalletCards();

      expect(wallet.items.map(({ cardId }) => cardId)).not.toContain(
        soldPack.card?.cardId,
      );
    });
  });

  it('returns unlocked and locked species by generation', async () => {
    const api = new MockCollectiblesApiClient();

    const dex = await api.getWalletsPokedex({ accounts: [], generation: 1 });
    const summary = await api.getWalletsStats();

    expect(dex.completedCount).toBe(summary.pokedexCompletedCount);
    expect(dex.entries.map((entry) => entry.unlocked)).toEqual([false, true]);
  });

  it('ranks wallets by Epic count', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getWalletLeaderboard({
      sort: 'epic',
      limit: 2,
    });

    expect(items.map((item) => item.score)).toEqual(['12', '7']);
  });

  it('keeps recovery empty for unknown operations', async () => {
    const api = new MockCollectiblesApiClient();

    const pending = await api.transactions();
    const opening = await api.opening('missing');

    expect(pending.items).toEqual([]);
    expect(opening).toEqual({ packId: 'missing', status: 'pending' });
  });

  it('filters wallet cards by both category and name', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getWalletCards('viewer', undefined, {
      category: 'pokemon',
      text: 'pikachu',
    });

    expect(items).toHaveLength(1);
    expect(items[0].name).toContain('Pikachu');
  });
});
