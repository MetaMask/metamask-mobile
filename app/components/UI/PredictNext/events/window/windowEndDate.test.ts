import { formatWindowEnd } from './windowEndDate';

const CLOSES_AT = '2026-11-26T23:15:00.000Z';

describe('formatWindowEnd', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-30T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('writes the month, the day and the end time, with either joiner', () => {
    const text = formatWindowEnd(CLOSES_AT);

    expect(text).toMatch(/^November 26(,| at) \d{1,2}:15\s?(AM|PM)$/u);
  });

  it('follows the device time zone, not the backend one', () => {
    const hour = new Date(CLOSES_AT).getHours() % 12 || 12;

    expect(formatWindowEnd(CLOSES_AT)).toMatch(
      new RegExp(`\\b${hour}:15\\b`, 'u'),
    );
  });

  it('leaves the year out for a close in the current year', () => {
    expect(formatWindowEnd(CLOSES_AT)).not.toContain('2026');
  });

  it('names the year for a close in another year', () => {
    expect(formatWindowEnd('2025-06-15T12:15:00.000Z')).toContain('2025');
    expect(formatWindowEnd('2027-06-15T12:15:00.000Z')).toContain('2027');
  });

  it('is undefined for a value that is not a date', () => {
    expect(formatWindowEnd('soon')).toBeUndefined();
  });
});
