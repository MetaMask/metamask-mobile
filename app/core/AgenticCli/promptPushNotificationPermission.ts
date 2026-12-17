import { selectIsDevicePushRegistered } from '../../selectors/notifications';
import { store } from '../../store';
import { isNotificationsFeatureEnabled } from '../../util/notifications/constants';
import { shouldShowFeatureNotificationNudge } from '../../util/notifications/utils/shouldShowFeatureNotificationNudge';
import logger from '../SDKConnectV2/services/logger';
import { emitCliLoginPushNudge } from './cliLoginPushNudgeSignal';

/**
 * After a successful Agentic CLI QR login, decide whether to nudge the user to
 * enable push notifications so post-login transaction notifications reach them
 * (MMAI-925).
 *
 * When we should nudge, this emits a signal that a mounted React listener
 * ({@link CliLoginPushNudgeListener}) turns into a bottom sheet with a
 * "Turn on" action. The nudge is skipped when the notifications feature is
 * disabled or when device push is ready and at least one Agent wallet
 * notification channel is enabled.
 *
 * Fire-and-forget: never rejects; failures are logged and swallowed so the CLI
 * login flow is unaffected.
 */
export async function maybePromptPushPermissionAfterCliLogin(): Promise<void> {
  try {
    if (!isNotificationsFeatureEnabled()) {
      return;
    }

    const shouldNudge = await shouldShowFeatureNotificationNudge(
      'agenticCli',
      selectIsDevicePushRegistered(store.getState()),
    );
    if (shouldNudge) {
      emitCliLoginPushNudge();
    }
  } catch (error) {
    logger.warn(
      'Failed to prompt push notification permission after CLI QR login',
      error,
    );
  }
}
