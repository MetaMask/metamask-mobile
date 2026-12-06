import {
  checkMultiple as nativeCheckMultiple,
  request as nativeRequest,
  requestMultiple as nativeRequestMultiple,
} from 'react-native-permissions';
import {
  checkMultiple,
  PERMISSIONS,
  RESULTS,
  request,
  requestDevicePermissions,
} from '.';

jest.mock('react-native-permissions', () =>
  jest.requireActual('react-native-permissions/mock'),
);

const mockRequest = jest.mocked(nativeRequest);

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

  it('checks permissions without requesting them and returns the native statuses', async () => {
    const permissions = [
      PERMISSIONS.ANDROID.CAMERA,
      PERMISSIONS.ANDROID.RECORD_AUDIO,
    ];
    const statuses = {
      [PERMISSIONS.ANDROID.CAMERA]: RESULTS.GRANTED,
      [PERMISSIONS.ANDROID.RECORD_AUDIO]: RESULTS.DENIED,
    } satisfies Awaited<ReturnType<typeof checkMultiple<typeof permissions>>>;
    jest
      .mocked(nativeCheckMultiple<typeof permissions>)
      .mockResolvedValueOnce(statuses);

    const result = await checkMultiple(permissions);

    expect(nativeCheckMultiple).toHaveBeenCalledTimes(1);
    expect(nativeCheckMultiple).toHaveBeenCalledWith(permissions);
    expect(nativeRequest).not.toHaveBeenCalled();
    expect(nativeRequestMultiple).not.toHaveBeenCalled();
    expect(result).toBe(statuses);
  });

  it('propagates the native check rejection', async () => {
    const error = new Error('Native permission check failed');
    jest.mocked(nativeCheckMultiple).mockRejectedValueOnce(error);

    const result = checkMultiple([PERMISSIONS.ANDROID.CAMERA]);

    await expect(result).rejects.toBe(error);
  });

  it('reports allGranted true when every requested permission is granted', async () => {
    const permissions = [
      PERMISSIONS.ANDROID.CAMERA,
      PERMISSIONS.ANDROID.RECORD_AUDIO,
    ];
    const statuses = {
      [PERMISSIONS.ANDROID.CAMERA]: RESULTS.GRANTED,
      [PERMISSIONS.ANDROID.RECORD_AUDIO]: RESULTS.GRANTED,
    } satisfies Awaited<
      ReturnType<typeof requestDevicePermissions<typeof permissions>>
    >['statuses'];
    jest
      .mocked(nativeRequestMultiple<typeof permissions>)
      .mockResolvedValueOnce(statuses);

    const { allGranted, statuses: result } =
      await requestDevicePermissions(permissions);

    expect(nativeRequestMultiple).toHaveBeenCalledTimes(1);
    expect(nativeRequestMultiple).toHaveBeenCalledWith(permissions);
    expect(allGranted).toBe(true);
    expect(result).toBe(statuses);
  });

  it('reports allGranted false and preserves mixed native statuses', async () => {
    const permissions = [
      PERMISSIONS.ANDROID.CAMERA,
      PERMISSIONS.ANDROID.RECORD_AUDIO,
      PERMISSIONS.ANDROID.BLUETOOTH_SCAN,
    ];
    const statuses = {
      [PERMISSIONS.ANDROID.CAMERA]: RESULTS.GRANTED,
      [PERMISSIONS.ANDROID.RECORD_AUDIO]: RESULTS.DENIED,
      [PERMISSIONS.ANDROID.BLUETOOTH_SCAN]: RESULTS.BLOCKED,
    } satisfies Awaited<
      ReturnType<typeof requestDevicePermissions<typeof permissions>>
    >['statuses'];
    jest
      .mocked(nativeRequestMultiple<typeof permissions>)
      .mockResolvedValueOnce(statuses);

    const { allGranted, statuses: result } =
      await requestDevicePermissions(permissions);

    expect(allGranted).toBe(false);
    expect(result).toBe(statuses);
  });

  it('reports allGranted false when a permission is limited', async () => {
    const permissions = [PERMISSIONS.IOS.PHOTO_LIBRARY];
    const statuses = {
      [PERMISSIONS.IOS.PHOTO_LIBRARY]: RESULTS.LIMITED,
    } satisfies Awaited<
      ReturnType<typeof requestDevicePermissions<typeof permissions>>
    >['statuses'];
    jest
      .mocked(nativeRequestMultiple<typeof permissions>)
      .mockResolvedValueOnce(statuses);

    const { allGranted } = await requestDevicePermissions(permissions);

    expect(allGranted).toBe(false);
  });

  it('reports allGranted false when a requested permission is missing from the native result', async () => {
    const permissions = [
      PERMISSIONS.ANDROID.BLUETOOTH_CONNECT,
      PERMISSIONS.ANDROID.BLUETOOTH_SCAN,
    ];
    jest
      .mocked(nativeRequestMultiple<typeof permissions>)
      .mockResolvedValueOnce({
        [PERMISSIONS.ANDROID.BLUETOOTH_CONNECT]: RESULTS.GRANTED,
      } as Awaited<
        ReturnType<typeof nativeRequestMultiple<typeof permissions>>
      >);

    const { allGranted } = await requestDevicePermissions(permissions);

    expect(allGranted).toBe(false);
  });

  it('propagates the native batch rejection', async () => {
    const error = new Error('Native batch request failed');
    jest.mocked(nativeRequestMultiple).mockRejectedValueOnce(error);

    const result = requestDevicePermissions([PERMISSIONS.ANDROID.CAMERA]);

    await expect(result).rejects.toBe(error);
  });
});
