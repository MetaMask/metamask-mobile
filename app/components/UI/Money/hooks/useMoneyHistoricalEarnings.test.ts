import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { useMoneyHistoricalEarnings } from './useMoneyHistoricalEarnings';
import useMoneyVaultState from './useMoneyVaultState';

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

jest.mock('./useMoneyVaultState');

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockUseQueryClient = jest.mocked(useQueryClient);
const mockUseMoneyVaultState = jest.mocked(useMoneyVaultState);

const MOCK_ADDRESS = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const STANDARD_CHAIN_ID = 143;
const PREMIUM_CHAIN_ID = 1;

const setSelectors = ({
  address = MOCK_ADDRESS,
}: {
  address?: string;
} = {}): void => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPrimaryMoneyAccount) {
      return address ? { address } : undefined;
    }

    return undefined;
  });
};

const setCurrentVaultChainId = (
  currentVaultChainId: number | undefined,
): void => {
  mockUseMoneyVaultState.mockReturnValue({
    currentVaultChainId,
  } as ReturnType<typeof useMoneyVaultState>);
};

describe('useMoneyHistoricalEarnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectors();
    setCurrentVaultChainId(STANDARD_CHAIN_ID);
    mockUseQuery.mockReturnValue({} as never);
    mockUseQueryClient.mockReturnValue({
      invalidateQueries: mockInvalidateQueries,
    } as never);
  });

  it('queries historical earnings with normalized account and chain ID', () => {
    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
          MOCK_ADDRESS.toLowerCase(),
          { chainId: STANDARD_CHAIN_ID },
        ],
        enabled: true,
      }),
    );
  });

  it('queries historical earnings with the premium vault chain ID', () => {
    setCurrentVaultChainId(PREMIUM_CHAIN_ID);

    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
          MOCK_ADDRESS.toLowerCase(),
          { chainId: PREMIUM_CHAIN_ID },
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

  it('disables the query when the current vault chain ID is unavailable', () => {
    setCurrentVaultChainId(undefined);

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
