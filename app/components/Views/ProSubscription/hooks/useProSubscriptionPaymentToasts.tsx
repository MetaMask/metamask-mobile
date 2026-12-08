import React, { useCallback } from 'react';
import {
  IconColor,
  IconSize,
  Spinner,
  toast,
  ToastSeverity,
  type ToastOptions,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import NavigationService from '../../../../core/NavigationService';
import {
  NotificationMoment,
  playNotification,
  type HapticNotificationMoment,
} from '../../../../util/haptics';
import { markActivationToastOwed } from '../utils/activationToastDebt';
import { openProHubFromSubscriptionModal } from '../utils/openProHubFromSubscriptionModal';
import { shouldShowActiveMembershipCta } from '../utils/proSubscriptionPaymentStatus';

type PaymentToastOptions = ToastOptions & {
  hapticsType: HapticNotificationMoment;
};

export interface ProSubscriptionPaymentToasts {
  showProcessingToast: () => void;
  showActiveToast: () => void;
  dismissPaymentToast: () => void;
}

/**
 * Toasts for an on-ramp or card membership payment.
 *
 * Processing stays up until the user dismisses it or a later toast replaces
 * it. The active toast stays up when it can open Pro Hub, and uses the
 * shared timeout when the user is already on Pro Hub. A failed payment is a
 * bottom sheet, not a toast.
 *
 * @returns Toast triggers for processing and an active membership.
 */
export function useProSubscriptionPaymentToasts(): ProSubscriptionPaymentToasts {
  const dismissPaymentToast = useCallback(() => {
    toast.dismiss();
  }, []);

  const showToast = useCallback((config: PaymentToastOptions) => {
    const { hapticsType, ...toastOptions } = config;
    toast(toastOptions);
    playNotification(hapticsType).catch(() => undefined);
  }, []);

  const showProcessingToast = useCallback(() => {
    markActivationToastOwed();
    showToast({
      title: strings('pro_subscription.payment.processing_title'),
      description: strings('pro_subscription.payment.processing_body'),
      hapticsType: NotificationMoment.Warning,
      hasNoTimeout: true,
      startAccessory: (
        <Spinner
          color={IconColor.IconDefault}
          spinnerIconProps={{ size: IconSize.Lg }}
        />
      ),
    });
  }, [showToast]);

  const showActiveToast = useCallback(() => {
    const routeName = NavigationService.getCurrentRoute()?.name;
    const showHubCta = shouldShowActiveMembershipCta(routeName);

    showToast({
      title: strings('pro_subscription.payment.active_title'),
      severity: ToastSeverity.Success,
      hapticsType: NotificationMoment.Success,
      hasNoTimeout: showHubCta,
      ...(showHubCta
        ? {
            actionButtonLabel: strings(
              'pro_subscription.payment.view_membership',
            ),
            actionButtonOnPress: () => {
              dismissPaymentToast();
              // The checkout modal is still up while a funded plan is
              // provisional. navigate() only dismisses that modal on iOS.
              if (
                NavigationService.getCurrentRoute()?.name ===
                Routes.PRO_SUBSCRIPTION.ROOT
              ) {
                NavigationService.navigation.dispatch(
                  openProHubFromSubscriptionModal,
                );
                return;
              }
              NavigationService.navigation.navigate(Routes.PRO_HUB.ROOT);
            },
          }
        : {}),
    });
  }, [dismissPaymentToast, showToast]);

  return {
    showProcessingToast,
    showActiveToast,
    dismissPaymentToast,
  };
}
