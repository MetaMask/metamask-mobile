import { captureException } from '@sentry/react-native';
import {
  QueryClient,
  QueryClientProvider,
  type QueryClient as QueryClientType,
} from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import React from 'react';
import Engine from '../../../../core/Engine';
import { ACCOUNT_VERIFICATION_TIMEOUT_MS } from './accountVerification';
import { useAccountVerification } from './useAccountVerification';

jest.mock('../../../../core/Engine', () => ({
  controllerMessenger: { call: jest.fn() },
}));

jest.mock('@sentry/react-native', () => ({
  captureException: jest.fn(),
}));

const mockCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const mockCaptureException = captureException as jest.Mock;

const COMPLETED_OK = { status: 'completed', queue: null, reconciliation: [] };
const COMPLETED_WITH_FAILURE = {
  status: 'completed',
  queue: null,
  reconciliation: [
    {
      outcome: 'failed',
      candidateCount: 1,
      missingCount: 1,
      proofCreatedCount: null,
      proofSubmittedCount: null,
      failures: [
        {
          stage: 'fetch_nonces',
          errorCategory: 'http',
          namespace: 'eip155',
          accountCount: 1,
          httpStatus: 503,
        },
      ],
    },
  ],
};

/** A `syncNow` the test settles by hand. */
const deferredSync = () => {
  let resolve: (value: unknown) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const setup = (
  options: Parameters<typeof useAccountVerification>[0] = {},
): {
  queryClient: QueryClientType;
  result: ReturnType<
    typeof renderHook<ReturnType<typeof useAccountVerification>, unknown>
  >['result'];
} => {
  const queryClient = new QueryClient();
  jest.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useAccountVerification(options), {
    wrapper,
  });
  return { queryClient, result };
};

