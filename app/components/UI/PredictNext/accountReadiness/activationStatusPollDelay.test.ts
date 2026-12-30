import { activationStatusPollDelayMs } from './activationStatusPollDelay';

describe('activationStatusPollDelayMs', () => {
  it.each([
    [0, 5_000],
    [11, 5_000],
    [12, 15_000],
    [35, 15_000],
    [36, 30_000],
    [500, 30_000],
  ])('waits the decision pace after %i reads (%i ms)', (reads, expected) => {
    expect(activationStatusPollDelayMs(reads, 'WIFI')).toBe(expected);
  });

  it('doubles each step on a slow cellular link', () => {
    expect(activationStatusPollDelayMs(0, 'SLOW_CELLULAR')).toBe(10_000);
    expect(activationStatusPollDelayMs(12, 'SLOW_CELLULAR')).toBe(30_000);
    expect(activationStatusPollDelayMs(36, 'SLOW_CELLULAR')).toBe(60_000);
  });

  it.each([null, 'FAST_CELLULAR'] as const)(
    'keeps the default pace on %s',
    (tier) => {
      expect(activationStatusPollDelayMs(0, tier)).toBe(5_000);
    },
  );
});
