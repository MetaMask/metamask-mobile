import { act, renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { useQuery } from '@metamask/react-data-query';
import { useQueryClient } from '@tanstack/react-query';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from '../../../../selectors/moneyAccountController';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import {
  getMoneyHistoricalEarningsQueryKey,
  useMoneyHistoricalEarnings,
} from './useMoneyHistoricalEarnings';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const mockInvalidateQueries = jest.fn().mockResolvedValue(undefined);
jest.mock('@metamask/react-data-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: jest.fn(),
}));

jest.mock('../../../../selectors/featureFlagController/moneyAccount', () => ({
  selectMoneyAccountVaultConfig: jest.fn(),
}));

jest.mock('../../../../selectors/moneyAccountController', () => ({
  selectPrimaryMoneyAccount: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);
const mockUseQueryClient = jest.mocked(useQueryClient);

const MOCK_ADDRESS = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';
const MOCK_CHAIN_ID = 143;

const setSelectors = ({
  address = MOCK_ADDRESS,
  chainId = '0x8f',
}: {
  address?: string;
  chainId?: string;
} = {}): void => {
  mockUseSelector.mockImplementation((selector) => {
    if (selector === selectPrimaryMoneyAccount) {
      return address ? { address } : undefined;
    }

    if (selector === selectMoneyAccountVaultConfig) {
      return chainId === undefined ? undefined : { chainId };
    }

    return undefined;
  });
};

describe('useMoneyHistoricalEarnings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSelectors();
    mockUseQuery.mockReturnValue({ refetch: jest.fn() } as never);
    mockUseQueryClient.mockReturnValue({
      invalidateQueries: mockInvalidateQueries,
    } as never);
  });

  it('builds the Messenger argument-shaped query key', () => {
    const normalizedAddress = MOCK_ADDRESS.toLowerCase();

    const queryKey = getMoneyHistoricalEarningsQueryKey(
      normalizedAddress,
      MOCK_CHAIN_ID,
    );

    expect(queryKey).toEqual([
      MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
      normalizedAddress,
      { chainId: MOCK_CHAIN_ID },
    ]);
  });

  it('queries historical earnings with normalized account and chain ID', () => {
    renderHook(() => useMoneyHistoricalEarnings());

    expect(mockUseQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
          MOCK_ADDRESS.toLowerCase(),
          { chainId: MOCK_CHAIN_ID },
        ],
        enabled: true,
      }),
    );
  });

  it('delegates freshness and retries to the data service', () => {
    renderHook(() => useMoneyHistoricalEarnings());

    const queryOptions = mockUseQuery.mock.calls[0][0];

    expect(queryOptions).not.toHaveProperty('queryFn');
    expect(queryOptions).not.toHaveProperty('staleTime');
    expect(queryOptions).not.toHaveProperty('retry');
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

  it('disables the query when the vault chain ID is invalid', () => {
    setSelectors({ chainId: 'invalid' });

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

    expect(mockInvalidateQueries).toHaveBeenCalledWith(
      {
        queryKey: [
          MoneyAccountApiDataServiceQueryKeys.FETCH_INTEREST_HISTORY,
          MOCK_ADDRESS.toLowerCase(),
          { chainId: MOCK_CHAIN_ID },
        ],
      },
      { throwOnError: true },
    );
    expect(result.current).not.toHaveProperty('refetch');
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