describe('useAccountVerification', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockCall.mockReset();
    mockCaptureException.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is idle until started', () => {
    const { result } = setup();

    expect(result.current.status).toBe('idle');
    expect(mockCall).not.toHaveBeenCalled();
  });

  it('runs syncNow and succeeds when nothing failed', async () => {
    mockCall.mockResolvedValue(COMPLETED_OK);
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(mockCall).toHaveBeenCalledWith('ProfileMetricsController:syncNow');
    expect(result.current.status).toBe('succeeded');
    expect(mockCaptureException).not.toHaveBeenCalled();
  });

  it('shows running while syncNow is in flight', async () => {
    const sync = deferredSync();
    mockCall.mockReturnValue(sync.promise);
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe('running');

    await act(async () => {
      sync.resolve(COMPLETED_OK);
    });

    expect(result.current.status).toBe('succeeded');
  });

  it('fails with the reason when syncNow was skipped', async () => {
    mockCall.mockResolvedValue({ status: 'skipped', reason: 'not_opted_in' });
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe('failed');
    expect(result.current.failureReason).toBe('not_opted_in');
  });

  it('fails with the failure category and reports it to Sentry with its details', async () => {
    mockCall.mockResolvedValue(COMPLETED_WITH_FAILURE);
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe('failed');
    expect(result.current.failureReason).toBe('http');
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
    expect(mockCaptureException.mock.calls[0][1]).toMatchObject({
      tags: {
        feature: 'social',
        operation: 'verify_accounts',
        verification_status: 'failed',
        error_category: 'http',
        stage: 'fetch_nonces',
        namespace: 'eip155',
        http_status: '503',
      },
    });
  });

  it('fails as unknown, and reports the error, when syncNow throws', async () => {
    const error = new Error('boom');
    mockCall.mockRejectedValue(error);
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe('failed');
    expect(result.current.failureReason).toBe('unknown');
    expect(mockCaptureException.mock.calls[0][0]).toBe(error);
  });

  it('times out, and reports it once, when syncNow does not answer', async () => {
    mockCall.mockReturnValue(new Promise(() => undefined));
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      jest.advanceTimersByTime(ACCOUNT_VERIFICATION_TIMEOUT_MS);
    });

    expect(result.current.status).toBe('timed_out');
    expect(result.current.failureReason).toBe('timeout');
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
  });

  it('does not time out before the limit', async () => {
    mockCall.mockReturnValue(new Promise(() => undefined));
    const { result } = setup();

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      jest.advanceTimersByTime(ACCOUNT_VERIFICATION_TIMEOUT_MS - 1);
    });

    expect(result.current.status).toBe('running');
  });

  it('turns a late success into succeeded without reporting twice', async () => {
    const sync = deferredSync();
    mockCall.mockReturnValue(sync.promise);
    const onSettled = jest.fn();
    const { result } = setup({ onSettled });

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      jest.advanceTimersByTime(ACCOUNT_VERIFICATION_TIMEOUT_MS);
    });
    expect(result.current.status).toBe('timed_out');

    await act(async () => {
      sync.resolve(COMPLETED_OK);
    });

    expect(result.current.status).toBe('succeeded');
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(mockCaptureException).toHaveBeenCalledTimes(1);
  });

  it('retries with a fresh run and marks it as a retry', async () => {
    mockCall
      .mockResolvedValueOnce(COMPLETED_WITH_FAILURE)
      .mockResolvedValueOnce(COMPLETED_OK);
    const onStarted = jest.fn();
    const { result } = setup({ onStarted });

    await act(async () => {
      result.current.start();
    });
    expect(result.current.status).toBe('failed');

    await act(async () => {
      result.current.retry();
    });

    expect(mockCall).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('succeeded');
    expect(onStarted.mock.calls).toEqual([
      [{ isRetry: false }],
      [{ isRetry: true }],
    ]);
  });

  it('reuses the in-flight syncNow on retry after a timeout instead of queuing another', async () => {
    const first = deferredSync();
    mockCall.mockReturnValue(first.promise);
    const onSettled = jest.fn();
    const { result } = setup({ onSettled });

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      jest.advanceTimersByTime(ACCOUNT_VERIFICATION_TIMEOUT_MS);
    });
    expect(result.current.status).toBe('timed_out');

    await act(async () => {
      result.current.retry();
    });
    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('running');

    await act(async () => {
      first.resolve(COMPLETED_OK);
    });

    expect(result.current.status).toBe('succeeded');
    expect(onSettled).toHaveBeenCalledTimes(2);
  });

  it('waits for the verified accounts refresh before marking succeeded', async () => {
    mockCall.mockResolvedValue(COMPLETED_OK);
    const refresh = deferredSync();
    const { queryClient, result } = setup();
    jest
      .spyOn(queryClient, 'invalidateQueries')
      .mockReturnValue(refresh.promise as Promise<void>);

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe('running');

    await act(async () => {
      refresh.resolve(undefined);
    });

    expect(result.current.status).toBe('succeeded');
  });

  it('reports the outcome, duration and counts to onSettled', async () => {
    mockCall.mockResolvedValue(COMPLETED_OK);
    const onSettled = jest.fn();
    const { result } = setup({ onSettled });

    await act(async () => {
      result.current.start();
    });

    expect(onSettled).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'succeeded',
        isSuccess: true,
        attemptedAccountCount: 0,
        submittedAccountCount: 0,
        durationMs: expect.any(Number),
      }),
    );
  });

  it('refreshes the verified accounts once the run finishes, however it ends', async () => {
    mockCall.mockResolvedValue(COMPLETED_WITH_FAILURE);
    const { queryClient, result } = setup();

    await act(async () => {
      result.current.start();
    });

    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['ProfileMetricsService:fetchVerifiedAccounts'],
    });
  });

  it('reports nothing once the screen is gone, but still refreshes the shared cache', async () => {
    const sync = deferredSync();
    mockCall.mockReturnValue(sync.promise);
    const onSettled = jest.fn();
    const queryClient = new QueryClient();
    jest.spyOn(queryClient, 'invalidateQueries');
    const rendered = renderHook(() => useAccountVerification({ onSettled }), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });

    await act(async () => {
      rendered.result.current.start();
    });
    rendered.unmount();
    await act(async () => {
      sync.resolve(COMPLETED_WITH_FAILURE);
    });

    expect(onSettled).not.toHaveBeenCalled();
    expect(mockCaptureException).not.toHaveBeenCalled();
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['ProfileMetricsService:fetchVerifiedAccounts'],
    });
  });

  it('reports running while a background sync is in flight and refreshes when it finishes', async () => {
    const queryClient = new QueryClient();
    jest.spyOn(queryClient, 'cancelQueries');
    jest.spyOn(queryClient, 'invalidateQueries');
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ isBackgroundSyncing }: { isBackgroundSyncing: boolean }) =>
        useAccountVerification({ isBackgroundSyncing }),
      {
        initialProps: { isBackgroundSyncing: true },
        wrapper,
      },
    );

    expect(result.current.status).toBe('running');
    expect(mockCall).not.toHaveBeenCalled();

    await act(async () => {
      rerender({ isBackgroundSyncing: false });
    });

    expect(result.current.status).toBe('idle');
    expect(queryClient.cancelQueries).toHaveBeenCalledWith({
      queryKey: ['ProfileMetricsService:fetchVerifiedAccounts'],
    });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ['ProfileMetricsService:fetchVerifiedAccounts'],
    });
  });
});
