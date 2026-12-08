import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  IconAlert,
  IconAlertSeverity,
  IconSize,
  toast,
  ToastSeverity,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { selectPushNotificationOsPromptRequested } from '../../../../selectors/onboarding';
import { useEnableMarketingConsent } from '../../../../util/notifications/hooks/useEnableMarketingConsent';
import { useEnableNotifications } from '../../../../util/notifications/hooks/useNotifications';
import { usePushPermissionNotificationSetup } from '../../../../util/notifications/hooks/usePushPermissionNotificationSetup';
import { PushPrePromptVariant } from '../../../../util/notifications/hooks/usePushPrePromptVariant';
import { usePushPrePromptAnalytics } from '../../../../util/notifications/hooks/usePushPrePromptAnalytics';
import NotificationService, {
  isPushPermissionGranted,
} from '../../../../util/notifications/services/NotificationService';
import {
  canShowOsPushPermissionDialog,
  waitForReturnFromSystemSettings,
} from '../../../../util/notifications/utils/promptOsPushPermission';
import { notifyOsPushPermissionChanged } from '../../../../util/notifications/utils/push-notification-os-permission-sync';
import Logger from '../../../../util/Logger';
import ExistingUserSheet from './ExistingUserSheet';
import NewUserSheet from './NewUserSheet';

export type PushPrePromptCompletionReason = 'complete' | 'dismiss' | 'engage';

interface PushNotificationOnboardingProps {
  dismissPrePrompt: () => void;
  isVisible: boolean;
  nativeOsPermissionEnabled: boolean | null;
  onComplete: (reason: PushPrePromptCompletionReason) => void;
  onUserAnswered: () => Promise<void>;
  prePromptVariant: PushPrePromptVariant;
}

const METRICS_OPT_IN_LOCATION = 'push_pre_prompt';

