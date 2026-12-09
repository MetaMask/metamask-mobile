import type { usePushPrePromptAnalytics } from '../hooks/usePushPrePromptAnalytics';
import NotificationService, {
  isPushPermissionGranted,
} from '../services/NotificationService';
import {
  canShowOsPushPermissionDialog,
  waitForReturnFromSystemSettings,
} from './promptOsPushPermission';
import { notifyOsPushPermissionChanged } from './push-notification-os-permission-sync';

type PushPrePromptAnalytics = ReturnType<typeof usePushPrePromptAnalytics>;

interface RequestPushPermissionWithAnalyticsParams
  extends Pick<
    PushPrePromptAnalytics,
    'trackOsPromptShown' | 'trackOsPromptResponse'
  > {
  requestPushPermission: () => Promise<boolean>;
}

/**
 * Shows the OS push prompt and reports the funnel around it: shown, then the
 * allowed/denied response. Resolves to whether permission was granted.
 */
export const requestPushPermissionWithAnalytics = async ({
  requestPushPermission,
  trackOsPromptShown,
  trackOsPromptResponse,
}: RequestPushPermissionWithAnalyticsParams): Promise<boolean> => {
  trackOsPromptShown('push_permission');
  const granted = await requestPushPermission();
  trackOsPromptResponse('push_permission', granted ? 'allowed' : 'denied');
  return granted;
};

export interface PromptOnboardingOsPushPermissionParams
  extends RequestPushPermissionWithAnalyticsParams {
  nativeOsPermissionEnabled: boolean;
  hasRequestedOsPrompt: boolean;
}

export interface PromptOnboardingOsPushPermissionResult {
  permissionEnabled: boolean;
  didRouteToSystemSettings: boolean;
}

/**
 * Shared OS push permission step for both `OnboardingNotificationPermission`
 * and Home's `PushNotificationOnboarding` sheet:
 * - Already granted → returns immediately without prompting.
 * - Dialog allowed (`canShowOsPushPermissionDialog`) → invokes native OS dialog with analytics.
 * - Dialog unavailable → shows Settings alert, awaits return, and reads live OS permission.
 */
export const promptOnboardingOsPushPermission = async ({
  nativeOsPermissionEnabled,
  hasRequestedOsPrompt,
  requestPushPermission,
  trackOsPromptShown,
  trackOsPromptResponse,
}: PromptOnboardingOsPushPermissionParams): Promise<PromptOnboardingOsPushPermissionResult> => {
  if (nativeOsPermissionEnabled) {
    return { permissionEnabled: true, didRouteToSystemSettings: false };
  }

  if (await canShowOsPushPermissionDialog(hasRequestedOsPrompt)) {
    const permissionEnabled = await requestPushPermissionWithAnalytics({
      requestPushPermission,
      trackOsPromptShown,
      trackOsPromptResponse,
    });
    return { permissionEnabled, didRouteToSystemSettings: false };
  }

  let permissionEnabled = false;
  if (await NotificationService.requestPushNotificationsPermission()) {
    await waitForReturnFromSystemSettings();
    permissionEnabled = await isPushPermissionGranted();
    if (permissionEnabled) {
      notifyOsPushPermissionChanged();
    }
  }
  return { permissionEnabled, didRouteToSystemSettings: true };
};
