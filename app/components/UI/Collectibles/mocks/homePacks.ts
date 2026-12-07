import type { HomePack } from '../types/packs';
import { mockArtworkBaseUrl } from './artwork';

// Placeholder packs until the real APIs are wired.
export const mockHomePacks: HomePack[] = [
  {
    code: 'lorem-1',
    name: 'Lorem ipsum',
    subtitle: 'Dolor sit amet',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    imageContentFit: 'cover',
    openedCount: 48210,
    priceUsd: 10,
  },
  {
    code: 'lorem-2',
    name: 'Consectetur adipiscing',
    subtitle: 'Sed do eiusmod',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-charged.webp`,
    imageContentFit: 'cover',
    openedCount: 21500,
    priceUsd: 10,
  },
  {
    code: 'lorem-3',
    name: 'Tempor incididunt',
    subtitle: 'Ut labore et dolore',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-ghosts.webp`,
    imageContentFit: 'cover',
    openedCount: 19999,
    priceUsd: 50,
  },
  {
    code: 'lorem-4',
    name: 'Magna aliqua',
    subtitle: 'Ut enim ad minim',
    imageUrl: `${mockArtworkBaseUrl}/sports-core.webp`,
    imageContentFit: 'cover',
    openedCount: 12345,
    priceUsd: 100,
  },
  {
    code: 'lorem-5',
    name: 'Veniam quis nostrud',
    subtitle: 'Exercitation ullamco',
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    imageContentFit: 'cover',
    openedCount: 9870,
    priceUsd: 15,
  },
  {
    code: 'lorem-6',
    name: 'Laboris nisi',
    subtitle: 'Ut aliquip ex ea',
    imageUrl: `${mockArtworkBaseUrl}/disney-lorcana-charged.webp`,
    imageContentFit: 'cover',
    openedCount: 6789,
    priceUsd: 30,
  },
  {
    code: 'lorem-7',
    name: 'Commodo consequat',
    subtitle: 'Duis aute irure',
    imageUrl: `${mockArtworkBaseUrl}/one-piece-supreme.webp`,
    imageContentFit: 'cover',
    openedCount: 4321,
    priceUsd: 20,
  },
  {
    code: 'lorem-8',
    name: 'Reprehenderit in voluptate',
    subtitle: 'Velit esse cillum',
    imageUrl: `${mockArtworkBaseUrl}/anime-amped.webp`,
    imageContentFit: 'cover',
    openedCount: 2500,
    priceUsd: 75,
  },
  {
    code: 'lorem-9',
    name: 'Fugiat nulla pariatur',
    subtitle: 'Excepteur sint',
    imageUrl: `${mockArtworkBaseUrl}/pokemon-paragon.webp`,
    imageContentFit: 'cover',
    openedCount: 1234,
    priceUsd: 5,
  },
  {
    code: 'lorem-10',
    name: 'Occaecat cupidatat',
    subtitle: 'Non proident sunt',
    imageUrl: `${mockArtworkBaseUrl}/sports-iconic.webp`,
    imageContentFit: 'cover',
    openedCount: 567,
    priceUsd: 40,
  },
];

const mockLatencyMs = 400;

export function fetchMockHomePacks() {
  return new Promise<HomePack[]>((resolve) =>
    setTimeout(() => resolve(mockHomePacks), mockLatencyMs),
  );
}
