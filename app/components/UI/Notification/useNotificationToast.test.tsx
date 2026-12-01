import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import {
  Spinner,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import useNotificationToast, {
  NOTIFICATION_TOAST_ANIMATION_MS as ANIMATION_MS,
  NOTIFICATION_TOAST_DEFAULT_DURATION_MS,
} from './useNotificationToast';

const mockToast = jest.mocked(toast);
const mockDismiss = jest.mocked(toast.dismiss);

type HookParams = Parameters<typeof useNotificationToast>[0];
const baseParams: HookParams = { id: 'n1', status: 'success' };

const renderNotificationToast = (params: Partial<HookParams> = {}) =>
  renderHook((props: HookParams) => useNotificationToast(props), {
    initialProps: { ...baseParams, ...params },
  });

const lastToastOptions = () => mockToast.mock.calls.at(-1)?.[0] ?? {};

const advance = (ms: number) =>
  act(() => {
    jest.advanceTimersByTime(ms);
  });

describe('useNotificationToast', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows a persistent toast without a close button', () => {
    renderNotificationToast();

    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(lastToastOptions()).toMatchObject({
      hasNoTimeout: true,
      showCloseButton: false,
      severity: ToastSeverity.Success,
    });
  });

  it('shows the provided title and description', () => {
    renderNotificationToast({
      data: { title: 'Title', description: 'Description' },
    });

    expect(lastToastOptions()).toMatchObject({
      title: 'Title',
      description: 'Description',
    });
  });

  it('shows a spinner for pending notifications', () => {
    renderNotificationToast({ status: 'pending' });

    const { startAccessory } = lastToastOptions();
    expect((startAccessory as React.ReactElement).type).toBe(Spinner);
  });

  describe('visibility', () => {
    it('does not show a toast while disabled', () => {
      renderNotificationToast({ enabled: false });

      expect(mockToast).not.toHaveBeenCalled();
    });

    it('dismisses the active toast when it becomes disabled', () => {
      const { rerender } = renderNotificationToast();

      rerender({ ...baseParams, enabled: false });

      expect(mockDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not show the toast again when only the callbacks change', () => {
      const { rerender } = renderNotificationToast({
        onDismissComplete: jest.fn(),
      });

      rerender({ ...baseParams, onDismissComplete: jest.fn() });

      expect(mockToast).toHaveBeenCalledTimes(1);
    });

    it('replaces the toast when the notification id changes', () => {
      const { rerender } = renderNotificationToast();

      rerender({ ...baseParams, id: 'n2' });

      expect(mockToast).toHaveBeenCalledTimes(2);
    });

    it('replaces the toast when the status changes for the same notification', () => {
      const { rerender } = renderNotificationToast({ status: 'pending' });

      rerender({ ...baseParams, status: 'success' });

      expect(mockToast).toHaveBeenCalledTimes(2);
      expect(lastToastOptions().severity).toBe(ToastSeverity.Success);
    });
  });

  describe('auto-dismiss', () => {
    it('dismisses the toast and completes after the requested duration', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({ dismissDuration: 3000, onDismissComplete });

      advance(3000 + ANIMATION_MS - 1);
      expect(mockDismiss).not.toHaveBeenCalled();

      advance(1);
      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onDismissComplete).not.toHaveBeenCalled();

      advance(ANIMATION_MS);
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
    });

    it('falls back to the design system duration when none is given', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({ onDismissComplete });

      advance(NOTIFICATION_TOAST_DEFAULT_DURATION_MS + ANIMATION_MS * 2);

      expect(mockDismiss).toHaveBeenCalledTimes(1);
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
    });

    it('restarts the timer when the toast is replaced', () => {
      const onDismissComplete = jest.fn();
      const params = { dismissDuration: 1000, onDismissComplete };
      const { rerender } = renderNotificationToast({
        ...params,
        status: 'pending',
      });

      advance(1000);
      rerender({ ...baseParams, ...params });
      advance(ANIMATION_MS);

      expect(mockDismiss).not.toHaveBeenCalled();
      expect(onDismissComplete).not.toHaveBeenCalled();
    });
  });

  describe('press', () => {
    it('does not make the toast pressable without a handler', () => {
      renderNotificationToast();

      expect(lastToastOptions().titleProps).toBeUndefined();
      expect(lastToastOptions().descriptionProps).toBeUndefined();
    });

    it.each(['titleProps', 'descriptionProps'] as const)(
      'dismisses the toast and calls onPress when the %s is pressed',
      (propsKey) => {
        const onPress = jest.fn();
        const onDismissComplete = jest.fn();
        renderNotificationToast({
          dismissDuration: 1000,
          onPress,
          onDismissComplete,
        });

        act(() => {
          lastToastOptions()[propsKey]?.onPress?.({} as never);
        });

        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);

        advance(10_000);
        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(onDismissComplete).not.toHaveBeenCalled();
      },
    );
  });

  describe('unmount', () => {
    it('dismisses the toast that is still visible', () => {
      renderNotificationToast().unmount();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not dismiss again once the toast has already been dismissed', () => {
      const { unmount } = renderNotificationToast({ dismissDuration: 1000 });
      advance(1000 + ANIMATION_MS);

      unmount();

      expect(mockDismiss).toHaveBeenCalledTimes(1);
    });

    it('does not throw when the Toaster is already unmounted', () => {
      mockDismiss.mockImplementationOnce(() => {
        throw new Error('toast.dismiss() called before <Toaster /> mounted.');
      });
      const { unmount } = renderNotificationToast();

      expect(() => unmount()).not.toThrow();
    });
  });
});
