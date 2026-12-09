import { renderHook } from '@testing-library/react-native';
import { usePackType } from '#app/components/UI/Collectibles/hooks/usePackType';

const mockUseCollectiblesPackTypes = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useCollectiblesPackTypes',
  () => ({
    useCollectiblesPackTypes: () => mockUseCollectiblesPackTypes(),
  }),
);

const starterPack = {
  packType: 'pack_partner:pokemon_25',
  instantBuybackPercent: 85,
};
const elitePack = {
  packType: 'pack_partner:pokemon_50',
  instantBuybackPercent: 90,
};

describe('usePackType', () => {
  it('returns the matching pack from the catalogue', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: { items: [starterPack, elitePack] },
      isPending: false,
    });

    const { result } = renderHook(() => usePackType(elitePack.packType));

    expect(result.current.data).toBe(elitePack);
    expect(result.current.isPending).toBe(false);
  });

  it('returns no pack while the catalogue is pending', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: undefined,
      isPending: true,
    });

    const { result } = renderHook(() => usePackType(starterPack.packType));

    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(true);
  });

  it('returns no pack when the pack type is not in the catalogue', () => {
    mockUseCollectiblesPackTypes.mockReturnValue({
      data: { items: [starterPack] },
      isPending: false,
    });

    const { result } = renderHook(() => usePackType('pack_partner:unknown'));

    expect(result.current.data).toBeUndefined();
    expect(result.current.isPending).toBe(false);
  });
});
