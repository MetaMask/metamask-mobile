import { getBuybackTimeLeft } from './buybackCountdown';

const HOUR = 60 * 60_000;
const MINUTE = 60_000;
const opened = Date.parse('2026-12-01T10:00:00.000Z');
const expiresAt = opened + 72 * HOUR;

describe('getBuybackTimeLeft', () => {
  it('shows 72 hours right after opening', () => {
    expect(getBuybackTimeLeft(expiresAt, opened)).toEqual({
      unit: 'hours',
      value: 72,
    });
  });

  it('drops to 71 hours exactly one hour after opening', () => {
    expect(getBuybackTimeLeft(expiresAt, opened + HOUR)).toEqual({
      unit: 'hours',
      value: 71,
    });
    expect(getBuybackTimeLeft(expiresAt, opened + HOUR - 1)).toEqual({
      unit: 'hours',
      value: 72,
    });
  });

  it('counts in minutes under one hour', () => {
    expect(getBuybackTimeLeft(expiresAt, expiresAt - 59 * MINUTE)).toEqual({
      unit: 'minutes',
      value: 59,
    });
    expect(getBuybackTimeLeft(expiresAt, expiresAt - 1)).toEqual({
      unit: 'minutes',
      value: 1,
    });
  });

  it('closes the window at the deadline instead of showing zero', () => {
    expect(getBuybackTimeLeft(expiresAt, expiresAt)).toBeNull();
    expect(getBuybackTimeLeft(expiresAt, expiresAt + MINUTE)).toBeNull();
  });
});
