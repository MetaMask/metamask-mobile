import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { buildPacksCatalog } from './packsCatalog';

function item(packType: string, price: string, categoryId = 'others') {
  return createPackTypeItem({ packType, price, categoryId });
}

const categories = [
  { id: 'sports', name: 'Sports', sortOrder: 2 },
  { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
  { id: 'empty', name: 'Empty', sortOrder: 3 },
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

  it('orders chips by the API sort order and drops chips with no open pack', () => {
    const { categories: chips } = buildPacksCatalog(
      [
        item('a', '10000000', 'sports'),
        item('b', '20000000', 'pokemon'),
        createPackTypeItem({
          packType: 'sold-out',
          categoryId: 'empty',
          availableCount: 0,
        }),
      ],
      categories,
    );

    expect(chips).toEqual([
      { id: 'pokemon', name: 'Pokémon' },
      { id: 'sports', name: 'Sports' },
    ]);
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
