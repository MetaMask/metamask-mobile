import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import { selectMoneyAccountPremiumVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { selectMoneyAccountPlusSubscription } from '../../../../selectors/subscriptionController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import {
  clearReportedMoneyInterestError,
  reportMoneyInterestError,
} from '../utils/reportMoneyInterestError';
import useMoneyPremiumAccountInterest from './useMoneyPremiumAccountInterest';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));

jest.mock('../utils/reportMoneyInterestError', () => ({
  reportMoneyInterestError: jest.fn(),
  clearReportedMoneyInterestError: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockReportMoneyInterestError = jest.mocked(reportMoneyInterestError);
const mockClearReportedMoneyInterestError = jest.mocked(
  clearReportedMoneyInterestError,
);

const MOCK_ADDRESS = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const MOCK_VAULT_ADDRESS = '0xBFeC8c2b1ccea3931a1363E4CaC27352c1C908B7';
const MOCK_FALLBACK_VAULT_ADDRESS =
  '0x1111111111111111111111111111111111111111';
const MOCK_QUERY_RESULT = {
  data: undefined,
  isLoading: false,
  isError: false,
};

function setSelectors({
  address = MOCK_ADDRESS,
  tokenAddress = MOCK_VAULT_ADDRESS,
  paymentType = 'crypto',
  premiumChainId = '0x8f',
}: {
  address?: string;
  tokenAddress?: string;
  paymentType?: 'crypto' | 'card';
  premiumChainId?: string;
} = {}) {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPrimaryMoneyAccount) {
      return address ? { address } : undefined;
    }
    if (selector === selectMoneyAccountPremiumVaultConfig) {
      return premiumChainId
        ? {
            chainId: premiumChainId,
            boringVault: MOCK_FALLBACK_VAULT_ADDRESS,
            tellerAddress: '0x2D49EA58A4C70b62c8B56DE971310d9e999c8117',
            accountantAddress: '0x7382c5b8B51B8C4f127B3123C1039581BAA5A06B',
            lensAddress: '0xA816ECd922de94c6879AD23B9A884dB257F20947',
          }
        : undefined;
    }
    if (selector === selectMoneyAccountPlusSubscription) {
      if (paymentType === 'card') {
        return {
          paymentMethod: {
            type: 'card',
            card: { brand: 'visa', last4: '1234' },
          },
        };
      }
      return tokenAddress
        ? {
            paymentMethod: {
              type: 'crypto',
              crypto: {
                payerAddress: '0x15ffacc73fce2323d469df2cd23251e3e104352e',
                chainId: '0x1',
                tokenSymbol: 'pvmUSD',
                tokenAddress,
              },
            },
          }
        : {
            paymentMethod: {
              type: 'crypto',
              crypto: {
                payerAddress: '0x15ffacc73fce2323d469df2cd23251e3e104352e',
                chainId: '0x1',
                tokenSymbol: 'pvmUSD',
              },
            },
          };
    }
    return undefined;
  });
}

describe('useMoneyPremiumAccountInterest', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectors();
    mockUseQuery.mockReturnValue(MOCK_QUERY_RESULT as never);
  });

  it('queries since-inception interest using the premium vault chain id', () => {
    renderHook(() => useMoneyPremiumAccountInterest());

    expect(mockUseQuery).toHaveBeenCalledTimes(1);
    expect(mockUseQuery).toHaveBeenCalledWith({
      queryKey: [
        MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
        MOCK_ADDRESS,
        {
          vaultAddress: MOCK_VAULT_ADDRESS,
          chainId: 143,
          window: 'since_inception',
        },
      ],
      enabled: true,
    });
  });

  it.each([
    ['card payment method', { paymentType: 'card' as const }],
    ['missing subscription token address', { tokenAddress: '' }],
  ])(
    'falls back to the configured premium vault for %s',
    (_label, selectorOverrides) => {
      setSelectors(selectorOverrides);

      renderHook(() => useMoneyPremiumAccountInterest());

      expect(mockUseQuery).toHaveBeenCalledTimes(1);
      expect(mockUseQuery).toHaveBeenCalledWith({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST,
          MOCK_ADDRESS,
          {
            vaultAddress: MOCK_FALLBACK_VAULT_ADDRESS,
            chainId: 143,
            window: 'since_inception',
          },
        ],
        enabled: true,
      });
    },
  );

  it.each([
    ['account address', { address: '' }],
    ['premium vault config', { premiumChainId: '' }],
    ['valid premium vault chain id', { premiumChainId: 'invalid' }],
  ])(
    'disables the interest query without a %s',
    (_label, selectorOverrides) => {
      setSelectors(selectorOverrides);

      renderHook(() => useMoneyPremiumAccountInterest());

      expect(mockUseQuery).toHaveBeenCalledTimes(1);
      expect(mockUseQuery).toHaveBeenCalledWith(
        expect.objectContaining({ enabled: false }),
      );
    },
  );

  it('formats since-inception interest', () => {
    mockUseQuery.mockReturnValue({
      data: { interest_earned_usd: '12.5' },
      isLoading: false,
      isError: false,
    } as never);

    const { result } = renderHook(() => useMoneyPremiumAccountInterest());

    expect(result.current.sinceInceptionInterest).toBe('+$12.50');
  });

  it('uses a zero placeholder when interest is unavailable', () => {
    const { result } = renderHook(() => useMoneyPremiumAccountInterest());

    expect(result.current.sinceInceptionInterest).toBe('$0.00');
  });

  it('returns an em dash when a since-inception query fails without interest', () => {
    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('interest down'),
    } as never);

    const { result } = renderHook(() => useMoneyPremiumAccountInterest());

    expect(result.current.sinceInceptionInterest).toBe('—');
  });

  it('reports a failed since-inception query without interest', () => {
    const interestError = new Error('interest down');
    mockUseQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: interestError,
    } as never);

    renderHook(() => useMoneyPremiumAccountInterest());

    expect(mockReportMoneyInterestError).toHaveBeenCalledWith(
      'since_inception',
      interestError,
      'premium',
    );
  });

  it('clears a reported since-inception failure when the query is not in error', () => {
    renderHook(() => useMoneyPremiumAccountInterest());

    expect(mockClearReportedMoneyInterestError).toHaveBeenCalledWith(
      'since_inception',
      'premium',
    );
    expect(mockReportMoneyInterestError).not.toHaveBeenCalled();
  });
});
