export {
  /** Reads native statuses without prompting. Android does not report BLOCKED. */
  checkMultiple,
  PERMISSIONS,
  RESULTS,
  request,
  requestDevicePermissions,
} from './permissions';
export type {
  DevicePermissionsResult,
  Permission,
  PermissionStatus,
} from './permissions';
