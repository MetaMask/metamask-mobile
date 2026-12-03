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

  it('resolves to true when settings opens', async () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue(undefined);
    const { result } = renderHook(useOpenAppSettings);

    const opened = await result.current();

    expect(opened).toBe(true);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('resolves to false when the native launch rejects', async () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockRejectedValue(new Error('Settings launch failed'));
    const { result } = renderHook(useOpenAppSettings);

    const opened = await result.current();

    expect(opened).toBe(false);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });

  it('resolves to false when the native launch throws synchronously', async () => {
    const openSettings = jest
      .spyOn(Linking, 'openSettings')
      .mockImplementation(() => {
        throw new Error('Settings launch threw');
      });
    const { result } = renderHook(useOpenAppSettings);

    const opened = await result.current();

    expect(opened).toBe(false);
    expect(openSettings).toHaveBeenCalledTimes(1);
  });
});
