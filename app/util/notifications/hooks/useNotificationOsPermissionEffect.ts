import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useSelector } from 'react-redux';
import { selectIsDevicePushRegistered } from '../../../selectors/notifications';
import { syncPushNotificationOsPermission } from '../utils/push-notification-os-permission-sync';

/**
 * Re-checks the OS notification permission (see
 * syncPushNotificationOsPermission) whenever it may have changed:
 *
 * - on mount, which covers a cold start after the permission was changed in
 * the system settings while the app was closed — the usual Android path,
 * since revoking the permission kills the process.
 * - on every transition to `active`, which covers returning from the system
 * settings (background -> active) and from the OS permission dialog, which
 * on iOS only makes the app `inactive`, never `background`.
 * - when device push registration flips, which is the tail end of the in-app
 * enable flow: push registration completes asynchronously, after the OS prompt
 * has been answered. The sync itself checks the current registration state;
 * this is a hint that permission or token state may have just updated.
 */
export function useNotificationOsPermissionEffect() {
  const isDevicePushRegistered = useSelector(selectIsDevicePushRegistered);
  const lastAppState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    syncPushNotificationOsPermission();
  }, [isDevicePushRegistered]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextAppState: AppStateStatus) => {
        if (nextAppState === 'active' && lastAppState.current !== 'active') {
          syncPushNotificationOsPermission();
        }
        lastAppState.current = nextAppState;
      },
    );

    return () => {
      subscription.remove();
    };
  }, []);
}
