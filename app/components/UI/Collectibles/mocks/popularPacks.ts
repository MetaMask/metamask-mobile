import type { PopularPack } from '../types/packs';

export const mockPopularPacks: PopularPack[] = [
  {
    code: 'lorem-1',
    name: 'Lorem ipsum',
    category: 'Pokémon',
    tier: 1,
    price: 25,
    isOpen: true,
  },
  {
    code: 'lorem-2',
    name: 'Consectetur adipiscing',
    category: 'One Piece',
    tier: 2,
    price: 50,
    isOpen: true,
  },
  {
    code: 'lorem-3',
    name: 'Tempor incididunt',
    category: 'Pokémon',
    tier: 3,
    price: 100,
    isOpen: false,
  },
  {
    code: 'lorem-4',
    name: 'Magna aliqua',
    category: 'Basketball',
    tier: 1,
    price: 25,
    isOpen: true,
  },
  {
    code: 'lorem-5',
    name: 'Veniam quis nostrud exercitation ullamco laboris',
    category: 'Football',
    tier: 2,
    price: 50,
    isOpen: true,
  },
  {
    code: 'lorem-6',
    name: 'Laboris nisi',
    category: 'Pokémon',
    tier: 4,
    isOpen: true,
  },
  {
    code: 'lorem-7',
    name: 'Commodo consequat',
    category: 'Lorcana',
    tier: 1,
    price: 25,
    isOpen: true,
  },
  {
    code: 'lorem-8',
    name: 'Reprehenderit in voluptate',
    category: 'Pokémon',
    tier: 2,
    price: 50,
    isOpen: true,
  },
  {
    code: 'lorem-9',
    name: 'Fugiat nulla pariatur',
    category: 'Baseball',
    tier: 3,
    price: 100,
    isOpen: true,
  },
  {
    code: 'lorem-10',
    name: 'Occaecat cupidatat',
    category: 'One Piece',
    tier: 1,
    price: 25,
    isOpen: true,
  },
  {
    code: 'lorem-11',
    name: 'Sunt in culpa',
    category: 'Pokémon',
    tier: 4,
    price: 250,
    isOpen: true,
  },
  {
    code: 'lorem-12',
    name: 'Officia deserunt',
    category: 'Lorcana',
    tier: 2,
    price: 50,
    isOpen: true,
  },
  {
    code: 'lorem-13',
    name: 'Mollit anim',
    category: 'Basketball',
    tier: 3,
    price: 100,
    isOpen: true,
  },
];

const mockLatencyMs = 400;

export async function fetchMockPopularPacks() {
  return new Promise<PopularPack[]>((resolve) =>
    setTimeout(() => resolve(mockPopularPacks), mockLatencyMs),
  );
}
