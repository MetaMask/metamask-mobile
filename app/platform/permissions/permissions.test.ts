import { Platform } from 'react-native';
import {
  checkMultiple as nativeCheckMultiple,
  PERMISSIONS as NATIVE_PERMISSIONS,
  request as nativeRequest,
  requestMultiple as nativeRequestMultiple,
  RESULTS,
} from 'react-native-permissions';

import { checkMultiple, request, requestDevicePermissions } from '.';

jest.mock('react-native-permissions', () =>
  jest.requireActual('react-native-permissions/mock'),
);

type NativeBatch = typeof nativeRequestMultiple;
// Native results can omit requested keys despite the library's return type.
type NativeBatchMock = (
  ...args: Parameters<NativeBatch>
) => Promise<Partial<Awaited<ReturnType<NativeBatch>>>>;

const { ANDROID, IOS } = NATIVE_PERMISSIONS;
const mockCheckMultiple = jest.mocked<NativeBatchMock>(nativeCheckMultiple);
const mockRequest = jest.mocked(nativeRequest);
const mockRequestMultiple = jest.mocked<NativeBatchMock>(nativeRequestMultiple);

describe('device permissions', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'android');
  });

  afterEach(() => {
    jest.resetAllMocks();
    jest.restoreAllMocks();
  });

  it('checks Android camera and microphone without asking for access', async () => {
    mockCheckMultiple.mockResolvedValueOnce({
      [ANDROID.CAMERA]: RESULTS.GRANTED,
      [ANDROID.RECORD_AUDIO]: RESULTS.DENIED,
    });

    const statuses = await checkMultiple(['camera', 'microphone']);

    expect(mockCheckMultiple).toHaveBeenCalledWith([
      ANDROID.CAMERA,
      ANDROID.RECORD_AUDIO,
    ]);
    expect(mockRequest).not.toHaveBeenCalled();
    expect(mockRequestMultiple).not.toHaveBeenCalled();
    expect(statuses).toEqual({ camera: 'granted', microphone: 'denied' });
  });

  it('uses iOS camera, microphone, and Bluetooth, preserving unavailable statuses', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    mockCheckMultiple.mockResolvedValueOnce({
      [IOS.CAMERA]: RESULTS.UNAVAILABLE,
      [IOS.MICROPHONE]: RESULTS.UNAVAILABLE,
      [IOS.BLUETOOTH]: RESULTS.GRANTED,
    });

    const statuses = await checkMultiple(['camera', 'microphone', 'bluetooth']);

    expect(mockCheckMultiple).toHaveBeenCalledWith([
      IOS.CAMERA,
      IOS.MICROPHONE,
      IOS.BLUETOOTH,
    ]);
    expect(statuses).toEqual({
      camera: 'unavailable',
      microphone: 'unavailable',
      bluetooth: 'granted',
    });
  });

  it.each([
    [30, [ANDROID.ACCESS_FINE_LOCATION]],
    [31, [ANDROID.BLUETOOTH_SCAN, ANDROID.BLUETOOTH_CONNECT]],
  ])(
    'uses the Bluetooth permissions for Android API %i',
    async (api, nativePermissions) => {
      jest.spyOn(Platform, 'Version', 'get').mockReturnValue(api);
      mockRequestMultiple.mockResolvedValueOnce(
        Object.fromEntries(
          nativePermissions.map((permission) => [permission, RESULTS.GRANTED]),
        ),
      );

      const result = await requestDevicePermissions(['bluetooth']);

      expect(mockRequestMultiple).toHaveBeenCalledWith(nativePermissions);
      expect(result).toEqual({
        allGranted: true,
        statuses: { bluetooth: 'granted' },
      });
    },
  );

  it('reports blocked Bluetooth if one required Android permission is blocked', async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(31);
    mockRequestMultiple.mockResolvedValueOnce({
      [ANDROID.BLUETOOTH_SCAN]: RESULTS.DENIED,
      [ANDROID.BLUETOOTH_CONNECT]: RESULTS.BLOCKED,
    });

    const status = await request('bluetooth');

    expect(status).toBe(RESULTS.BLOCKED);
  });

  it('stops a Bluetooth request with rationale when scan access is denied', async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(31);
    const rationale = jest.fn(async () => true);
    mockRequest.mockResolvedValueOnce(RESULTS.DENIED);

    const status = await request('bluetooth', rationale);

    expect(status).toBe(RESULTS.DENIED);
    expect(mockRequest).toHaveBeenCalledWith(ANDROID.BLUETOOTH_SCAN, rationale);
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequestMultiple).not.toHaveBeenCalled();
  });

  it('grants Bluetooth with rationale only after both native requests succeed', async () => {
    jest.spyOn(Platform, 'Version', 'get').mockReturnValue(31);
    const rationale = jest.fn(async () => true);
    mockRequest.mockResolvedValueOnce(RESULTS.GRANTED);
    mockRequest.mockResolvedValueOnce(RESULTS.GRANTED);

    const status = await request('bluetooth', rationale);

    expect(status).toBe(RESULTS.GRANTED);
    expect(mockRequest).toHaveBeenNthCalledWith(
      1,
      ANDROID.BLUETOOTH_SCAN,
      rationale,
    );
    expect(mockRequest).toHaveBeenNthCalledWith(
      2,
      ANDROID.BLUETOOTH_CONNECT,
      rationale,
    );
  });

  it('forwards the rationale for a single camera request', async () => {
    const rationale = jest.fn(async () => true);
    mockRequest.mockResolvedValueOnce(RESULTS.GRANTED);

    const status = await request('camera', rationale);

    expect(mockRequest).toHaveBeenCalledWith(ANDROID.CAMERA, rationale);
    expect(status).toBe(RESULTS.GRANTED);
  });

  it.each([
    [RESULTS.GRANTED, RESULTS.GRANTED, true],
    [RESULTS.DENIED, RESULTS.DENIED, false],
    [RESULTS.LIMITED, RESULTS.LIMITED, false],
    [undefined, RESULTS.UNAVAILABLE, false],
  ])(
    'maps microphone status %s to %s (allGranted: %s)',
    async (nativeStatus, status, allGranted) => {
      const nativeStatuses: Awaited<ReturnType<NativeBatchMock>> = {
        [ANDROID.CAMERA]: RESULTS.GRANTED,
      };
      if (nativeStatus !== undefined) {
        nativeStatuses[ANDROID.RECORD_AUDIO] = nativeStatus;
      }
      mockRequestMultiple.mockResolvedValueOnce(nativeStatuses);

      const result = await requestDevicePermissions(['camera', 'microphone']);

      expect(mockRequestMultiple).toHaveBeenCalledWith([
        ANDROID.CAMERA,
        ANDROID.RECORD_AUDIO,
      ]);
      expect(result).toEqual({
        allGranted,
        statuses: { camera: 'granted', microphone: status },
      });
    },
  );

  it('returns unavailable from request on unsupported platforms', async () => {
    jest.replaceProperty(Platform, 'OS', 'windows');

    expect(await request('camera')).toBe(RESULTS.UNAVAILABLE);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('returns unavailable from checkMultiple on unsupported platforms', async () => {
    jest.replaceProperty(Platform, 'OS', 'windows');

    expect(await checkMultiple(['camera'])).toEqual({ camera: 'unavailable' });
    expect(mockCheckMultiple).not.toHaveBeenCalled();
  });

  it('returns unavailable from batch requests on unsupported platforms', async () => {
    jest.replaceProperty(Platform, 'OS', 'windows');

    expect(await requestDevicePermissions(['camera'])).toEqual({
      allGranted: false,
      statuses: { camera: 'unavailable' },
    });
    expect(mockRequestMultiple).not.toHaveBeenCalled();
  });

  it('returns an empty result for empty checks', async () => {
    expect(await checkMultiple([])).toEqual({});
    expect(mockCheckMultiple).not.toHaveBeenCalled();
  });

  it('returns an empty granted result for empty batch requests', async () => {
    expect(await requestDevicePermissions([])).toEqual({
      allGranted: true,
      statuses: {},
    });
    expect(mockRequestMultiple).not.toHaveBeenCalled();
  });

  it('propagates checkMultiple rejections unchanged', async () => {
    const error = new Error('Native permission operation failed');
    mockCheckMultiple.mockRejectedValueOnce(error);

    await expect(checkMultiple(['camera'])).rejects.toBe(error);
  });

  it('propagates request rejections unchanged', async () => {
    const error = new Error('Native permission operation failed');
    mockRequest.mockRejectedValueOnce(error);

    await expect(request('camera')).rejects.toBe(error);
  });

  it('propagates batch request rejections unchanged', async () => {
    const error = new Error('Native permission operation failed');
    mockRequestMultiple.mockRejectedValueOnce(error);

    await expect(requestDevicePermissions(['camera'])).rejects.toBe(error);
  });
});
