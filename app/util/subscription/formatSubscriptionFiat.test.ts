import I18n from '../../../locales/i18n';
import { selectCurrentCurrency } from '../../selectors/currencyRateController';
import { formatSubscriptionFiat } from './formatSubscriptionFiat';

jest.mock('../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

describe('formatSubscriptionFiat', () => {
  const originalLocale = I18n.locale;

  beforeEach(() => {
    mockSelectCurrentCurrency.mockReset();
  });

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('formats a USD amount with two fraction digits for en-US', () => {
    I18n.locale = 'en-US';

    const result = formatSubscriptionFiat(4.99, 'usd');

    expect(result).toBe('$4.99');
  });

  it('returns a plain fallback when Intl rejects the currency', () => {
    I18n.locale = 'en-US';

    const result = formatSubscriptionFiat(10, 'not-a-currency');

    expect(result).toBe('10 NOT-A-CURRENCY');
  });

  it.each([
    ['en-US', 8, 'usd', '$8.00'],
    ['en-US', 8, 'cad', '$8.00'],
    ['en-US', 1200, 'jpy', '¥1,200.00'],
    ['de-DE', 7.99, 'eur', '7,99\u00a0€'],
    ['es-MX', 1234.5, 'usd', '$1,234.50'],
    ['fa-IR', 1234.5, 'usd', '$1,234.50'],
  ] as const)(
    'formats %s %s %s as %s',
    (locale, amount, currency, expected) => {
      I18n.locale = locale;

      const result = formatSubscriptionFiat(amount, currency);

      expect(result).toBe(expected);
    },
  );

  it.each([
    ['cad', 4.99, 'usd', 'US$4.99'],
    ['cad', 4.99, 'cad', '$4.99'],
    ['usd', 4.99, 'usd', '$4.99'],
    ['usd', 4.99, 'cad', 'CA$4.99'],
  ] as const)(
    'formats for a %s user: %s %s is %s',
    (userCurrency, amount, currency, expected) => {
      I18n.locale = 'en-US';
      mockSelectCurrentCurrency.mockReturnValue(userCurrency);

      const result = formatSubscriptionFiat(amount, currency);

      expect(result).toBe(expected);
    },
  );

  it('keeps the currency code for a four-letter code', () => {
    I18n.locale = 'en-US';

    const result = formatSubscriptionFiat(8, 'usdc');

    expect(result).toBe('8 USDC');
  });

  it('returns an empty string for a non-finite amount', () => {
    expect(formatSubscriptionFiat(NaN, 'usd')).toBe('');
    expect(formatSubscriptionFiat(Infinity, 'usd')).toBe('');
  });

  it('returns the amount and currency code when Intl throws', () => {
    I18n.locale = 'en-US';
    const numberFormat = jest
      .spyOn(Intl, 'NumberFormat')
      .mockImplementation(() => {
        throw new TypeError('Intl failure');
      });

    const result = formatSubscriptionFiat(8, 'chf');

    numberFormat.mockRestore();
    expect(result).toBe('8 CHF');
  });
});
