import { getNotificationPreferences } from '../../../actions/notification/helpers';
import { isPushPermissionGranted } from '../services/NotificationService';

/**
 * Registration includes master. Only read AUS when the device is ready:
 * like the feature gate, either saved channel satisfies the feature check.
 * A failed read is not evidence that the user disabled both channels.
 */
export async function shouldShowFeatureNotificationNudge(
  feature: 'perps' | 'agenticCli',
  isDevicePushRegistered: boolean,
): Promise<boolean> {
  if (!isDevicePushRegistered || !(await isPushPermissionGranted())) {
    return true;
  }

  const preferences = await getNotificationPreferences();
  const section = preferences?.[feature];
  return (
    !section?.pushNotificationsEnabled && !section?.inAppNotificationsEnabled
  );
}
