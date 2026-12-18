import { createPackTypeItem } from '#app/features/Collectibles/testUtils/packPartnerFixtures';
import {
  buildPacksCatalog,
  defaultPackFilters,
  getVisiblePacks,
} from './packsCatalog';

function item(packType: string, price: string, categoryId = 'others') {
  return createPackTypeItem({ packType, price, categoryId });
}

const categories = [
  { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
  { id: 'sports', name: 'Sports', sortOrder: 2 },
];

describe('buildPacksCatalog', () => {
  it('hides sold-out packs', () => {
    const { packs } = buildPacksCatalog(
      [
        item('a', '10000000', 'sports'),
        createPackTypeItem({ packType: 'sold-out', availableCount: 0 }),
      ],
      categories,
    );

    expect(packs.map(({ code }) => code)).toEqual(['a']);
  });

  it('sorts by price, then by chip order, with unmapped packs last', () => {
    const { packs } = buildPacksCatalog(
      [
        item('x', '25000000', 'gone'),
        item('a', '25000000', 'sports'),
        item('c', '50000000', 'pokemon'),
        item('b', '25000000', 'pokemon'),
      ],
      categories,
    );

    expect(packs.map(({ code }) => code)).toEqual(['b', 'a', 'x', 'c']);
  });

  it('treats a pack in an unknown category as unmapped', () => {
    const { packs } = buildPacksCatalog(
      [item('d', '5000000', 'gone')],
      categories,
    );

    expect(packs[0].categoryId).toBeUndefined();
  });

  it('preserves the full API menu when the items match a single category', () => {
    const result = buildPacksCatalog(
      [item('a', '10000000', 'sports')],
      categories,
    );

    expect(result.categories).toEqual(categories);
  });

  it('shows every pack by price with no chips when there are no categories', () => {
    const { packs, categories: chips } = buildPacksCatalog(
      [item('a', '30000000', 'pokemon'), item('b', '10000000', 'pokemon')],
      [],
    );

    expect(chips).toEqual([]);
    expect(packs.map(({ code, categoryId }) => [code, categoryId])).toEqual([
      ['b', undefined],
      ['a', undefined],
    ]);
  });
});

describe('getVisiblePacks', () => {
  const { packs } = buildPacksCatalog(
    [
      createPackTypeItem(
        {
          packType: 'cheap',
          name: 'Café',
          price: '99000000',
          categoryId: 'sports',
        },
        { openedCount: 15, epicDelta: -2 },
      ),
      createPackTypeItem(
        {
          packType: 'lower-bound',
          name: 'Standard',
          price: '100000000',
          categoryId: 'pokemon',
        },
        { openedCount: 20, epicDelta: 0 },
      ),
      createPackTypeItem(
        {
          packType: 'upper-bound',
          name: 'Deluxe',
          price: '500000000',
          categoryId: 'pokemon',
        },
        { openedCount: 20, epicDelta: 5 },
      ),
      createPackTypeItem(
        {
          packType: 'expensive',
          name: 'Premium',
          price: '501000000',
          categoryId: 'sports',
        },
        { openedCount: 0 },
      ),
    ],
    categories,
  );

  it.each([
    ['under', ['cheap']],
    ['between', ['lower-bound', 'upper-bound']],
    ['over', ['expensive']],
  ] as const)('filters USD prices in the %s range', (priceRange, codes) => {
    const results = getVisiblePacks(
      packs,
      { ...defaultPackFilters, priceRange },
      '',
    );

    expect(results.map(({ code }) => code)).toEqual(codes);
  });

  it.each([
    [' CAFE ', ['cheap']],
    ['POKEMON', ['lower-bound', 'upper-bound']],
  ])('matches %s against names and categories', (query, codes) => {
    const results = getVisiblePacks(packs, defaultPackFilters, query);

    expect(results.map(({ code }) => code)).toEqual(codes);
  });

  it('combines name or category search with category, price and sort', () => {
    const results = getVisiblePacks(
      packs,
      { priceRange: 'between', sort: 'highest_price' },
      'pokemon',
      'pokemon',
    );

    expect(results.map(({ code }) => code)).toEqual([
      'upper-bound',
      'lower-bound',
    ]);
    expect(
      getVisiblePacks(packs, defaultPackFilters, 'pokemon', 'sports'),
    ).toEqual([]);
  });

  it('sorts popularity by the seven-day count', () => {
    const results = getVisiblePacks(
      packs,
      { ...defaultPackFilters, sort: 'most_popular' },
      '',
    );

    expect(results.map(({ code }) => code)).toEqual([
      'lower-bound',
      'upper-bound',
      'cheap',
      'expensive',
    ]);
  });

  it('ranks Epic hunt by opens over average and puts missing metrics below negative deltas', () => {
    const results = getVisiblePacks(
      packs,
      { ...defaultPackFilters, sort: 'epic_hunt' },
      '',
    );

    expect(results.map(({ code }) => code)).toEqual([
      'upper-bound',
      'lower-bound',
      'cheap',
      'expensive',
    ]);
  });

  it('breaks equal rankings by price and then chip order', () => {
    const { packs: tiedPacks } = buildPacksCatalog(
      [
        item('sports', '100000000', 'sports'),
        item('pokemon', '100000000', 'pokemon'),
        item('cheap', '50000000', 'sports'),
      ],
      categories,
    );

    const results = getVisiblePacks(
      tiedPacks,
      { ...defaultPackFilters, sort: 'most_popular' },
      '',
    );

    expect(results.map(({ code }) => code)).toEqual([
      'cheap',
      'pokemon',
      'sports',
    ]);
  });
});
