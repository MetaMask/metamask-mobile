import {
  PUSH_PRE_PROMPT_SHOWN,
  RESUBSCRIBE_NOTIFICATIONS_EXPIRY,
  TRUE,
} from '../../../constants/storage';
import storageWrapper from '../../../store/storage-wrapper';

/**
 * Used to track when/how often we should re-subscribe users to notifications.
 * It ensures that users notification subscriptions are kept up to date (in case our backend adds new support for certian notifications)
 * And ensures that any push notification subscriptions are up-to-date
 */
const EXPIRY_DURATION_MS = 24 * 60 * 60 * 1000; // 1 day
export const hasNotificationSubscriptionExpired = async () => {
  const expiryTimestamp: string | undefined = await storageWrapper.getItem(
    RESUBSCRIBE_NOTIFICATIONS_EXPIRY,
  );
  if (!expiryTimestamp) {
    return true;
  }
  const now = Date.now();
  return now > parseInt(expiryTimestamp, 10);
};
export const updateNotificationSubscriptionExpiration = async () => {
  const now = Date.now();
  const expiryTimestamp = now + EXPIRY_DURATION_MS;
  await storageWrapper.setItem(
    RESUBSCRIBE_NOTIFICATIONS_EXPIRY,
    expiryTimestamp.toString(),
  );
};

/**
 * Tracks a response to either pre-prompt variant, not an impression. An
 * unanswered prompt stays eligible across app restarts.
 *
 * Keep the legacy storage key: older versions wrote it on display, and those
 * installs must remain suppressed because their response cannot be recovered.
 */
export const hasPushPrePromptBeenAnswered = () => {
  const localShown = storageWrapper.getItemSync(PUSH_PRE_PROMPT_SHOWN);
  return localShown === TRUE;
};

export const setPushPrePromptAnswered = async () => {
  await storageWrapper.setItem(PUSH_PRE_PROMPT_SHOWN, TRUE);
};

export const resetPushPrePromptShown = async () => {
  await storageWrapper.removeItem(PUSH_PRE_PROMPT_SHOWN);
};
