import type { PredictTimestamp } from '../../../types';
import { formatEventCardCloseDate } from './formatEventCardCloseDate';

const CLOSES_AT = '2028-07-15T12:00:00Z' as PredictTimestamp;

describe('formatEventCardCloseDate', () => {
  it('shows the close date', () => {
    const result = formatEventCardCloseDate({ closesAt: CLOSES_AT });

    expect(result).toBe('Closes Jul 2028');
  });

  it('returns undefined when the close date is missing', () => {
    const result = formatEventCardCloseDate({});

    expect(result).toBeUndefined();
  });

  it('returns undefined when the close date does not parse', () => {
    const result = formatEventCardCloseDate({
      closesAt: 'not-a-date' as PredictTimestamp,
    });

    expect(result).toBeUndefined();
  });
});
