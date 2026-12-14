import { renderHook } from '@testing-library/react-native';
import walletCards from '#app/components/UI/Collectibles/services/clients/fixtures/walletCards.json';
import { useCollectionCards } from '#app/components/UI/Collectibles/hooks/useCollectionCards';

const mockUsePackPartnerAccount = jest.fn();
const mockUseWalletCards = jest.fn();

jest.mock(
  '#app/components/UI/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount',
  () => ({
    usePackPartnerAccount: () => mockUsePackPartnerAccount(),
  }),
);

jest.mock(
  '#app/components/UI/Collectibles/hooks/collectibles-api/useWalletCards',
  () => ({
    useWalletCards: (...args: unknown[]) => mockUseWalletCards(...args),
  }),
);

describe('useCollectionCards', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePackPartnerAccount.mockReturnValue({
      id: 'account-1',
      address: 'solana-address-1',
    });
    mockUseWalletCards.mockReturnValue({
      data: undefined,
      isPending: true,
      isError: false,
    });
  });

  it('queries wallet cards for the selected account', () => {
    const card = walletCards.items[0];
    mockUseWalletCards.mockReturnValue({
      data: {
        items: [card],
        nextCursor: null,
        totalInsuredValue: '100000000',
        asOf: '2026-12-10T00:00:00.000Z',
      },
      isPending: false,
      isError: false,
    });

    const { result } = renderHook(() => useCollectionCards());

    expect(mockUseWalletCards).toHaveBeenCalledWith('solana-address-1', {
      enabled: true,
    });
    expect(result.current).toEqual({
      data: [card],
      categories: [],
      isPending: false,
      isError: false,
    });
  });

  it('returns the wallet categories in catalogue order', () => {
    mockUseWalletCards.mockReturnValue({
      data: {
        items: [],
        nextCursor: null,
        totalInsuredValue: '0',
        asOf: '2026-12-10T00:00:00.000Z',
        categories: [
          { id: 'basketball', name: 'Basketball', sortOrder: 9 },
          { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
        ],
      },
      isPending: false,
      isError: false,
    });

    const { result } = renderHook(() => useCollectionCards());

    expect(result.current.categories).toEqual([
      { id: 'pokemon', name: 'Pokémon', sortOrder: 1 },
      { id: 'basketball', name: 'Basketball', sortOrder: 9 },
    ]);
  });

  it('returns an empty list and disables the query when no Solana account is selected', () => {
    mockUsePackPartnerAccount.mockReturnValue(undefined);

    const { result } = renderHook(() => useCollectionCards());

    expect(mockUseWalletCards).toHaveBeenCalledWith('', { enabled: false });
    expect(result.current).toEqual({
      data: [],
      categories: [],
      isPending: false,
      isError: false,
    });
  });

  it('forwards loading and error states when an account is selected', () => {
    mockUseWalletCards.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    });

    const { result } = renderHook(() => useCollectionCards());

    expect(result.current).toEqual({
      data: undefined,
      categories: [],
      isPending: false,
      isError: true,
    });
  });
});
