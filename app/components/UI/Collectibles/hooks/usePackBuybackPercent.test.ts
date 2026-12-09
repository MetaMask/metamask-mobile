import { renderHook } from '@testing-library/react-native';
import { usePackBuybackPercent } from '#app/components/UI/Collectibles/hooks/usePackBuybackPercent';

const mockUseCollectiblesPackTypes = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypes',
  () => ({
    useCollectiblesPackTypes: () => mockUseCollectiblesPackTypes(),
  }),
);

describe('usePackBuybackPercent', () => {
  it('returns the buyback percent of the matching pack', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: {
        items: [
          { packType: 'pack-1', instantBuybackPercent: 85 },
          { packType: 'pack-2', instantBuybackPercent: 90 },
        ],
      },
    });

    const { result } = renderHook(() => usePackBuybackPercent('pack-2'));

    expect(result.current).toBe(90);
  });

  it('returns the buyback percent when matched by external_id', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: {
        items: [
          {
            packType: 'pack_partner:pokemon_25',
            external_id: 'pokemon_25',
            instantBuybackPercent: 85,
          },
        ],
      },
    });

    const { result } = renderHook(() => usePackBuybackPercent('pokemon_25'));

    expect(result.current).toBe(85);
  });

  it('returns 0 while the catalog is not loaded', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({ data: undefined });

    const { result } = renderHook(() => usePackBuybackPercent('pack-1'));

    expect(result.current).toBe(0);
  });

  it('returns 0 when the pack is not in the catalog', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: { items: [{ packType: 'pack-1', instantBuybackPercent: 85 }] },
    });

    const { result } = renderHook(() => usePackBuybackPercent('unknown'));

    expect(result.current).toBe(0);
  });
});
