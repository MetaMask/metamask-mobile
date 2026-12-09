import I18n from '../../../../../locales/i18n';
import {
  formatCardRawBalance,
  formatCardTokenBalance,
} from './formatCardTokenBalance';

describe('formatCardTokenBalance', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('shows six decimals without grouping', () => {
    expect(formatCardTokenBalance(1234.56)).toBe('1234.560000');
  });

  it('adds the symbol when given', () => {
    expect(formatCardTokenBalance(1.5, 'USDC')).toBe('1.500000 USDC');
  });

  it('shows tiny balances to six decimals', () => {
    expect(formatCardTokenBalance(0.0000004, 'mUSD')).toBe('0.000000 mUSD');
    expect(formatCardTokenBalance(0.000123, 'mUSD')).toBe('0.000123 mUSD');
  });

  it('shows only the number when there is no symbol', () => {
    expect(formatCardTokenBalance(1.5, null)).toBe('1.500000');
    expect(formatCardTokenBalance(1.5, '')).toBe('1.500000');
  });

  it('shows zero for a balance that is not a number', () => {
    expect(formatCardTokenBalance(Number.NaN, 'USDC')).toBe('0.000000 USDC');
  });

  it('follows the app language', () => {
    I18n.locale = 'de';

    expect(formatCardTokenBalance(1234.56, 'EURe')).toBe('1234,560000 EURe');
  });
});

describe('formatCardRawBalance', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  it('keeps the decimals the balance arrived with', () => {
    expect(formatCardRawBalance('12.5', 'MUSD')).toBe('12.5 MUSD');
    expect(formatCardRawBalance('10.000000', 'MUSD')).toBe('10.000000 MUSD');
    expect(formatCardRawBalance('0.0001', 'MUSD')).toBe('0.0001 MUSD');
  });

  it('shows a value that is not a number as given', () => {
    expect(formatCardRawBalance('n/a', 'MUSD')).toBe('n/a MUSD');
  });

  it('shows a value a number cannot hold exactly as given', () => {
    expect(formatCardRawBalance('12.345678901234567891', 'MUSD')).toBe(
      '12.345678901234567891 MUSD',
    );
    expect(formatCardRawBalance('1e-7', 'MUSD')).toBe('1e-7 MUSD');
    expect(formatCardRawBalance('0.0000000000000000000001', 'MUSD')).toBe(
      '0.0000000000000000000001 MUSD',
    );
  });

  it('formats a balance the API sent as a number', () => {
    const balance = JSON.parse('12.5');

    expect(formatCardRawBalance(balance, 'MUSD')).toBe('12.5 MUSD');
  });

  it('shows a value with more than 20 decimals as given', () => {
    I18n.locale = 'de';

    expect(formatCardRawBalance('0.0000000000000000000001', 'MUSD')).toBe(
      '0.0000000000000000000001 MUSD',
    );
  });

  it('drops the space when there is no symbol', () => {
    expect(formatCardRawBalance('12.5', '')).toBe('12.5');
  });

  it('follows the app language', () => {
    I18n.locale = 'de';

    expect(formatCardRawBalance('1234.5', 'EUR')).toBe('1234,5 EUR');
  });
});
