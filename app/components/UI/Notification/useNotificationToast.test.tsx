import React from 'react';
import { act, renderHook } from '@testing-library/react-native';
import {
  Spinner,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import useNotificationToast, {
  NOTIFICATION_TOAST_ANIMATION_MS as ANIMATION_MS,
  NOTIFICATION_TOAST_VISIBILITY_DURATION_MS,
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

const QUEUE_ADVANCE_MS =
  NOTIFICATION_TOAST_VISIBILITY_DURATION_MS + ANIMATION_MS * 2;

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

  it('shows a completed notification as a timed toast without a close button', () => {
    renderNotificationToast();

    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(lastToastOptions()).toMatchObject({
      hasNoTimeout: false,
      showCloseButton: false,
      severity: ToastSeverity.Success,
    });
    expect(lastToastOptions()).not.toHaveProperty('timeoutMs');
  });

  it('shows a pending notification without a timeout', () => {
    renderNotificationToast({ status: 'pending' });

    expect(lastToastOptions()).toMatchObject({ hasNoTimeout: true });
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

  describe('queue advance', () => {
    it('advances the queue after the fixed display time without dismissing the toast', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({ onDismissComplete });

      advance(QUEUE_ADVANCE_MS - 1);
      expect(onDismissComplete).not.toHaveBeenCalled();

      advance(1);
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
      expect(mockDismiss).not.toHaveBeenCalled();
    });

    it('does not advance the queue for a pending toast', () => {
      const onDismissComplete = jest.fn();
      renderNotificationToast({ status: 'pending', onDismissComplete });

      advance(60_000);

      expect(onDismissComplete).not.toHaveBeenCalled();
      expect(mockDismiss).not.toHaveBeenCalled();
    });

    it('turns a pending toast into the final toast and restarts the queue timer', () => {
      const onDismissComplete = jest.fn();
      const { rerender } = renderNotificationToast({
        status: 'pending',
        onDismissComplete,
      });

      advance(10_000);
      rerender({ ...baseParams, status: 'success', onDismissComplete });

      expect(mockToast).toHaveBeenCalledTimes(2);
      expect(lastToastOptions()).toMatchObject({
        hasNoTimeout: false,
        severity: ToastSeverity.Success,
        startAccessory: undefined,
      });
      expect(mockDismiss).not.toHaveBeenCalled();

      advance(QUEUE_ADVANCE_MS);
      expect(onDismissComplete).toHaveBeenCalledTimes(1);
    });

    it('restarts the queue timer when a timed toast is replaced', () => {
      const onDismissComplete = jest.fn();
      const { rerender } = renderNotificationToast({ onDismissComplete });

      advance(QUEUE_ADVANCE_MS - 1);
      rerender({ ...baseParams, id: 'n2', onDismissComplete });
      advance(1);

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
        renderNotificationToast({ onPress, onDismissComplete });

        act(() => {
          lastToastOptions()[propsKey]?.onPress?.({} as never);
        });

        expect(mockDismiss).toHaveBeenCalledTimes(1);
        expect(onPress).toHaveBeenCalledTimes(1);

        advance(QUEUE_ADVANCE_MS);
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

    it('does not dismiss once the toast has left the screen on its own', () => {
      const { unmount } = renderNotificationToast();
      advance(QUEUE_ADVANCE_MS);

      unmount();

      expect(mockDismiss).not.toHaveBeenCalled();
    });

    it('dismisses a pending toast that never resolved', () => {
      renderNotificationToast({ status: 'pending' }).unmount();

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
