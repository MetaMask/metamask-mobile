import { act, renderHook } from '@testing-library/react-native';
import { useOnAppForeground } from '.';
import { subscribeAppResume } from './lifecycle';
import { createFakeAppLifecycle } from './testUtils';

jest.mock('./lifecycle', () => {
  const actual = jest.requireActual('./lifecycle');
  return {
    ...actual,
    subscribeAppResume: jest.fn(actual.subscribeAppResume),
  };
});

describe('useOnAppForeground', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    lifecycle.reset('active');
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('does not run on mount and runs on resume', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppForeground(handler));

    expect(handler).not.toHaveBeenCalled();

    act(() => {
      lifecycle.background();
      lifecycle.foreground();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it.each(['background', 'inactive'] as const)(
    'runs on resume through inactive when subscribed from %s',
    (subscriptionState) => {
      const handler = jest.fn();
      lifecycle.background();
      if (subscriptionState === 'inactive') {
        lifecycle.inactive();
      }
      renderHook(() => useOnAppForeground(handler));
      expect(handler).not.toHaveBeenCalled();

      act(() => lifecycle.inactive());
      expect(handler).not.toHaveBeenCalled();

      act(() => lifecycle.foreground());

      expect(handler).toHaveBeenCalledTimes(1);
    },
  );

  it('does not treat inactive -> active as a foreground event', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppForeground(handler));

    act(() => {
      lifecycle.inactive();
      lifecycle.foreground();
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('calls the latest handler without resubscribing on foreground', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(
      ({ handler }) => useOnAppForeground(handler),
      { initialProps: { handler: first } },
    );

    rerender({ handler: second });

    act(() => {
      lifecycle.background();
      lifecycle.foreground();
    });

    expect(subscribeAppResume).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('stops handling after unmount', () => {
    const handler = jest.fn();
    const { unmount } = renderHook(() => useOnAppForeground(handler));

    unmount();

    act(() => {
      lifecycle.background();
      lifecycle.foreground();
    });

    expect(handler).not.toHaveBeenCalled();
  });
});
