import { act, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { SolScope } from '@metamask/keyring-api';
import Logger from '../../../../../util/Logger';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { MOCK_INTERNAL_ACCOUNT } from '../../../testUtils/packPartnerFixtures';
import {
  createTestState,
  renderHookWithQueryClient,
} from '../../../testUtils/renderPackPartnerHook';
import {
  DEVNET_ASSET,
  DEVNET_MINT,
  MAINNET_ASSET,
  MAINNET_MINT,
} from '../../../testUtils/settlement';
import { readUsdcBalance } from '../services/usdcBalance';
import { useUsdcBalance } from './useUsdcBalance';

let mockNetworkTier: 'NONE' | 'WIFI' = 'WIFI';

jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: () => mockNetworkTier,
}));
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));
jest.mock('../services/usdcBalance', () => ({
  readUsdcBalance: jest.fn(),
}));
jest.mock('../../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual('../../../../../selectors/multichainAccounts/accounts'),
  selectSelectedInternalAccountByScope: jest.fn(),
}));

jest.mock(
  '../../../hooks/collectibles-api/useCollectiblesQueryOptions',
  () => ({
    useCollectiblesQueryOptions: (enabled: boolean) => ({
      enabled,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    }),
  }),
);

const mockReadUsdcBalance = jest.mocked(readUsdcBalance);
const accountByScope = jest.fn();

describe('useUsdcBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNetworkTier = 'WIFI';
    mockReadUsdcBalance.mockReset().mockResolvedValue(12_500_000n);
    jest
      .mocked(selectSelectedInternalAccountByScope)
      .mockReturnValue(accountByScope);
    accountByScope.mockReturnValue(MOCK_INTERNAL_ACCOUNT);
  });

  it.each([
    [MAINNET_ASSET, SolScope.Mainnet, MAINNET_MINT],
    [DEVNET_ASSET, SolScope.Devnet, DEVNET_MINT],
  ])('reads %s balance', async (assetId, scope, mint) => {
    const { result } = renderHookWithQueryClient(() => useUsdcBalance(assetId));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.baseUnits).toBe(12_500_000n);
    expect(result.current.formatted).toBe('12.50');
    expect(mockReadUsdcBalance).toHaveBeenCalledWith(
      MOCK_INTERNAL_ACCOUNT.address,
      scope,
      mint,
    );
  });

  it('shows loading without inventing a zero balance', async () => {
    const pending = createDeferredPromise<bigint>();
    mockReadUsdcBalance.mockReturnValue(pending.promise);

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );

    expect(result.current.status).toBe('loading');
    expect(result.current.baseUnits).toBeUndefined();
    expect(result.current.formatted).toBeUndefined();
    await act(async () => pending.resolve(12_500_000n));
  });

  it('reads hidden USDC without using AssetsController state', async () => {
    const state = createTestState();
    const assets = state.engine?.backgroundState?.AssetsController;
    if (!assets) throw new Error('Missing test AssetsController');
    assets.assetPreferences = { [MAINNET_ASSET]: { hidden: true } };
    assets.assetsBalance = {};
    mockReadUsdcBalance.mockResolvedValue(30_000_000n);

    const { result } = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { state },
    );

    await waitFor(() => expect(result.current.baseUnits).toBe(30_000_000n));
  });

  it('returns an explicitly confirmed zero balance as ready', async () => {
    mockReadUsdcBalance.mockResolvedValue(0n);
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'ready',
        baseUnits: 0n,
      });
    });
  });

  it('rechecks the same asset when returning from funding', async () => {
    let funding = false;
    const { result, rerender } = renderHookWithQueryClient(() =>
      useUsdcBalance(funding ? undefined : MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    funding = true;
    rerender(undefined);
    expect(result.current.status).toBe('unavailable');
    mockReadUsdcBalance.mockResolvedValue(50_000_000n);
    funding = false;
    rerender(undefined);
    await waitFor(() => expect(result.current.baseUnits).toBe(50_000_000n));
    expect(mockReadUsdcBalance).toHaveBeenCalledTimes(2);
  });

  it('returns a fresh balance on refresh instead of stale data', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.baseUnits).toBe(12_500_000n));
    mockReadUsdcBalance.mockResolvedValue(50_123_456n);

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'ready',
        baseUnits: 50_123_456n,
      });
    });

    await waitFor(() => expect(result.current.baseUnits).toBe(50_123_456n));
  });

  it('marks refresh unavailable on failure and logs a sanitized breadcrumb', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    mockReadUsdcBalance.mockRejectedValue(
      new TypeError('Network request failed'),
    );

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.baseUnits).toBe(12_500_000n);
    expect(mockReadUsdcBalance).toHaveBeenCalledTimes(2);
    expect(Logger.log).toHaveBeenCalledWith(
      'PackPartner: USDC balance refresh failed',
      expect.objectContaining({ code: 'NETWORK_ERROR' }),
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('does not query while offline', async () => {
    mockNetworkTier = 'NONE';

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(result.current.status).toBe('unavailable');
    expect(mockReadUsdcBalance).not.toHaveBeenCalled();
  });

  it('isolates a changed address even when the account id stays the same', async () => {
    const first = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    first.unmount();
    const address = '11111111111111111111111111111111';
    accountByScope.mockReturnValue({ ...MOCK_INTERNAL_ACCOUNT, address });
    mockReadUsdcBalance.mockResolvedValue(3_000_000n);

    const second = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { queryClient: first.queryClient },
    );

    await waitFor(() =>
      expect(second.result.current.baseUnits).toBe(3_000_000n),
    );
    expect(mockReadUsdcBalance).toHaveBeenLastCalledWith(
      address,
      SolScope.Mainnet,
      MAINNET_MINT,
    );
  });
});
