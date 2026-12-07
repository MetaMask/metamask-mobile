import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { selectPushNotificationOsPromptRequested } from '../../../../../selectors/onboarding';
import NotificationService, {
  getPushPermissionStatus,
  requestPushPermissions,
} from '../../../../../util/notifications/services/NotificationService';
import {
  subscribeOsPushPermissionChanged,
  syncPushNotificationOsPermission,
} from '../../../../../util/notifications/utils/push-notification-os-permission-sync';
import { canShowOsPushPermissionDialog } from '../../../../../util/notifications/utils/promptOsPushPermission';

const FallbackNavigationContext = createContext<
  | {
      addListener?: (event: string, cb: () => void) => () => void;
    }
  | undefined
>(undefined);

/**
 * Whether OS push permission is missing, so settings can offer a recovery path.
 * Refreshed on mount, screen focus, OS permission sync events, and when the app
 * becomes active after the user leaves the app to grant permission.
 *
 * The recovery action requests permission when iOS is promptable or Android 13+
 * has not requested the OS prompt yet; otherwise it opens system settings.
 */
export function useOsPushPermissionMissing() {
  const pushNotificationOsPromptRequested = useSelector(
    selectPushNotificationOsPromptRequested,
  );
  const navigation = useContext(
    (NavigationContext as typeof FallbackNavigationContext | undefined) ??
      FallbackNavigationContext,
  );
  const [isMissing, setIsMissing] = useState(false);
  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const permissionStatus = await getPushPermissionStatus();
    if (isMountedRef.current && requestId === requestIdRef.current) {
      setIsMissing(permissionStatus !== 'granted');
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void refresh();

    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextState) => {
        if (nextState === 'active') {
          void refresh();
        }
      },
    );
    const unsubscribeFocus = navigation?.addListener?.('focus', () => {
      void refresh();
    });
    const unsubscribePermissionEvents = subscribeOsPushPermissionChanged(() => {
      void refresh();
    });

    return () => {
      isMountedRef.current = false;
      requestIdRef.current += 1;
      appStateSubscription.remove();
      unsubscribeFocus?.();
      unsubscribePermissionEvents();
    };
  }, [navigation, refresh]);

  const openPushPermissionSettings = useCallback(async () => {
    if (
      await canShowOsPushPermissionDialog(pushNotificationOsPromptRequested)
    ) {
      const isGranted = await requestPushPermissions();
      if (isGranted) {
        await syncPushNotificationOsPermission();
      }
    } else {
      NotificationService.openSystemSettings();
    }

    await refresh();
  }, [pushNotificationOsPromptRequested, refresh]);

  return { isMissing, openPushPermissionSettings };
}
