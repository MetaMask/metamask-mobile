import {
  clearKalshiEmailCodeSent,
  getKalshiEmailCodeSentAt,
  markKalshiEmailCodeSent,
} from './kalshiEmailCodeSent';

describe('kalshiEmailCodeSent', () => {
  beforeEach(() => {
    clearKalshiEmailCodeSent();
  });

  it('starts without a code sent', () => {
    expect(getKalshiEmailCodeSentAt()).toBeUndefined();
  });

  it('remembers when a code was sent', () => {
    markKalshiEmailCodeSent(1_000);

    expect(getKalshiEmailCodeSentAt()).toBe(1_000);
  });

  it('uses the current time when none is given', () => {
    const before = Date.now();

    markKalshiEmailCodeSent();

    expect(getKalshiEmailCodeSentAt()).toBeGreaterThanOrEqual(before);
    expect(getKalshiEmailCodeSentAt()).toBeLessThanOrEqual(Date.now());
  });

  it('keeps only the latest send', () => {
    markKalshiEmailCodeSent(1_000);
    markKalshiEmailCodeSent(2_000);

    expect(getKalshiEmailCodeSentAt()).toBe(2_000);
  });

  it('forgets once cleared', () => {
    markKalshiEmailCodeSent(1_000);

    clearKalshiEmailCodeSent();

    expect(getKalshiEmailCodeSentAt()).toBeUndefined();
  });
});
