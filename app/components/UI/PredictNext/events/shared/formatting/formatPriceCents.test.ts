import type { PredictDecimal } from '../../../types';
import { formatPriceCents } from './formatPriceCents';

describe('formatPriceCents', () => {
  it('formats a per-share price as cents', () => {
    expect(formatPriceCents('0.42' as PredictDecimal)).toBe('42¢');
    expect(formatPriceCents('0.285' as PredictDecimal)).toBe('29¢');
  });

  it('keeps sub-cent and near-one prices open', () => {
    expect(formatPriceCents('0.003' as PredictDecimal)).toBe('<1¢');
    expect(formatPriceCents('0.999' as PredictDecimal)).toBe('>99¢');
  });

  it('formats exact 1 as 100¢ rather than no quote', () => {
    expect(formatPriceCents('1' as PredictDecimal)).toBe('100¢');
  });

  it('omits missing, negative and out-of-range prices', () => {
    expect(formatPriceCents()).toBeUndefined();
    expect(formatPriceCents('-0.1' as PredictDecimal)).toBeUndefined();
    expect(formatPriceCents('1.5' as PredictDecimal)).toBeUndefined();
  });
});
