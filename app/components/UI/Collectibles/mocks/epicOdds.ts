import type { EpicHuntMachine } from '../types/packs';
import { mockCatalogPacks } from './packsCatalog';

const mockEpicStats: Record<
  string,
  Pick<EpicHuntMachine, 'epicOdds' | 'pullsSinceEpic'>
> = {
  'pack_partner:pokemon_25': { epicOdds: 0.005, pullsSinceEpic: 340 },
  'pack_partner:pokemon_50': { epicOdds: 0.01, pullsSinceEpic: 150 },
  'pack_partner:onepiece_50': { epicOdds: 0.02, pullsSinceEpic: 61 },
};

export const mockEpicOddsMachines: EpicHuntMachine[] = mockCatalogPacks
  .filter((pack) => pack.code in mockEpicStats)
  .map((pack) => ({
    ...pack,
    isApproved: true,
    ...mockEpicStats[pack.code],
  }));

const mockLatencyMs = 400;

export async function fetchMockEpicOddsMachines() {
  await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
  return mockEpicOddsMachines;
}
