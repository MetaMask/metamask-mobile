import {
  formatSpokenTimeLeft,
  formatSpokenTimeUntil,
  formatWindowTimer,
} from './windowTimer';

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

describe('formatSpokenTimeLeft', () => {
  it.each([
    [14 * 60_000 + 59_000, '14 minutes left'],
    [2 * 60_000, '2 minutes left'],
    [119_999, '1 minute left'],
    [60_001, '1 minute left'],
    [60_000, 'less than 1 minute left'],
    [1, 'less than 1 minute left'],
  ])('says %d ms as "%s"', (remainingMs, expected) => {
    expect(formatSpokenTimeLeft(remainingMs)).toBe(expected);
  });
});

describe('formatSpokenTimeUntil', () => {
  it.each([
    [4 * 60_000 + 30_000, '4 minutes'],
    [60_001, '1 minute'],
    [60_000, 'less than 1 minute'],
  ])('says %d ms as "%s"', (remainingMs, expected) => {
    expect(formatSpokenTimeUntil(remainingMs)).toBe(expected);
  });
});
