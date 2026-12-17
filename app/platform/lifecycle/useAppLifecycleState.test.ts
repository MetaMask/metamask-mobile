import { act, renderHook } from '@testing-library/react-native';
import { useAppLifecycleState } from '.';
import { createFakeAppLifecycle } from './testUtils';

describe('useAppLifecycleState', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    lifecycle.reset('active');
  });

  it('returns the current normalized state on initial render', () => {
    const { result } = renderHook(() => useAppLifecycleState());

    expect(result.current).toBe('active');
  });

  it.each(['inactive', 'background'] as const)(
    'updates when transitioning to %s',
    (nextState) => {
      const { result } = renderHook(() => useAppLifecycleState());

      act(() => {
        lifecycle.emit(nextState);
      });

      expect(result.current).toBe(nextState);
    },
  );

  it('updates when returning to active from background', () => {
    lifecycle.reset('background');
    const { result } = renderHook(() => useAppLifecycleState());

    act(() => {
      lifecycle.foreground();
    });

    expect(result.current).toBe('active');
  });
});
