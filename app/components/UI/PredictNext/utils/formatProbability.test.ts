import type { PredictDecimal } from '../types';
import { formatProbabilityPercent } from './formatProbability';

describe('formatProbability', () => {
  it('rounds a decimal probability without floating-point drift', () => {
    expect(formatProbabilityPercent('0.285' as PredictDecimal)).toBe('29%');
  });

  it('keeps sub-1% and near-100% probabilities open', () => {
    expect(formatProbabilityPercent('0.003' as PredictDecimal)).toBe('<1%');
    expect(formatProbabilityPercent('0.999' as PredictDecimal)).toBe('>99%');
  });

  it('keeps exact 0 and 1 as whole percents', () => {
    expect(formatProbabilityPercent('0' as PredictDecimal)).toBe('0%');
    expect(formatProbabilityPercent('1' as PredictDecimal)).toBe('100%');
  });

  it('returns a dash for non-finite probabilities', () => {
    expect(formatProbabilityPercent('NaN' as PredictDecimal)).toBe('–');
    expect(formatProbabilityPercent('Infinity' as PredictDecimal)).toBe('–');
    expect(formatProbabilityPercent(Number.NEGATIVE_INFINITY)).toBe('–');
  });
});
