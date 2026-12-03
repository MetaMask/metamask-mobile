import { formatUsd } from './format';

describe('formatUsd', () => {
  it('formats whole values without cents', () => {
    expect(formatUsd(1234)).toBe('$1,234');
  });

  it('formats fractional values with cents', () => {
    expect(formatUsd(45.5)).toBe('$45.50');
  });
});
