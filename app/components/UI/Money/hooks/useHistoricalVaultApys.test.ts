import { useQuery } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { useHistoricalVaultApys } from './useHistoricalVaultApys';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('@tanstack/react-query', () => ({
  useQuery: jest.fn(),
}));

jest.mock('../../../../selectors/featureFlagController/moneyAccount', () => ({
  selectMoneyAccountVaultConfig: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUseQuery = jest.mocked(useQuery);

const VAULT_CONFIG = {
  boringVault: '0xAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaAa',
  chainId: '0x8f',
};

interface VaultConfig {
  boringVault?: string;
  chainId?: string;
}

interface QueryOptions {
  queryKey: readonly unknown[];
  enabled: boolean;
}

const setSelector = (vaultConfig: VaultConfig = VAULT_CONFIG): void => {
  mockUseSelector.mockImplementation((selector) =>
    selector === selectMoneyAccountVaultConfig ? vaultConfig : undefined,
  );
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
    setSelector();
  });

  it('uses the configured vault address and decimal chain ID', () => {
    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().queryKey).toEqual([
      MoneyAccountApiDataServiceQueryKeys.FETCH_APY_HISTORY,
      {
        chainId: 143,
        vaultAddress: VAULT_CONFIG.boringVault.toLowerCase(),
      },
    ]);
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

  it('disables the query when vault configuration is missing', () => {
    setSelector({});

    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().enabled).toBe(false);
  });

  it('disables the query when the vault chain ID is invalid', () => {
    setSelector({ ...VAULT_CONFIG, chainId: 'invalid' });

    renderHook(() => useHistoricalVaultApys());

    expect(getQueryOptions().enabled).toBe(false);
  });
});
