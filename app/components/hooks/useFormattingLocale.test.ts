jest.mock('../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en', translations: { en: {} } },
}));

jest.mock('expo-localization', () => ({ getLocales: jest.fn() }));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('8.25.0'),
}));

jest.mock('../../core/redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: () => ({
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                mobileRegionFormatting: {
                  enabled: true,
                  minimumVersion: '8.25.0',
                },
              },
            },
          },
        },
      }),
      subscribe: jest.fn(),
    },
  },
}));

import { act, renderHook } from '@testing-library/react-hooks';
import { getLocales, type Locale } from 'expo-localization';
import { AppState } from 'react-native';
import { useFormattingLocale } from './useFormattingLocale';

const mockGetLocales = jest.mocked(getLocales);

const getOnAppStateChange = () =>
  jest
    .mocked(AppState.addEventListener)
    .mock.calls.find(([type]) => type === 'change')?.[1];

const mockDeviceRegion = (regionCode: string) =>
  mockGetLocales.mockReturnValue([{ regionCode } as Locale]);

describe('useFormattingLocale', () => {
  beforeEach(() => {
    // Clear the cached device region
    getOnAppStateChange()?.('active');
  });

  it('combines app language with device region', () => {
    mockDeviceRegion('DE');

    const { result } = renderHook(() => useFormattingLocale());

    expect(result.current).toBe('en-DE');
  });

  it('updates when the device region changes', () => {
    mockDeviceRegion('DE');
    const { result } = renderHook(() => useFormattingLocale());

    mockDeviceRegion('CA');
    const onAppStateChange = getOnAppStateChange();
    expect(onAppStateChange).toBeDefined();
    act(() => onAppStateChange?.('active'));

    expect(result.current).toBe('en-CA');
  });
});
