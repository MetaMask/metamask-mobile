import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type { AccountState } from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import {
  openPerpsSurface,
  resetPerpsSurface,
} from '../services/PerpsSurfaceActivation';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import { usePerpsLiveAccount } from './stream/usePerpsLiveAccount';
import { usePerpsBalanceAccount } from './usePerpsBalanceAccount';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));
jest.mock('../../../../core/Engine', () => ({
  context: { PerpsController: { getAccountState: jest.fn() } },
}));
jest.mock('./stream/usePerpsLiveAccount', () => ({
  usePerpsLiveAccount: jest.fn(),
}));

let mockSnapshot: AccountState | null = null;
jest.mock('../providers/PerpsStreamManager', () => ({
  usePerpsStream: () => ({ account: { getSnapshot: () => mockSnapshot } }),
}));

const mockGetAccountState = jest.mocked(
  Engine.context.PerpsController.getAccountState,
);
const mockUsePerpsLiveAccount = jest.mocked(usePerpsLiveAccount);

const accountWith = (totalBalance: string): AccountState => ({
  spendableBalance: totalBalance,
  withdrawableBalance: totalBalance,
  marginUsed: '0',
  unrealizedPnl: '0',
  returnOnEquity: '0',
  totalBalance,
});

const renderBalance = (enabled = true) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderHook(
    () => usePerpsBalanceAccount({ enabled, throttleMs: 1000 }),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
};

describe('usePerpsBalanceAccount', () => {
  let provider: string;

  beforeEach(() => {
    jest.clearAllMocks();
    resetPerpsSurface();
    mockSnapshot = null;
    provider = 'hyperliquid';
    jest.mocked(useSelector).mockImplementation((selector) => {
      if (selector === selectPerpsSelectedAccountAddress) return '0xabc';
      if (selector === selectPerpsNetwork) return 'mainnet';
      if (selector === selectPerpsProvider) return provider;
      return undefined;
    });
    mockUsePerpsLiveAccount.mockReturnValue({
      account: null,
      isInitialLoading: true,
    });
    mockGetAccountState.mockResolvedValue(accountWith('42'));
  });

  it('reads the balance once over REST while the streams are closed', async () => {
    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );

    expect(mockGetAccountState).toHaveBeenCalledTimes(1);
    expect(mockGetAccountState).toHaveBeenCalledWith({
      standalone: true,
      userAddress: '0xabc',
    });
    expect(result.current).toMatchObject({
      isInitialLoading: false,
      isLive: false,
      hasError: false,
    });
  });

  it('prefers the fresh read over the balance cached last session', async () => {
    mockUsePerpsLiveAccount.mockReturnValue({
      account: accountWith('999'),
      isInitialLoading: false,
    });

    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );
  });

  it('switches to the stream and does not fall back when it reconnects', async () => {
    const { result, rerender } = renderBalance();
    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );

    let closeSurface: () => void = () => undefined;
    act(() => {
      closeSurface = openPerpsSurface();
    });
    mockSnapshot = accountWith('50');
    mockUsePerpsLiveAccount.mockReturnValue({
      account: mockSnapshot,
      isInitialLoading: false,
    });
    rerender({});
    expect(result.current).toMatchObject({
      account: { totalBalance: '50' },
      isLive: true,
    });

    mockSnapshot = null;
    mockUsePerpsLiveAccount.mockReturnValue({
      account: null,
      isInitialLoading: true,
    });
    rerender({});

    expect(result.current).toMatchObject({
      account: null,
      isInitialLoading: true,
    });
    closeSurface();
  });

  it('marks the Hyperliquid-only read as partial for other provider modes', async () => {
    provider = 'aggregated';

    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.aggregate?.status).toBe('partial'),
    );
  });

  it('reports a failed read instead of loading forever', async () => {
    mockGetAccountState.mockRejectedValue(new Error('offline'));

    const { result } = renderBalance();

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(result.current.account).toBeNull();
  });

  it.each(['disabled', 'opened'])(
    'makes no REST read when %s',
    async (reason) => {
      const closeSurface =
        reason === 'opened' ? openPerpsSurface() : () => undefined;

      renderBalance(reason !== 'disabled');
      await act(async () => undefined);

      expect(mockGetAccountState).not.toHaveBeenCalled();
      closeSurface();
    },
  );
});
