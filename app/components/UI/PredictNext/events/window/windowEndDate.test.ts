import { formatWindowEnd } from './windowEndDate';

describe('formatWindowEnd', () => {
  it('writes the month, the day and the end time', () => {
    const text = formatWindowEnd('2026-11-26T23:15:00.000Z');

    expect(text).toMatch(/^November 26(,| at) \d{1,2}:15\s?(AM|PM)$/u);
  });

  it('follows the device time zone, not the backend one', () => {
    const closesAt = '2026-11-26T23:15:00.000Z';
    const local = new Date(closesAt);

    expect(formatWindowEnd(closesAt)).toContain(
      String(local.getHours() % 12 || 12),
    );
  });

  it('is undefined for a value that is not a date', () => {
    expect(formatWindowEnd('soon')).toBeUndefined();
  });
});
