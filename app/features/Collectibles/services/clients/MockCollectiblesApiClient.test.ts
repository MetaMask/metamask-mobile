import { MockCollectiblesApiClient } from './MockCollectiblesApiClient';
import fixture from './fixtures/devnet.json';
import walletCards from './fixtures/walletCards.json';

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
    const walletCard = walletCards.items[0];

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

  it('leaves the icon URL unset for categories with unpublished artwork', async () => {
    const api = new MockCollectiblesApiClient();

    const { categories } = await api.getCategories();

    expect(categories).toEqual(
      expect.arrayContaining(
        ['anime', 'dragon-ball-z', 'soccer', 'others'].map((id) =>
          expect.objectContaining({ id, iconUrl: null }),
        ),
      ),
    );
  });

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
        expect(packs).toEqual({ items: expect.any(Array), nextCursor: null });
      else expect(packs).toEqual(expect.any(Array));
    },
  );
});
