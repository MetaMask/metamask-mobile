import { act, waitFor } from '@testing-library/react-native';
import { createDeferredPromise } from '@metamask/utils';
import { SolScope } from '@metamask/keyring-api';
import { __setMockNetInfo } from '../../../../../../__mocks__/@react-native-community/netinfo';
import Logger from '../../../../../../util/Logger';
import { apiClient } from '../../../../../../core/apiClient';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import { MOCK_INTERNAL_ACCOUNT } from '../../../testUtils/packPartnerFixtures';
import {
  createTestState,
  renderHookWithQueryClient,
} from '../../../testUtils/renderPackPartnerHook';
import { useUsdcBalance } from './useUsdcBalance';
import { DEVNET_ASSET, MAINNET_ASSET } from '../../../testUtils/settlement';

jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));
jest.mock('../../../../../../core/apiClient', () => ({
  apiClient: { accounts: { fetchV6MultiAccountBalances: jest.fn() } },
}));
jest.mock('../../../../../../selectors/multichainAccounts/accounts', () => ({
  ...jest.requireActual(
    '../../../../../../selectors/multichainAccounts/accounts',
  ),
  selectSelectedInternalAccountByScope: jest.fn(),
}));

const fetchBalances = jest.mocked(
  apiClient.accounts.fetchV6MultiAccountBalances,
);
const accountByScope = jest.fn();
type Balances = Awaited<
  ReturnType<typeof apiClient.accounts.fetchV6MultiAccountBalances>
>;
const createBalances = (
  amount: string,
  assetId: string = MAINNET_ASSET,
  address = MOCK_INTERNAL_ACCOUNT.address,
): Balances => ({
  unprocessedNetworks: [],
  unprocessedIncludeAssetIds: [],
  balances: [
    {
      accountId: `${assetId.split('/')[0]}:${address}`,
      object: 'token',
      type: 'spl',
      assetId,
      name: 'USDC',
      symbol: 'USDC',
      decimals: 6,
      balance: amount,
    },
  ],
});

