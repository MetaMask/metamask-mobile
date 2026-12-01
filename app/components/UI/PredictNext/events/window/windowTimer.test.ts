import { formatWindowTimer } from './windowTimer';

describe('formatWindowTimer', () => {
  it.each([
    [258_000, '04:18'],
    [15 * 60 * 1000, '15:00'],
    [59_001, '01:00'],
    [5_000, '00:05'],
    [1, '00:01'],
    [0, '00:00'],
    [-3_000, '00:00'],
  ])('shows %d ms as %s', (remainingMs, expected) => {
    expect(formatWindowTimer(remainingMs)).toBe(expected);
  });

  it.each([undefined, Number.NaN])('shows dashes for %s', (remainingMs) => {
    expect(formatWindowTimer(remainingMs)).toBe('--:--');
  });
});
