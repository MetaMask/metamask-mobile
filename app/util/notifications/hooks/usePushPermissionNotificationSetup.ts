import { useCallback } from 'react';
import Engine from '../../../core/Engine';

import {
  assertIsFeatureEnabled,
  enableNotifications as enableNotificationsHelper,
  getNotificationSetupBlocker,
  hasNotificationPreferences as hasNotificationPreferencesHelper,
  setMarketingNotificationPreferencesEnabled,
} from '../../../actions/notification/helpers';
import { updateNotificationSubscriptionExpiration } from '../constants/notification-storage-keys';
import {
  requestPushPermissions,
  requestOnboardingPushPermission,
} from '../services/NotificationService';
import Logger from '../../Logger';

export function usePushPermissionNotificationSetup({
  onboarding = false,
}: { onboarding?: boolean } = {}) {
  const requestPushPermission = useCallback(async () => {
    try {
      assertIsFeatureEnabled();
      return await (onboarding
        ? requestOnboardingPushPermission()
        : requestPushPermissions());
    } catch (requestError) {
      Logger.error(
        requestError as Error,
        'Failed to request push permission from pre-prompt',
      );
      return false;
    }
  }, [onboarding]);

  const enableNotificationsInBackground = useCallback(
    (nativePermissionEnabled: boolean, marketingConsent: boolean) => {
      const registerPushNotifications = nativePermissionEnabled;

      const enableNotifications = async () => {
        try {
          if (onboarding) {
            if (
              !nativePermissionEnabled ||
              getNotificationSetupBlocker({ requireUnlocked: true })
            ) {
              return false;
            }
            // Auto-sign-in waits for completed onboarding. An explicit Enable
            // must finish authentication here before touching notification services.
            if (!Engine.context.AuthenticationController.state.isSignedIn) {
              await Engine.context.AuthenticationController.performSignIn();
            }
            const blockerAfterSignIn = getNotificationSetupBlocker({
              requireUnlocked: true,
              requireSignedIn: true,
            });
            if (blockerAfterSignIn) {
              return false;
            }
          }
          const hasExistingNotificationPreferences =
            await hasNotificationPreferencesHelper();

          if (hasExistingNotificationPreferences) {
            // Still run the enable flow for auth, trigger refresh, controller
            // state, and push registration; existing AUS prefs are updated separately.
            await enableNotificationsHelper({
              registerPushNotifications,
            });
            if (marketingConsent) {
              await setMarketingNotificationPreferencesEnabled(true);
            }
          } else {
            await enableNotificationsHelper({
              hasMarketingConsent: marketingConsent,
              productAnnouncementEnabled: marketingConsent,
              registerPushNotifications,
            });
          }
        } catch (backgroundSetupError) {
          Logger.error(
            backgroundSetupError as Error,
            'Failed to enable notifications from push pre-prompt',
          );
          return false;
        }

        try {
          await updateNotificationSubscriptionExpiration();
        } catch (expirationError) {
          Logger.error(
            expirationError as Error,
            'Failed to persist notification subscription expiration',
          );
        }

        return true;
      };

      return enableNotifications();
    },
    [onboarding],
  );

  return {
    enableNotificationsInBackground,
    requestPushPermission,
  };
}
