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
    code: 'lorem-3',
    name: 'Tempor incididunt',
    category: 'Pokémon',
    tier: 3,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-ghosts.webp`,
    priceUsd: 100,
    isMachineOpen: false,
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
  {
    code: 'lorem-5',
    name: 'Veniam quis nostrud exercitation ullamco laboris',
    category: 'Football',
    tier: 2,
    imageUrl: `${mockArtworkBaseUrl}/football-overdrive.webp`,
    priceUsd: 50,
    isMachineOpen: true,
  },
  {
    code: 'lorem-6',
    name: 'Laboris nisi',
    category: 'Pokémon',
    tier: 4,
    isMachineOpen: true,
  },
  {
    code: 'lorem-7',
    name: 'Commodo consequat',
    category: 'Lorcana',
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/disney-lorcana-charged.webp`,
    priceUsd: 25,
    isMachineOpen: true,
  },
  {
    code: 'lorem-8',
    name: 'Reprehenderit in voluptate',
    category: 'Pokémon',
    tier: 2,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-charged.webp`,
    priceUsd: 50,
    isMachineOpen: true,
  },
  {
    code: 'lorem-9',
    name: 'Fugiat nulla pariatur',
    category: 'Baseball',
    tier: 3,
    imageUrl: `${mockArtworkBaseUrl}/baseball-supreme.webp`,
    priceUsd: 100,
    isMachineOpen: true,
  },
  {
    code: 'lorem-10',
    name: 'Occaecat cupidatat',
    category: 'One Piece',
    tier: 1,
    imageUrl: `${mockArtworkBaseUrl}/one-piece-supreme.webp`,
    priceUsd: 25,
    isMachineOpen: true,
  },
  {
    code: 'lorem-11',
    name: 'Sunt in culpa',
    category: 'Pokémon',
    tier: 4,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-paragon.webp`,
    priceUsd: 250,
    isMachineOpen: true,
  },
  {
    code: 'lorem-12',
    name: 'Officia deserunt',
    category: 'Lorcana',
    tier: 2,
    priceUsd: 50,
    isMachineOpen: true,
  },
  {
    code: 'lorem-13',
    name: 'Mollit anim',
    category: 'Basketball',
    tier: 3,
    priceUsd: 100,
    isMachineOpen: true,
  },
];

const mockLatencyMs = 400;

export async function fetchMockPopularPacks() {
  return new Promise<PopularPack[]>((resolve) =>
    setTimeout(() => resolve(mockPopularPacks), mockLatencyMs),
  );
}
