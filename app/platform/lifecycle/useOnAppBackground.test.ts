import { act, renderHook } from '@testing-library/react-native';
import { useOnAppBackground } from '.';
import { createFakeAppLifecycle } from './testUtils';

describe('useOnAppBackground', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    lifecycle.reset('active');
  });

  it('does not run on inactive alone', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.inactive();
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('runs on entering background from inactive', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.inactive();
      lifecycle.background();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated background reports', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.background();
      lifecycle.background();
    });

    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('runs again on a subsequent background after returning to foreground', () => {
    const handler = jest.fn();
    renderHook(() => useOnAppBackground(handler));

    act(() => {
      lifecycle.background();
      lifecycle.foreground();
      lifecycle.background();
    });

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('calls the latest handler on background', () => {
    const first = jest.fn();
    const second = jest.fn();
    const { rerender } = renderHook(
      ({ handler }) => useOnAppBackground(handler),
      { initialProps: { handler: first } },
    );

    rerender({ handler: second });

    act(() => {
      lifecycle.background();
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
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
