import { MetaMetricsEvents } from '../../../../core/Analytics';
import { trackPredictClaim } from './claimEvent';
import type { PredictEventTracker } from './usePredictAnalytics';

describe('trackPredictClaim', () => {
  const createTracker = () => ({
    trackEvent: jest.fn<
      ReturnType<PredictEventTracker['trackEvent']>,
      Parameters<PredictEventTracker['trackEvent']>
    >(),
  });

  it('never sends a Claim for Kalshi, whatever the status', () => {
    const tracker = createTracker();

    const statuses = [
      { status: 'initiated' },
      { status: 'submitted' },
      { status: 'succeeded' },
      { status: 'cancelled' },
      { status: 'failed', failure_reason: 'unknown' },
    ] as const;
    const results = statuses.map((properties) =>
      trackPredictClaim(tracker, 'kalshi', properties),
    );

    expect(results).toEqual([false, false, false, false, false]);
    expect(tracker.trackEvent).not.toHaveBeenCalled();
  });

  it('sends a Polymarket Claim naming its Venue', () => {
    const tracker = createTracker();

    const result = trackPredictClaim(tracker, 'polymarket', {
      status: 'failed',
      failure_reason: 'user_rejected',
      operation_id: 'claim-1',
    });

    expect(result).toBe(true);
    expect(tracker.trackEvent).toHaveBeenCalledWith(
      MetaMetricsEvents.PREDICT_CLAIM,
      {
        status: 'failed',
        failure_reason: 'user_rejected',
        operation_id: 'claim-1',
        venue: 'polymarket',
      },
    );
  });
});
