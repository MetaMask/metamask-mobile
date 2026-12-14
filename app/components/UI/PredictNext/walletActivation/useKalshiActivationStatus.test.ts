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

const OWNER = 'primary-keyring';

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
      useKalshiActivationStatus({ client, enabled: true, owner: OWNER }),
    );
    await waitFor(() => expect(result.current.status).toBe('approved'));
    act(() => result.current.refresh());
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

    act(() => result.current.refresh());

    expect(result.current.status).toBe('approved');
    expect(getKalshiOnboardingStatusSnapshot()).toEqual({
      owner: OWNER,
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

      act(() => result.current.refresh());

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
    act(() => result.current.refresh());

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
    act(() => result.current.refresh());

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
});
