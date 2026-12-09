import type { PopularPack } from '../types/packs';
import { mockArtworkBaseUrl } from './artwork';
import { devnetPack } from './devnetPacks';

export const mockPopularPacks: PopularPack[] = [
  {
    ...devnetPack('pack_partner:pokemon_25'),
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    isMachineOpen: true,
  },
  {
    ...devnetPack('pack_partner:onepiece_50'),
    tier: 2,
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    isMachineOpen: true,
  },
  {
    ...devnetPack('pack_partner:pokemon_50'),
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/basketball-overdrive.webp`,
    isMachineOpen: true,
  },
];

const mockLatencyMs = 400;

export async function fetchMockPopularPacks() {
  return new Promise<PopularPack[]>((resolve) =>
    setTimeout(() => resolve(mockPopularPacks), mockLatencyMs),
  );
}
