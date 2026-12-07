import { AppState, Platform } from 'react-native';
import NotificationService, {
  canOsPromptForPushPermission,
  isPushPermissionGranted,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../../../../util/notifications/services/NotificationService';
import { notifyOsPushPermissionChanged } from '../../../../util/notifications/utils/push-notification-os-permission-sync';
import Logger from '../../../../util/Logger';

export interface PromptOsPushPermissionOptions {
  /**
   * Whether the Android 13+ OS prompt has already been requested. React callers
   * pass `selectPushNotificationOsPromptRequested` from Redux.
   */
  hasRequestedOsPrompt?: boolean;
  /**
   * `'dialog-or-settings'` (default) shows the Settings alert when the OS dialog
   * cannot be shown; `'dialog-only'` skips the Settings alert.
   */
  promptMode?: 'dialog-or-settings' | 'dialog-only';
}

/**
 * How long to wait for the app to leave the foreground after asking the OS to
 * open the system settings. If it never leaves, the settings did not open.
 */
export const LEAVE_FOREGROUND_TIMEOUT_MS = 3000;

/**
 * Resolves once the app is back in the foreground after the system settings
 * were opened, or after LEAVE_FOREGROUND_TIMEOUT_MS if it never left.
 */
const waitForReturnFromSystemSettings = (): Promise<void> =>
  new Promise((resolve) => {
    let hasLeftForeground = AppState.currentState !== 'active';

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        hasLeftForeground = true;
        return;
      }
      if (hasLeftForeground) {
        finish();
      }
    });

    const leaveTimeout = setTimeout(() => {
      if (!hasLeftForeground) {
        finish();
      }
    }, LEAVE_FOREGROUND_TIMEOUT_MS);

    function finish() {
      clearTimeout(leaveTimeout);
      subscription.remove();
      resolve();
    }
  });

/**
 * Whether the OS push-permission dialog can still be shown, so a recovery
 * action should request instead of opening system settings. iOS is promptable
 * until granted; Android 13+ only before the OS prompt has been requested,
 * and Android < 13 has no dialog at all.
 */
export async function canShowOsPushPermissionDialog(
  hasRequestedOsPrompt: boolean,
): Promise<boolean> {
  if (!canOsPromptForPushPermission()) {
    return false;
  }

  if (Platform.OS === 'android') {
    return !hasRequestedOsPrompt;
  }

  return isPushPermissionPromptable();
}

/**
 * Prompts for OS push permission when it is not granted: the OS dialog if the
 * OS can still ask, otherwise (including Android < 13, which has no runtime
 * dialog) the alert that links to the system Settings when `promptMode` is
 * `'dialog-or-settings'`. In the latter case it waits for the user to come
 * back before reading the permission, so a grant made in the system Settings
 * is picked up.
 *
 * Never throws, so callers can always fall back to in-app notifications.
 *
 * @returns Whether the OS grants push permission after prompting.
 */
export async function promptOsPushPermissionIfNeeded(
  options?: PromptOsPushPermissionOptions,
): Promise<boolean> {
  if (await isPushPermissionGranted()) {
    return true;
  }

  const hasRequestedOsPrompt = options?.hasRequestedOsPrompt ?? false;
  const promptMode = options?.promptMode ?? 'dialog-or-settings';

  try {
    if (await canShowOsPushPermissionDialog(hasRequestedOsPrompt)) {
      await requestPushPermissions();
    } else if (
      promptMode === 'dialog-or-settings' &&
      (await NotificationService.requestPushNotificationsPermission())
    ) {
      await waitForReturnFromSystemSettings();
    }
  } catch (error) {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      'promptOsPushPermissionIfNeeded: failed to request push permission',
    );
  }

  const granted = await isPushPermissionGranted();
  if (granted) {
    notifyOsPushPermissionChanged();
  }
  return granted;
}
