jest.mock('../../../locales/i18n', () => ({
  __esModule: true,
  default: {
    locale: 'en',
    translations: { de: {}, en: {}, es: {}, fr: {}, zh: {} },
  },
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
import { getAppLocale, useFormatters } from './useFormatters';
import I18n from '../../../locales/i18n';
import { getLocales } from 'expo-localization';
import { AppState } from 'react-native';

const mockI18n = jest.mocked(I18n);
const mockGetLocales = jest.mocked(getLocales);

const getOnAppStateChange = () =>
  jest
    .mocked(AppState.addEventListener)
    .mock.calls.find(([type]) => type === 'change')?.[1];

function makeLocale(tag: string) {
  return {
    languageTag: tag,
    languageCode: tag.split('-')[0],
    languageScriptCode: null,
    regionCode: tag.split('-')[1] || null,
    languageRegionCode: tag.split('-')[1] || null,
    textDirection: 'ltr' as const,
    digitGroupingSeparator: ',',
    decimalSeparator: '.',
    measurementSystem: 'metric' as const,
    currencyCode: null,
    currencySymbol: null,
    languageCurrencyCode: null,
    languageCurrencySymbol: null,
    temperatureUnit: 'celsius' as const,
  };
}

describe('useFormatters', () => {
  beforeEach(() => {
    mockI18n.locale = 'en';
    mockGetLocales.mockReturnValue([makeLocale('en-US')]);
    // Clear the cached device region
    getOnAppStateChange()?.('active');
  });

  it('updates a mounted hook when the device region changes', () => {
    const { result } = renderHook(() => useFormatters());

    mockGetLocales.mockReturnValue([makeLocale('en-DE')]);
    const onAppStateChange = getOnAppStateChange();
    expect(onAppStateChange).toBeDefined();
    act(() => onAppStateChange?.('active'));

    expect(result.current.formatNumber(1234.5)).toBe('1.234,5');
  });

  it.each([
    ['en-US', '$100.00'],
    ['en-CA', 'US$100.00'],
  ])('formats USD with a %s device region as %s', (tag, expected) => {
    mockGetLocales.mockReturnValue([makeLocale(tag)]);
    const { result } = renderHook(() => useFormatters());

    expect(result.current.formatCurrency(100, 'USD')).toBe(expected);
  });

  describe('getAppLocale', () => {
    it.each([
      ['de-DE', 'de-DE'],
      ['en-GB', 'en-GB'],
      ['fa-IR', 'en'],
      ['ar', 'en'],
    ])('returns %s as %s', (locale, expected) => {
      mockI18n.locale = locale;

      expect(getAppLocale()).toBe(expected);
    });

    it('formats in English when the app has no translation for the device language', () => {
      mockI18n.locale = 'fa-IR';
      const { result } = renderHook(() => useFormatters());

      expect(result.current.formatCurrency(1234.5, 'USD')).toBe('$1,234.50');
    });
  });
});
