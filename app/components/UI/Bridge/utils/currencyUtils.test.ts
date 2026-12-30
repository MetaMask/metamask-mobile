import I18n from '../../../../../locales/i18n';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import {
  formatCurrency,
  formatMinimumReceived,
  formatTokenAmount,
  getCurrencySymbol,
  getFiatPriceDecimals,
} from './currencyUtils';

jest.mock('../../../../../locales/i18n', () => ({
  locale: 'en-US',
  translations: { en: {}, de: {} },
}));

jest.mock('../../../../selectors/currencyRateController', () => ({
  selectCurrentCurrency: jest.fn(),
}));

const mockSelectCurrentCurrency = jest.mocked(selectCurrentCurrency);

describe('getFiatPriceDecimals', () => {
  it.each([4321.5, 12.34, 1, 1.0001, '2200.5'])(
    'returns two decimals for a price of %s',
    (price) => {
      const result = getFiatPriceDecimals(price);

      expect(result).toBe(2);
    },
  );

  it.each([
    { price: 0.99, expected: 4 },
    { price: 0.103, expected: 4 },
    { price: 0.0196, expected: 5 },
    { price: 0.004, expected: 6 },
    { price: 0.00000422, expected: 9 },
    { price: 0.0000039998, expected: 9 },
    { price: '0.0000042', expected: 9 },
  ])(
    'returns $expected decimals for a sub-dollar price of $price',
    ({ price, expected }) => {
      const result = getFiatPriceDecimals(price);

      expect(result).toBe(expected);
    },
  );

  it.each([undefined, 0, -1, NaN, Infinity])(
    'returns two decimals for an unusable price of %s',
    (price) => {
      const result = getFiatPriceDecimals(price);

      expect(result).toBe(2);
    },
  );
});

const setLocale = (locale: string) => {
  (I18n as { locale: string }).locale = locale;
};

describe('formatCurrency', () => {
  afterEach(() => {
    setLocale('en-US');
    mockSelectCurrentCurrency.mockReset();
  });

  it.each([
    { amount: 100, currency: 'USD', expected: '$100.00' },
    { amount: '50', currency: 'EUR', expected: '€50.00' },
    { amount: '123.45', currency: 'USD', expected: '$123.45' },
    { amount: 0, currency: 'USD', expected: '$0.00' },
    { amount: -25, currency: 'USD', expected: '-$25.00' },
    { amount: 1000000, currency: 'USD', expected: '$1,000,000.00' },
    { amount: 75, currency: 'GBP', expected: '£75.00' },
    { amount: 1000, currency: 'JPY', expected: '¥1,000' },
    { amount: '00100', currency: 'USD', expected: '$100.00' },
    { amount: '100.50000', currency: 'USD', expected: '$100.50' },
    { amount: '0.0', currency: 'USD', expected: '$0.00' },
  ])(
    'formats $amount $currency as $expected',
    ({ amount, currency, expected }) => {
      const result = formatCurrency(amount, currency);

      expect(result).toBe(expected);
    },
  );

  it('keeps the long symbol for a currency that shares the dollar sign', () => {
    mockSelectCurrentCurrency.mockReturnValue('usd');

    const result = formatCurrency(100, 'CAD');

    expect(result).toBe('CA$100.00');
  });

  it('shows the short symbol for the user currency', () => {
    mockSelectCurrentCurrency.mockReturnValue('cad');

    const result = formatCurrency(100, 'CAD');

    expect(result).toBe('$100.00');
  });

  it('names the dollar when the user currency is not USD', () => {
    mockSelectCurrentCurrency.mockReturnValue('cad');

    const result = formatCurrency(100, 'USD');

    expect(result).toBe('US$100.00');
  });

  it('uses USD when the currency is an empty string', () => {
    const result = formatCurrency(100, '');

    expect(result).toBe('$100.00');
  });

  it('applies custom fraction digits', () => {
    const result = formatCurrency(1234.5678, 'USD', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4,
    });

    expect(result).toBe('$1,234.5678');
  });

  it('applies a custom currencyDisplay option', () => {
    const result = formatCurrency(100, 'USD', { currencyDisplay: 'code' });

    expect(result).toBe('USD\u00a0100.00');
  });

  it('formats in the app language', () => {
    setLocale('de-DE');

    const result = formatCurrency(1234.5, 'EUR');

    expect(result).toBe('1.234,50\u00a0€');
  });

  it.each(['abc123', NaN, Infinity])(
    'returns a placeholder for an amount of %s',
    (amount) => {
      const result = formatCurrency(amount, 'USD');

      expect(result).toBe('--');
    },
  );

  it('formats an unknown currency code as a plain number', () => {
    const result = formatCurrency(100, 'NOT_A_CURRENCY');

    expect(result).toBe('100.00');
  });
});

describe('formatMinimumReceived', () => {
  afterEach(() => {
    setLocale('en-US');
  });

  it('floors to eight decimals instead of rounding up', () => {
    const result = formatMinimumReceived(0.012579999);

    expect(result).toBe('0.01257999');
  });

  it('floors to eight significant digits instead of rounding up', () => {
    const result = formatMinimumReceived('1234.56789999');

    expect(result).toBe('1,234.5678');
  });

  it('floors a large amount to a whole number instead of rounding up', () => {
    const result = formatMinimumReceived('99999999.95');

    expect(result).toBe('99,999,999');
  });

  it('keeps every whole-number digit of a very large amount', () => {
    const result = formatMinimumReceived('123456789.12');

    expect(result).toBe('123,456,789');
  });

  it('parses string amounts', () => {
    const result = formatMinimumReceived('1.2345');

    expect(result).toBe('1.2345');
  });

  it('returns "0" for invalid input', () => {
    const result = formatMinimumReceived('not-a-number');

    expect(result).toBe('0');
  });

  it('formats in the app language', () => {
    setLocale('de-DE');

    const result = formatMinimumReceived(1234.5);

    expect(result).toBe('1.234,5');
  });
});

describe('formatTokenAmount', () => {
  afterEach(() => {
    setLocale('en-US');
  });

  it.each([
    { amount: '1234.56789999', expected: '1,234.5679' },
    { amount: 0.123456789, expected: '0.12345679' },
    { amount: 0.999999999, expected: '1' },
    { amount: '99999999.95', expected: '100,000,000' },
    { amount: '123456789.12', expected: '123,456,789' },
    { amount: 0.5, expected: '0.5' },
    { amount: 'not-a-number', expected: '0' },
  ])('formats $amount as $expected', ({ amount, expected }) => {
    const result = formatTokenAmount(amount);

    expect(result).toBe(expected);
  });

  it('formats in the app language', () => {
    setLocale('de-DE');

    const result = formatTokenAmount(1234.5);

    expect(result).toBe('1.234,5');
  });
});

describe('getCurrencySymbol', () => {
  afterEach(() => {
    setLocale('en-US');
  });

  it.each([
    { currency: 'USD', expected: '$' },
    { currency: 'eur', expected: '€' },
    { currency: '', expected: '$' },
    { currency: 'NOT_A_CURRENCY', expected: 'NOT_A_CURRENCY' },
  ])('returns $expected for $currency', ({ currency, expected }) => {
    const result = getCurrencySymbol(currency);

    expect(result).toBe(expected);
  });

  it('matches the symbol formatCurrency prints for a regional locale', () => {
    setLocale('en-CA');

    const symbol = getCurrencySymbol('CAD');

    expect(formatCurrency(100, 'CAD')).toBe(`${symbol}100.00`);
  });
});
