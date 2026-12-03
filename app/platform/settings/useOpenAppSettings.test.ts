import { renderHook } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { useOpenAppSettings } from '.';

describe('useOpenAppSettings', () => {
  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('keeps callback identity stable across renders without opening settings', () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    const { result, rerender } = renderHook(useOpenAppSettings);
    const initialCallback = result.current;

    rerender({});

    expect(result.current).toBe(initialCallback);
    expect(openSettings).not.toHaveBeenCalled();
  });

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
      const { result } = renderHook(useOpenAppSettings);

      const opened = await result.current();

      expect(opened).toBe(expected);
      expect(openSettings).toHaveBeenCalledTimes(1);
    },
  );
});
