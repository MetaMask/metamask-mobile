import { Linking } from 'react-native';
import { openAppSettings, tryOpenAppSettings } from '.';

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

describe('openAppSettings', () => {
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

describe('tryOpenAppSettings', () => {
  it.each([
    {
      outcome: 'succeeds',
      launch: async (): Promise<void> => Promise.resolve(),
      expected: true,
    },
    {
      outcome: 'rejects',
      launch: async (): Promise<void> => {
        throw new Error('Settings launch failed');
      },
      expected: false,
    },
    {
      outcome: 'throws synchronously',
      launch: (): never => {
        throw new Error('Settings launch threw');
      },
      expected: false,
    },
  ])(
    'resolves to $expected when the native launch $outcome',
    async ({ launch, expected }) => {
      const openSettings = jest
        .spyOn(Linking, 'openSettings')
        .mockImplementation(launch);

      const opened = await tryOpenAppSettings();

      expect(opened).toBe(expected);
      expect(openSettings).toHaveBeenCalledTimes(1);
    },
  );
});
