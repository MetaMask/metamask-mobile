import {
  act,
  renderHook,
  type RenderHookResult,
  waitFor,
} from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type { NetworkTier } from '../../../../util/deviceCapability/types';
import {
  getKalshiOnboardingStatusSnapshot,
  resetKalshiOnboardingStatusForTesting,
} from '../accountReadiness';
import {
  ACTIVATION_STATUS_READ_TIMEOUT_MS,
  MAX_ACTIVATION_POLL_DURATION_MS,
  MAX_ACTIVATION_POLL_FAILURES,
  useKalshiActivationStatus,
} from './useKalshiActivationStatus';

let mockIsFocused = true;

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void | (() => void)): void =>
    mockUseEffect(
      () => (mockIsFocused ? callback() : undefined),
      [callback, mockIsFocused],
    ),
  useIsFocused: (): boolean => mockIsFocused,
}));

const OWNER = 'primary-keyring';

describe('useKalshiActivationStatus', () => {
  beforeEach(() => {
    mockIsFocused = true;
    resetKalshiOnboardingStatusForTesting();
  });

  it('reads and refreshes the focused account status', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockResolvedValueOnce({ state: 'active' }),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.status).toBe('active'));
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: 'active',
      read: 'idle',
    });
  });
  it('keeps the approved status while a refresh is in flight', async () => {
    // ES2022 has no Promise.withResolvers; keep the test barrier explicit.
    let resolveRefresh: (value: { state: 'active' }) => void = () => undefined;
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveRefresh = resolve;
          }),
        ),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));

    act(() => {
      result.current.refresh().catch(() => undefined);
    });

    expect(result.current.status).toBe('approved');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: 'approved',
      read: 'reading',
    });

    await act(async () => resolveRefresh({ state: 'active' }));

    await waitFor(() => expect(result.current.status).toBe('active'));
  });
  it.each([
    ['other', { state: 'kyc_review' }],
    ['error', undefined],
  ] as const)(
    'keeps the %s status while a refresh is in flight',
    async (settled, first) => {
      const client = {
        activate: jest.fn(),
        getStatus: jest
          .fn()
          .mockImplementationOnce(async () => {
            if (!first) {
              throw new Error('down');
            }
            return first;
          })
          .mockReturnValueOnce(new Promise(() => undefined)),
      };
      const { result } = renderHook(() =>
        useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
      );
      await waitFor(() => expect(result.current.status).toBe(settled));

      act(() => {
        result.current.refresh().catch(() => undefined);
      });

      expect(result.current.status).toBe(settled);
    },
  );
  it('resolves refresh with an approved status', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockResolvedValueOnce({ state: 'approved' }),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('other'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toBe('approved');
    });
  });
  it('resolves refresh with an error when the read fails', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockRejectedValueOnce(new Error('down')),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('other'));

    await act(async () => {
      await expect(result.current.refresh()).resolves.toBe('error');
    });
  });

  it('resolves with an error when the client throws synchronously', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest.fn().mockImplementation(() => {
        throw new Error('down');
      }),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );

    await act(async () => {
      await expect(result.current.refresh()).resolves.toBe('error');
    });
  });

  it('ignores a response after disabling', async () => {
    let resolve: (value: { state: 'approved' }) => void = () => undefined;
    const client = {
      activate: jest.fn(),
      getStatus: jest.fn().mockReturnValue(
        new Promise((done) => {
          resolve = done;
        }),
      ),
    };
    const { result, rerender } = renderHook(
      ({ enabled }) =>
        useKalshiActivationStatus({ client, enabled, owner: OWNER }),
      { initialProps: { enabled: true } },
    );
    rerender({ enabled: false });
    await act(async () => resolve({ state: 'approved' }));
    expect(result.current.status).toBe('idle');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: undefined,
      read: 'unavailable',
    });
  });

  it.each(['approved', 'active'] as const)(
    'keeps the %s status and its recorded state when a refresh fails',
    async (state) => {
      const client = {
        activate: jest.fn(),
        getStatus: jest
          .fn()
          .mockResolvedValueOnce({ state })
          .mockRejectedValueOnce(new Error('Status unavailable')),
      };
      const { result } = renderHook(() =>
        useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
      );
      await waitFor(() => expect(result.current.status).toBe(state));

      await act(async () => {
        await result.current.refresh();
      });

      await waitFor(() =>
        expect(getKalshiOnboardingStatusSnapshot()).toEqual({
          owner: OWNER,
          state,
          read: 'failed',
        }),
      );
      expect(result.current.status).toBe(state);
    },
  );

  it('reports an error when the first read fails', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest.fn().mockRejectedValue(new Error('Status unavailable')),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: undefined,
      read: 'failed',
    });
  });

  it('keeps the approved card after a remount whose first read fails', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockRejectedValueOnce(new Error('Status unavailable')),
    };
    const first = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(first.result.current.status).toBe('approved'));
    first.unmount();

    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );

    expect(result.current.status).toBe('approved');
    await waitFor(() =>
      expect(getKalshiOnboardingStatusSnapshot().read).toBe('failed'),
    );
    expect(result.current.status).toBe('approved');
  });

  it("ignores another wallet's cached and in-flight answers after a reset", async () => {
    let resolveStale: (value: { state: 'active' }) => void = () => undefined;
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'active' })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
        )
        .mockRejectedValueOnce(new Error('Status unavailable')),
    };
    const { result, rerender } = renderHook(
      ({ owner }) =>
        useKalshiActivationStatus({ client, enabled: true, owner }),
      { initialProps: { owner: OWNER } },
    );
    await waitFor(() => expect(result.current.status).toBe('active'));
    act(() => {
      result.current.refresh().catch(() => undefined);
    });

    rerender({ owner: 'keyring-after-reset' });

    await waitFor(() => expect(result.current.status).toBe('error'));
    await act(async () => resolveStale({ state: 'active' }));
    expect(result.current.status).toBe('error');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: 'keyring-after-reset',
      state: undefined,
      read: 'failed',
    });
  });

  it('applies a confirmed activation without another read, dropping a read in flight', async () => {
    let resolveStale: (value: { state: 'approved' }) => void = () => undefined;
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveStale = resolve;
          }),
        ),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));
    act(() => {
      result.current.refresh().catch(() => undefined);
    });

    act(() => result.current.confirmActive());
    await act(async () => resolveStale({ state: 'approved' }));

    expect(result.current.status).toBe('active');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
      state: 'active',
      read: 'idle',
    });
    expect(client.getStatus).toHaveBeenCalledTimes(2);
  });
  it('records whether a read came from a focus or the poll', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest.fn().mockResolvedValue({ state: 'approved' }),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.source).toBe('focus'));

    await act(async () => {
      await result.current.refresh('poll');
    });

    expect(result.current.source).toBe('poll');
  });

  describe('poll', () => {
    interface PollProps {
      pollEnabled?: boolean;
      networkTier?: NetworkTier | null;
    }

    const originalAppState = AppState.currentState;
    let appStateListener: (state: AppStateStatus) => void = () => undefined;

    beforeEach(() => {
      jest.useFakeTimers();
      AppState.currentState = 'active';
      jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((type, listener) => {
          if (type === 'change') {
            appStateListener = listener;
          }
          return { remove: jest.fn() };
        });
    });

    afterEach(() => {
      AppState.currentState = originalAppState;
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    const renderPolling = (
      getStatus: jest.Mock,
      initialProps: PollProps = {},
    ): RenderHookResult<
      ReturnType<typeof useKalshiActivationStatus>,
      PollProps
    > => {
      const client = { activate: jest.fn(), getStatus };
      return renderHook(
        ({ pollEnabled = true, networkTier = 'WIFI' }) =>
          useKalshiActivationStatus({
            client,
            enabled: true,
            owner: OWNER,
            pollEnabled,
            networkTier,
          }),
        { initialProps },
      );
    };

    const changeAppState = (state: AppStateStatus): void => {
      act(() => {
        AppState.currentState = state;
        appStateListener(state);
      });
    };

    /** Lets the read that settles a status flush through React. */
    const flush = async (): Promise<void> => {
      await act(async () => {
        await Promise.resolve();
      });
    };

    const advance = async (ms: number): Promise<void> => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
      await flush();
    };

    it('reads again on the decision pace until Kalshi approves', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockResolvedValueOnce({ state: 'approved' });
      const { result } = renderPolling(getStatus);
      await flush();
      expect(result.current.status).toBe('other');
      expect(getStatus).toHaveBeenCalledTimes(1);

      await advance(4_999);
      expect(getStatus).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(getStatus).toHaveBeenCalledTimes(2);
      await advance(5_000);
      expect(getStatus).toHaveBeenCalledTimes(3);
      expect(result.current.status).toBe('approved');
      expect(result.current.source).toBe('poll');
      expect(getKalshiOnboardingStatusSnapshot()).toEqual({
        owner: OWNER,
        state: 'approved',
        read: 'idle',
      });

      await advance(60_000);
      expect(getStatus).toHaveBeenCalledTimes(3);
    });

    it('does not poll unless allowed', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      renderPolling(getStatus, { pollEnabled: false });
      await flush();

      await advance(60_000);

      expect(getStatus).toHaveBeenCalledTimes(1);
    });

    it('reads at once when KYC becomes approved on Home', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockResolvedValueOnce({ state: 'approved' });
      const { result, rerender } = renderPolling(getStatus, {
        pollEnabled: false,
      });
      await flush();

      rerender({ pollEnabled: true });
      await flush();

      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe('approved');
      expect(result.current.source).toBe('poll');
    });

    it('defers the KYC-triggered read until there is a connection', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      const { rerender } = renderPolling(getStatus, { pollEnabled: false });
      await flush();

      rerender({ pollEnabled: true, networkTier: 'NONE' });
      await advance(60_000);
      expect(getStatus).toHaveBeenCalledTimes(1);

      rerender({ pollEnabled: true, networkTier: 'WIFI' });
      await flush();
      expect(getStatus).toHaveBeenCalledTimes(2);
    });

    it('never starts a read while one is in flight', async () => {
      let resolveSlow: (value: { state: 'kyc_review' }) => void = () =>
        undefined;
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolveSlow = resolve;
          }),
        )
        .mockResolvedValue({ state: 'kyc_review' });
      renderPolling(getStatus);
      await flush();

      await advance(5_000);
      changeAppState('background');
      // Shorter than the read deadline, so the slow read is still running.
      await advance(ACTIVATION_STATUS_READ_TIMEOUT_MS / 2);
      changeAppState('active');
      await flush();
      expect(getStatus).toHaveBeenCalledTimes(2);

      await act(async () => resolveSlow({ state: 'kyc_review' }));
      await advance(5_000);
      expect(getStatus).toHaveBeenCalledTimes(3);
    });

    it('stops while Home is not focused', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      const { rerender } = renderPolling(getStatus);
      await flush();

      mockIsFocused = false;
      rerender({});
      await advance(60_000);

      expect(getStatus).toHaveBeenCalledTimes(1);
    });

    it('leaves a KYC decision made while blurred to the next focus read', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockResolvedValueOnce({ state: 'approved' });
      const { result, rerender } = renderPolling(getStatus, {
        pollEnabled: false,
      });
      await flush();

      mockIsFocused = false;
      rerender({ pollEnabled: true });
      await flush();
      expect(getStatus).toHaveBeenCalledTimes(1);

      mockIsFocused = true;
      rerender({ pollEnabled: true });
      await flush();
      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(result.current.source).toBe('focus');
    });

    it('discards an old poll response before taking a fresh focus reading', async () => {
      let resolvePoll: (value: { state: 'approved' }) => void = () => undefined;
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockReturnValueOnce(
          new Promise((resolve) => {
            resolvePoll = resolve;
          }),
        )
        .mockResolvedValueOnce({ state: 'active' });
      const { result, rerender } = renderPolling(getStatus);
      await flush();
      await advance(5_000);

      mockIsFocused = false;
      rerender({});
      mockIsFocused = true;
      rerender({});
      expect(getStatus).toHaveBeenCalledTimes(2);
      await act(async () => resolvePoll({ state: 'approved' }));

      expect(getStatus).toHaveBeenCalledTimes(3);
      expect(result.current.status).toBe('active');
      expect(result.current.source).toBe('focus');
    });

    it('stops while there is no connection', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      const { rerender } = renderPolling(getStatus);
      await flush();

      rerender({ networkTier: 'NONE' });
      await advance(60_000);

      expect(getStatus).toHaveBeenCalledTimes(1);
    });

    it('starts again when the connection returns', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      const { rerender } = renderPolling(getStatus, { networkTier: 'NONE' });
      await flush();

      rerender({ networkTier: null });
      await advance(5_000);

      expect(getStatus).toHaveBeenCalledTimes(2);
    });

    it('waits twice as long on a slow cellular link', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      renderPolling(getStatus, { networkTier: 'SLOW_CELLULAR' });
      await flush();

      await advance(5_000);
      expect(getStatus).toHaveBeenCalledTimes(1);
      await advance(5_000);
      expect(getStatus).toHaveBeenCalledTimes(2);
    });

    it('pauses in the background and reads at once on return', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      renderPolling(getStatus);
      await flush();

      changeAppState('background');
      await advance(60_000);
      expect(getStatus).toHaveBeenCalledTimes(1);

      changeAppState('active');
      await flush();
      expect(getStatus).toHaveBeenCalledTimes(2);
    });

    const failUntilStopped = async (getStatus: jest.Mock): Promise<void> => {
      renderPolling(getStatus);
      await flush();
      for (let i = 0; i < MAX_ACTIVATION_POLL_FAILURES + 3; i++) {
        await advance(5_000);
      }
    };

    it('stops after consecutive failed reads', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockRejectedValue(new Error('down'));

      await failUntilStopped(getStatus);

      expect(getStatus).toHaveBeenCalledTimes(1 + MAX_ACTIVATION_POLL_FAILURES);
    });

    it('stays stopped after failed reads when the app is foregrounded', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockRejectedValue(new Error('down'));
      await failUntilStopped(getStatus);

      changeAppState('background');
      changeAppState('active');
      await advance(60_000);

      expect(getStatus).toHaveBeenCalledTimes(1 + MAX_ACTIVATION_POLL_FAILURES);
    });

    /** Polls on slow cellular, loses the connection for most of the visit
     * budget, then reconnects: two reads in total use up the budget. */
    const spendBudgetThroughOutage = async (
      getStatus: jest.Mock,
    ): Promise<
      RenderHookResult<ReturnType<typeof useKalshiActivationStatus>, PollProps>
    > => {
      const view = renderPolling(getStatus, { networkTier: 'SLOW_CELLULAR' });
      await flush();
      await advance(10_000);
      view.rerender({ networkTier: 'NONE' });
      await advance(MAX_ACTIVATION_POLL_DURATION_MS - 15_000);
      view.rerender({ networkTier: 'SLOW_CELLULAR' });
      await advance(10_000);
      return view;
    };

    it('enforces the visit budget through an outage', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });

      await spendBudgetThroughOutage(getStatus);

      expect(getStatus).toHaveBeenCalledTimes(2);
    });

    it('resets the visit budget on refocus', async () => {
      const getStatus = jest.fn().mockResolvedValue({ state: 'kyc_review' });
      const { rerender } = await spendBudgetThroughOutage(getStatus);

      mockIsFocused = false;
      rerender({ networkTier: 'SLOW_CELLULAR' });
      mockIsFocused = true;
      rerender({ networkTier: 'SLOW_CELLULAR' });
      await flush();
      await advance(10_000);

      expect(getStatus).toHaveBeenCalledTimes(4);
    });

    it.each(['unsupported', 'cancelled'] as const)(
      'reports %s as unavailable',
      async (state) => {
        const getStatus = jest
          .fn()
          .mockResolvedValueOnce({ state: 'kyc_review' })
          .mockResolvedValueOnce({ state });
        const { result } = renderPolling(getStatus);
        await flush();

        await advance(5_000);

        expect(result.current.status).toBe('unavailable');
      },
    );

    it.each(['unsupported', 'cancelled'] as const)(
      'stops polling once Kalshi answers %s',
      async (state) => {
        const getStatus = jest
          .fn()
          .mockResolvedValueOnce({ state: 'kyc_review' })
          .mockResolvedValue({ state });
        renderPolling(getStatus);
        await flush();
        await advance(5_000);

        await advance(60_000);

        expect(getStatus).toHaveBeenCalledTimes(2);
      },
    );

    it('fails a read that outlasts the deadline', async () => {
      const getStatus = jest.fn().mockReturnValue(new Promise(() => undefined));
      const { result } = renderPolling(getStatus);
      await flush();

      await advance(ACTIVATION_STATUS_READ_TIMEOUT_MS);

      expect(result.current.status).toBe('error');
    });

    it('aborts the request of a read that outlasts the deadline', async () => {
      const getStatus = jest.fn().mockReturnValue(new Promise(() => undefined));
      renderPolling(getStatus);
      await flush();

      await advance(ACTIVATION_STATUS_READ_TIMEOUT_MS);

      const [{ signal }] = getStatus.mock.calls[0] as [{ signal: AbortSignal }];
      expect(signal.aborted).toBe(true);
    });

    it('aborts the read in flight when Home loses focus', async () => {
      const getStatus = jest.fn().mockReturnValue(new Promise(() => undefined));
      const { rerender } = renderPolling(getStatus);
      await flush();

      mockIsFocused = false;
      rerender({});

      const [{ signal }] = getStatus.mock.calls[0] as [{ signal: AbortSignal }];
      expect(signal.aborted).toBe(true);
      expect(getKalshiOnboardingStatusSnapshot()).toEqual({
        owner: OWNER,
        state: undefined,
        read: 'idle',
      });
    });

    it('takes a fresh reading on refocus when the old read never answers', async () => {
      const getStatus = jest
        .fn()
        .mockResolvedValueOnce({ state: 'kyc_review' })
        .mockReturnValueOnce(new Promise(() => undefined))
        .mockResolvedValueOnce({ state: 'approved' });
      const { result, rerender } = renderPolling(getStatus);
      await flush();
      await advance(5_000);

      mockIsFocused = false;
      rerender({});
      mockIsFocused = true;
      rerender({});
      await flush();
      await flush();

      expect(getStatus).toHaveBeenCalledTimes(3);
      expect(result.current).toEqual(
        expect.objectContaining({ status: 'approved', source: 'focus' }),
      );
    });
  });
});
