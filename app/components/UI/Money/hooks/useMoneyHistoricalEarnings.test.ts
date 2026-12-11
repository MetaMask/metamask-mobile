import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { useMoneyHistoricalEarnings } from './useMoneyHistoricalEarnings';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
  useQueryClient: jest.fn(),
}));

jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));

jest.mock('../../../../selectors/featureFlagController/moneyAccount', () => ({
  selectMoneyAccountVaultConfig: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockUseQueryClient = jest.mocked(useQueryClient);

const MOCK_ADDRESS = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const MONEY_VAULT_CONFIG = { chainId: '0x8f' };

const setSelectors = ({
  address = MOCK_ADDRESS,
  vaultConfig = MONEY_VAULT_CONFIG,
}: {
  address?: string;
  vaultConfig?: { chainId: string } | null;
} = {}): void => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPrimaryMoneyAccount) {
      return address ? { address } : undefined;
    }
    if (selector === selectMoneyAccountVaultConfig) {
      return vaultConfig ?? undefined;
    }

    return undefined;
  });
};

describe('useMoneyHistoricalEarnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectors();
    mockUseQuery.mockReturnValue({} as never);
    mockUseQueryClient.mockReturnValue({
      invalidateQueries: mockInvalidateQueries,
    } as never);
  });

  it('queries historical earnings with the normalized account and configured Money chain', () => {
    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
          MOCK_ADDRESS.toLowerCase(),
          { chainId: 143 },
        ],
        enabled: true,
      }),
    );
  });

  it('keeps earnings fresh for 15 minutes without retrying at the UI layer', () => {
    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ staleTime: 15 * 60 * 1000, retry: false }),
    );
  });

  it('combines account readiness with the enabled option', () => {
    renderHook(() => useMoneyHistoricalEarnings({ enabled: false }));

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('disables the query when the account address is unavailable', () => {
    setSelectors({ address: '' });

    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('disables the query when the Money vault config is unavailable', () => {
    setSelectors({ vaultConfig: null });

    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('invalidates the matching UI query when refresh is called', async () => {
    const { result } = renderHook(() => useMoneyHistoricalEarnings());

    await act(async () => {
      await result.current.refresh();
    });

    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: [
        MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
        MOCK_ADDRESS.toLowerCase(),
      ],
      refetchType: 'all',
    });
  });

  it('does not invalidate caches when the account address is unavailable', async () => {
    setSelectors({ address: '' });
    const { result } = renderHook(() => useMoneyHistoricalEarnings());

    await act(async () => {
      await result.current.refresh();
    });

    expect(mockInvalidateQueries).not.toHaveBeenCalled();
  });
});
