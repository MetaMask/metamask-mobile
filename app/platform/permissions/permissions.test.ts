import { renderHook } from '@testing-library/react-native';
import {
  check as nativeCheck,
  checkMultiple as nativeCheckMultiple,
  openSettings as nativeOpenSettings,
  request as nativeRequest,
  requestMultiple as nativeRequestMultiple,
} from 'react-native-permissions';
import {
  PERMISSIONS,
  RESULTS,
  request,
  requestMultiple,
  useDevicePermissions,
  type Permission,
  type PermissionStatus,
} from '.';

jest.mock('react-native-permissions', () =>
  jest.requireActual('react-native-permissions/mock'),
);

const mockRequest = jest.mocked(nativeRequest);
const mockRequestMultiple = jest.mocked(nativeRequestMultiple);

describe('device permissions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forwards a permission and rationale and returns the native status', async () => {
    const rationale = jest.fn(async () => true);
    mockRequest.mockResolvedValueOnce(RESULTS.LIMITED);

    const status = await request(PERMISSIONS.IOS.PHOTO_LIBRARY, rationale);

    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledWith(
      PERMISSIONS.IOS.PHOTO_LIBRARY,
      rationale,
    );
    expect(status).toBe(RESULTS.LIMITED);
  });

  it('forwards a batch and returns the same mixed native statuses', async () => {
    const { CAMERA, RECORD_AUDIO, BLUETOOTH_CONNECT, BLUETOOTH_SCAN } =
      PERMISSIONS.ANDROID;
    const permissions = [
      CAMERA,
      RECORD_AUDIO,
      BLUETOOTH_CONNECT,
      BLUETOOTH_SCAN,
    ];
    const nativeStatuses = {
      [CAMERA]: RESULTS.GRANTED,
      [RECORD_AUDIO]: RESULTS.DENIED,
      [BLUETOOTH_CONNECT]: RESULTS.BLOCKED,
      [BLUETOOTH_SCAN]: RESULTS.UNAVAILABLE,
    } satisfies Record<
      keyof Awaited<ReturnType<typeof requestMultiple<typeof permissions>>>,
      PermissionStatus
    >;
    jest
      .mocked(nativeRequestMultiple<typeof permissions>)
      .mockResolvedValueOnce(nativeStatuses);

    const statuses = await requestMultiple(permissions);

    expect(mockRequestMultiple).toHaveBeenCalledTimes(1);
    expect(mockRequestMultiple).toHaveBeenCalledWith(permissions);
    expect(statuses).toBe(nativeStatuses);
  });

  it('propagates the original single request rejection', async () => {
    const error = new Error('Native permission request failed');
    mockRequest.mockRejectedValueOnce(error);

    const result = request(PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION);

    await expect(result).rejects.toBe(error);
  });

  it('propagates the original batch request rejection', async () => {
    const error = new Error('Native batch request failed');
    mockRequestMultiple.mockRejectedValueOnce(error);

    const result = requestMultiple([PERMISSIONS.ANDROID.CAMERA]);

    await expect(result).rejects.toBe(error);
  });

  it('keeps the same hook actions across renders without native calls', () => {
    const { result, rerender } = renderHook(useDevicePermissions);
    const initialActions = result.current;

    rerender({});

    expect(result.current).toBe(initialActions);
    expect(result.current.request).toBe(request);
    expect(result.current.requestMultiple).toBe(requestMultiple);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockRequestMultiple).not.toHaveBeenCalled();
    expect(nativeCheck).not.toHaveBeenCalled();
    expect(nativeCheckMultiple).not.toHaveBeenCalled();
    expect(nativeOpenSettings).not.toHaveBeenCalled();
  });

  it('requests single and batch permissions when the hook actions are called', async () => {
    const { result } = renderHook(useDevicePermissions);
    const permission = PERMISSIONS.ANDROID.CAMERA satisfies Permission;
    const nativeStatuses = { [permission]: RESULTS.BLOCKED };
    mockRequest.mockResolvedValueOnce(RESULTS.GRANTED);
    jest
      .mocked(nativeRequestMultiple<(typeof permission)[]>)
      .mockResolvedValueOnce(nativeStatuses);

    const status = await result.current.request(permission);
    const statuses = await result.current.requestMultiple([permission]);

    expect(mockRequest).toHaveBeenCalledWith(permission);
    expect(mockRequestMultiple).toHaveBeenCalledWith([permission]);
    expect(status).toBe(RESULTS.GRANTED);
    expect(statuses).toBe(nativeStatuses);
  });
});
