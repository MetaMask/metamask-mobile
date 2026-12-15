import React, { useCallback, useEffect, useRef } from 'react';
import {
  IconColor,
  IconSize,
  Spinner,
  toast,
} from '@metamask/design-system-react-native';
import {
  getNotificationToastContent,
  type NotificationToastData,
  type NotificationToastStatus,
} from './getNotificationToastContent';

/**
 * Time a timed design system toast stays on screen. The `Toaster` does not
 * accept a custom duration; this mirrors its fixed `TOAST_VISIBILITY_DURATION`
 * (2750ms in `@metamask/design-system-shared`, which this app does not import
 * directly and the react-native package does not re-export).
 */
export const NOTIFICATION_TOAST_VISIBILITY_DURATION_MS = 2750;

/**
 * Entrance and exit spring duration of the design system `Toaster`. The
 * visible time only starts counting once the entrance animation has finished,
 * and the toast is gone once the exit animation has finished.
 */
export const NOTIFICATION_TOAST_ANIMATION_MS = 500;

interface UseNotificationToastParams {
  /** Id of the notification in the queue. A new id shows a new toast. */
  id?: string;
  status?: NotificationToastStatus;
  data?: NotificationToastData;
  /** When false the toast is not shown, and an active one is dismissed. */
  enabled?: boolean;
  /** Called when the toast is pressed. The toast is dismissed first. */
  onPress?: () => void;
  /**
   * Called once a timed toast has finished leaving the screen on its own. It
   * is not called for pending toasts, which stay until their status changes.
   */
  onDismissComplete?: () => void;
}

/**
 * `toast.dismiss()` throws when no `Toaster` is mounted, which can happen while
 * the whole app tears down. There is nothing left to dismiss in that case.
 */
const dismissToast = (): void => {
  try {
    toast.dismiss();
  } catch {
    // The Toaster is already unmounted.
  }
};

/**
 * Presents a notification from the legacy Redux notification queue through the
 * design system `toast()` API.
 *
 * Completed notifications use the `Toaster`'s own fixed auto-dismiss. Pending
 * notifications (spinner) have no timeout and stay until the status changes and
 * replaces them. The `Toaster` reports nothing when it hides, so a timer that
 * never dismisses anything advances the queue through `onDismissComplete` once
 * the toast has left the screen.
 */
const useNotificationToast = ({
  id,
  status,
  data,
  enabled = true,
  onPress,
  onDismissComplete,
}: UseNotificationToastParams): void => {
  const { title, description, severity, isPending } =
    getNotificationToastContent(status, data);

  const isShownRef = useRef(false);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const onDismissCompleteRef = useRef(onDismissComplete);
  onDismissCompleteRef.current = onDismissComplete;
  const hasOnPress = Boolean(onPress);

  const clearTimers = useCallback((): void => {
    if (queueTimerRef.current !== null) {
      clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (isShownRef.current) {
        isShownRef.current = false;
        dismissToast();
      }
      return;
    }

    const handlePress = (): void => {
      clearTimers();
      isShownRef.current = false;
      dismissToast();
      onPressRef.current?.();
    };
    const pressProps = hasOnPress ? { onPress: handlePress } : undefined;

    toast({
      title,
      description: description || undefined,
      severity,
      startAccessory: isPending ? (
        <Spinner
          color={IconColor.IconDefault}
          spinnerIconProps={{ size: IconSize.Lg }}
        />
      ) : undefined,
      hasNoTimeout: isPending,
      showCloseButton: false,
      titleProps: pressProps,
      descriptionProps: pressProps,
    });
    isShownRef.current = true;

    if (!isPending) {
      queueTimerRef.current = setTimeout(
        () => {
          queueTimerRef.current = null;
          isShownRef.current = false;
          onDismissCompleteRef.current?.();
        },
        NOTIFICATION_TOAST_ANIMATION_MS * 2 +
          NOTIFICATION_TOAST_VISIBILITY_DURATION_MS,
      );
    }

    return clearTimers;
  }, [
    clearTimers,
    description,
    enabled,
    hasOnPress,
    id,
    isPending,
    severity,
    title,
  ]);

  useEffect(
    (): (() => void) => () => {
      if (isShownRef.current) {
        isShownRef.current = false;
        dismissToast();
      }
    },
    [],
  );
};

export default useNotificationToast;
