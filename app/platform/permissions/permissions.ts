import {
  requestMultiple,
  RESULTS,
  type Permission,
  type PermissionStatus,
} from 'react-native-permissions';

export {
  checkMultiple,
  PERMISSIONS,
  RESULTS,
  request,
} from 'react-native-permissions';
export type { Permission, PermissionStatus } from 'react-native-permissions';

/** Batch device permission result, keyed by requested permission. */
export interface DevicePermissionsResult<Permissions extends Permission[]> {
  /** True only when every requested permission is explicitly granted. */
  allGranted: boolean;
  /** Native status for each requested permission. */
  statuses: Record<Permissions[number], PermissionStatus>;
}

/**
 * Requests a batch of device permissions and reports whether all were granted.
 * Native statuses and rejections are preserved; callers own prompt timing,
 * platform guards, retry, and recovery.
 *
 * @returns `allGranted` and the native `statuses` keyed by requested permission.
 */
export async function requestDevicePermissions<
  Permissions extends Permission[],
>(permissions: Permissions): Promise<DevicePermissionsResult<Permissions>> {
  const statuses = await requestMultiple(permissions);
  const allGranted = permissions.every(
    (permission: Permissions[number]) =>
      statuses[permission] === RESULTS.GRANTED,
  );
  return { allGranted, statuses };
}
