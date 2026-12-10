import React from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  BannerBaseActionButtonLayout,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Spinner,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { formatUsd } from '../utils/formatUsd';

/** iOS VoiceOver ignores `accessibilityLiveRegion`, and a toast never takes
 * focus, so the status is announced explicitly. */
const announce = (title: string, description: string): void => {
  AccessibilityInfo.announceForAccessibility(`${title}. ${description}`);
};

/** The toast does not close itself when its action button is pressed. */
const closingThen =
  (action: () => void): (() => void) =>
  () => {
    try {
      toast.dismiss();
    } catch {
      // Toaster is registered at app root; ignore if it is not mounted yet.
    }
    action();
  };

/**
 * "Adding funds" toast with a spinner and a Track button, shown when the
 * deposit transfer is approved. It gives no time estimate: Kalshi can take
 * longer, or move the deposit into review.
 */
export const showDepositPendingToast = ({
  onTrack,
}: {
  onTrack: () => void;
}): void => {
  const title = strings('predict.deposit.adding_funds');
  const description = strings(
    'predict_next.deposit.notification.pending_description',
  );
  toast({
    title,
    description,
    startAccessory: (
      <Spinner
        color={IconColor.IconDefault}
        spinnerIconProps={{ size: IconSize.Lg }}
      />
    ),
    hasNoTimeout: false,
    actionButtonLabel: strings('predict.deposit.track'),
    actionButtonOnPress: closingThen(onTrack),
    actionButtonLayout: BannerBaseActionButtonLayout.End,
    showCloseButton: false,
  });
  announce(title, description);
};

/**
 * "Ready to trade" toast shown when the venue credits the deposit. Names the
 * amount only when it is a positive number.
 */
export const showDepositCompletedToast = ({
  amount,
}: {
  amount: string;
}): void => {
  const parsedAmount = Number(amount);
  const title = strings('predict.deposit.ready_to_trade');
  const description =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? strings('predict.deposit.account_ready_description', {
          amount: formatUsd(amount),
        })
      : strings('predict.deposit.account_ready');

  toast({
    title,
    description,
    severity: ToastSeverity.Success,
    hasNoTimeout: false,
    showCloseButton: false,
  });
  announce(title, description);
};

/**
 * "Something went wrong" toast for a deposit that is known not to have
 * funded the account, so a new deposit is safe. Adds a Try again button only
 * when `onRetry` is given.
 *
 * Deliberately differs from legacy `showDepositErrorToast`, which auto-dismisses
 * and has no close button. This toast is persistent because Try again is the
 * recovery action, and the design-system auto-dismiss window
 * (`TOAST_VISIBILITY_DURATION`) is too short to act on. The close button stays
 * so the user can dismiss it when there is no retry.
 */
export const showDepositFailedToast = ({
  onRetry,
  description = strings('predict.deposit.error_description'),
}: {
  onRetry?: () => void;
  description?: string;
} = {}): void => {
  const title = strings('predict.deposit.error_title');
  toast({
    title,
    description,
    severity: ToastSeverity.Danger,
    hasNoTimeout: true,
    showCloseButton: true,
    ...(onRetry
      ? {
          actionButtonLabel: strings('predict.deposit.try_again'),
          actionButtonOnPress: closingThen(onRetry),
        }
      : {}),
  });
  announce(title, description);
};

/** A previous approval is still pending; no deposit has started. */
export const showDepositApprovalTimeoutToast = (): void => {
  const title = strings('predict_next.deposit.approval_timeout');
  const description = strings('predict_next.deposit.finish_approval');
  toast({
    title,
    description,
    severity: ToastSeverity.Danger,
    showCloseButton: true,
  });
  announce(title, description);
};

/**
 * Neutral toast for a transfer whose outcome is not known yet, for example
 * when the wallet stops tracking a submitted transaction. It offers Track and
 * no retry, so the user does not start a second deposit while the first may
 * still arrive. It stays until the user closes it. Track uses the default
 * `Below` layout rather than `End` (used by `showDepositPendingToast`) because
 * the close button occupies the trailing slot.
 */
export const showDepositUnknownToast = ({
  onTrack,
}: {
  onTrack: () => void;
}): void => {
  const title = strings('predict_next.deposit.notification.unknown_title');
  const description = strings(
    'predict_next.deposit.notification.unknown_description',
  );
  toast({
    title,
    description,
    // `ToastSeverity` has no info level, so the icon is the start accessory.
    startAccessory: (
      <Icon
        name={IconName.Info}
        color={IconColor.IconDefault}
        size={IconSize.Lg}
      />
    ),
    hasNoTimeout: true,
    actionButtonLabel: strings('predict.deposit.track'),
    actionButtonOnPress: closingThen(onTrack),
  });
  announce(title, description);
};
