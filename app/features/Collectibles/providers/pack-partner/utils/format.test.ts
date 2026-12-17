import { formatUsdcAmount, parseBaseUnits, parseUsdcAmount } from './format';

describe('parseBaseUnits', () => {
  it.each([
    ['42000000', 42_000_000n],
    ['-1500000', -1_500_000n],
    ['4.2', 0n],
    [undefined, 0n],
  ])('parses %p as %p', (amount, expected) => {
    const result = parseBaseUnits(amount);

    expect(result).toBe(expected);
  });
});

describe('parseUsdcAmount', () => {
  it.each([
    [50, 50_000_000n],
    ['42.5', 42_500_000n],
    ['0.000001', 1n],
    ['1.1234567', 1_123_456n],
    ['1e-6', 1n],
    [9e-7, 0n],
    ['9007199254740993.000001', 9_007_199_254_740_993_000_001n],
  ])('converts %p to %p without rounding up', (amount, expected) => {
    const result = parseUsdcAmount(amount);

    expect(result).toBe(expected);
  });

  it.each([undefined, '-3', 'abc', '', Number.NaN, Number.POSITIVE_INFINITY])(
    'returns zero for %p',
    (amount) => {
      const result = parseUsdcAmount(amount);

      expect(result).toBe(0n);
    },
  );
});

describe('formatUsdcAmount', () => {
  it.each([
    ['42500000', '42.50'],
    ['50000000', '50.00'],
    ['1', '0.000001'],
    ['1234567', '1.234567'],
    ['0', '0.00'],
    ['280000000000', '280000.00'],
  ])('formats %s base units as %s', (baseUnits, expected) => {
    expect(formatUsdcAmount(baseUnits)).toBe(expected);
  });

  it('formats bigint base units', () => {
    expect(formatUsdcAmount(162000000n)).toBe('162.00');
  });

  it('formats negative amounts', () => {
    expect(formatUsdcAmount(-1500000n)).toBe('-1.50');
  });

  it('returns zero for malformed input', () => {
    expect(formatUsdcAmount('12.5')).toBe('0.00');
  });
});
