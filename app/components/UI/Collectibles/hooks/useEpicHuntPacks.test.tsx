import { renderHook } from '@testing-library/react-native';
import type { PackCatalogue } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { createPack } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { useEpicHuntPacks } from '#app/components/UI/Collectibles/hooks/useEpicHuntPacks';

let mockResult: { data?: PackCatalogue; isPending: boolean };

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypes',
  () => ({
    useCollectiblesPackTypes: () => mockResult,
  }),
);

const pack = createPack({
  packType: 'pack_partner:pokemon_50',
  odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
  pulledSinceLastEpic: 32,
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

  it('gives each pack its ratio', () => {
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data[0].ratio).toBeCloseTo(0.32);
  });

  it('skips packs without a pulls since last Epic count', () => {
    mockResult = {
      data: { ...catalogue, items: [{ ...pack, pulledSinceLastEpic: null }] },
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
