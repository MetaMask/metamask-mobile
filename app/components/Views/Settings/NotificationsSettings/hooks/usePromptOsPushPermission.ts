import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { selectPushNotificationOsPromptRequested } from '../../../../../selectors/onboarding';
import { syncPushNotificationOsPermission } from '../../../../../util/notifications/utils/push-notification-os-permission-sync';
import {
  promptOsPushPermissionIfNeeded,
  type PromptOsPushPermissionOptions,
} from '../promptOsPushPermission';

export function usePromptOsPushPermission() {
  const hasRequestedOsPrompt = useSelector(
    selectPushNotificationOsPromptRequested,
  );

  return useCallback(
    async (
      options?: Omit<PromptOsPushPermissionOptions, 'hasRequestedOsPrompt'>,
    ): Promise<boolean> => {
      const granted = await promptOsPushPermissionIfNeeded({
        hasRequestedOsPrompt,
        ...options,
      });
      if (granted) {
        await syncPushNotificationOsPermission();
      }
      return granted;
    },
    [hasRequestedOsPrompt],
  );
}
