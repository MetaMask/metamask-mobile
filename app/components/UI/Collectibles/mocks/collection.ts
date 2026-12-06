import type { CollectiblesCard } from '../types/collectibles';

const hourMs = 60 * 60 * 1000;

const hoursAgo = (now: number, hours: number) =>
  new Date(now - hours * hourMs).toISOString();

export function buildMockCollectionCard(
  overrides: Partial<CollectiblesCard> = {},
): CollectiblesCard {
  return {
    cardId: 'card-1',
    external_id: 'card-1',
    name: 'Lorem ipsum',
    imageUrl: null,
    thumbnailUrl: null,
    insuredValue: null,
    grade: null,
    acquiredAt: null,
    category: null,
    rarity: null,
    nftStandard: null,
    buyback: { status: 'unknown' },
    ...overrides,
  };
}

export function buildMockCollectionCards(now: number): CollectiblesCard[] {
  return [
    buildMockCollectionCard({
      cardId: 'card-1',
      external_id: 'card-1',
      name: 'Lorem ipsum PSA 10',
      grade: 'GEM-MT 10',
      gradingCompany: 'PSA',
      insuredValue: '420000000',
      rarity: 'epic',
      acquiredAt: hoursAgo(now, 2),
      buyback: { status: 'available' },
    }),
    buildMockCollectionCard({
      cardId: 'card-2',
      external_id: 'card-2',
      name: 'Dolor sit amet',
      grade: 'MINT 9',
      gradingCompany: 'PSA',
      insuredValue: '85000000',
      rarity: 'rare',
      acquiredAt: hoursAgo(now, 71.5),
      buyback: { status: 'available' },
    }),
    buildMockCollectionCard({
      cardId: 'card-3',
      external_id: 'card-3',
      name: 'Consectetur adipiscing elit sed do eiusmod',
      grade: 'NM-MT 8',
      gradingCompany: 'BGS',
      insuredValue: '32000000',
      rarity: 'uncommon',
      acquiredAt: hoursAgo(now, 5 * 24),
      buyback: { status: 'unavailable' },
    }),
    buildMockCollectionCard({
      cardId: 'card-4',
      external_id: 'card-4',
      name: 'Tempor incididunt',
      rarity: 'common',
      acquiredAt: hoursAgo(now, 30),
      buyback: { status: 'available' },
    }),
    buildMockCollectionCard({
      cardId: 'card-5',
      external_id: 'card-5',
      name: 'Magna aliqua',
      grade: 'MINT 9',
      gradingCompany: 'CGC',
      insuredValue: '150000000',
      rarity: 'rare',
      acquiredAt: hoursAgo(now, 12 * 24),
      buyback: { status: 'unknown' },
    }),
  ];
}

const mockLatencyMs = 400;

export async function fetchMockCollectionCards() {
  await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
  return buildMockCollectionCards(Date.now());
}
