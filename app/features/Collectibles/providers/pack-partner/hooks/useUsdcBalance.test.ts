import { act, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { __setMockNetInfo } from '../../../../../__mocks__/@react-native-community/netinfo';
import { SolScope } from '@metamask/keyring-api';
import Logger from '../../../../../util/Logger';
import { selectPackPartnerInternalAccount } from '../selectors/account';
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

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));
jest.mock('../services/usdcBalance', () => ({
  readUsdcBalance: jest.fn(),
}));
jest.mock('../selectors/account');

const read = jest.mocked(readUsdcBalance);
const account = jest.mocked(selectPackPartnerInternalAccount);
const renderBalance = () =>
  renderHookWithQueryClient(() => useUsdcBalance(MAINNET_ASSET));

describe('useUsdcBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    read.mockResolvedValue(12_500_000n);
    account.mockReturnValue(MOCK_INTERNAL_ACCOUNT);
  });

  it.each([
    [MAINNET_ASSET, SolScope.Mainnet, MAINNET_MINT],
    [DEVNET_ASSET, SolScope.Devnet, DEVNET_MINT],
  ])('reads %s balance', async (assetId, scope, mint) => {
    const { result } = renderHookWithQueryClient(() => useUsdcBalance(assetId));

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.baseUnits).toBe(12_500_000n);
    expect(result.current.formatted).toBe('12.50');
    expect(account).toHaveBeenCalledWith(expect.anything(), scope);
    expect(read).toHaveBeenCalledWith(
      MOCK_INTERNAL_ACCOUNT.address,
      scope,
      mint,
    );
  });

  it('shows loading without inventing a zero balance', async () => {
    const pending = createDeferredPromise<bigint>();
    read.mockReturnValue(pending.promise);

    const { result } = renderBalance();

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
    read.mockResolvedValue(30_000_000n);

    const { result } = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { state },
    );

    await waitFor(() => expect(result.current.baseUnits).toBe(30_000_000n));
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
    read.mockResolvedValue(50_000_000n);
    funding = false;
    rerender(undefined);
    await waitFor(() => expect(result.current.baseUnits).toBe(50_000_000n));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each([0n, 50_123_456n])(
    'refreshes a previous balance to %s',
    async (baseUnits) => {
      const { result } = renderBalance();
      await waitFor(() => expect(result.current.baseUnits).toBe(12_500_000n));
      read.mockResolvedValue(baseUnits);

      await act(async () => {
        await expect(result.current.refresh()).resolves.toEqual({
          status: 'ready',
          baseUnits,
        });
      });
      await waitFor(() => expect(result.current.baseUnits).toBe(baseUnits));
    },
  );

  it('marks refresh unavailable on failure and logs a sanitized breadcrumb', async () => {
    const { result } = renderBalance();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    read.mockRejectedValue(new TypeError('Network request failed'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.baseUnits).toBe(12_500_000n);
    expect(read).toHaveBeenCalledTimes(2);
    expect(Logger.log).toHaveBeenCalledWith(
      'PackPartner: USDC balance refresh failed',
      expect.objectContaining({ code: 'NETWORK_ERROR' }),
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('does not query while offline', async () => {
    __setMockNetInfo({ type: 'none', isInternetReachable: false });

    const { result } = renderBalance();
    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(result.current.status).toBe('unavailable');
    expect(read).not.toHaveBeenCalled();
  });

  it('isolates a changed address even when the account id stays the same', async () => {
    const { result, rerender } = renderBalance();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    const address = '11111111111111111111111111111111';
    account.mockReturnValue({ ...MOCK_INTERNAL_ACCOUNT, address });
    read.mockResolvedValue(3_000_000n);
    rerender(undefined);
    await waitFor(() => expect(result.current.baseUnits).toBe(3_000_000n));
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.lastCall?.[0]).toBe(address);
  });
});
