import { createCard, createPack } from '../testUtils';
import { filterPacks, matchesSearch, sortCollection } from './discoveryFilters';

describe('collectibles catalogue filters', () => {
  it('matches accented pack names without case or accent sensitivity', () => {
    const name = 'Pokémon Starter';

    const match = matchesSearch(name, ' POKEMON ');

    expect(match).toBe(true);
  });

  it.each([
    ['Dragon Ball', 'dragonball'],
    ['Dragonball', 'dragon ball'],
  ])('matches the Replit category alias %s with %s', (name, query) => {
    expect(matchesSearch(name, query)).toBe(true);
  });

  it('keeps boundary prices in exactly one range without mutating source order', () => {
    const packs = [500, 25, 501, 100, 99].map((price) =>
      createPack({
        external_id: `pack_${price}`,
        price: String(price * 1_000_000),
      }),
    );

    const visible = filterPacks(packs, {
      query: '',
      range: '100to500',
    });

    expect(visible.map((pack) => pack.price)).toEqual([
      '500000000',
      '100000000',
    ]);
    expect(packs.map((pack) => pack.price)).toEqual([
      '500000000',
      '25000000',
      '501000000',
      '100000000',
      '99000000',
    ]);
  });

  it('keeps the mapped name when a provider changes its price', () => {
    const pack = createPack({
      external_id: 'pokemon_50',
      name: 'Provider title',
      price: '100000000',
    });
    const options = {
      query: 'Charged',
      range: 'all',
    } as const;

    const visible = filterPacks([pack], options);
    const inferredNameMatches = filterPacks([pack], {
      ...options,
      query: 'Overdrive',
    });

    expect(visible).toEqual([pack]);
    expect(visible[0].price).toBe('100000000');
    expect(inferredNameMatches).toEqual([]);
  });

  it('sorts unknown insured values last rather than treating them as zero', () => {
    const cards = [
      createCard({ cardId: 'unknown', insuredValue: undefined }),
      createCard({ cardId: 'high', insuredValue: '100000000' }),
      createCard({ cardId: 'low', insuredValue: '10000000' }),
    ];

    const visible = sortCollection(cards, 'valueAsc');

    expect(visible.map((card) => card.cardId)).toEqual([
      'low',
      'high',
      'unknown',
    ]);
  });

  it('searches the approved display name and price and preserves server order', () => {
    const packs = [
      createPack({
        external_id: 'sports_25',
        name: 'Sports pack',
        category: 'Sports',
        price: '25000000',
      }),
      createPack({
        external_id: 'pokemon_25',
        name: 'Starter Pokemon',
        price: '25000000',
      }),
    ];
    const options = {
      query: 'Core',
      range: 'all',
    } as const;

    expect(filterPacks(packs, options).map((pack) => pack.external_id)).toEqual(
      ['sports_25', 'pokemon_25'],
    );
    expect(filterPacks(packs, { ...options, query: '25' })).toHaveLength(2);
  });
});
