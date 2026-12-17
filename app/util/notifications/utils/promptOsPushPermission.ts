import { AppState, Platform } from 'react-native';
import NotificationService, {
  canOsPromptForPushPermission,
  isPushPermissionGranted,
  isPushPermissionPromptable,
  requestPushPermissions,
} from '../services/NotificationService';
import { notifyOsPushPermissionChanged } from './push-notification-os-permission-sync';
import Logger from '../../Logger';

export type OsPushPermissionAction = 'granted' | 'dialog' | 'settings';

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
  /** Reuse a decision already made by the passive Home fallback. */
  action?: OsPushPermissionAction;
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
const waitForReturnFromSystemSettings = async (): Promise<void> =>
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

/** Decide what the OS allows without displaying a prompt. */
export async function resolveOsPushPermissionAction(
  hasRequestedOsPrompt: boolean,
): Promise<OsPushPermissionAction> {
  if (await isPushPermissionGranted()) {
    return 'granted';
  }
  return (await canShowOsPushPermissionDialog(hasRequestedOsPrompt))
    ? 'dialog'
    : 'settings';
}

/**
 * Run the chosen path. Onboarding supplies its native request with analytics;
 * both flows share Settings recovery and refresh listeners on a new grant.
 */
export async function runOsPushPermissionAction(
  action: OsPushPermissionAction,
  requestDialog: () => Promise<boolean>,
): Promise<boolean> {
  if (action === 'granted') {
    return true;
  }

  let granted = false;
  if (action === 'dialog') {
    granted = await requestDialog();
  } else if (await NotificationService.requestPushNotificationsPermission()) {
    await waitForReturnFromSystemSettings();
    granted = await isPushPermissionGranted();
  }
  if (granted) {
    notifyOsPushPermissionChanged();
  }
  return granted;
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
  try {
    const action =
      options?.action ??
      (await resolveOsPushPermissionAction(
        options?.hasRequestedOsPrompt ?? false,
      ));
    if (action === 'settings' && options?.promptMode === 'dialog-only') {
      return false;
    }

    return await runOsPushPermissionAction(action, async () => {
      await requestPushPermissions();
      // The legacy request helper may report authorized in test builds.
      return isPushPermissionGranted();
    });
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
