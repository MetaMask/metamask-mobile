import { act, renderHook } from '@testing-library/react-native';
import Engine from '../../../../../core/Engine';
import {
  useNetworkTier,
  type NetworkTier,
} from '../../../../../hooks/useNetworkTier';
import { selectRampsControllerState } from '../../../../../selectors/rampsController';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import {
  MONEY_POLL_INTERVAL_MS,
  MONEY_SLOW_POLL_INTERVAL_MS,
} from '../../../Money/constants/polling';
import { useBankWithdrawAccounts } from './useBankWithdrawAccounts';

jest.mock('../../../../../core/Engine', () => ({
  context: { RampsController: { loadWithdrawalState: jest.fn() } },
}));
jest.mock('react-redux', () => ({
  useSelector: (selector: (state: object) => unknown) => selector({}),
}));
jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('../../../../../selectors/rampsController', () => ({
  selectRampsControllerState: jest.fn(),
  selectUsableVbaAutoramp: () => ({ id: 'vba-1' }),
}));
jest.mock('../VirtualBankAccount/vbaMarket', () => ({
  selectVbaOfframpMarket: () => ({ currency: 'USD', regions: ['US'] }),
}));
jest.mock('../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));
jest.mock('../../../../../util/Logger', () => ({ error: jest.fn() }));

const load = jest.mocked(Engine.context.RampsController.loadWithdrawalState);

const givenAccount = (status: string) => {
  jest.mocked(selectRampsControllerState).mockReturnValue({
    withdrawalAccounts: [
      { id: 'account-1', currency: 'USD', status, isThirdParty: false },
    ],
    withdrawalAutoramps: [
      {
        id: 'autoramp-1',
        currency: 'USD',
        status: 'Approved',
        depositAddress: '0xdeposit',
        accountId: 'account-1',
      },
    ],
  } as unknown as ReturnType<typeof selectRampsControllerState>);
};

/** Counts the loads after the first one, once `ms` have passed. */
const countRefreshes = async (ms: number) => {
  const { unmount } = renderHook(() => useBankWithdrawAccounts('own'));
  await act(async () => await jest.advanceTimersByTimeAsync(0));
  load.mockClear();
  await act(async () => await jest.advanceTimersByTimeAsync(ms));
  return { refreshes: load.mock.calls.length, unmount };
};

describe('useBankWithdrawAccounts', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    load.mockReset().mockResolvedValue({ skipped: false, failed: [] });
    jest.mocked(useNetworkTier).mockReturnValue('WIFI');
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('refreshes while an account is pending, until the screen is left', async () => {
    givenAccount('RegistrationPending');

    const { refreshes, unmount } = await countRefreshes(
      2 * MONEY_POLL_INTERVAL_MS,
    );
    unmount();
    await jest.advanceTimersByTimeAsync(MONEY_POLL_INTERVAL_MS);

    expect(refreshes).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not refresh once every account is ready', async () => {
    givenAccount('Registered');

    const { refreshes } = await countRefreshes(MONEY_SLOW_POLL_INTERVAL_MS);

    expect(refreshes).toBe(0);
  });

  it.each([
    ['a slow connection', 'SLOW_CELLULAR', 'HIGH'],
    ['a low-end device', 'WIFI', 'LOW'],
  ] as const)('refreshes rarely on %s', async (_, network, hardware) => {
    jest.mocked(useNetworkTier).mockReturnValue(network);
    jest.mocked(getHardwareTier).mockReturnValue(hardware);
    givenAccount('RegistrationPending');

    const { refreshes } = await countRefreshes(MONEY_SLOW_POLL_INTERVAL_MS);

    expect(refreshes).toBe(1);
  });

  it('loads as soon as the connection is back', async () => {
    let tier: NetworkTier = 'NONE';
    jest.mocked(useNetworkTier).mockImplementation(() => tier);
    givenAccount('RegistrationPending');
    const { rerender } = renderHook(() => useBankWithdrawAccounts('own'));
    await act(
      async () => await jest.advanceTimersByTimeAsync(MONEY_POLL_INTERVAL_MS),
    );
    expect(load).not.toHaveBeenCalled();

    tier = 'WIFI';
    rerender({});
    await act(async () => await jest.advanceTimersByTimeAsync(0));

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the accounts when an older load fails after a newer one worked', async () => {
    let tier: NetworkTier = 'WIFI';
    jest.mocked(useNetworkTier).mockImplementation(() => tier);
    jest.mocked(selectRampsControllerState).mockReturnValue({
      vbaCustomerAbilities: {
        fiat_deposit: {},
        fiat_payout: { usd: { ach: 'Active' } },
        currencies: [
          {
            currency: { type: 'Crypto', token: 'mUSD', blockchain: 'Monad' },
            flows: ['Offramp'],
            counterparts: [],
          },
        ],
        blocking_abilities: {},
      },
    } as unknown as ReturnType<typeof selectRampsControllerState>);
    let failOlderLoad: (error: Error) => void = () => undefined;
    load.mockReturnValueOnce(
      new Promise((_, reject) => {
        failOlderLoad = reject;
      }),
    );
    const { result, rerender } = renderHook(() =>
      useBankWithdrawAccounts('own'),
    );
    tier = 'NONE';
    rerender({});
    tier = 'WIFI';
    rerender({});
    await act(async () => await jest.advanceTimersByTimeAsync(0));
    expect(load).toHaveBeenCalledTimes(2);

    await act(async () => failOlderLoad(new Error('timeout')));

    expect(result.current.state.status).toBe('loaded');
  });
});
