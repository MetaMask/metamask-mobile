import I18n from '../../../../../locales/i18n';
import {
  formatCompactFiat,
  formatCompactNumber,
  formatPercent,
  formatTaxPair,
} from './statBarFormat';

describe('statBarFormat', () => {
  const originalLocale = I18n.locale;

  afterEach(() => {
    I18n.locale = originalLocale;
  });

  describe('in English', () => {
    it.each([
      [12_400_000, '12.4M'],
      [560_000, '560K'],
      [1_250, '1.25K'],
      [532.4, '532'],
    ])('formats the count %d as %s', (value, expected) => {
      expect(formatCompactNumber(value)).toBe(expected);
    });

    it('formats amounts with the currency symbol', () => {
      expect(formatCompactFiat(4_480_000, 'USD')).toBe('$4.48M');
      expect(formatCompactFiat(532.5, 'USD')).toBe('$532.50');
    });

    it('formats percentages with fixed decimals', () => {
      expect(formatPercent(18.42, 1)).toBe('18.4%');
      expect(formatPercent(38.3, 2)).toBe('38.30%');
    });

    it('drops the decimal from whole-number taxes', () => {
      expect(formatTaxPair(0, 2.5)).toBe('0% / 2.5%');
    });

    it('shows a tax too small to round as <0.1% so it never reads as fee-free', () => {
      expect(formatTaxPair(0.04, 0.05)).toBe('<0.1% / 0.1%');
    });
  });

  describe('in German', () => {
    beforeEach(() => {
      I18n.locale = 'de';
    });

    it('uses German separators and suffixes', () => {
      expect(formatCompactNumber(12_400_000)).toBe('12,4 Mio.');
      expect(formatCompactFiat(22_100_000, 'EUR')).toBe('22,1 Mio. €');
      expect(formatCompactFiat(532.5, 'EUR')).toBe('532,50 €');
    });

    it('puts a space before the percent sign', () => {
      expect(formatPercent(18.42, 1)).toBe('18,4 %');
      expect(formatTaxPair(0, 2.5)).toBe('0 % / 2,5 %');
      expect(formatTaxPair(0.04, 0)).toBe('<0,1 % / 0 %');
    });
  });

  it('returns null for a missing value', () => {
    expect(formatCompactNumber(null)).toBeNull();
    expect(formatCompactFiat(undefined, 'USD')).toBeNull();
    expect(formatPercent(Number.NaN, 1)).toBeNull();
    expect(formatTaxPair(1, null)).toBeNull();
  });
});
