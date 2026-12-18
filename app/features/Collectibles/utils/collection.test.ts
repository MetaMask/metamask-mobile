import { strings } from '../../../../locales/i18n';
import walletCards from '#app/features/Collectibles/services/clients/fixtures/walletCards.json';
import type { CollectiblesCard } from '#app/features/Collectibles/types/collectibles';
import {
  defaultCollectionFilters,
  getBuybackLabel,
  getCollectionValue,
  getVisibleCollectionCards,
  searchCardsByName,
  sortNewestFirst,
} from '#app/features/Collectibles/utils/collection';

const now = 1_000_000_000_000;
const minuteMs = 60 * 1000;
const hourMs = 60 * minuteMs;

const isoAt = (ms: number) => new Date(ms).toISOString();

function card(overrides: Partial<CollectiblesCard> = {}): CollectiblesCard {
  return {
    ...(walletCards.items[0] as CollectiblesCard),
    insuredValue: '100000000',
    acquiredAt: isoAt(now - hourMs),
    buyback: { status: 'available' },
    ...overrides,
  };
}

describe('getCollectionValue', () => {
  it('sums the insured values', () => {
    expect(
      getCollectionValue([
        card({ insuredValue: '100000000' }),
        card({ insuredValue: '25000000' }),
      ]),
    ).toBe(125);
  });

  it('counts a missing insured value as 0', () => {
    expect(getCollectionValue([card({ insuredValue: null }), card()])).toBe(
      100,
    );
  });

  it('is 0 without cards', () => {
    expect(getCollectionValue([])).toBe(0);
  });
});

describe('sortNewestFirst', () => {
  it('puts the most recently received card first', () => {
    const sorted = sortNewestFirst([
      card({ cardId: 'old', acquiredAt: isoAt(now - 2 * hourMs) }),
      card({ cardId: 'new', acquiredAt: isoAt(now) }),
    ]);

    expect(sorted.map(({ cardId }) => cardId)).toEqual(['new', 'old']);
  });
});

describe('searchCardsByName', () => {
  const cards = [
    card({ cardId: 'a', name: 'Lorem ipsum' }),
    card({ cardId: 'b', name: 'Dolor' }),
  ];

  it('matches the card name ignoring case', () => {
    expect(
      searchCardsByName(cards, 'LOREM').map(({ cardId }) => cardId),
    ).toEqual(['a']);
  });

  it('matches only the exact text typed', () => {
    expect(searchCardsByName(cards, 'lorem dolor')).toHaveLength(0);
    expect(searchCardsByName(cards, 'lorm')).toHaveLength(0);
  });

  it('keeps every card for a blank query', () => {
    expect(searchCardsByName(cards, '  ')).toHaveLength(2);
  });
});

describe('getVisibleCollectionCards', () => {
  const cards = [
    card({
      cardId: 'recent',
      name: 'Zapdos',
      insuredValue: '500000000',
      rarity: 'rare',
      grade: 'MINT 9',
      acquiredAt: isoAt(now),
    }),
    card({
      cardId: 'old',
      name: 'Articuno',
      insuredValue: '100000000',
      rarity: 'epic',
      grade: 'GEM-MT 10',
      acquiredAt: isoAt(now - hourMs),
    }),
    card({
      cardId: 'unvalued',
      name: 'Moltres',
      insuredValue: null,
      rarity: 'common',
      grade: null,
      acquiredAt: isoAt(now - 2 * hourMs),
    }),
  ];

  it('includes both price boundaries and excludes cards without an insured value', () => {
    const results = getVisibleCollectionCards(
      cards,
      { ...defaultCollectionFilters, priceRange: 'between' },
      '',
    );

    expect(results.map(({ cardId }) => cardId)).toEqual(['recent', 'old']);
  });

  it.each([
    ['oldest', ['unvalued', 'old', 'recent']],
    ['highest_value', ['recent', 'old', 'unvalued']],
    ['lowest_value', ['old', 'recent', 'unvalued']],
    ['rarity', ['old', 'recent', 'unvalued']],
    ['grade', ['old', 'recent', 'unvalued']],
    ['name', ['old', 'unvalued', 'recent']],
  ] as const)('sorts cards by %s', (sort, expected) => {
    const results = getVisibleCollectionCards(
      cards,
      { ...defaultCollectionFilters, sort },
      '',
    );

    expect(results.map(({ cardId }) => cardId)).toEqual(expected);
  });
});

describe('getBuybackLabel', () => {
  it('counts the hours left', () => {
    expect(
      getBuybackLabel(card({ acquiredAt: isoAt(now - 2 * hourMs) }), now),
    ).toBe(strings('collectibles.collection.buyback_hours', { count: 70 }));
  });

  it('counts the minutes left under one hour', () => {
    expect(
      getBuybackLabel(
        card({ acquiredAt: isoAt(now - 72 * hourMs + 30 * minuteMs) }),
        now,
      ),
    ).toBe(strings('collectibles.collection.buyback_minutes', { count: 30 }));
  });

  it('is hidden once the 72 hour window has closed', () => {
    expect(
      getBuybackLabel(card({ acquiredAt: isoAt(now - 72 * hourMs) }), now),
    ).toBeUndefined();
  });

  it('is hidden when the buyback is not available', () => {
    expect(
      getBuybackLabel(card({ buyback: { status: 'unavailable' } }), now),
    ).toBeUndefined();
  });

  it('is hidden when the receive time is unknown', () => {
    expect(getBuybackLabel(card({ acquiredAt: null }), now)).toBeUndefined();
  });
});
