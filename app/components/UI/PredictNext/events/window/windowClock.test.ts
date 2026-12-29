import { getWindowTimeRemainingMs } from './windowClock';

const WINDOW = {
  startsAt: '2026-11-26T23:00:00.000Z',
  endsAt: '2026-11-26T23:15:00.000Z',
};

describe('getWindowTimeRemainingMs', () => {
  it('returns the time left until endsAt', () => {
    expect(
      getWindowTimeRemainingMs(
        { endsAt: '2026-01-01T00:05:01.000Z' },
        Date.UTC(2026, 0, 1, 0, 4, 0),
      ),
    ).toBe(61_000);
  });

  it('never returns less than 0', () => {
    expect(
      getWindowTimeRemainingMs(WINDOW, Date.parse(WINDOW.endsAt) + 5_000),
    ).toBe(0);
  });

  it('returns undefined when endsAt is missing or invalid', () => {
    expect(getWindowTimeRemainingMs({})).toBeUndefined();
    expect(getWindowTimeRemainingMs({ endsAt: 'nope' })).toBeUndefined();
  });
});
