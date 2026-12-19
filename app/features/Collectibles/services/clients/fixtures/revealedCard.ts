import type { ApiCard } from '#app/features/Collectibles/services/clients/CollectiblesApiCard.schema';

// Slab photo and metadata from the Pack Partner capture in api.fixtures.ts.
export const mockRevealedCard = {
  cardId: 'mock-ivysaur',
  name: 'Ivysaur',
  year: '2025',
  set: 'Pokémon Japanese M1L Mega Brave',
  gradingCompany: 'PSA',
  grade: '10',
  rarity: 'rare',
  imageUrl:
    'https://d1xpxki1g4htqu.cloudfront.net/HOuz-njw_vheULIxww-8wIpn4xQ8ePJ17knG15JY3tw',
  backImageUrl:
    'https://d1xpxki1g4htqu.cloudfront.net/04WHfXXo-2Lgi0TEYdqIUoHF4Mvhh_v2M6Bn9LoC2cM',
  thumbnailUrl: null,
  insuredValue: '37000000',
  buyback: { status: 'available', amount: '31450000' },
  acquiredAt: null,
  externalCategoryId: null,
  nftStandard: null,
  metadata: null,
  sourcePackType: 'pack_partner:pokemon_25',
} satisfies Omit<ApiCard, 'external_id'>;
