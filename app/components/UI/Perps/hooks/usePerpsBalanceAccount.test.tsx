import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSelector } from 'react-redux';
import type { AccountState } from '@metamask/perps-controller';
import Engine from '../../../../core/Engine';
import {
  openPerpsSurface,
  startPerpsSurfaceSession,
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

let mockIsInitialized = false;
let mockIsSelectedProvider = true;
let mockIsDisconnecting = false;
jest.mock('../services/PerpsConnectionManager', () => ({
  PerpsConnectionManager: {
    getConnectionState: () => ({
      isInitialized: mockIsInitialized,
      isConnected: mockIsInitialized,
      isDisconnecting: mockIsDisconnecting,
    }),
    isSelectedMarketContextReady: () =>
      mockIsInitialized && mockIsSelectedProvider,
  },
}));

let mockLastFreshDeliveryAt: number | null = null;
jest.mock('../providers/PerpsStreamManager', () => ({
  usePerpsStream: () => ({
    account: { getLastFreshDeliveryAt: () => mockLastFreshDeliveryAt },
  }),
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

const createClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });

const renderBalance = (enabled = true, client = createClient()) =>
  renderHook(() => usePerpsBalanceAccount({ enabled, throttleMs: 1000 }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });

describe('usePerpsBalanceAccount', () => {
  const frozenNow = Date.now;
  let provider: string;

  beforeEach(() => {
    jest.clearAllMocks();
    startPerpsSurfaceSession();
    provider = 'hyperliquid';
    mockLastFreshDeliveryAt = null;
    mockIsInitialized = false;
    mockIsSelectedProvider = true;
    mockIsDisconnecting = false;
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

  afterEach(() => {
    Date.now = frozenNow;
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

  it('keeps the read through the disk cache until fresh stream data', async () => {
    const client = createClient();
    const { result, rerender } = renderBalance(true, client);
    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );
    expect(mockUsePerpsLiveAccount).toHaveBeenLastCalledWith({
      enabled: false,
      throttleMs: 1000,
    });

    mockUsePerpsLiveAccount.mockReturnValue({
      account: accountWith('999'),
      isInitialLoading: false,
    });
    let closeSurface: () => void = () => undefined;
    act(() => {
      closeSurface = openPerpsSurface();
    });
    expect(mockUsePerpsLiveAccount).toHaveBeenLastCalledWith({
      enabled: true,
      throttleMs: 1000,
    });
    expect(result.current.account?.totalBalance).toBe('42');
    const lateConsumer = renderBalance(true, client);
    expect(lateConsumer.result.current).toMatchObject({
      account: { totalBalance: '42' },
      isLive: false,
    });

    mockLastFreshDeliveryAt = Date.now();
    mockUsePerpsLiveAccount.mockReturnValue({
      account: accountWith('50'),
      isInitialLoading: false,
    });
    rerender({});
    expect(result.current).toMatchObject({
      account: { totalBalance: '50' },
      isLive: true,
    });

    mockUsePerpsLiveAccount.mockReturnValue({
      account: null,
      isInitialLoading: true,
    });
    rerender({});
    expect(result.current.account).toBeNull();
    closeSurface();
  });

  it('ignores a read that finishes after fresh stream data', async () => {
    // The Jest setup freezes Date.now, so this test moves its own clock.
    let now = 1000;
    Date.now = () => now;
    let finishRead: (account: AccountState) => void = () => undefined;
    mockGetAccountState.mockReturnValue(
      new Promise((resolve) => {
        finishRead = resolve;
      }),
    );
    const { result } = renderBalance();
    await waitFor(() => expect(mockGetAccountState).toHaveBeenCalledTimes(1));

    mockLastFreshDeliveryAt = 2000;
    mockUsePerpsLiveAccount.mockReturnValue({
      account: accountWith('50'),
      isInitialLoading: false,
    });
    let closeSurface: () => void = () => undefined;
    act(() => {
      closeSurface = openPerpsSurface();
    });
    await act(async () => {
      now = 3000;
      finishRead(accountWith('42'));
      // Let the query deliver the late result before asserting.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(result.current).toMatchObject({
      account: { totalBalance: '50' },
      isLive: true,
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

  it('treats a read from a prewarmed single venue as complete', async () => {
    provider = 'lighter';
    mockIsInitialized = true;

    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );
    expect(result.current.aggregate).toBeNull();
  });

  it('keeps a multi-venue read partial when only one venue answered', async () => {
    provider = 'aggregated';
    mockIsInitialized = true;

    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.aggregate?.status).toBe('partial'),
    );
  });

  it('keeps the venue coverage a multi-venue read reports', async () => {
    mockIsInitialized = true;
    provider = 'aggregated';
    const aggregate: AccountState['aggregate'] = {
      status: 'complete',
      availableProviders: ['hyperliquid', 'lighter'],
      unavailableProviders: [],
    };
    mockGetAccountState.mockResolvedValue({ ...accountWith('42'), aggregate });

    const { result } = renderBalance();

    await waitFor(() => expect(result.current.aggregate).toEqual(aggregate));
  });

  it('reads again when the provider mode changes', async () => {
    const client = createClient();
    const { rerender } = renderBalance(true, client);
    await waitFor(() => expect(mockGetAccountState).toHaveBeenCalledTimes(1));

    provider = 'lighter';
    rerender({});

    await waitFor(() => expect(mockGetAccountState).toHaveBeenCalledTimes(2));
  });

  it('does not read from the provider of the previous mode', async () => {
    provider = 'lighter';
    mockIsInitialized = true;
    mockIsSelectedProvider = false;

    const { result } = renderBalance();

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(mockGetAccountState).not.toHaveBeenCalled();
  });

  it('does not read while the previous provider is being torn down', async () => {
    mockIsDisconnecting = true;

    const { result } = renderBalance();

    await waitFor(() => expect(result.current.hasError).toBe(true));
    expect(mockGetAccountState).not.toHaveBeenCalled();
  });

  it('keeps a read that finishes after the prewarm closed', async () => {
    provider = 'lighter';
    mockIsInitialized = true;
    mockGetAccountState.mockImplementation(async () => {
      mockIsInitialized = false;
      return accountWith('42');
    });

    const { result } = renderBalance();

    await waitFor(() =>
      expect(result.current.account?.totalBalance).toBe('42'),
    );
    expect(result.current.aggregate).toBeNull();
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
