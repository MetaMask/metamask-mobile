import type { PopularPack } from '../types/packs';
import { mockArtworkBaseUrl } from './artwork';

export const mockPopularPacks: PopularPack[] = [
  {
    code: 'pack_partner:pokemon_25',
    name: 'Lorem ipsum',
    category: 'Pokémon',
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    priceUsd: 10,
    isMachineOpen: true,
  },
  {
    code: 'pack_partner:onepiece_50',
    name: 'Consectetur adipiscing',
    category: 'One Piece',
    tier: 2,
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    priceUsd: 50,
    isMachineOpen: true,
  },
  {
    code: 'pack_partner:pokemon_50',
    name: 'Magna aliqua',
    category: 'Basketball',
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/basketball-overdrive.webp`,
    priceUsd: 25,
    isMachineOpen: true,
  },
];

const mockLatencyMs = 400;

export async function fetchMockPopularPacks() {
  return new Promise<PopularPack[]>((resolve) =>
    setTimeout(() => resolve(mockPopularPacks), mockLatencyMs),
  );
}
