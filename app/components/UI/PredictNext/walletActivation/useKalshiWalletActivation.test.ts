import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import { KalshiOnboardingHttpError } from '../adapters/remote/KalshiOnboardingClient';
import { useKalshiWalletActivation } from './useKalshiWalletActivation';

describe('useKalshiWalletActivation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    AppState.currentState = 'active';
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
  it('polls through lag until activation', async () => {
    const client = {
      activate: jest.fn().mockResolvedValue({ intentStatus: 'ACTIVATED' }),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockResolvedValueOnce({ state: 'active' }),
    };
    const onActivated = jest.fn();
    const { result } = renderHook(() =>
      useKalshiWalletActivation({
        client,
        walletAddress: '0xabc',
        network: 'base',
        pollIntervalMs: 1000,
        onActivated,
        newKey: () => 'key',
      }),
    );
    await act(async () => {
      result.current.activate();
      await Promise.resolve();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    expect(client.activate).toHaveBeenCalledWith('0xabc', 'base', 'key');
    expect(result.current.state.step).toBe('done');
    expect(onActivated).toHaveBeenCalledTimes(1);
  });
  it('reuses the pinned key after timeout', async () => {
    const client = {
      activate: jest.fn().mockResolvedValue({ intentStatus: 'ACTIVATED' }),
      getStatus: jest.fn().mockResolvedValue({ state: 'approved' }),
    };
    const { result } = renderHook(() =>
      useKalshiWalletActivation({
        client,
        walletAddress: '0xabc',
        network: 'base',
        pollIntervalMs: 1000,
        onActivated: jest.fn(),
        newKey: () => 'key',
      }),
    );
    await act(async () => {
      result.current.activate();
      await Promise.resolve();
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60000);
    });
    expect(result.current.state.message).toBe('activation_timeout');
    await act(async () => {
      result.current.retry();
      await Promise.resolve();
    });
    expect(client.activate).toHaveBeenLastCalledWith('0xabc', 'base', 'key');
  });
  it('clears the pinned key after a non-retryable failure', async () => {
    const client = {
      activate: jest
        .fn()
        .mockRejectedValueOnce(
          new KalshiOnboardingHttpError(400, 'onboarding_wallet_invalid'),
        )
        .mockResolvedValue({ intentStatus: 'ACTIVATED' }),
      getStatus: jest.fn(),
    };
    const newKey = jest
      .fn()
      .mockReturnValueOnce('key-1')
      .mockReturnValue('key-2');
    const { result, rerender } = renderHook(
      ({ walletAddress }: { walletAddress: string }) =>
        useKalshiWalletActivation({
          client,
          walletAddress,
          network: 'base',
          pollIntervalMs: 1000,
          onActivated: jest.fn(),
          newKey,
        }),
      { initialProps: { walletAddress: '0xabc' } },
    );
    await act(async () => {
      result.current.activate();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(result.current.state.message).toBe('wallet_invalid');
    expect(result.current.pinnedDestination).toBeUndefined();
    rerender({ walletAddress: '0xdef' });
    await act(async () => {
      result.current.activate();
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(client.activate).toHaveBeenLastCalledWith('0xdef', 'base', 'key-2');
  });
  it('does nothing without an address', () => {
    const client = { activate: jest.fn(), getStatus: jest.fn() };
    const { result } = renderHook(() =>
      useKalshiWalletActivation({
        client,
        network: 'base',
        pollIntervalMs: 1000,
        onActivated: jest.fn(),
      }),
    );
    act(() => {
      result.current.activate();
      result.current.retry();
    });
    expect(client.activate).not.toHaveBeenCalled();
  });
});
