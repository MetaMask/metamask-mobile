import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  IconColor,
  IconSize,
  Spinner,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { ButtonVariants } from '../../../../component-library/components/Buttons/Button';
import { IconName } from '../../../../component-library/components/Icons/Icon';
import { ToastVariants } from '../../../../component-library/components/Toast';
import type {
  ToastCloseButtonOptions,
  ToastRef,
} from '../../../../component-library/components/Toast/Toast.types';
import { formatUsd } from '../utils/formatUsd';

/**
 * The injected toast host (`ToastContext`). Every deposit toast goes through
 * it, so a newer toast replaces the one on screen, or the one still waiting
 * to mount, and two deposit toasts never show together. Replace a toast by
 * showing the next one: `closeToast` does not cancel a toast that has not
 * mounted yet.
 */
export type DepositToastHost = Pick<ToastRef, 'showToast' | 'closeToast'>;

const labelOptions = (
  title: string,
  description: string,
): { label: string; isBold: boolean }[] => [
  { label: title, isBold: true },
  { label: '\n', isBold: false },
  { label: description, isBold: false },
];

/** iOS VoiceOver ignores `accessibilityLiveRegion`, and a toast never takes
 * focus, so the status is announced explicitly. */
const announce = (title: string, description: string): void => {
  AccessibilityInfo.announceForAccessibility(`${title}. ${description}`);
};

/** Neither toast renderer closes the banner when its button is pressed. */
const closingThen =
  (host: DepositToastHost, action: () => void): (() => void) =>
  () => {
    host.closeToast();
    action();
  };

const closeButton = (host: DepositToastHost): ToastCloseButtonOptions => ({
  label: strings('navigation.close'),
  onPress: host.closeToast,
  variant: ButtonVariants.Link,
});

/**
 * "Adding funds" toast with a spinner and a Track button, shown when the
 * deposit transfer is approved. It gives no time estimate: Kalshi can take
 * longer, or move the deposit into review.
 */
export const showDepositPendingToast = ({
  host,
  onTrack,
}: {
  host: DepositToastHost;
  onTrack: () => void;
}): void => {
  const title = strings('predict.deposit.adding_funds');
  const description = strings(
    'predict_next.deposit.notification.pending_description',
  );
  host.showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(title, description),
    iconName: IconName.Loading,
    hasNoTimeout: false,
    startAccessory: (
      <Spinner
        color={IconColor.IconDefault}
        spinnerIconProps={{ size: IconSize.Lg }}
      />
    ),
    closeButtonOptions: {
      label: strings('predict.deposit.track'),
      onPress: closingThen(host, onTrack),
      variant: ButtonVariants.Link,
    },
  });
  announce(title, description);
};

/**
 * "Ready to trade" toast shown when the venue credits the deposit. Names the
 * amount only when it is a positive number.
 */
export const showDepositCompletedToast = ({
  host,
  amount,
  iconColor,
}: {
  host: DepositToastHost;
  amount: string;
  iconColor: string;
}): void => {
  const parsedAmount = Number(amount);
  const title = strings('predict.deposit.ready_to_trade');
  const description =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? strings('predict.deposit.account_ready_description', {
          amount: formatUsd(amount),
        })
      : strings('predict.deposit.account_ready');

  host.showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(title, description),
    iconName: IconName.Confirmation,
    iconColor,
    hasNoTimeout: false,
  });
  announce(title, description);
};

/**
 * "Something went wrong" toast for a deposit that is known not to have
 * funded the account, so a new deposit is safe. Adds a Try again button only
 * when `onRetry` is given. It stays until the user closes it.
 */
export const showDepositFailedToast = ({
  host,
  onRetry,
}: {
  host: DepositToastHost;
  onRetry?: () => void;
}): void => {
  const title = strings('predict.deposit.error_title');
  const description = strings('predict.deposit.error_description');
  host.showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(title, description),
    iconName: IconName.Danger,
    iconColor: IconColor.ErrorDefault,
    hasNoTimeout: true,
    ...(onRetry
      ? {
          linkButtonOptions: {
            label: strings('predict.deposit.try_again'),
            onPress: closingThen(host, onRetry),
          },
        }
      : {}),
    closeButtonOptions: closeButton(host),
  });
  announce(title, description);
};

/**
 * Neutral toast for a transfer whose outcome is not known yet, for example
 * when the wallet stops tracking a submitted transaction. It offers Track and
 * no retry, so the user does not start a second deposit while the first may
 * still arrive. It stays until the user closes it.
 */
export const showDepositUnknownToast = ({
  host,
  onTrack,
}: {
  host: DepositToastHost;
  onTrack: () => void;
}): void => {
  const title = strings('predict_next.deposit.notification.unknown_title');
  const description = strings(
    'predict_next.deposit.notification.unknown_description',
  );
  host.showToast({
    variant: ToastVariants.Icon,
    labelOptions: labelOptions(title, description),
    iconName: IconName.Info,
    hasNoTimeout: true,
    linkButtonOptions: {
      label: strings('predict.deposit.track'),
      onPress: closingThen(host, onTrack),
    },
    closeButtonOptions: closeButton(host),
  });
  announce(title, description);
};
