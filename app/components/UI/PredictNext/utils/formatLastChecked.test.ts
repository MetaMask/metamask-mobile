import { formatLastChecked } from './formatLastChecked';

const CHECKED_AT = 1_765_000_000_000;

describe('formatLastChecked', () => {
  it('says just now within the first minute', () => {
    expect(formatLastChecked(CHECKED_AT, CHECKED_AT)).toBe(
      'No update yet. Checked just now.',
    );
    expect(formatLastChecked(CHECKED_AT, CHECKED_AT + 59_999)).toBe(
      'No update yet. Checked just now.',
    );
  });

  it('counts whole minutes once a minute has passed', () => {
    expect(formatLastChecked(CHECKED_AT, CHECKED_AT + 60_000)).toBe(
      'No update yet. Checked 1 min ago.',
    );
    expect(formatLastChecked(CHECKED_AT, CHECKED_AT + 179_999)).toBe(
      'No update yet. Checked 2 min ago.',
    );
  });

  it('says just now when the clock moved backwards', () => {
    expect(formatLastChecked(CHECKED_AT, CHECKED_AT - 120_000)).toBe(
      'No update yet. Checked just now.',
    );
  });
});
