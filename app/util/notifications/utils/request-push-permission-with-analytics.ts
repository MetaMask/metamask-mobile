import type { usePushPrePromptAnalytics } from '../hooks/usePushPrePromptAnalytics';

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
