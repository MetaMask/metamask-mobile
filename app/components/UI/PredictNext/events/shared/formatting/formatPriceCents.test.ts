import type { PredictDecimal } from '../../../types';
import { formatPriceCents } from './formatPriceCents';

describe('formatPriceCents', () => {
  it.each([
    ['formats whole cents', '0.42', '42¢'],
    ['rounds half up without floating-point drift', '0.285', '29¢'],
    ['keeps the sub-cent bound open', '0.003', '<1¢'],
    ['keeps the near-one bound open', '0.999', '>99¢'],
    ['formats exact 1 as 100¢', '1', '100¢'],
  ])('%s', (_, price, expected) => {
    expect(formatPriceCents(price as PredictDecimal)).toBe(expected);
  });

  it.each([
    ['missing', undefined],
    ['negative', '-0.1'],
    ['above one', '1.5'],
  ])('omits a %s price', (_, price) => {
    expect(
      formatPriceCents(price as PredictDecimal | undefined),
    ).toBeUndefined();
  });
});
