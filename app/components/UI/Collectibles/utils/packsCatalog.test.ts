import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { buildPacksCatalog } from './packsCatalog';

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
