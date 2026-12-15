import { selectPredictActiveVenueAnalyticsProperties } from './activeVenueAnalyticsProperties';

const select = selectPredictActiveVenueAnalyticsProperties.resultFunc;

describe('selectPredictActiveVenueAnalyticsProperties', () => {
  it('reports kalshi and next while Kalshi is the Active Venue', () => {
    const result = select({
      status: 'ready',
      venue: 'kalshi',
      source: 'geolocation',
    });

    expect(result).toEqual({ venue: 'kalshi', predict_implementation: 'next' });
  });

  it('reports polymarket and legacy while Polymarket is the Active Venue', () => {
    const result = select({
      status: 'ready',
      venue: 'polymarket',
      source: 'legacyLane',
    });

    expect(result).toEqual({
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
  });

  it('reports nothing while the Active Venue resolves', () => {
    const result = select({ status: 'resolving' });

    expect(result).toEqual({});
  });
});
