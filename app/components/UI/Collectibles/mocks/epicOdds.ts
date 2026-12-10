import type { EpicHuntMachine } from '../types/packs';
import { devnetPacks } from './devnetPacks';
import { mockCatalogPacks } from './packsCatalog';

const mockEpicStats: Record<
  string,
  Pick<EpicHuntMachine, 'epicOdds' | 'pullsSinceEpic'>
> = Object.fromEntries(
  devnetPacks.map(({ pack, stats }) => [
    pack.packType,
    { epicOdds: pack.odds.epic, pullsSinceEpic: stats.pulledSinceLastEpic },
  ]),
);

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
