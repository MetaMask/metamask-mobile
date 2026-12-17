import { act, renderHook } from '@testing-library/react-native';
import { useAppLifecycleState } from '.';
import { createFakeAppLifecycle } from './testUtils';

describe('useAppLifecycleState', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    lifecycle.reset('active');
  });

  it('returns the current normalized state and updates on transitions', () => {
    const { result } = renderHook(() => useAppLifecycleState());
    expect(result.current).toBe('active');

    act(() => {
      lifecycle.inactive();
    });
    expect(result.current).toBe('inactive');

    act(() => {
      lifecycle.background();
    });
    expect(result.current).toBe('background');

    act(() => {
      lifecycle.foreground();
    });
    expect(result.current).toBe('active');
  });
});
