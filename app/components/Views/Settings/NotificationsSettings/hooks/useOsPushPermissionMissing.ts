import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { selectPushNotificationOsPromptRequested } from '../../../../../selectors/onboarding';
import NotificationService, {
  canOsPromptForPushPermission,
  getPushPermissionStatus,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../../../../../util/notifications/services/NotificationService';
import { syncPushNotificationOsPermission } from '../../../../../util/notifications/utils/push-notification-os-permission-sync';

/**
 * Whether OS push permission is missing, so settings can offer a recovery path.
 * Refreshed when the app becomes active, since the user leaves the app to grant
 * permission.
 *
 * The recovery action requests permission when iOS is promptable or Android 13+
 * has not requested the OS prompt yet; otherwise it opens system settings.
 */
export function useOsPushPermissionMissing() {
  const pushNotificationOsPromptRequested = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  const isAndroid13Plus =
    Platform.OS === 'android' && canOsPromptForPushPermission();
  const [isMissing, setIsMissing] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const update = async () => {
      const permissionStatus = await getPushPermissionStatus();
      if (isMounted) {
        setIsMissing(permissionStatus !== 'granted');
      }
    };

    void update();
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void update();
      }
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  const openPushPermissionSettings = useCallback(async () => {
    if (
      (Platform.OS === 'ios' && (await isPushPermissionPromptable())) ||
      (isAndroid13Plus && !pushNotificationOsPromptRequested)
    ) {
      const isGranted = await requestPushPermissions();
      if (isGranted) {
        await syncPushNotificationOsPermission();
      }
    } else {
      NotificationService.openSystemSettings();
    }

    const permissionStatus = await getPushPermissionStatus();
    setIsMissing(permissionStatus !== 'granted');
  }, [isAndroid13Plus, pushNotificationOsPromptRequested]);

  return { isMissing, openPushPermissionSettings };
}
