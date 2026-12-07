import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { strings } from '../../../../locales/i18n';
import { isNotificationsFeatureEnabled } from '../../../util/notifications/constants';
import { useEnableNotifications } from '../../../util/notifications/hooks/useNotifications';
import { subscribeCliLoginPushNudge } from '../../../core/AgenticCli/cliLoginPushNudgeSignal';
import logger from '../../../core/SDKConnectV2/services/logger';

/**
 * Drives the post-CLI-login push-permission bottom sheet (MMAI-925). Subscribes
 * to the module-level nudge signal to become visible after a successful login.
 * On "Enable notifications": delegates to the shared non-blocking notification
 * orchestrator (`dialog-or-settings`), enabling MetaMask in-app notifications
 * regardless of OS permission outcome while prompting OS permission / Settings
 * when needed.
 */
export function useCliLoginPushNudge(): {
  isVisible: boolean;
  onYes: () => Promise<void>;
  onNotNow: () => void;
  onClose: (hasPendingAction?: boolean) => void;
} {
  const [isVisible, setIsVisible] = useState(false);
  const { enableNotifications } = useEnableNotifications({
    pushPromptMode: 'dialog-or-settings',
    throwOnError: true,
  });
  const inFlightRef = useRef(false);

  const onYes = useCallback(async () => {
    setIsVisible(false);
    if (inFlightRef.current) {
      return;
    }
    inFlightRef.current = true;
    try {
      await enableNotifications();
    } catch (error) {
      logger.warn('Failed to run CLI login push permission flow', error);
      Alert.alert(
        strings('notifications.notifications_enabled_error_title'),
        strings('notifications.notifications_enabled_error_desc'),
      );
    } finally {
      inFlightRef.current = false;
    }
  }, [enableNotifications]);

  const onNotNow = useCallback(() => {
    setIsVisible(false);
  }, []);

  // BottomSheet passes hasPendingAction=true when a button (Yes/Not now) drove
  // the close; those are handled by onYes/onNotNow, so only react to genuine
  // dismissals (backdrop, close icon, hardware back).
  const onClose = useCallback((hasPendingAction?: boolean) => {
    if (hasPendingAction) {
      return;
    }
    setIsVisible(false);
  }, []);

  useEffect(
    () =>
      subscribeCliLoginPushNudge(() => {
        if (!isNotificationsFeatureEnabled()) {
          return;
        }
        inFlightRef.current = false;
        setIsVisible(true);
      }),
    [],
  );

  return { isVisible, onYes, onNotNow, onClose };
}
