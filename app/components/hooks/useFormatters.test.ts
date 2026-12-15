import { renderHook } from '@testing-library/react-hooks';
import { getAppLocale, useFormatters } from './useFormatters';
import I18n from '../../../locales/i18n';

jest.mock('../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en', translations: { en: {}, de: {} } },
}));

const mockI18n = jest.mocked(I18n);

describe('useFormatters', () => {
  beforeEach(() => {
    mockI18n.locale = 'en';
  });

  describe('formatCurrency', () => {
    const enLocales = ['en', 'en-US', 'en-GB', 'en-CA', 'en-AU', 'en-NZ'];
    const tests = [
      { value: 100, currency: 'USD', expected: '$100.00' },
      { value: 0.5, currency: 'USD', expected: '$0.50' },
      { value: 1234.56, currency: 'USD', expected: '$1,234.56' },
    ];
    const localeTestCases = enLocales.flatMap((locale) =>
      tests.map((testCase) => ({ ...testCase, locale })),
    );

    it.each(localeTestCases)(
      'returns $ prefix for $value $currency, never US$ (using locale $locale)',
      ({ value, currency, expected, locale }) => {
        mockI18n.locale = locale;
        const { result } = renderHook(() => useFormatters());

        const formatted = result.current.formatCurrency(value, currency);

        expect(formatted).toBe(expected);
        expect(formatted).not.toContain('US$');
      },
    );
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
