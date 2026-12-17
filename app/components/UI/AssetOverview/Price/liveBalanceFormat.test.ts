import I18n from '../../../../../locales/i18n';
import { formatBalanceAtPrice, formatSignedPercent } from './liveBalanceFormat';

jest.mock('../../../hooks/useFormatters', () => ({
  ...jest.requireActual('../../../hooks/useFormatters'),
  getLocaleLanguageCode: (): string => 'en-US',
}));

describe('formatBalanceAtPrice', () => {
  it('multiplies the token amount by the unit price', () => {
    expect(formatBalanceAtPrice(0.00009, 2065.64, 'usd')).toBe('$0.19');
  });

  it('returns undefined when the unit price is missing', () => {
    expect(formatBalanceAtPrice(1, undefined, 'usd')).toBeUndefined();
    expect(formatBalanceAtPrice(1, 0, 'usd')).toBeUndefined();
  });

  it('returns undefined when the amount is missing', () => {
    expect(formatBalanceAtPrice(undefined, 10, 'usd')).toBeUndefined();
  });
});

describe('formatSignedPercent', () => {
  it('prefixes a positive change with a plus', () => {
    expect(formatSignedPercent(2.3)).toBe('+2.30%');
  });

  it('keeps the minus on a negative change', () => {
    expect(formatSignedPercent(-2.34)).toBe('-2.34%');
  });

  it('shows zero with a plus', () => {
    expect(formatSignedPercent(0)).toBe('+0.00%');
  });

  it('shows negative zero with a plus', () => {
    expect(formatSignedPercent(-0)).toBe('+0.00%');
  });

  it('shows changes too small to round as under 0.01%', () => {
    expect(formatSignedPercent(0.001)).toBe('+<0.01%');
    expect(formatSignedPercent(-0.001)).toBe('-<0.01%');
  });

  it('groups thousands', () => {
    expect(formatSignedPercent(1234.5)).toBe('+1,234.50%');
  });

  describe('in another app language', () => {
    const originalLocale = I18n.locale;

    afterEach(() => {
      I18n.locale = originalLocale;
    });

    it('uses its decimal separator and spacing', () => {
      I18n.locale = 'de';

      expect(formatSignedPercent(5.25)).toBe('+5,25\u00a0%');
    });
  });
});
