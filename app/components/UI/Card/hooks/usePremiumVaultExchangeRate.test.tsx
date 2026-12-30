import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import { getVaultRate } from '../../Money/utils/moneyAccountTransactions';
import { usePremiumVaultExchangeRate } from './usePremiumVaultExchangeRate';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../util/notifications/methods/common', () => ({
  getProviderByChainId: jest.fn(),
}));
jest.mock('../../Money/utils/moneyAccountTransactions', () => ({
  getVaultRate: jest.fn(),
}));

const ACCOUNTANT = '0xaef3d339412F6b768ECd0C9666F8F023e7820067';
const provider = {} as NonNullable<ReturnType<typeof getProviderByChainId>>;

const renderRate = (enabled = true) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return renderHook(() => usePremiumVaultExchangeRate({ enabled }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
};

describe('usePremiumVaultExchangeRate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useSelector)
      .mockReturnValue({ accountantAddress: ACCOUNTANT, chainId: '0x8f' });
    jest.mocked(getProviderByChainId).mockReturnValue(provider);
  });

  it('returns the mUSD value of one pvmUSD share', async () => {
    jest.mocked(getVaultRate).mockResolvedValue(BigInt(1_023_000));

    const { result } = renderRate();

    await waitFor(() => expect(result.current.rate).toBe(1.023));
    expect(getVaultRate).toHaveBeenCalledWith({
      accountantAddress: ACCOUNTANT,
      provider,
    });
  });

  it('returns no rate when the vault reports zero', async () => {
    jest.mocked(getVaultRate).mockResolvedValue(BigInt(0));

    const { result } = renderRate();

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.rate).toBeUndefined();
  });

  it('returns no rate when the read fails', async () => {
    jest.mocked(getVaultRate).mockRejectedValue(new Error('rpc'));

    const { result } = renderRate();

    await waitFor(() => expect(result.current.isPending).toBe(false));
    expect(result.current.rate).toBeUndefined();
  });

  it('does not read the rate when disabled', () => {
    const { result } = renderRate(false);

    expect(result.current).toEqual({ rate: undefined, isPending: false });
    expect(getVaultRate).not.toHaveBeenCalled();
  });
});
