import type { PredictDecimal } from '../../../types';
import { formatAskPricePercent } from './formatAskPricePercent';

describe('formatAskPricePercent', () => {
  it('formats an Ask Price as a percentage', () => {
    const result = formatAskPricePercent('0.42' as PredictDecimal);

    expect(result).toBe('42%');
  });

  it('formats an Ask Price that is not an exact binary float', () => {
    const result = formatAskPricePercent('0.58' as PredictDecimal);

    expect(result).toBe('58%');
  });

  it('displays a zero Ask Price', () => {
    const result = formatAskPricePercent('0' as PredictDecimal);

    expect(result).toBe('0%');
  });

  it('rounds an Ask Price to the nearest whole percent', () => {
    const result = formatAskPricePercent('0.285' as PredictDecimal);

    expect(result).toBe('29%');
  });

  it('keeps a sub-cent Ask Price above zero as "<1%"', () => {
    expect(formatAskPricePercent('0.003' as PredictDecimal)).toBe('<1%');
    expect(formatAskPricePercent('0.009' as PredictDecimal)).toBe('<1%');
  });

  it('keeps an Ask Price just below 1 as ">99%"', () => {
    expect(formatAskPricePercent('0.999' as PredictDecimal)).toBe('>99%');
    expect(formatAskPricePercent('0.995' as PredictDecimal)).toBe('>99%');
  });

  it('keeps the whole-number boundaries as whole percents', () => {
    expect(formatAskPricePercent('0.01' as PredictDecimal)).toBe('1%');
    expect(formatAskPricePercent('0.99' as PredictDecimal)).toBe('99%');
  });

  it('omits the empty-book Ask Price of 1', () => {
    expect(formatAskPricePercent('1' as PredictDecimal)).toBeUndefined();
  });

  it('omits an Ask Price above 1', () => {
    const result = formatAskPricePercent('1.5' as PredictDecimal);

    expect(result).toBeUndefined();
  });

  it('omits a missing Ask Price', () => {
    const result = formatAskPricePercent();

    expect(result).toBeUndefined();
  });

  it('omits a negative Ask Price', () => {
    const result = formatAskPricePercent('-0.42' as PredictDecimal);

    expect(result).toBeUndefined();
  });
});
