import { renderHook } from '@testing-library/react-native';
import type { PackCatalogue } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { createPackTypeItem } from '#app/components/UI/Collectibles/testUtils/packPartnerFixtures';
import { useEpicHuntPacks } from '#app/components/UI/Collectibles/hooks/useEpicHuntPacks';

let mockResult: { data?: PackCatalogue; isLoading: boolean };
const mockUsePackTypes = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/usePackTypes',
  () => ({
    usePackTypes: (request: unknown) => {
      mockUsePackTypes(request);
      return mockResult;
    },
  }),
);

const item = createPackTypeItem(
  {
    packType: 'pack_partner:pokemon_50',
    odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 },
  },
  { pulledSinceLastEpic: 32, epicDelta: -68, epicRatio: 0.32 },
);

const catalogue: PackCatalogue = {
  from: '2026-12-01T00:00:00.000Z',
  to: '2026-12-08T00:00:00.000Z',
  items: [item],
  categories: [],
};

describe('useEpicHuntPacks', () => {
  beforeEach(() => {
    mockResult = { data: catalogue, isLoading: false };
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

  it('reads packs ranked by the API Epic ratio over the past 7 days', () => {
    renderHook(() => useEpicHuntPacks());

    expect(mockUsePackTypes).toHaveBeenCalledWith({
      sort: 'epicRatio',
      order: 'desc',
      window: '7d',
    });
  });

  it('keeps the API order', () => {
    mockResult = {
      data: {
        ...catalogue,
        items: [
          { ...item, pack: { ...item.pack, packType: 'low' } },
          { ...item, pack: { ...item.pack, packType: 'high' } },
        ],
      },
      isLoading: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data.map(({ code }) => code)).toEqual([
      'low',
      'high',
    ]);
  });

  it('keeps at most 10 packs', () => {
    mockResult = {
      data: {
        ...catalogue,
        items: Array.from({ length: 12 }, (_, index) => ({
          ...item,
          pack: { ...item.pack, packType: `pack-${index}` },
        })),
      },
      isLoading: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toHaveLength(10);
  });

  it.each([
    ['without an Epic ratio', { stats: { ...item.stats, epicRatio: null } }],
    ['without an Epic delta', { stats: { ...item.stats, epicDelta: null } }],
    [
      'without a pulls since last Epic count',
      { stats: { ...item.stats, pulledSinceLastEpic: null } },
    ],
    ['that is sold out', { pack: { ...item.pack, availableCount: 0 } }],
  ])('skips a pack %s', (_label, overrides) => {
    mockResult = {
      data: { ...catalogue, items: [{ ...item, ...overrides }] },
      isLoading: false,
    };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toEqual([]);
  });

  it('is not loading while the catalogue read is off', () => {
    mockResult = { data: undefined, isLoading: false };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.isLoading).toBe(false);
  });

  it('shows no packs without a catalogue', () => {
    mockResult = { data: undefined, isLoading: false };
    const { result } = renderHook(() => useEpicHuntPacks());

    expect(result.current.data).toEqual([]);
  });
});
