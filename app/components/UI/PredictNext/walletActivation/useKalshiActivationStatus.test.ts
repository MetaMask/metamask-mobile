import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import {
  getKalshiOnboardingStatusSnapshot,
  resetKalshiOnboardingStatusForTesting,
} from '../accountReadiness';
import { useKalshiActivationStatus } from './useKalshiActivationStatus';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => mockUseEffect(callback, [callback]),
}));

describe('useKalshiActivationStatus', () => {
  beforeEach(resetKalshiOnboardingStatusForTesting);

  it('reads and refreshes the focused account status', async () => {
    const client = {
      activate: jest.fn(),
      getStatus: jest
        .fn()
        .mockResolvedValueOnce({ state: 'approved' })
        .mockResolvedValueOnce({ state: 'active' }),
    };
    const { result } = renderHook(() =>
      useKalshiActivationStatus({ client, enabled: true }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.status).toBe('active'));
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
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
      useKalshiActivationStatus({ client, enabled: true }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));

    act(() => result.current.refresh());

    expect(result.current.status).toBe('approved');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      state: 'approved',
      read: 'reading',
    });

    await act(async () => resolveRefresh({ state: 'active' }));

    await waitFor(() => expect(result.current.status).toBe('active'));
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
      ({ enabled }) => useKalshiActivationStatus({ client, enabled }),
      { initialProps: { enabled: true } },
    );
    rerender({ enabled: false });
    await act(async () => resolve({ state: 'approved' }));
    expect(result.current.status).toBe('idle');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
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
        useKalshiActivationStatus({ client, enabled: true }),
      );
      await waitFor(() => expect(result.current.status).toBe(state));

      act(() => result.current.refresh());

      await waitFor(() =>
        expect(getKalshiOnboardingStatusSnapshot()).toEqual({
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
      useKalshiActivationStatus({ client, enabled: true }),
    );

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      state: undefined,
      read: 'failed',
    });
  });
});
