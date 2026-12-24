import { BigNumber } from 'bignumber.js';
import I18n from '../../locales/i18n';
import { selectCurrentCurrency } from '../selectors/currencyRateController';
import formatFiat from './formatFiat';

jest.mock('../../locales/i18n', () => ({
  __esModule: true,
  default: {
    locale: 'en-US',
    translations: { de: {}, en: {}, es: {}, fr: {}, pt: {} },
  },
}));

jest.mock('../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

describe('formatFiat', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    I18n.locale = 'en-US';
    mockSelectCurrentCurrency.mockReset();
  });

  describe('standard formatting', () => {
    it('formats large fiat amounts correctly', () => {
      expect(
        formatFiat(new BigNumber('987543219876543219876.54321'), 'USD'),
      ).toBe('$987,543,219,876,543,219,876.54');
    });

    it('formats whole numbers without decimals', () => {
      expect(formatFiat(new BigNumber(1000), 'USD')).toBe('$1,000');
    });

    it('formats decimal amounts with two decimal places', () => {
      expect(formatFiat(new BigNumber(500.5), 'USD')).toBe('$500.50');
    });

    it('formats zero correctly', () => {
      expect(formatFiat(new BigNumber(0), 'USD')).toBe('$0');
    });
  });

  describe('pinned fraction digits', () => {
    it('keeps decimals on whole numbers when fraction digits are pinned', () => {
      expect(formatFiat(new BigNumber(1), 'USD', 2)).toBe('$1.00');
      expect(formatFiat(new BigNumber(1000), 'USD', 2)).toBe('$1,000.00');
      expect(formatFiat(new BigNumber(0), 'USD', 2)).toBe('$0.00');
    });

    it('rounds longer decimals down to the pinned digits', () => {
      expect(formatFiat(new BigNumber('1.0021'), 'USD', 2)).toBe('$1.00');
    });

    it('pins digits for currencies that default to zero decimals', () => {
      expect(formatFiat(new BigNumber(1), 'JPY', 2)).toBe('¥1.00');
    });

    it('leaves the value-driven default in place when not pinned', () => {
      expect(formatFiat(new BigNumber(1), 'USD')).toBe('$1');
    });
  });

  describe('small amount handling', () => {
    it('displays "<$0.01" for amounts less than 0.01', () => {
      expect(formatFiat(new BigNumber(0.005), 'USD')).toBe('<$0.01');
      expect(formatFiat(new BigNumber(0.0049), 'USD')).toBe('<$0.01');
    });

    it('does not display "<" prefix for exactly 0.01', () => {
      expect(formatFiat(new BigNumber(0.01), 'USD')).toBe('$0.01');
    });

    it('does not display "<" prefix for amounts greater than 0.01', () => {
      expect(formatFiat(new BigNumber(0.02), 'USD')).toBe('$0.02');
    });
  });

  describe('currency handling', () => {
    it('formats EUR correctly', () => {
      I18n.locale = 'fr-FR';

      expect(formatFiat(new BigNumber(1000), 'EUR')).toContain('1');
      expect(formatFiat(new BigNumber(1000), 'EUR')).toContain('000');
    });

    it('formats GBP correctly', () => {
      I18n.locale = 'en-GB';

      expect(formatFiat(new BigNumber(1000), 'GBP')).toBe('£1,000');
      expect(formatFiat(new BigNumber(500.5), 'GBP')).toBe('£500.50');
      expect(formatFiat(new BigNumber(0), 'GBP')).toBe('£0');
    });

    it('gracefully handles unknown currencies by returning amount followed by currency code', () => {
      expect(
        formatFiat(new BigNumber('98754321987654321987654321'), 'storj'),
      ).toBe('98754321987654321987654321 storj');
      expect(formatFiat(new BigNumber(1000), 'storj')).toBe('1000 storj');
      expect(formatFiat(new BigNumber(500.5), 'storj')).toBe('500.5 storj');
      expect(formatFiat(new BigNumber(0), 'storj')).toBe('0 storj');
    });

    it('removes "US$" prefix and replaces with "$"', () => {
      const result = formatFiat(new BigNumber(1000), 'USD');
      expect(result).not.toContain('US$');
      expect(result).toBe('$1,000');
    });
  });

  describe('USD symbol placement', () => {
    it.each([
      ['de-DE', 13.82, 'USD', '$13,82'],
      ['fr-FR', 13.82, 'USD', '$13,82'],
      ['de-DE', 1234567.89, 'USD', '$1.234.567,89'],
      ['de-DE', -13.82, 'USD', '-$13,82'],
      ['de-DE', 0, 'USD', '$0'],
      ['de-DE', 0.004, 'USD', '<$0,01'],
      ['de-DE', 13.82, 'EUR', '13,82\u00a0€'],
      ['pt-BR', 10.35, 'USD', '$10,35'],
      ['pt-BR', -1.26, 'USD', '-$1,26'],
      ['pt-BR', 13.82, 'EUR', '€\u00a013,82'],
      ['en-US', 13.82, 'USD', '$13.82'],
      ['en-US', -13.82, 'USD', '-$13.82'],
    ] as const)(
      'formats %s amount %s in %s as %s',
      (locale, amount, currency, expected) => {
        I18n.locale = locale;

        expect(formatFiat(new BigNumber(amount), currency)).toBe(expected);
      },
    );
  });

  describe('user currency', () => {
    it.each([
      ['en-US', 'cad', 13.82, 'USD', 'US$13.82'],
      ['en-US', 'cad', -13.82, 'USD', '-US$13.82'],
      ['en-US', 'cad', 0.004, 'USD', '<US$0.01'],
      ['en-US', 'cad', 13.82, 'CAD', '$13.82'],
      ['en-US', 'aud', 1000, 'USD', 'US$1,000'],
      ['de-DE', 'eur', 13.82, 'USD', 'US$13,82'],
      ['de-DE', 'eur', 13.82, 'EUR', '13,82\u00a0€'],
      ['en-US', 'usd', 13.82, 'USD', '$13.82'],
      ['en-US', 'usd', 12, 'CAD', 'CA$12'],
    ] as const)(
      'formats in %s for a %s user: %s %s is %s',
      (locale, userCurrency, amount, currency, expected) => {
        I18n.locale = locale;
        mockSelectCurrentCurrency.mockReturnValue(userCurrency);

        const result = formatFiat(new BigNumber(amount), currency);

        expect(result).toBe(expected);
      },
    );
  });

  describe('shared formatter parity', () => {
    it.each([
      ['en-US', '12', 'CAD', undefined, '$12'],
      ['en-US', '1200', 'JPY', undefined, '¥1,200'],
      ['de-DE', '12', 'EUR', undefined, '12\u00a0€'],
      ['de-DE', '1234.5', 'EUR', undefined, '1.234,50\u00a0€'],
      ['de-DE', '0.004', 'EUR', undefined, '<0,01\u00a0€'],
      ['en-US', '0.004', 'USD', 2, '<$0.01'],
      ['en-US', '3', 'usd', undefined, '$3'],
      ['es-MX', '1234.5', 'USD', undefined, '$1,234.50'],
      ['en-IN', '123456.5', 'USD', undefined, '$1,23,456.50'],
      // No Persian translation, so numbers fall back to English like the text.
      ['fa-IR', '1234.5', 'USD', undefined, '$1,234.50'],
    ] as const)(
      'formats %s %s %s (fraction digits: %s) as %s',
      (locale, amount, currency, fractionDigits, expected) => {
        I18n.locale = locale;

        const result = formatFiat(
          new BigNumber(amount),
          currency,
          fractionDigits,
        );

        expect(result).toBe(expected);
      },
    );

    it('keeps the currency code for codes Intl does not accept', () => {
      expect(formatFiat(new BigNumber(3), 'USDC')).toBe('3 USDC');
      expect(formatFiat(new BigNumber(0.004), 'USDC')).toBe('<0.01 USDC');
    });

    it('returns the bare amount when no currency is given', () => {
      expect(formatFiat(new BigNumber(1000))).toBe('1000');
      expect(formatFiat(new BigNumber(1000), '')).toBe('1000');
    });

    it('returns an empty string for a non-finite amount', () => {
      expect(formatFiat(new BigNumber('abc'), 'USD')).toBe('');
      expect(formatFiat(new BigNumber(Infinity), 'USD')).toBe('');
    });

    it('returns the amount and currency code when Intl throws', () => {
      const numberFormat = jest
        .spyOn(Intl, 'NumberFormat')
        .mockImplementation(() => {
          throw new TypeError('Intl failure');
        });

      const result = formatFiat(new BigNumber(12), 'CHF');

      numberFormat.mockRestore();
      expect(result).toBe('12 CHF');
    });
  });

  describe('edge cases', () => {
    it('handles very small non-zero amounts', () => {
      expect(formatFiat(new BigNumber(0.001), 'USD')).toBe('<$0.01');
      expect(formatFiat(new BigNumber(0.00001), 'USD')).toBe('<$0.01');
    });

    it('handles negative amounts', () => {
      expect(formatFiat(new BigNumber(-1000), 'USD')).toBe('-$1,000');
      expect(formatFiat(new BigNumber(-500.5), 'USD')).toBe('-$500.50');
    });

    it('displays "<$0.01" for very small negative amounts', () => {
      expect(formatFiat(new BigNumber(-0.004), 'USD')).toBe('<$0.01');
    });

    it('handles amounts with many decimal places', () => {
      expect(formatFiat(new BigNumber(123.456789), 'USD')).toBe('$123.46');
    });
  });

  describe('locale variations', () => {
    it('respects locale formatting for en-US', () => {
      I18n.locale = 'en-US';
      expect(formatFiat(new BigNumber(1234567.89), 'USD')).toBe(
        '$1,234,567.89',
      );
    });

    it('respects locale formatting for de-DE', () => {
      I18n.locale = 'de-DE';
      const result = formatFiat(new BigNumber(1234567.89), 'EUR');
      // German locale uses different separators
      expect(result).toContain('1');
      expect(result).toContain('234');
      expect(result).toContain('567');
    });
  });
});
