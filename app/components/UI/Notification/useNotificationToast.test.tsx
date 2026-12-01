import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import {
  Spinner,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import useNotificationToast, {
  NOTIFICATION_TOAST_ANIMATION_MS,
  NOTIFICATION_TOAST_DEFAULT_DURATION_MS,
} from './useNotificationToast';

const mockToast = jest.mocked(toast);
const mockDismiss = jest.mocked(toast.dismiss);

type HookParams = Parameters<typeof useNotificationToast>[0];

const renderNotificationToast = (initialProps: HookParams) =>
  renderHook((props: HookParams) => useNotificationToast(props), {
    initialProps,
  });

const lastToastOptions = () => {
  const { calls } = mockToast.mock;
  return calls[calls.length - 1][0];
};

describe('useNotificationToast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a persistent toast without a close button', () => {
    renderNotificationToast({ id: 'n1', status: 'success' });

    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(lastToastOptions()).toMatchObject({
      hasNoTimeout: true,
      showCloseButton: false,
      severity: ToastSeverity.Success,
    });
  });

  it('shows the provided title and description', () => {
    renderNotificationToast({
      id: 'n1',
      status: 'simple_notification',
      data: { title: 'Title', description: 'Description' },
    });

    expect(lastToastOptions()).toMatchObject({
      title: 'Title',
      description: 'Description',
    });
  });

  it('omits an empty description', () => {
    renderNotificationToast({
      id: 'n1',
      status: 'simple_notification',
      data: { title: 'Title', description: '' },
    });

    expect(lastToastOptions().description).toBeUndefined();
  });

  it('uses the danger severity for failed notifications', () => {
    renderNotificationToast({ id: 'n1', status: 'error' });

    expect(lastToastOptions().severity).toBe(ToastSeverity.Danger);
  });

  it('shows a spinner for pending notifications', () => {
    renderNotificationToast({ id: 'n1', status: 'pending' });

    const { startAccessory } = lastToastOptions();
    expect(React.isValidElement(startAccessory)).toBe(true);
    expect((startAccessory as React.ReactElement).type).toBe(Spinner);
  });

  it('does not show a spinner for completed notifications', () => {
    renderNotificationToast({ id: 'n1', status: 'success' });

    expect(lastToastOptions().startAccessory).toBeUndefined();
  });

  it('does not show a toast while disabled', () => {
    renderNotificationToast({ id: 'n1', status: 'success', enabled: false });

    expect(mockToast).not.toHaveBeenCalled();
  });

  it('shows the toast once it is enabled', () => {
    const { rerender } = renderNotificationToast({
      id: 'n1',
      status: 'success',
      enabled: false,
    });

    rerender({ id: 'n1', status: 'success', enabled: true });

    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it('dismisses the active toast when it becomes disabled', () => {
    const { rerender } = renderNotificationToast({
      id: 'n1',
      status: 'success',
    });

    rerender({ id: 'n1', status: 'success', enabled: false });

    expect(mockDismiss).toHaveBeenCalledTimes(1);
  });

  it('does not show the toast again when only the callbacks change', () => {
    const { rerender } = renderNotificationToast({
      id: 'n1',
      status: 'success',
      onDismissComplete: jest.fn(),
    });

    rerender({ id: 'n1', status: 'success', onDismissComplete: jest.fn() });

    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it('replaces the toast when the notification id changes', () => {
    const { rerender } = renderNotificationToast({
      id: 'n1',
      status: 'success',
    });

    rerender({ id: 'n2', status: 'success' });

    expect(mockToast).toHaveBeenCalledTimes(2);
  });

  it('replaces the toast when the status changes for the same notification', () => {
    const { rerender } = renderNotificationToast({
      id: 'n1',
      status: 'pending',
    });

    rerender({ id: 'n1', status: 'success' });

    expect(mockToast).toHaveBeenCalledTimes(2);
    expect(lastToastOptions().severity).toBe(ToastSeverity.Success);
  });

  describe('auto-dismiss', () => {
    it('dismisses the toast and completes after the requested duration', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({
        id: 'n1',
        status: 'success',
        dismissDuration: 3000,
        onDismissComplete,
      });

      act(() => {
        jest.advanceTimersByTime(3000 + NOTIFICATION_TOAST_ANIMATION_MS - 1);
      });
      expect(mockDismiss).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onDismissComplete).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(NOTIFICATION_TOAST_ANIMATION_MS);
      });
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
    });

    it('falls back to the design system duration when none is given', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({
        id: 'n1',
        status: 'success',
        onDismissComplete,
      });

      act(() => {
        jest.advanceTimersByTime(
          NOTIFICATION_TOAST_DEFAULT_DURATION_MS +
            NOTIFICATION_TOAST_ANIMATION_MS * 2,
        );
      });

      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
    });

    it('calls the latest onDismissComplete', () => {
      const first = jest.fn();
      const second = jest.fn();
      const { rerender } = renderNotificationToast({
        id: 'n1',
        status: 'success',
        dismissDuration: 1000,
        onDismissComplete: first,
      });
      rerender({
        id: 'n1',
        status: 'success',
        dismissDuration: 1000,
        onDismissComplete: second,
      });

      act(() => {
        jest.advanceTimersByTime(1000 + NOTIFICATION_TOAST_ANIMATION_MS * 2);
      });

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledTimes(1);
    });

    it('restarts the timer when the toast is replaced', () => {
      const onDismissComplete = jest.fn();
      const { rerender } = renderNotificationToast({
        id: 'n1',
        status: 'pending',
        dismissDuration: 1000,
        onDismissComplete,
      });

      act(() => {
        jest.advanceTimersByTime(1000);
      });
      rerender({
        id: 'n1',
        status: 'success',
        dismissDuration: 1000,
        onDismissComplete,
      });
      act(() => {
        jest.advanceTimersByTime(NOTIFICATION_TOAST_ANIMATION_MS);
      });

      expect(mockDismiss).not.toHaveBeenCalled();
      expect(onDismissComplete).not.toHaveBeenCalled();
    });
  });

  describe('press', () => {
    it('does not make the toast pressable without a handler', () => {
      renderNotificationToast({ id: 'n1', status: 'success' });

      expect(lastToastOptions().titleProps).toBeUndefined();
      expect(lastToastOptions().descriptionProps).toBeUndefined();
    });

    it.each(['titleProps', 'descriptionProps'] as const)(
      'dismisses the toast and calls onPress when the %s is pressed',
      (propsKey) => {
        const onPress = jest.fn();
        const onDismissComplete = jest.fn();
        renderNotificationToast({
          id: 'n1',
          status: 'success',
          dismissDuration: 1000,
          onPress,
          onDismissComplete,
        });

        act(() => {
          lastToastOptions()[propsKey]?.onPress?.({} as never);
        });

        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);

        act(() => {
          jest.advanceTimersByTime(10_000);
        });
        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(onDismissComplete).not.toHaveBeenCalled();
      },
    );
  });

  describe('unmount', () => {
    it('dismisses the toast that is still visible', () => {
      const { unmount } = renderNotificationToast({
        id: 'n1',
        status: 'success',
      });

      unmount();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not dismiss again once the toast has already been dismissed', () => {
      const { unmount } = renderNotificationToast({
        id: 'n1',
        status: 'success',
        dismissDuration: 1000,
      });
      act(() => {
        jest.advanceTimersByTime(1000 + NOTIFICATION_TOAST_ANIMATION_MS);
      });

      unmount();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not complete the dismissal after unmounting', () => {
      const onDismissComplete = jest.fn();
      const { unmount } = renderNotificationToast({
        id: 'n1',
        status: 'success',
        dismissDuration: 1000,
        onDismissComplete,
      });

      unmount();
      act(() => {
        jest.advanceTimersByTime(10_000);
      });

      expect(onDismissComplete).not.toHaveBeenCalled();
    });

    it('does not throw when the Toaster is already unmounted', () => {
      mockDismiss.mockImplementationOnce(() => {
        throw new Error('toast.dismiss() called before <Toaster /> mounted.');
      });
      const { unmount } = renderNotificationToast({
        id: 'n1',
        status: 'success',
      });

      expect(() => unmount()).not.toThrow();
    });
  });
});
