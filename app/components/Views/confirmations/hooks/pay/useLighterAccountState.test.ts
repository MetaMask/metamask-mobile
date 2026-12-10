import {
  type AccountState,
  InitializationState,
  PERPS_ERROR_CODES,
} from '@metamask/perps-controller';
import { act, waitFor } from '@testing-library/react-native';
import { merge } from 'lodash';

import Engine from '../../../../../core/Engine';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import Logger from '../../../../../util/Logger';
import {
  useLighterAccountState,
  type UseLighterAccountStateOptions,
} from './useLighterAccountState';

jest.mock('../../../../../core/Engine', () => ({
  controllerMessenger: {
    call: jest.fn(),
  },
  state: {},
}));

jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const SELECTED_ADDRESS = '0x1111111111111111111111111111111111111111';
const OTHER_ADDRESS = '0x2222222222222222222222222222222222222222';
const SELECTED_ACCOUNT_ID = 'account-1';

const createAccountStateMock = (
  overrides: Partial<AccountState> = {},
): AccountState => ({
  marginUsed: '0',
  returnOnEquity: '0',
  spendableBalance: '5.570887',
  totalBalance: '9.1',
  unrealizedPnl: '0',
  withdrawableBalance: '5.570887',
  ...overrides,
});

function createState({
  initializationState = InitializationState.Initialized,
  isTestnet = false,
  selectedAddress = SELECTED_ADDRESS,
}: {
  initializationState?: InitializationState;
  isTestnet?: boolean;
  selectedAddress?: string;
} = {}) {
  return merge(
    {},
    { engine: { backgroundState } },
    {
      engine: {
        backgroundState: {
          AccountsController: {
            internalAccounts: {
              accounts: {
                [SELECTED_ACCOUNT_ID]: {
                  address: selectedAddress,
                  id: SELECTED_ACCOUNT_ID,
                },
              },
              selectedAccount: SELECTED_ACCOUNT_ID,
            },
          },
          PerpsController: {
            initializationState,
            isTestnet,
          },
        },
      },
    },
  );
}

function setup({
  initializationState = InitializationState.Initialized,
  isTestnet = false,
  options,
  selectedAddress = SELECTED_ADDRESS,
}: {
  initializationState?: InitializationState;
  isTestnet?: boolean;
  options?: UseLighterAccountStateOptions;
  selectedAddress?: string;
} = {}) {
  return renderHookWithProvider(() => useLighterAccountState(options), {
    state: createState({
      initializationState,
      isTestnet,
      selectedAddress,
    }),
  });
}

