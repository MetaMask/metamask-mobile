import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import {
  NavigationContext,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import {
  useFocusedRefetchInterval,
  useIsScreenFocused,
} from './useIsScreenFocused';

type ListenerMap = Record<'focus' | 'blur', Set<() => void>>;

function createMockNavigation(initialFocused: boolean) {
  let focused = initialFocused;
  const listeners: ListenerMap = {
    focus: new Set(),
    blur: new Set(),
  };

  const navigation = {
    isFocused: jest.fn(() => focused),
    addListener: jest.fn((event: 'focus' | 'blur', cb: () => void) => {
      listeners[event].add(cb);
      return () => {
        listeners[event].delete(cb);
      };
    }),
  };

  return {
    navigation: navigation as unknown as NavigationProp<ParamListBase>,
    emit: (event: 'focus' | 'blur') => {
      focused = event === 'focus';
      listeners[event].forEach((cb) => cb());
    },
    listenerCounts: () => ({
      focus: listeners.focus.size,
      blur: listeners.blur.size,
    }),
  };
}

describe('useIsScreenFocused', () => {
  it('defaults to true when rendered outside a NavigationContext', () => {
    const { result } = renderHook(() => useIsScreenFocused());

    expect(result.current).toBe(true);
  });

  it('tracks focus and blur events from NavigationContext and cleans up on unmount', () => {
    const mock = createMockNavigation(true);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NavigationContext.Provider value={mock.navigation}>
        {children}
      </NavigationContext.Provider>
    );

    const { result, unmount } = renderHook(() => useIsScreenFocused(), {
      wrapper,
    });

    expect(result.current).toBe(true);
    expect(mock.listenerCounts()).toEqual({ focus: 1, blur: 1 });

    act(() => {
      mock.emit('blur');
    });
    expect(result.current).toBe(false);

    act(() => {
      mock.emit('focus');
    });
    expect(result.current).toBe(true);

    unmount();
    expect(mock.listenerCounts()).toEqual({ focus: 0, blur: 0 });
  });

  it('initializes as false when the screen starts blurred', () => {
    const mock = createMockNavigation(false);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NavigationContext.Provider value={mock.navigation}>
        {children}
      </NavigationContext.Provider>
    );

    const { result } = renderHook(() => useIsScreenFocused(), { wrapper });

    expect(result.current).toBe(false);
  });
});

describe('useFocusedRefetchInterval', () => {
  it('returns the interval while focused and false when blurred', () => {
    const mock = createMockNavigation(true);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NavigationContext.Provider value={mock.navigation}>
        {children}
      </NavigationContext.Provider>
    );

    const { result } = renderHook(() => useFocusedRefetchInterval(30_000), {
      wrapper,
    });

    expect(result.current).toBe(30_000);

    act(() => {
      mock.emit('blur');
    });
    expect(result.current).toBe(false);

    act(() => {
      mock.emit('focus');
    });
    expect(result.current).toBe(30_000);
  });

  it('keeps false when caller disables polling even while focused', () => {
    const mock = createMockNavigation(true);
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <NavigationContext.Provider value={mock.navigation}>
        {children}
      </NavigationContext.Provider>
    );

    const { result } = renderHook(() => useFocusedRefetchInterval(false), {
      wrapper,
    });

    expect(result.current).toBe(false);
  });
});
