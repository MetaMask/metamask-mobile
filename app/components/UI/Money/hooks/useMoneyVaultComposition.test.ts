import { useQuery } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import { selectMoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import { MoneyAccountApiDataServiceQueryKeys } from '../queryKeys';
import { useMoneyVaultComposition } from './useMoneyVaultComposition';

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

describe('useMoneyVaultComposition', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    setSelector();
  });

  it('uses the configured vault address and chain ID', () => {
    renderHook(() => useMoneyVaultComposition());

    const queryOptions = getQueryOptions();

    expect(queryOptions.queryKey).toEqual([
      MoneyAccountApiDataServiceQueryKeys.FETCH_VAULT_COMPOSITION,
      VAULT_CONFIG.boringVault.toLowerCase(),
      { chainId: 143 },
    ]);
    expect(queryOptions.enabled).toBe(true);
  });

  it('uses the shared query function without UI retries', () => {
    renderHook(() => useMoneyVaultComposition());

    expect(getQueryOptions()).not.toHaveProperty('queryFn');
    expect(getQueryOptions()).toHaveProperty('retry', false);
  });

  it('combines valid configuration with caller enablement', () => {
    renderHook(() => useMoneyVaultComposition({ enabled: false }));

    expect(getQueryOptions().enabled).toBe(false);
  });

  it('disables the query when configuration is missing', () => {
    setSelector({});

    renderHook(() => useMoneyVaultComposition());

    expect(getQueryOptions().enabled).toBe(false);
  });

  it('disables the query when the vault chain ID is invalid', () => {
    setSelector({ ...VAULT_CONFIG, chainId: 'invalid' });

    renderHook(() => useMoneyVaultComposition());

    expect(getQueryOptions().enabled).toBe(false);
  });
});
