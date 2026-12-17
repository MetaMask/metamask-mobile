import type { PushPermissionStatus } from '../../util/notifications/services/NotificationService';

/**
 * Registration includes the MetaMask master switch, but OS permission can
 * change independently of the cached token.
 */
export function shouldShowCliLoginPushNudge({
  isDevicePushRegistered,
  nativePushStatus,
}: {
  isDevicePushRegistered: boolean;
  nativePushStatus: PushPermissionStatus;
}): boolean {
  return !isDevicePushRegistered || nativePushStatus !== 'granted';
}