describe('useUsdcBalance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchBalances.mockReset().mockResolvedValue(createBalances('12.5'));
    jest
      .mocked(selectSelectedInternalAccountByScope)
      .mockReturnValue(accountByScope);
    accountByScope.mockReturnValue(MOCK_INTERNAL_ACCOUNT);
  });

  it.each([MAINNET_ASSET, DEVNET_ASSET])(
    'reads %s through the Accounts API',
    async (assetId) => {
      fetchBalances.mockResolvedValue(createBalances('12.5', assetId));

      const { result } = renderHookWithQueryClient(() =>
        useUsdcBalance(assetId),
      );

      await waitFor(() => expect(result.current.status).toBe('ready'));
      expect(result.current.baseUnits).toBe(12_500_000n);
      expect(result.current.formatted).toBe('12.50');
      expect(fetchBalances).toHaveBeenCalledWith(
        [`${assetId.split('/')[0]}:${MOCK_INTERNAL_ACCOUNT.address}`],
        expect.objectContaining({ networks: [assetId.split('/')[0]] }),
        expect.objectContaining({ staleTime: 0, bypassServerCache: true }),
      );
    },
  );

  it('shows loading without inventing a zero balance', async () => {
    const pending = createDeferredPromise<Balances>();
    fetchBalances.mockReturnValue(pending.promise);

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );

    expect(result.current.status).toBe('loading');
    expect(result.current.baseUnits).toBeUndefined();
    expect(result.current.formatted).toBeUndefined();
    await act(async () => pending.resolve(createBalances('12.5')));
  });

  it('reads hidden USDC without using the portfolio snapshot', async () => {
    const state = createTestState({ usdcAmount: '99' });
    const assets = state.engine?.backgroundState?.AssetsController;
    if (!assets) throw new Error('Missing test AssetsController');
    assets.assetPreferences = { [MAINNET_ASSET]: { hidden: true } };
    assets.assetsBalance = {};
    fetchBalances.mockResolvedValue(createBalances('30'));

    const { result } = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { state },
    );

    await waitFor(() => expect(result.current.baseUnits).toBe(30_000_000n));
    const options = fetchBalances.mock.calls[0][1];
    expect(options).not.toHaveProperty('excludeAssetIds');
  });

  it('returns an explicitly confirmed zero balance as ready', async () => {
    fetchBalances.mockResolvedValue(createBalances('0'));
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

  it('returns a fresh API balance instead of the previous result', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.baseUnits).toBe(12_500_000n));
    fetchBalances.mockResolvedValue(createBalances('50.123456'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'ready',
        baseUnits: 50_123_456n,
      });
    });

    await waitFor(() => expect(result.current.baseUnits).toBe(50_123_456n));
  });

  it('does not report the last successful balance as a verified refresh after failure', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(result.current.status).toBe('ready'));
    fetchBalances.mockRejectedValue(new TypeError('Network request failed'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(result.current.baseUnits).toBe(12_500_000n);
    // The client owns retries. The hook makes exactly one call per refresh.
    expect(fetchBalances).toHaveBeenCalledTimes(2);
    expect(Logger.log).toHaveBeenCalledWith(
      'PackPartner: USDC balance refresh failed',
      expect.objectContaining({ code: 'NETWORK_ERROR' }),
    );
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('returns ready with zero when the processed portfolio omits USDC', async () => {
    fetchBalances.mockResolvedValue({
      ...createBalances('12.5'),
      balances: [],
    });

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.baseUnits).toBe(0n);
    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'ready',
        baseUnits: 0n,
      });
    });
  });

  it('logs sanitized context for an initial failure without reporting to Sentry', async () => {
    fetchBalances.mockRejectedValue(
      new Error('Private API response containing wallet details'),
    );

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(Logger.log).toHaveBeenCalledWith(
      'PackPartner: USDC balance refresh failed',
      expect.objectContaining({ code: 'UNKNOWN', message: 'UNKNOWN' }),
    );
    expect(Logger.error).not.toHaveBeenCalled();
    expect(fetchBalances).toHaveBeenCalledTimes(1);
  });

  it('does not query without a selected account', async () => {
    accountByScope.mockReturnValue(undefined);

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(result.current.status).toBe('unavailable');
    expect(fetchBalances).not.toHaveBeenCalled();
  });

  it('does not query an unrecognized settlement asset', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(undefined),
    );

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(fetchBalances).not.toHaveBeenCalled();
  });

  it('does not query a different account than the reviewed purchase', async () => {
    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET, 'other-account'),
    );

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(fetchBalances).not.toHaveBeenCalled();
  });

  it('does not query while locked', async () => {
    const { result } = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { state: createTestState({ isUnlocked: false }) },
    );

    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(fetchBalances).not.toHaveBeenCalled();
  });

  it('does not query while offline', async () => {
    __setMockNetInfo({ type: 'none', isInternetReachable: false });

    const { result } = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await act(async () => {
      await expect(result.current.refresh()).resolves.toEqual({
        status: 'unavailable',
      });
    });

    expect(result.current.status).toBe('unavailable');
    expect(fetchBalances).not.toHaveBeenCalled();
  });

  it('isolates a changed address even when the account id stays the same', async () => {
    const first = renderHookWithQueryClient(() =>
      useUsdcBalance(MAINNET_ASSET),
    );
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    first.unmount();
    const address = '11111111111111111111111111111111';
    accountByScope.mockReturnValue({ ...MOCK_INTERNAL_ACCOUNT, address });
    fetchBalances.mockResolvedValue(
      createBalances('3', MAINNET_ASSET, address),
    );

    const second = renderHookWithQueryClient(
      () => useUsdcBalance(MAINNET_ASSET),
      { queryClient: first.queryClient },
    );

    await waitFor(() =>
      expect(second.result.current.baseUnits).toBe(3_000_000n),
    );
    expect(fetchBalances).toHaveBeenLastCalledWith(
      [`${SolScope.Mainnet}:${address}`],
      expect.any(Object),
      expect.any(Object),
    );
  });
});
