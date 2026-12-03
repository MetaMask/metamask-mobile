import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { selectPushNotificationOsPromptRequested } from '../../../../../selectors/onboarding';
import {
  canOsPromptForPushPermission,
  getPushPermissionStatus,
} from '../../../../../util/notifications/services/NotificationService';

/**
 * Whether OS push permission is denied, so settings can offer the device
 * Settings recovery path. Refreshed when the app becomes active, since the
 * user leaves the app to grant permission.
 *
 * On Android 13+, Notifee reports `DENIED` before the OS dialog has ever been
 * shown, so `denied` is gated on `pushNotificationOsPromptRequested` to avoid
 * falsely telling never-prompted users that permission is off in Settings.
 */
export function useOsPushPermissionDenied(): boolean {
  const pushNotificationOsPromptRequested = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  const isAndroid13Plus =
    Platform.OS === 'android' && canOsPromptForPushPermission();
  const canBeOsDenied = !isAndroid13Plus || pushNotificationOsPromptRequested;
  const [isDenied, setIsDenied] = useState(false);

  useEffect(() => {
    if (!canBeOsDenied) {
      setIsDenied(false);
      return undefined;
    }

    let isMounted = true;

    const update = async () => {
      const permissionStatus = await getPushPermissionStatus();
      if (isMounted) {
        setIsDenied(permissionStatus === 'denied');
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
  }, [canBeOsDenied]);

  return isDenied;
}