describe('useLighterAccountState', () => {
  const callMock = jest.mocked(Engine.controllerMessenger.call);

  beforeEach(() => {
    jest.resetAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('loads Lighter account state via PerpsController:getAccountState', async () => {
    const accountState = createAccountStateMock();
    callMock.mockResolvedValueOnce(accountState);

    const { result } = setup();

    expect(result.current.status).toBe('loading');

    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(callMock).toHaveBeenCalledWith('PerpsController:getAccountState', {
      providerId: 'lighter',
    });
    expect(result.current.accountState).toStrictEqual(accountState);
    expect(result.current.error).toBeUndefined();
  });

  it('stays idle and does not call the controller when disabled', () => {
    const { result } = setup({ options: { enabled: false } });

    expect(result.current).toStrictEqual({
      accountState: undefined,
      error: undefined,
      status: 'idle',
    });
    expect(callMock).not.toHaveBeenCalled();
  });

  it('stays loading while PerpsController is initializing and reads once initialized', async () => {
    const accountState = createAccountStateMock({ totalBalance: '12.5' });
    callMock.mockResolvedValueOnce(accountState);

    const { result, store } = setup({
      initializationState: InitializationState.Initializing,
    });

    expect(result.current.status).toBe('loading');
    expect(callMock).not.toHaveBeenCalled();

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        initializationState: InitializationState.Initialized,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'PerpsController' },
      });
    });

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.accountState).toStrictEqual(accountState);
  });

  it('retries and stays loading on CLIENT_NOT_INITIALIZED until the controller is ready', async () => {
    jest.useFakeTimers();
    const accountState = createAccountStateMock({ withdrawableBalance: '4.2' });
    callMock
      .mockRejectedValueOnce(
        new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
      )
      .mockResolvedValueOnce(accountState);

    const { result } = setup();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('loading');
    expect(result.current.accountState).toBeUndefined();

    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.accountState).toStrictEqual(accountState);
  });

  it('retries and stays loading on CLIENT_REINITIALIZING until reconnect completes', async () => {
    jest.useFakeTimers();
    const accountState = createAccountStateMock({ totalBalance: '8.4' });
    callMock
      .mockRejectedValueOnce(new Error(PERPS_ERROR_CODES.CLIENT_REINITIALIZING))
      .mockResolvedValueOnce(accountState);

    const { result } = setup();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('loading');

    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.accountState).toStrictEqual(accountState);
  });

  it('surfaces an error instead of zero balance if CLIENT_NOT_INITIALIZED retries exhaust', async () => {
    jest.useFakeTimers();
    callMock.mockRejectedValue(
      new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
    );

    const { result } = setup();

    for (let attempt = 0; attempt <= 5; attempt += 1) {
      await act(async () => {
        jest.advanceTimersByTime(500);
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    expect(result.current.status).toBe('error');
    expect(result.current.accountState).toBeUndefined();
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
    );
    expect(Logger.error).toHaveBeenCalled();
  });

  it('marks Lighter unavailable without retrying on PROVIDER_NOT_FOUND', async () => {
    callMock.mockRejectedValueOnce(
      new Error(PERPS_ERROR_CODES.PROVIDER_NOT_FOUND),
    );

    const { result } = setup();

    await waitFor(() => expect(result.current.status).toBe('unavailable'));

    expect(callMock).toHaveBeenCalledTimes(1);
    expect(result.current.accountState).toBeUndefined();
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.PROVIDER_NOT_FOUND,
    );
  });

  it('drops a stale read and retries on PROVIDER_LIFECYCLE_STALE', async () => {
    jest.useFakeTimers();
    const freshState = createAccountStateMock({ totalBalance: '15.0' });
    callMock
      .mockRejectedValueOnce(
        new Error(PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE),
      )
      .mockResolvedValueOnce(freshState);

    const { result } = setup();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('loading');
    expect(result.current.error).toBeUndefined();

    await act(async () => {
      jest.advanceTimersByTime(0);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.accountState).toStrictEqual(freshState);
  });

  it('drops an in-flight PROVIDER_LIFECYCLE_STALE rejection after unmount', async () => {
    let rejectRead: (error: Error) => void = () => undefined;
    callMock.mockImplementationOnce(
      async () =>
        new Promise((_resolve, reject) => {
          rejectRead = reject;
        }),
    );

    const { unmount } = setup();
    unmount();

    await act(async () => {
      rejectRead(new Error(PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('surfaces an error without zero fallback on unexpected read failure', async () => {
    callMock.mockRejectedValueOnce(new Error('network timeout'));

    const { result } = setup();

    await waitFor(() => expect(result.current.status).toBe('error'));

    expect(result.current.accountState).toBeUndefined();
    expect(result.current.error?.message).toBe('network timeout');
    expect(Logger.error).toHaveBeenCalled();
  });

  it('marks Lighter unavailable when requested address does not match selected account', () => {
    const { result } = setup({ options: { address: OTHER_ADDRESS } });

    expect(result.current.status).toBe('unavailable');
    expect(result.current.accountState).toBeUndefined();
    expect(callMock).not.toHaveBeenCalled();
  });

  it('surfaces an error when PerpsController initialization has failed', async () => {
    const { result } = setup({
      initializationState: InitializationState.Failed,
    });

    await waitFor(() => expect(result.current.status).toBe('error'));

    expect(result.current.accountState).toBeUndefined();
    expect(result.current.error?.message).toBe(
      PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
    );
    expect(callMock).not.toHaveBeenCalled();
  });

  it('clears the previous balance snapshot and stays loading across reinitialization', async () => {
    jest.useFakeTimers();
    const initialState = createAccountStateMock({ withdrawableBalance: '5.0' });
    const refreshedState = createAccountStateMock({
      withdrawableBalance: '9.5',
    });
    callMock
      .mockResolvedValueOnce(initialState)
      .mockRejectedValueOnce(new Error(PERPS_ERROR_CODES.CLIENT_REINITIALIZING))
      .mockResolvedValueOnce(refreshedState);

    const { result, store } = setup();

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.accountState).toStrictEqual(initialState);

    act(() => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        initializationState: InitializationState.Initializing,
        isTestnet: false,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'PerpsController' },
      });
    });

    expect(result.current.status).toBe('loading');
    expect(result.current.accountState).toBeUndefined();

    await act(async () => {
      Engine.state.PerpsController = {
        ...backgroundState.PerpsController,
        initializationState: InitializationState.Initialized,
        isTestnet: false,
      };
      store.dispatch({
        type: 'UPDATE_BG_STATE',
        payload: { key: 'PerpsController' },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('loading');
    expect(result.current.accountState).toBeUndefined();

    await act(async () => {
      jest.advanceTimersByTime(500);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.status).toBe('ready');
    expect(result.current.accountState).toStrictEqual(refreshedState);
  });

  it('deduplicates concurrent PerpsController:getAccountState calls across subscribers', async () => {
    let resolveState: (state: AccountState) => void = () => undefined;
    callMock.mockImplementation(
      async () =>
        new Promise((resolve) => {
          resolveState = resolve;
        }),
    );

    const state = createState();
    const { result } = renderHookWithProvider(
      () => ({
        first: useLighterAccountState({ address: SELECTED_ADDRESS }),
        second: useLighterAccountState(),
      }),
      { state },
    );

    await waitFor(() => {
      expect(callMock).toHaveBeenCalledTimes(1);
    });
    expect(result.current.first.status).toBe('loading');
    expect(result.current.second.status).toBe('loading');

    const accountState = createAccountStateMock();
    await act(async () => {
      resolveState(accountState);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.first).toStrictEqual({
      accountState,
      error: undefined,
      status: 'ready',
    });
    expect(result.current.second).toStrictEqual({
      accountState,
      error: undefined,
      status: 'ready',
    });
  });

  it('shares loaded account state while a subscriber remains mounted and refetches after all unmount', async () => {
    const firstState = createAccountStateMock({ withdrawableBalance: '4.2' });
    const refreshedState = createAccountStateMock({
      withdrawableBalance: '8.4',
    });
    callMock
      .mockResolvedValueOnce(firstState)
      .mockResolvedValueOnce(refreshedState);

    const state = createState();
    const firstHook = renderHookWithProvider(() => useLighterAccountState(), {
      state,
    });

    await waitFor(() => {
      expect(firstHook.result.current.status).toBe('ready');
    });

    const secondHook = renderHookWithProvider(() => useLighterAccountState(), {
      state,
    });

    expect(secondHook.result.current).toStrictEqual({
      accountState: firstState,
      error: undefined,
      status: 'ready',
    });
    expect(callMock).toHaveBeenCalledTimes(1);

    firstHook.unmount();
    secondHook.unmount();

    const thirdHook = renderHookWithProvider(() => useLighterAccountState(), {
      state,
    });

    await waitFor(() => {
      expect(thirdHook.result.current).toStrictEqual({
        accountState: refreshedState,
        error: undefined,
        status: 'ready',
      });
    });
    expect(callMock).toHaveBeenCalledTimes(2);
  });
});
