import { renderHook } from '@testing-library/react-native';
import type { PackCatalogue } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { createPack } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { useEpicHuntPacks } from '#app/components/UI/Collectibles/hooks/useEpicHuntPacks';

let mockResult: { data?: PackCatalogue; isPending: boolean };

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackTypes',
  () => ({
    usePackTypes: () => mockResult,
  }),
);

const pack = createPack({
  packType: 'pack_partner:pokemon_50',
  odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
  pulledSinceLastEpic: 32,
  epicDelta: -68,
  epicRatio: 0.32,
});

const catalogue: PackCatalogue = {
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-08T00:00:00.000Z',
  items: [pack],
  categories: [],
};

describe('useEpicHuntPacks', () => {
  beforeEach(() => {
    mockResult = { data: catalogue, isPending: false };
  });

  it('keys each pack by its API pack type', () => {
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data[0].code).toBe('pack_partner:pokemon_50');
  });

  it('labels each pack with its Epic odds and pulls since last Epic', () => {
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data[0].subtitle).toBe(
      'Epic 1% · 32 pulls since last Epic',
    );
  });

  it('gives each pack its pulls over the average', () => {
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data[0].pullsOverAverage).toBe(-68);
  });

  it('gives each pack its API Epic ratio', () => {
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data[0].ratio).toBe(0.32);
  });

  it('ranks packs by Epic ratio, cheaper first on a tie', () => {
    mockResult = {
      data: {
        ...catalogue,
        items: [
          { ...pack, packType: 'low', epicRatio: 0.1 },
          { ...pack, packType: 'pricey', epicRatio: 0.5, price: '50000000' },
          { ...pack, packType: 'cheap', epicRatio: 0.5, price: '25000000' },
        ],
      },
      isPending: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data.map(({ code }) => code)).toEqual([
      'cheap',
      'pricey',
      'low',
    ]);
  });

  it('keeps at most 10 packs', () => {
    mockResult = {
      data: {
        ...catalogue,
        items: Array.from({ length: 12 }, (_, index) => ({
          ...pack,
          packType: `pack-${index}`,
        })),
      },
      isPending: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toHaveLength(10);
  });

  it.each([
    ['without an Epic ratio', { epicRatio: null }],
    ['without an Epic delta', { epicDelta: null }],
    ['without a pulls since last Epic count', { pulledSinceLastEpic: null }],
    ['that is sold out', { availableCount: 0 }],
  ])('skips a pack %s', (_label, overrides) => {
    mockResult = {
      data: { ...catalogue, items: [{ ...pack, ...overrides }] },
      isPending: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toEqual([]);
  });

  it('shows no packs without a catalogue', () => {
    mockResult = { data: undefined, isPending: false };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toEqual([]);
  });
});
