import type { NotificationPreferences } from '@metamask/authenticated-user-storage';
import type {
  MarkAsReadNotificationsParam,
  NotificationPreferencesUpdate,
  NotificationServicesControllerEnableNotificationsOptions,
} from '@metamask/notification-services-controller/notification-services';
import Engine from '../../../core/Engine';
import { unregisterBrazePush } from '../../../core/Braze/unregisterPush';
import { markBrazePushRegistrationDesired } from '../../../core/Braze/pushRegistrationState';
import Logger from '../../../util/Logger';
import { isNotificationsFeatureEnabled } from '../../../util/notifications';

const GET_NOTIFICATION_PREFERENCES_ACTION =
  'AuthenticatedUserStorageService:getNotificationPreferences' as const;

export const assertIsFeatureEnabled = () => {
  if (!isNotificationsFeatureEnabled()) {
    throw new Error(
      'Notifications Feature is not yet enabled, you should not have been able to access this yet!',
    );
  }
};

export type NotificationSetupBlocker = 'locked' | 'signed-out' | 'updating';

/**
 * Single source of truth for whether notification setup may proceed.
 * Checks run in order: locked, signed out, then an update already in flight.
 */
export const getNotificationSetupBlocker = ({
  requireUnlocked = false,
  requireSignedIn = false,
}: {
  requireUnlocked?: boolean;
  requireSignedIn?: boolean;
} = {}): NotificationSetupBlocker | undefined => {
  if (requireUnlocked && !Engine.context.KeyringController.state.isUnlocked) {
    return 'locked';
  }
  if (
    requireSignedIn &&
    !Engine.context.AuthenticationController.state.isSignedIn
  ) {
    return 'signed-out';
  }
  if (
    Engine.context.NotificationServicesController.state
      .isUpdatingMetamaskNotifications
  ) {
    return 'updating';
  }
  return undefined;
};

const markBrazePushRegistrationDesiredSafely = async (): Promise<void> => {
  try {
    await markBrazePushRegistrationDesired();
  } catch (error) {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      '[Braze] Failed to persist push registration intent',
    );
  }
};

/**
 * Enable Notifications Switch
 * - This is used during onboarding and for the notifications settings toggle
 * - Enables wallet notifications, feature announcements, and push notifications
 */
export const enableNotifications = async (
  options?: NotificationServicesControllerEnableNotificationsOptions,
): Promise<void> => {
  assertIsFeatureEnabled();
  if (options?.registerPushNotifications !== false) {
    await markBrazePushRegistrationDesiredSafely();
  }
  await Engine.context.NotificationServicesController.enableMetamaskNotifications(
    options,
  );
};

/**
 * Checks whether the authenticated user storage already has notification preferences.
 * A missing AUS row is returned as `null` by the service.
 */
export const hasNotificationPreferences = async () => {
  assertIsFeatureEnabled();
  const preferences = await Engine.controllerMessenger.call(
    GET_NOTIFICATION_PREFERENCES_ACTION,
  );
  return preferences != null;
};

const hasMarketingConsent = () =>
  Engine.context.AnalyticsController.state.optedInToMarketing === true;

/**
 * Saves a change to notification preferences through
 * NotificationServicesController, which merges it over the stored
 * preferences and rejects turning a marketing ("Updates and rewards")
 * channel on without marketing consent. Fields left out keep their stored
 * value.
 *
 * @param update - The sections and fields to change.
 * @returns The saved preferences.
 */
export const updateNotificationPreferences = async (
  update: NotificationPreferencesUpdate,
): Promise<NotificationPreferences> =>
  Engine.context.NotificationServicesController.updateNotificationPreferences(
    update,
  );

/**
 * Turns the marketing ("Updates and rewards") notification channels on or
 * off. They only turn on once the user consented to marketing.
 *
 * @param isEnabled - Whether to turn the marketing channels on.
 */
