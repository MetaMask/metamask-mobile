import { formatBalanceAtPrice, formatSignedPercent } from './liveBalanceFormat';

jest.mock('../../../hooks/useFormatters', () => ({
  getLocaleLanguageCode: () => 'en-US',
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
});
