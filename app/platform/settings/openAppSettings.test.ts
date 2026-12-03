import { Linking } from 'react-native';
import { openAppSettings } from '.';

describe('openAppSettings', () => {
  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('opens app settings once per invocation and resolves to undefined', async () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);

    const first = openAppSettings();
    const second = openAppSettings();

    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    expect(openSettings).toHaveBeenCalledTimes(2);
  });

  it('preserves an asynchronous launch rejection', async () => {
    const error = new Error('Settings launch failed');
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockRejectedValue(error);

    const result = openAppSettings();

    await expect(result).rejects.toBe(error);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('converts a synchronous native throw into a promise rejection', async () => {
    const error = new Error('Settings launch threw');
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockImplementation(() => {
        throw error;
      });

    const result = openAppSettings();

    await expect(result).rejects.toBe(error);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });
});
