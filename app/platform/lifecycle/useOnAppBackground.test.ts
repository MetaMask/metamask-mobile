import { act, renderHook } from '@testing-library/react-native';
import { useOnAppBackground } from '.';
import { createFakeAppLifecycle } from './testUtils';

describe('useOnAppBackground', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    lifecycle.reset('active');
  });

  it('runs on entering background from active or inactive, once per background', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.inactive();
    });
    expect(handler).not.toHaveBeenCalled();

    act(() => {
      lifecycle.background();
    });
    expect(handler).toHaveBeenCalledTimes(1);

    act(() => {
      lifecycle.background();
    });
    expect(handler).toHaveBeenCalledTimes(1);

    act(() => {
      lifecycle.foreground();
      lifecycle.background();
    });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('runs once across iOS background -> inactive -> background', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.background();
      lifecycle.inactive();
      lifecycle.background();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('runs on Android active -> background', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.background();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('stops handling after unmount', () => {
    const handler = jest.fn();
    const { unmount } = renderHook(() => useOnAppBackground(handler));

    unmount();

    act(() => {
      lifecycle.background();
    });

    expect(handler).not.toHaveBeenCalled();
  });
});