const PushNotificationOnboarding = ({
  dismissPrePrompt,
  isVisible,
  nativeOsPermissionEnabled,
  onComplete,
  onUserAnswered,
  prePromptVariant,
}: PushNotificationOnboardingProps) => {
  const hasRequestedOsPrompt = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  // Helpers to request OS push permission and finish wiring up notifications once granted.
  const { enableNotificationsInBackground, requestPushPermission } =
    usePushPermissionNotificationSetup();
  const { enableNotifications: enableNotificationsWithoutMarketing } =
    useEnableNotifications({
      pushPromptMode: 'none',
    });

  const viewedPrePromptVariant = useRef<PushPrePromptVariant>(null);
  const answeredRef = useRef(false);
  const [isSheetClosed, setIsSheetClosed] = useState(false);

  // Analytics emitters for every stage of the pre-prompt → OS prompt funnel.
  const {
    trackPrePromptViewed,
    trackPrePromptDismissed,
    trackPrePromptButtonClicked,
    trackOsPromptShown,
    trackOsPromptResponse,
    identifyMarketingConsent,
    identifyPushNotificationsEnabled,
  } = usePushPrePromptAnalytics();

  // Only the marketing consent prompt opts the user in; turning on notifications never changes consent.
  const { enableMarketingConsent } = useEnableMarketingConsent({
    metricsOptInLocation: METRICS_OPT_IN_LOCATION,
  });

  // Impressions never consume the prompt. A resumed presentation is another
  // impression, but navigation itself is not a response.
  useEffect(() => {
    if (!isVisible) {
      viewedPrePromptVariant.current = null;
      return;
    }
    if (
      isSheetClosed ||
      answeredRef.current ||
      !prePromptVariant ||
      viewedPrePromptVariant.current === prePromptVariant
    ) {
      return;
    }

    viewedPrePromptVariant.current = prePromptVariant;
    trackPrePromptViewed(prePromptVariant);
  }, [isSheetClosed, isVisible, prePromptVariant, trackPrePromptViewed]);

  const handleUserAnswered = useCallback(() => {
    if (answeredRef.current) {
      return;
    }
    answeredRef.current = true;
    onUserAnswered().catch((error: unknown) => {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'Failed to persist push pre-prompt answer',
      );
    });
  }, [onUserAnswered]);

  const showNotificationStatusToast = useCallback(
    ({
      isEnabled,
      title,
      description,
    }: {
      isEnabled: boolean;
      title: string;
      description: string;
    }) => {
      toast({
        title,
        description,
        severity: isEnabled ? ToastSeverity.Success : ToastSeverity.Default,
        hasNoTimeout: false,
        showCloseButton: false,
        startAccessory: isEnabled ? undefined : (
          <IconAlert severity={IconAlertSeverity.Info} size={IconSize.Lg} />
        ),
      });
    },
    [],
  );

  const showPushPermissionToast = useCallback(
    (areNotificationsEnabled: boolean) => {
      showNotificationStatusToast({
        isEnabled: areNotificationsEnabled,
        title: strings(
          areNotificationsEnabled
            ? 'notifications.push_onboarding.new_user.toast.notifications_on.title'
            : 'notifications.push_onboarding.new_user.toast.notifications_off.title',
        ),
        description: strings(
          areNotificationsEnabled
            ? 'notifications.push_onboarding.new_user.toast.notifications_on.description'
            : 'notifications.push_onboarding.new_user.toast.notifications_off.description',
        ),
      });
    },
    [showNotificationStatusToast],
  );

  const showMarketingConsentToast = useCallback(
    (arePersonalizedAlertsEnabled: boolean) => {
      showNotificationStatusToast({
        isEnabled: arePersonalizedAlertsEnabled,
        title: strings(
          arePersonalizedAlertsEnabled
            ? 'notifications.push_onboarding.existing_user.toast.personalized_alerts_on.title'
            : 'notifications.push_onboarding.existing_user.toast.personalized_alerts_off.title',
        ),
        description: strings(
          arePersonalizedAlertsEnabled
            ? 'notifications.push_onboarding.existing_user.toast.personalized_alerts_on.description'
            : 'notifications.push_onboarding.existing_user.toast.personalized_alerts_off.description',
        ),
      });
    },
    [showNotificationStatusToast],
  );

  const handlePrePromptDismissed = useCallback(
    (hasPendingAction?: boolean) => {
      setIsSheetClosed(true);
      // BottomSheet onClose can fire while a CTA action is still running.
      if (hasPendingAction) {
        return;
      }
      handleUserAnswered();
      if (prePromptVariant) {
        trackPrePromptDismissed(prePromptVariant);
      }
      if (
        prePromptVariant === 'marketing_consent' &&
        nativeOsPermissionEnabled === true
      ) {
        enableNotificationsWithoutMarketing().catch(() => undefined);
      }
      dismissPrePrompt();
      onComplete('dismiss');
    },
    [
      dismissPrePrompt,
      enableNotificationsWithoutMarketing,
      handleUserAnswered,
      nativeOsPermissionEnabled,
      onComplete,
      prePromptVariant,
      trackPrePromptDismissed,
    ],
  );

  const handlePushPermissionYes = useCallback(async () => {
    let nativePermissionEnabled = nativeOsPermissionEnabled === true;
    // Skip the "notifications are off" toast when we sent the user to Settings
    // without an immediate grant upon return.
    let didRouteToSystemSettings = false;
    trackPrePromptButtonClicked('push_permission', 'yes');
    try {
      if (!nativePermissionEnabled) {
        if (await canShowOsPushPermissionDialog(hasRequestedOsPrompt)) {
          trackOsPromptShown('push_permission');
          nativePermissionEnabled = await requestPushPermission();
          trackOsPromptResponse(
            'push_permission',
            nativePermissionEnabled ? 'allowed' : 'denied',
          );
        } else {
          didRouteToSystemSettings = true;
          if (await NotificationService.requestPushNotificationsPermission()) {
            await waitForReturnFromSystemSettings();
            nativePermissionEnabled = await isPushPermissionGranted();
            if (nativePermissionEnabled) {
              notifyOsPushPermissionChanged();
            }
          }
        }
      }
      identifyPushNotificationsEnabled(nativePermissionEnabled).catch(
        () => undefined,
      );
      if (!didRouteToSystemSettings || nativePermissionEnabled) {
        showPushPermissionToast(nativePermissionEnabled);
      }
    } finally {
      dismissPrePrompt();
      onComplete('engage');
      enableNotificationsInBackground(nativePermissionEnabled);
    }
  }, [
    dismissPrePrompt,
    enableNotificationsInBackground,
    hasRequestedOsPrompt,
    identifyPushNotificationsEnabled,
    nativeOsPermissionEnabled,
    onComplete,
    requestPushPermission,
    showPushPermissionToast,
    trackOsPromptResponse,
    trackOsPromptShown,
    trackPrePromptButtonClicked,
  ]);

  const handlePushPermissionNotNow = useCallback(() => {
    dismissPrePrompt();
    onComplete('dismiss');
    trackPrePromptButtonClicked('push_permission', 'not_now');
    showPushPermissionToast(false);
  }, [
    dismissPrePrompt,
    onComplete,
    showPushPermissionToast,
    trackPrePromptButtonClicked,
  ]);

  const handleMarketingConsentConfirm = useCallback(() => {
    dismissPrePrompt();
    onComplete('engage');
    trackPrePromptButtonClicked('marketing_consent', 'confirm');
    enableMarketingConsent().catch(() => undefined);
    showMarketingConsentToast(true);
    // This variant is shown only when OS permission is already granted, so no
    // OS prompt runs. Still initialize AUS notification preferences here —
    // otherwise later settings toggles no-op and Braze never gets notifications_*
    // attributes. Android < 13 with notifications on only ever sees this sheet.
    enableNotificationsInBackground(nativeOsPermissionEnabled === true);
  }, [
    dismissPrePrompt,
    enableMarketingConsent,
    enableNotificationsInBackground,
    nativeOsPermissionEnabled,
    onComplete,
    showMarketingConsentToast,
    trackPrePromptButtonClicked,
  ]);

  const handleMarketingConsentNotNow = useCallback(() => {
    dismissPrePrompt();
    onComplete('dismiss');
    trackPrePromptButtonClicked('marketing_consent', 'not_now');
    identifyMarketingConsent(false).catch(() => undefined);
    showMarketingConsentToast(false);
    if (nativeOsPermissionEnabled === true) {
      enableNotificationsWithoutMarketing().catch(() => undefined);
    }
  }, [
    dismissPrePrompt,
    enableNotificationsWithoutMarketing,
    identifyMarketingConsent,
    nativeOsPermissionEnabled,
    onComplete,
    showMarketingConsentToast,
    trackPrePromptButtonClicked,
  ]);

  // A button response is recorded before its close animation. Keep that
  // closing sheet mounted even if navigation changes, so its post-close action
  // is not lost. Once closed, the nonvisual permission handler stays alive.
  const presentSheet = !isSheetClosed && (isVisible || answeredRef.current);

  return (
    <>
      <NewUserSheet
        isVisible={presentSheet && prePromptVariant === 'push_permission'}
        onUserAnswered={handleUserAnswered}
        onClose={handlePrePromptDismissed}
        onYes={handlePushPermissionYes}
        onNotNow={handlePushPermissionNotNow}
      />
      <ExistingUserSheet
        isVisible={presentSheet && prePromptVariant === 'marketing_consent'}
        onUserAnswered={handleUserAnswered}
        onClose={handlePrePromptDismissed}
        onConfirm={handleMarketingConsentConfirm}
        onNotNow={handleMarketingConsentNotNow}
      />
    </>
  );
};

export default PushNotificationOnboarding;
