import { renderHook } from '@testing-library/react-native';
import type { PackCatalogue } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { createPack } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { usePacksCatalog } from '#app/components/UI/Collectibles/hooks/usePacksCatalog';

let mockResult: { data?: PackCatalogue; isPending: boolean };

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypes',
  () => ({
    useCollectiblesPackTypes: () => mockResult,
  }),
);

const pokemonPack = createPack({
  packType: 'pack_partner:pokemon_50',
  categoryId: 'pokemon',
  price: '50000000',
  imageUrl: 'https://example.com/pokemon.png',
});
const otherPack = createPack({
  external_id: 'other_25',
  packType: 'pack_partner:other_25',
  categoryId: 'others',
  price: '25000000',
  imageUrl: null,
});

const catalogue: PackCatalogue = {
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-08T00:00:00.000Z',
  items: [pokemonPack, otherPack],
  categories: [
    { id: 'others', name: 'Others', sortOrder: 2 },
    { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
  ],
};

describe('usePacksCatalog', () => {
  beforeEach(() => {
    mockResult = { data: catalogue, isPending: false };
  });

  it('is pending while the catalogue loads', () => {
    mockResult = { data: undefined, isPending: true };
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current.isPending).toBe(true);
  });

  it('keys each pack by its API pack type', () => {
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current.packs.map(({ code }) => code)).toEqual([
      'pack_partner:other_25',
      'pack_partner:pokemon_50',
    ]);
  });

  it('converts the price from base units', () => {
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current.packs[0].priceUsd).toBe(25);
  });

  it('orders the category chips by the API sort order', () => {
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current.categories.map(({ id }) => id)).toEqual([
      'pokemon',
      'others',
    ]);
  });

  it('hides packs that are sold out', () => {
    mockResult = {
      data: { ...catalogue, items: [{ ...pokemonPack, availableCount: 0 }] },
      isPending: false,
    };
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current.packs).toEqual([]);
  });

  it('shows no packs or chips without a catalogue', () => {
    mockResult = { data: undefined, isPending: false };
    const { result } = renderHook(() => usePacksCatalog());

    expect(result.current).toEqual({
      packs: [],
      categories: [],
      isPending: false,
    });
  });
});
