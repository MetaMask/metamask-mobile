import React from 'react';
import {
  IconColor as ReactNativeDsIconColor,
  IconSize as ReactNativeDsIconSize,
  Spinner,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { ButtonVariants } from '../../../../component-library/components/Buttons/Button';
import { IconName } from '../../../../component-library/components/Icons/Icon';
import { ToastVariants } from '../../../../component-library/components/Toast';
import type { ToastRef } from '../../../../component-library/components/Toast/Toast.types';
import { formatUsd } from '../utils/formatUsd';

const labelOptions = (
  title: string,
  description: string,
): { label: string; isBold: boolean }[] => [
  { label: title, isBold: true },
  { label: '\n', isBold: false },
  { label: description, isBold: false },
];

/**
 * "Adding funds" toast with a spinner and a Track button, shown when the
 * deposit transfer is approved.
 */
export const showDepositPendingToast = ({
  showToast,
  onTrack,
}: {
  showToast: ToastRef['showToast'];
  onTrack: () => void;
}): void => {
  showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(
      strings('predict.deposit.adding_funds'),
      strings('predict.deposit.available_in_minutes', { minutes: 1 }),
    ),
    iconName: IconName.Loading,
    hasNoTimeout: false,
    startAccessory: (
      <Spinner
        color={ReactNativeDsIconColor.IconDefault}
        spinnerIconProps={{ size: ReactNativeDsIconSize.Lg }}
      />
    ),
    closeButtonOptions: {
      label: strings('predict.deposit.track'),
      onPress: onTrack,
      variant: ButtonVariants.Link,
    },
  });
};

/**
 * "Ready to trade" toast shown when the venue credits the deposit. Names the
 * amount only when it is a positive number.
 */
export const showDepositCompletedToast = ({
  showToast,
  amount,
  iconColor,
}: {
  showToast: ToastRef['showToast'];
  amount: string;
  iconColor: string;
}): void => {
  const parsedAmount = Number(amount);
  const description =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? strings('predict.deposit.account_ready_description', {
          amount: formatUsd(amount),
        })
      : strings('predict.deposit.account_ready');

  showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(
      strings('predict.deposit.ready_to_trade'),
      description,
    ),
    iconName: IconName.Confirmation,
    iconColor,
    hasNoTimeout: false,
  });
};

/**
 * "Something went wrong" toast shown when the deposit fails. Adds a Try again
 * button only when `onRetry` is given.
 */
export const showDepositFailedToast = (onRetry?: () => void): void => {
  const content = {
    title: strings('predict.deposit.error_title'),
    description: strings('predict.deposit.error_description'),
    severity: ToastSeverity.Danger,
    hasNoTimeout: false,
    showCloseButton: false,
  };

  if (onRetry) {
    toast({
      ...content,
      actionButtonLabel: strings('predict.deposit.try_again'),
      actionButtonOnPress: onRetry,
    });
    return;
  }

  toast(content);
};
