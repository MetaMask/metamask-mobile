import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useEffect as mockUseEffect } from 'react';
import { useKalshiActivationStatus } from './useKalshiActivationStatus';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => mockUseEffect(callback, [callback]),
}));

describe('useKalshiActivationStatus', () => {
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
  });
});
