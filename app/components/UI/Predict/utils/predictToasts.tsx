import React from 'react';
import {
  BannerBaseActionButtonLayout,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Spinner,
  toast,
  type ToastOptions,
  ToastSeverity,
} from '@metamask/design-system-react-native';

/**
 * Leading accessory for toasts that report an in-flight Predict operation.
 */
export const PREDICT_PENDING_TOAST_ACCESSORY = (
  <Spinner
    color={IconColor.IconDefault}
    spinnerIconProps={{ size: IconSize.Lg }}
  />
);

/**
 * Leading accessory for informational toasts. `ToastSeverity` has no info
 * level, so the icon is passed as a `startAccessory` instead.
 */
export const PREDICT_INFO_TOAST_ACCESSORY = (
  <Icon
    name={IconName.Info}
    color={IconColor.PrimaryDefault}
    size={IconSize.Lg}
  />
);

/**
 * Pins the action to the trailing edge of the toast and drops the close X so
 * the action sits inline with the text instead of stacking below it.
 */
export const buildPredictInlineToastAction = (
  label: string,
  onPress: () => void,
): Pick<
  ToastOptions,
  | 'actionButtonLabel'
  | 'actionButtonOnPress'
  | 'actionButtonLayout'
  | 'showCloseButton'
> => ({
  actionButtonLabel: label,
  actionButtonOnPress: onPress,
  actionButtonLayout: BannerBaseActionButtonLayout.End,
  showCloseButton: false,
});

/**
 * Shows an in-flight Predict toast: spinner accessory, auto-dismissing, no
 * close button. Pass `trackLabel` and `onTrack` to add an inline action.
 */
export const showPendingToast = ({
  title,
  description,
  trackLabel,
  onTrack,
}: {
  title: string;
  description?: string;
  trackLabel?: string;
  onTrack?: () => void;
}) =>
  toast({
    title,
    description,
    startAccessory: PREDICT_PENDING_TOAST_ACCESSORY,
    hasNoTimeout: false,
    showCloseButton: false,
    ...(trackLabel && onTrack
      ? buildPredictInlineToastAction(trackLabel, onTrack)
      : {}),
  });

/**
 * Shows an auto-dismissing Predict toast without a close button. Severity
 * defaults to Success; pass `severity` to reuse the same defaults for another
 * outcome, such as a Warning.
 */
export const showSuccessToast = ({
  title,
  description,
  severity = ToastSeverity.Success,
}: {
  title: string;
  description?: string;
  severity?: ToastSeverity;
}) =>
  toast({
    title,
    description,
    severity,
    hasNoTimeout: false,
    showCloseButton: false,
  });

/**
 * Shows a Danger Predict toast, optionally with a retry action button.
 */
export const showErrorToast = ({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description?: string;
  retryLabel?: string;
  onRetry?: () => void;
}) =>
  toast({
    title,
    description,
    severity: ToastSeverity.Danger,
    hasNoTimeout: false,
    showCloseButton: false,
    ...(retryLabel && onRetry
      ? {
          actionButtonLabel: retryLabel,
          actionButtonOnPress: onRetry,
        }
      : {}),
  });
