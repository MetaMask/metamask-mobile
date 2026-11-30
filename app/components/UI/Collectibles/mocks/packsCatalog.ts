import type { CatalogPack, PackCategoryMapping } from '../types/packs';

const mockArtworkBaseUrl =
  'https://raw.githubusercontent.com/MetaMask/metamask-mobile/af8e62dc09bbef54ef4e39031677dad3c3a93d8b/app/components/UI/Collectibles/assets/named-packs';

export const mockCatalogPacks: CatalogPack[] = [
  {
    code: 'pack-1',
    name: 'Lorem ipsum',
    openedCount: 48210,
    priceUsd: 25,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-core.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-2',
    name: 'Consectetur adipiscing',
    openedCount: 21500,
    priceUsd: 25,
    imageUrl: `${mockArtworkBaseUrl}/one-piece-charged.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-3',
    name: 'Tempor incididunt',
    openedCount: 19999,
    priceUsd: 50,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-charged.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-4',
    name: 'Magna aliqua',
    openedCount: 12345,
    priceUsd: 10,
    imageUrl: `${mockArtworkBaseUrl}/sports-core.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-5',
    name: 'Veniam quis nostrud',
    openedCount: 9870,
    priceUsd: 100,
    imageUrl: `${mockArtworkBaseUrl}/watches-iconic.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-6',
    name: 'Laboris nisi',
    openedCount: 6789,
    priceUsd: 15,
    imageUrl: `${mockArtworkBaseUrl}/disney-lorcana-charged.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-7',
    name: 'Reprehenderit in voluptate velit esse cillum dolore',
    openedCount: 4321,
    priceUsd: 50,
    imageUrl: `${mockArtworkBaseUrl}/one-piece-supreme.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-8',
    name: 'Fugiat nulla pariatur',
    openedCount: 2500,
    priceUsd: 5,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-paragon.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-9',
    name: 'Occaecat cupidatat',
    openedCount: 1234,
    priceUsd: 75,
    imageUrl: `${mockArtworkBaseUrl}/sports-iconic.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-10',
    name: 'Non proident',
    openedCount: 567,
    priceUsd: 25,
    imageUrl: `${mockArtworkBaseUrl}/anime-amped.webp`,
    isMachineOpen: true,
  },
  {
    code: 'pack-11',
    name: 'Sunt in culpa',
    openedCount: 321,
    priceUsd: 20,
    imageUrl: `${mockArtworkBaseUrl}/riftbound-charged.webp`,
    isMachineOpen: false,
  },
  {
    code: 'pack-12',
    name: 'Officia deserunt',
    openedCount: 89,
    imageUrl: `${mockArtworkBaseUrl}/pokemon-supreme.webp`,
    isMachineOpen: true,
  },
];

export const mockPackCategoryMapping: PackCategoryMapping = {
  categories: [
    { id: 'pokemon', name: 'Pokémon' },
    { id: 'one-piece', name: 'One Piece' },
    { id: 'sports', name: 'Sports' },
    { id: 'watches', name: 'Watches' },
    { id: 'riftbound', name: 'Riftbound' },
    { id: 'lorcana', name: 'Disney Lorcana' },
  ],
  packCategories: {
    'pack-1': 'pokemon',
    'pack-2': 'one-piece',
    'pack-3': 'pokemon',
    'pack-4': 'sports',
    'pack-5': 'watches',
    'pack-6': 'lorcana',
    'pack-7': 'one-piece',
    'pack-8': 'pokemon',
    'pack-9': 'sports',
    'pack-11': 'riftbound',
    'pack-12': 'pokemon',
  },
};

const mockLatencyMs = 400;

export async function fetchMockCatalogPacks() {
  await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
  return mockCatalogPacks;
}

export async function fetchMockPackCategoryMapping() {
  await new Promise((resolve) => setTimeout(resolve, mockLatencyMs));
  return mockPackCategoryMapping;
}
