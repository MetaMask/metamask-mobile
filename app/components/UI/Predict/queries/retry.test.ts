import { PolymarketEdgeBlockedError } from '../providers/polymarket/edgeBlock';
import { PREDICT_QUERY_MAX_RETRIES, shouldRetryPredictQuery } from './retry';

describe('shouldRetryPredictQuery', () => {
  it('retries ordinary failures up to the limit', () => {
    const error = new Error('Failed to get positions, request failed: 500');

    expect(shouldRetryPredictQuery(0, error)).toBe(true);
    expect(shouldRetryPredictQuery(PREDICT_QUERY_MAX_RETRIES - 1, error)).toBe(
      true,
    );
    expect(shouldRetryPredictQuery(PREDICT_QUERY_MAX_RETRIES, error)).toBe(
      false,
    );
  });

  it('never retries an edge block', () => {
    expect(
      shouldRetryPredictQuery(0, new PolymarketEdgeBlockedError(451)),
    ).toBe(false);
  });

  it('never retries a timeout', () => {
    expect(
      shouldRetryPredictQuery(0, new Error('Polymarket request timed out')),
    ).toBe(false);
  });
});
