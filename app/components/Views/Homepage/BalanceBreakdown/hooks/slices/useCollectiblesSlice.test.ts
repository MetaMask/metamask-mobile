import { renderHook } from '@testing-library/react-native';
import { useCollectiblesSlice } from './useCollectiblesSlice';
import { selectCollectiblesEnabled } from '../../../../../UI/Collectibles/selectors/featureFlags';
import { usePackPartnerAccount } from '../../../../../UI/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount';
import { useCollectiblesWalletCardsBalance } from '../../../../../UI/Collectibles/hooks/collectibles-api/useCollectiblesWalletCardsBalance';
import { useIsScreenFocused } from '../../../../../../hooks/useIsScreenFocused';

jest.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));

jest.mock('../../../../../UI/Collectibles/selectors/featureFlags', () => ({
  selectCollectiblesEnabled: jest.fn(),
}));

jest.mock(
  '../../../../../UI/Collectibles/providers/pack-partner/hooks/usePackPartnerAccount',
  () => ({
    usePackPartnerAccount: jest.fn(),
  }),
);

jest.mock(
  '../../../../../UI/Collectibles/hooks/collectibles-api/useCollectiblesWalletCardsBalance',
  () => ({
    useCollectiblesWalletCardsBalance: jest.fn(),
  }),
);

jest.mock('../../../../../../hooks/useIsScreenFocused', () => ({
  useIsScreenFocused: jest.fn(),
}));

const mockSelectCollectiblesEnabled = jest.mocked(selectCollectiblesEnabled);
const mockUsePackPartnerAccount = jest.mocked(usePackPartnerAccount);
const mockUseCollectiblesWalletCardsBalance = jest.mocked(
  useCollectiblesWalletCardsBalance,
);
const mockUseIsScreenFocused = jest.mocked(useIsScreenFocused);

describe('useCollectiblesSlice', () => {
  const toUserCurrency = (amount: number) => amount;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSelectCollectiblesEnabled.mockReturnValue(true);
    mockUsePackPartnerAccount.mockReturnValue({
      id: 'account-1',
      address: 'solana-address',
    });
    mockUseIsScreenFocused.mockReturnValue(false);
    mockUseCollectiblesWalletCardsBalance.mockReturnValue({
      data: {
        totalInsuredValue: '100000000',
        asOf: '2026-12-14T00:00:00.000Z',
      },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useCollectiblesWalletCardsBalance>);
  });

  it('is ineligible when the feature flag is off', () => {
    mockSelectCollectiblesEnabled.mockReturnValue(false);

    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      key: 'collectibles',
      isVisible: false,
      status: 'ineligible',
      valueFiat: 0,
    });
  });

  it('shows zero for accounts without a Solana address', () => {
    mockUsePackPartnerAccount.mockReturnValue(undefined);

    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      isVisible: true,
      status: 'ready',
      valueFiat: 0,
    });
  });

  it('maps insured value from Collector Crypt into user currency', () => {
    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      status: 'ready',
      valueFiat: 100,
    });
  });

  it('keeps the cached value when a refetch fails', () => {
    mockUseCollectiblesWalletCardsBalance.mockReturnValue({
      data: {
        totalInsuredValue: '100000000',
        asOf: '2026-12-14T00:00:00.000Z',
      },
      isPending: false,
      isError: true,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useCollectiblesWalletCardsBalance>);

    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      status: 'ready',
      valueFiat: 100,
    });
  });

  it('omits collectibles from the total when the API fails', () => {
    mockUseCollectiblesWalletCardsBalance.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useCollectiblesWalletCardsBalance>);

    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      status: 'error',
      valueFiat: 0,
    });
  });

  it('reports an error when the total is missing', () => {
    mockUseCollectiblesWalletCardsBalance.mockReturnValue({
      data: { asOf: '2026-12-14T00:00:00.000Z' },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    } as unknown as ReturnType<typeof useCollectiblesWalletCardsBalance>);

    const { result } = renderHook(() => useCollectiblesSlice(toUserCurrency));

    expect(result.current).toMatchObject({
      status: 'error',
      valueFiat: 0,
    });
  });
});
