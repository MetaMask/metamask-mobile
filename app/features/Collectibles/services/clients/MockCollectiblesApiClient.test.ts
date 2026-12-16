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

  it('keeps offer amounts and countdowns consistent between collection and detail', async () => {
    const api = new MockCollectiblesApiClient();
    const { items, asOf } = await api.getWalletCards();
    const eligible = items.filter(
      (card) => card.buyback?.status === 'available',
    );

    const details = await Promise.all(
      eligible.map(async (card) => api.getCard(card.cardId)),
    );

    expect(details).toEqual(eligible);
    expect(eligible).toHaveLength(6);
    for (const card of eligible) {
      expect(Number(card.buyback?.amount)).toBeGreaterThan(0);
      expect(card.buyback?.expiresAt).toBeGreaterThan(Date.parse(asOf));
    }
    expect(new Set(items.map((card) => card.buyback?.status))).toEqual(
      new Set(['available', 'unknown', 'unavailable']),
    );
  });

  it('provides a full Just Opened row with distinct pulls and stable pagination during polling', async () => {
    jest.useFakeTimers();
    try {
      const api = new MockCollectiblesApiClient();
      const request = { sort: 'openedAt' } as const;

      const first = await api.getPacks(request);
      jest.advanceTimersByTime(5000);
      const refreshed = await api.getPacks(request);
      if (Array.isArray(first) || Array.isArray(refreshed))
        throw new Error('Expected paginated openings');
      const next = await api.getPacks({
        ...request,
        cursor: first.nextCursor ?? undefined,
      });
      if (Array.isArray(next)) throw new Error('Expected another page');

      expect(new Set(first.items.map((pack) => pack.packId)).size).toBe(20);
      expect(refreshed.items[0].packId).toBe(fixture.openedPacks[0].packId);
      expect(refreshed.items[1]).toEqual(first.items[0]);
      expect(
        next.items[0].opening.occurredAt < first.items[19].opening.occurredAt,
      ).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('links a wallet opening to the pack, card stats and opening receipt', async () => {
    const api = new MockCollectiblesApiClient();
    const {
      items: [pack],
    } = await api.getWalletPacks({
      account: { namespace: 'solana', address: 'viewer' },
      limit: 1,
    });

    const detail = await api.getPack({ packId: pack.packId });
    const stats = await api.getCardStats({ cardId: pack.card?.cardId ?? '' });
    const receipt = await api.open(pack.packId);

    expect(detail).toEqual(pack);
    expect(stats.lastOpening?.packId).toBe(pack.packId);
    expect(receipt).toMatchObject({
      status: 'opened',
      cardId: pack.card?.cardId,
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
    expect(items[1].endPackId).toBe(items[0].startPackId);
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

  it('returns a past sale outside of the current inventory', async () => {
    const api = new MockCollectiblesApiClient();

    const { items } = await api.getWalletPacks({
      account: { namespace: 'solana', address: 'viewer' },
      status: 'bought_back',
    });
    const wallet = await api.getWalletCards();
    const stats = await api.getWalletStats();

    expect(items).toHaveLength(stats.buybackCount);
    expect(items[0].buyback?.amount).toBe(stats.buybackAmounts[0].amount);
    expect(wallet.items.map((card) => card.cardId)).not.toContain(
      items[0].card?.cardId,
    );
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
