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
 * Time the design system `Toast` stays on screen when a notification does not
 * ask for a specific duration. Matches the design system default.
 */
export const NOTIFICATION_TOAST_DEFAULT_DURATION_MS = 2750;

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
  /** How long the toast stays visible, in ms. */
  dismissDuration?: number;
  /** When false the toast is not shown, and an active one is dismissed. */
  enabled?: boolean;
  /** Called when the toast is pressed. The toast is dismissed first. */
  onPress?: () => void;
  /** Called once the toast has finished leaving the screen on its own. */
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
 * The `Toaster` only auto-dismisses after its own fixed duration and reports
 * nothing when it hides, so the toast is shown without a timeout and the hook
 * owns the dismiss timer. That keeps per-notification durations and lets the
 * queue advance through `onDismissComplete`.
 */
const useNotificationToast = ({
  id,
  status,
  data,
  dismissDuration,
  enabled = true,
  onPress,
  onDismissComplete,
}: UseNotificationToastParams): void => {
  const { title, description, severity, isPending } =
    getNotificationToastContent(status, data);

  const isShownRef = useRef(false);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const onDismissCompleteRef = useRef(onDismissComplete);
  onDismissCompleteRef.current = onDismissComplete;
  const hasOnPress = Boolean(onPress);

  const clearTimers = useCallback((): void => {
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    if (completeTimerRef.current !== null) {
      clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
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
      hasNoTimeout: true,
      showCloseButton: false,
      titleProps: pressProps,
      descriptionProps: pressProps,
    });
    isShownRef.current = true;

    dismissTimerRef.current = setTimeout(
      () => {
        dismissTimerRef.current = null;
        isShownRef.current = false;
        dismissToast();
        completeTimerRef.current = setTimeout(() => {
          completeTimerRef.current = null;
          onDismissCompleteRef.current?.();
        }, NOTIFICATION_TOAST_ANIMATION_MS);
      },
      (dismissDuration ?? NOTIFICATION_TOAST_DEFAULT_DURATION_MS) +
        NOTIFICATION_TOAST_ANIMATION_MS,
    );

    return clearTimers;
  }, [
    clearTimers,
    description,
    dismissDuration,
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