export const setMarketingNotificationPreferencesEnabled = async (
  isEnabled: boolean,
) => {
  assertIsFeatureEnabled();
  if (isEnabled && !hasMarketingConsent()) {
    return;
  }

  const preferences = await Engine.controllerMessenger.call(
    GET_NOTIFICATION_PREFERENCES_ACTION,
  );

  if (!preferences) {
    return;
  }

  await updateNotificationPreferences({
    marketing: {
      inAppNotificationsEnabled: isEnabled,
      pushNotificationsEnabled: isEnabled,
    },
  });
};

/**
 * Disable Notifications Switch
 * - Disables wallet notifications, feature announcements, and push notifications
 */
export const disableNotifications = async () => {
  assertIsFeatureEnabled();
  if (!Engine.context.NotificationServicesPushController.state.fcmToken) {
    await unregisterBrazePush();
  }
  await Engine.context.NotificationServicesController.disableNotificationServices();
};

/**
 * Push Notifications Switch
 * - Allows us to enable push notifications
 * @throws if fails to enable push notifications
 */
export const enablePushNotifications = async () => {
  assertIsFeatureEnabled();
  await markBrazePushRegistrationDesiredSafely();
  await Engine.context.NotificationServicesController.enablePushNotifications();
};

/**
 * Push Notifications Switch
 * - Allows us to disable push notifications
 * When NaaP has no FCM token, unregisters Braze here because the push
 * controller otherwise returns before invoking its token-deletion callback.
 * Failures persist for retry on the next app session.
 */
export const disablePushNotifications = async () => {
  assertIsFeatureEnabled();
  if (!Engine.context.NotificationServicesPushController.state.fcmToken) {
    await unregisterBrazePush();
  }
  await Engine.context.NotificationServicesController.disablePushNotifications();
};

/**
 * Feature Announcement Switch
 * - Enables/Disables Feature Announcements
 * @param featureAnnouncementsEnabled boolean to toggle on/off
 */
export const toggleFeatureAnnouncements = async (
  featureAnnouncementsEnabled: boolean,
) => {
  assertIsFeatureEnabled();
  await Engine.context.NotificationServicesController.setFeatureAnnouncementsEnabled(
    featureAnnouncementsEnabled,
  );
};

/**
 * Account Notification Settings.
 * - Informs us which accounts have notifications enabled.
 * @param accounts - accounts to check
 * @returns Record of Address <> Boolean (for which accounts are enabled/disabled)
 */
export const fetchAccountNotificationSettings = async (accounts: string[]) => {
  assertIsFeatureEnabled();
  const accountsStatus =
    await Engine.context.NotificationServicesController.checkAccountsPresence(
      accounts,
    );

  return accountsStatus;
};

/**
 * Account Notification Settings.
 * - Allows us to delete notifications for accounts
 * @param accounts - accounts to disable notifications for
 */
export const disableAccounts = async (accounts: string[]) => {
  assertIsFeatureEnabled();
  await Engine.context.NotificationServicesController.disableAccounts(accounts);
};

/**
 * Account Notification Settings
 * - Allows us to enable notifications for accounts
 * @param accounts - accounts to enable notifications for
 */
export const enableAccounts = async (accounts: string[]) => {
  assertIsFeatureEnabled();
  await Engine.context.NotificationServicesController.enableAccounts(accounts);
};

/**
 * Fetch Notifications
 * - Use to invoke the series of fetch calls to get notifications
 * - Use Selectors to grab pending state and data
 * @throws Error if fails to fetch notifications
 */
export const fetchNotifications = async () => {
  assertIsFeatureEnabled();
  await Engine.context.NotificationServicesController.fetchAndUpdateMetamaskNotifications();
};

/**
 * Mark Notification as Read
 * - Fire this in the background to notify our services that a notification was read.
 * @param notifications - notifications to mark as read
 */
export const markNotificationsAsRead = async (
  notifications: MarkAsReadNotificationsParam,
) => {
  assertIsFeatureEnabled();
  await Engine.context.NotificationServicesController.markMetamaskNotificationsAsRead(
    notifications,
  );
};
