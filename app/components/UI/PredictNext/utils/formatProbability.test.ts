import type { PredictDecimal } from '../types';
import { roundProbabilityToWhole } from './formatProbability';

describe('formatProbability', () => {
  it('rounds a decimal probability without floating-point drift', () => {
    expect(roundProbabilityToWhole('0.285' as PredictDecimal)).toBe('29');
  });
});
