import { act, renderHook } from '@testing-library/react-hooks';
import { getAppLocale, getFormatters, useFormatters } from './useFormatters';
import I18n from '../../../locales/i18n';
import { selectCurrentCurrency } from '../../selectors/currencyRateController';
import { store } from '../../store';

jest.mock('../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en', translations: { en: {}, de: {} } },
}));

jest.mock('../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

jest.mock('../../store', () => ({
  store: { getState: jest.fn(), subscribe: jest.fn(() => () => undefined) },
}));

const mockI18n = jest.mocked(I18n);
const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

describe('useFormatters', () => {
  beforeEach(() => {
    mockI18n.locale = 'en';
    mockSelectCurrentCurrency.mockReset();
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

  describe('user currency', () => {
    it.each([
      { userCurrency: 'cad', currency: 'CAD', expected: '$100.00' },
      { userCurrency: 'cad', currency: 'USD', expected: 'US$100.00' },
      { userCurrency: 'cad', currency: 'EUR', expected: '€100.00' },
      { userCurrency: 'usd', currency: 'USD', expected: '$100.00' },
      { userCurrency: 'usd', currency: 'CAD', expected: 'CA$100.00' },
      { userCurrency: 'ETH', currency: 'USD', expected: 'US$100.00' },
    ])(
      'formats 100 $currency as $expected for a $userCurrency user',
      ({ userCurrency, currency, expected }) => {
        mockSelectCurrentCurrency.mockReturnValue(userCurrency);
        const { result } = renderHook(() => useFormatters());

        const formatted = result.current.formatCurrency(100, currency);

        expect(formatted).toBe(expected);
      },
    );

    it('places the named symbol where the app language puts it', () => {
      mockI18n.locale = 'de';
      mockSelectCurrentCurrency.mockReturnValue('eur');

      const formatted = getFormatters().formatCurrency(100, 'USD');

      expect(formatted).toBe('100,00\u00a0US$');
    });

    it('keeps the display a call asks for', () => {
      mockSelectCurrentCurrency.mockReturnValue('cad');

      const formatted = getFormatters().formatCurrency(100, 'USD', {
        currencyDisplay: 'narrowSymbol',
      });

      expect(formatted).toBe('$100.00');
    });

    it('uses the short symbol when the store cannot be read', () => {
      mockSelectCurrentCurrency.mockImplementation(() => {
        throw new Error('store is not ready');
      });

      const formatted = getFormatters().formatCurrency(100, 'CAD');

      expect(formatted).toBe('$100.00');
    });

    it('returns the same formatters while the locale and currency stay the same', () => {
      mockSelectCurrentCurrency.mockReturnValue('cad');

      const first = getFormatters();
      const second = getFormatters();

      expect(second).toBe(first);
    });

    it('returns new formatters after the user changes currency', () => {
      mockSelectCurrentCurrency.mockReturnValue('cad');
      const before = getFormatters();
      mockSelectCurrentCurrency.mockReturnValue('usd');

      const after = getFormatters();

      expect(after).not.toBe(before);
      expect(after.formatCurrency(100, 'USD')).toBe('$100.00');
    });

    it('updates the symbol on its own when the user changes currency', () => {
      const listeners: (() => void)[] = [];
      jest.mocked(store.subscribe).mockImplementation((listener) => {
        listeners.push(listener);
        return () => undefined;
      });
      mockSelectCurrentCurrency.mockReturnValue('cad');
      const { result } = renderHook(() => useFormatters());
      expect(result.current.formatCurrency(100, 'USD')).toBe('US$100.00');

      mockSelectCurrentCurrency.mockReturnValue('usd');
      act(() => listeners.forEach((listener) => listener()));

      expect(result.current.formatCurrency(100, 'USD')).toBe('$100.00');
    });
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
