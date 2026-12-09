import type { HomePack } from '../types/packs';
import { mockArtworkBaseUrl } from './artwork';

// Placeholder packs until the real APIs are wired.
export const mockHomePacks: HomePack[] = [
  {
    code: 'pack_partner:pokemon_25',
    name: 'Starter Pokémon Gacha Pack',
    subtitle: 'Pokémon',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    imageContentFit: 'cover',
    openedCount: 48210,
    priceUsd: 25,
  },
  {
    code: 'pack_partner:pokemon_50',
    name: 'Elite Pokémon Gacha Pack',
    subtitle: 'Pokémon',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-charged.webp`,
    imageContentFit: 'cover',
    openedCount: 21500,
    priceUsd: 50,
  },
  {
    code: 'pack_partner:onepiece_50',
    name: 'One Piece 50',
    subtitle: 'One Piece',
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    imageContentFit: 'cover',
    openedCount: 9870,
    priceUsd: 50,
  },
];

const mockLatencyMs = 400;

export function fetchMockHomePacks() {
  return new Promise<HomePack[]>((resolve) =>
    setTimeout(() => resolve(mockHomePacks), mockLatencyMs),
  );
}
