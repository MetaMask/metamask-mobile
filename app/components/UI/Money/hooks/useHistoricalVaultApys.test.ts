import { useQuery } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { useHistoricalVaultApys } from './useHistoricalVaultApys';
import useMoneyVaultState, {
  CurrentVaultReadiness,
  type CurrentVaultReadiness as CurrentVaultReadinessType,
} from './useMoneyVaultState';

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('./useMoneyVaultState');

const mockUseQuery = jest.mocked(useQuery);
const mockUseMoneyVaultState = jest.mocked(useMoneyVaultState);

const STANDARD_VAULT = {
  address: '0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa',
  chainId: 143,
};
const PREMIUM_VAULT = {
  address: '0xBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBbBb',
  chainId: 1,
};

interface QueryOptions {
  queryKey: readonly unknown[];
  enabled: boolean;
  staleTime: number;
}

const setCurrentVault = ({
  address,
  chainId,
  readiness = CurrentVaultReadiness.Ready,
}: {
  address: string | undefined;
  chainId: number | undefined;
  readiness?: CurrentVaultReadinessType;
}): void => {
  mockUseMoneyVaultState.mockReturnValue({
    currentVaultAddress: address,
    currentVaultChainId: chainId,
    currentVaultReadiness: readiness,
  } as ReturnType<typeof useMoneyVaultState>);
};

const getQueryOptions = (): QueryOptions => {
  const queryCall = mockUseQuery.mock.calls[mockUseQuery.mock.calls.length - 1];
  if (queryCall === undefined) {
    throw new Error('Expected useQuery to be called');
  }

  return queryCall[0] as QueryOptions;
};

describe('useHistoricalVaultApys', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    setCurrentVault(STANDARD_VAULT);
  });

  it('uses the current standard vault address and chain ID', () => {
    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().queryKey).toEqual([
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: STANDARD_VAULT.chainId,
        vaultAddress: STANDARD_VAULT.address.toLowerCase(),
      },
    ]);
  });

  it('uses the current premium vault address and chain ID', () => {
    setCurrentVault(PREMIUM_VAULT);

    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().queryKey).toEqual([
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: PREMIUM_VAULT.chainId,
        vaultAddress: PREMIUM_VAULT.address.toLowerCase(),
      },
    ]);
  });

  it('sets 15-minute query freshness', () => {
    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().staleTime).toBe(15 * 60 * 1000);
  });

  it('uses the shared query function without UI retries', () => {
    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions()).not.toHaveProperty('queryFn');
    expect(getQueryOptions()).toHaveProperty('retry', false);
  });

  it('enables the query by default', () => {
    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().enabled).toBe(true);
  });

  it('disables the query when caller enablement is false', () => {
    renderHook(() => useHistoricalVaultApys({ enabled: false }));

    expect(getQueryOptions().enabled).toBe(false);
  });

  it.each([CurrentVaultReadiness.Loading, CurrentVaultReadiness.Error])(
    'disables the query when current vault readiness is %s',
    (readiness) => {
      setCurrentVault({ ...STANDARD_VAULT, readiness });

      renderHook(() => useHistoricalVaultApys());

      expect(getQueryOptions().enabled).toBe(false);
    },
  );

  it('disables the query when vault configuration is missing', () => {
    setCurrentVault({ address: undefined, chainId: undefined });

    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().enabled).toBe(false);
  });

  it('disables the query when the current vault chain ID is unavailable', () => {
    setCurrentVault({
      address: STANDARD_VAULT.address,
      chainId: undefined,
    });

    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().enabled).toBe(false);
  });
});
