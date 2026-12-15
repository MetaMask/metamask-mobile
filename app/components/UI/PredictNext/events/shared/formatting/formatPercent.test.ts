import { formatPercent, formatPercentValue } from './formatPercent';

describe('formatPercent', () => {
  it('rounds a whole percent', () => {
    expect(formatPercent(42.4)).toBe('42%');
  });

  it('keeps sub-1 and above-99 percents open', () => {
    expect(formatPercent(0.3)).toBe('<1%');
    expect(formatPercent(99.9)).toBe('>99%');
  });

  it('keeps the whole-number boundaries as whole percents', () => {
    expect(formatPercent(1)).toBe('1%');
    expect(formatPercent(99)).toBe('99%');
  });

  it('omits a missing percent', () => {
    expect(formatPercent()).toBeUndefined();
  });
});

describe('formatPercentValue', () => {
  it('returns the percent without its unit', () => {
    expect(formatPercentValue(42.4)).toBe('42');
    expect(formatPercentValue(0.3)).toBe('<1');
    expect(formatPercentValue(99.9)).toBe('>99');
  });
});
