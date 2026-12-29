import { Platform } from 'react-native';
import {
  checkMultiple as checkNativePermissions,
  PERMISSIONS as NATIVE_PERMISSIONS,
  request as requestNativePermission,
  requestMultiple as requestNativePermissions,
  RESULTS,
  type Permission as NativePermission,
  type PermissionStatus,
  type Rationale,
} from 'react-native-permissions';

type NativeStatuses = Partial<Record<NativePermission, PermissionStatus>>;
type NativePermissions = Record<
  'ios' | 'android',
  Record<DevicePermission, readonly NativePermission[]>
>;
type DevicePermissionStatuses<Permission extends DevicePermission> = Record<
  Permission,
  PermissionStatus
>;

export type DevicePermission = 'camera' | 'microphone' | 'bluetooth';

export interface DevicePermissionsResult<Permission extends DevicePermission> {
  allGranted: boolean;
  statuses: DevicePermissionStatuses<Permission>;
}

const { ANDROID, IOS } = NATIVE_PERMISSIONS;
const ANDROID_12_API_LEVEL = 31;
const nativePermissions: NativePermissions = {
  ios: {
    camera: [IOS.CAMERA],
    microphone: [IOS.MICROPHONE],
    bluetooth: [IOS.BLUETOOTH],
  },
  android: {
    camera: [ANDROID.CAMERA],
    microphone: [ANDROID.RECORD_AUDIO],
    bluetooth: [ANDROID.BLUETOOTH_SCAN, ANDROID.BLUETOOTH_CONNECT],
  },
};

const incompleteStatuses = [
  RESULTS.UNAVAILABLE,
  RESULTS.BLOCKED,
  RESULTS.DENIED,
  RESULTS.LIMITED,
];

function resolveNativePermissions(
  permission: DevicePermission,
): readonly NativePermission[] {
  if (Platform.OS === 'ios') {
    return nativePermissions.ios[permission];
  }
  if (Platform.OS !== 'android') {
    return [];
  }
  if (permission === 'bluetooth' && Platform.Version < ANDROID_12_API_LEVEL) {
    return [ANDROID.ACCESS_FINE_LOCATION];
  }
  return nativePermissions.android[permission];
}

function reduceNativeStatuses(
  permissions: readonly NativePermission[],
  statuses: NativeStatuses,
): PermissionStatus {
  if (permissions.length === 0) {
    return RESULTS.UNAVAILABLE;
  }
  const results = permissions.map(
    (permission) => statuses[permission] ?? RESULTS.UNAVAILABLE,
  );
  if (results.every((status) => status === RESULTS.GRANTED)) {
    return RESULTS.GRANTED;
  }
  return (
    incompleteStatuses.find((status) => results.includes(status)) ??
    RESULTS.UNAVAILABLE
  );
}

async function getDeviceStatuses<Permission extends DevicePermission>(
  permissions: readonly Permission[],
  getNativeStatuses: (
    permissions: NativePermission[],
  ) => Promise<NativeStatuses>,
): Promise<DevicePermissionStatuses<Permission>> {
  const entries = permissions.map(
    (permission) => [permission, resolveNativePermissions(permission)] as const,
  );
  const native = [...new Set(entries.flatMap(([, required]) => required))];
  const statuses = native.length ? await getNativeStatuses(native) : {};

  return Object.fromEntries(
    entries.map(([permission, required]) => [
      permission,
      reduceNativeStatuses(required, statuses),
    ]),
  ) as DevicePermissionStatuses<Permission>;
}

async function getDeviceResult<Permission extends DevicePermission>(
  permissions: readonly Permission[],
  getNativeStatuses: (
    permissions: NativePermission[],
  ) => Promise<NativeStatuses>,
): Promise<DevicePermissionsResult<Permission>> {
  const statuses = await getDeviceStatuses(permissions, getNativeStatuses);
  const allGranted = permissions.every(
    (permission) => statuses[permission] === RESULTS.GRANTED,
  );
  return { allGranted, statuses };
}

/**
 * Checks device permissions without prompting. Android checks cannot report
 * `blocked`. A permission with multiple native requirements reports the first
 * matching status in this order: unavailable, blocked, denied, limited,
 * granted. Missing native results count as unavailable.
 *
 * @param permissions - Device permissions to check.
 * @returns The grant decision and statuses keyed by device permission.
 */
export async function checkDevicePermissions<
  Permission extends DevicePermission,
>(
  permissions: readonly Permission[],
): Promise<DevicePermissionsResult<Permission>> {
  return getDeviceResult(permissions, checkNativePermissions);
}

/**
 * Requests a device permission. With a rationale, requests its native
 * requirements in order and stops at the first one that is not granted.
 *
 * @param permission - Device permission to request.
 * @param rationale - Optional Android rationale for each native request.
 * @returns The device permission status.
 */
export async function requestDevicePermission(
  permission: DevicePermission,
  rationale?: Rationale,
): Promise<PermissionStatus> {
  const [first, ...remaining] = resolveNativePermissions(permission);
  if (!first) {
    return RESULTS.UNAVAILABLE;
  }
  if (remaining.length === 0) {
    return requestNativePermission(first, rationale);
  }
  if (!rationale) {
    const required = [first, ...remaining];
    return reduceNativeStatuses(
      required,
      await requestNativePermissions(required),
    );
  }

  for (const required of [first, ...remaining]) {
    const status = await requestNativePermission(required, rationale);
    if (status !== RESULTS.GRANTED) {
      return status;
    }
  }
  return RESULTS.GRANTED;
}

/**
 * Requests a batch and reports whether every requested permission was granted.
 * The batch accepts no rationale; use `requestDevicePermission` for one.
 * Missing native results count as unavailable. Native errors propagate unchanged.
 *
 * @param permissions - Device permissions to request.
 * @returns The grant decision and statuses keyed by device permission.
 */
export async function requestDevicePermissions<
  Permission extends DevicePermission,
>(
  permissions: readonly Permission[],
): Promise<DevicePermissionsResult<Permission>> {
  return getDeviceResult(permissions, requestNativePermissions);
}

export { RESULTS };
export type { PermissionStatus, Rationale };
