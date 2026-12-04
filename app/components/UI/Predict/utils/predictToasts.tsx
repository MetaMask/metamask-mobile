import React from 'react';
import {
  BannerBaseActionButtonLayout,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Spinner,
  type ToastOptions,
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
