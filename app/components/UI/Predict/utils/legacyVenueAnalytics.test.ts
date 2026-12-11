import {
  getLegacyMarketVenueProperties,
  withLegacyPredictVenue,
} from './legacyVenueAnalytics';

describe('withLegacyPredictVenue', () => {
  it('adds polymarket and legacy to properties that name no venue', () => {
    const properties = { market_id: 'm1' };

    const result = withLegacyPredictVenue(properties);

    expect(result).toEqual({
      market_id: 'm1',
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
  });

  it('keeps a venue and implementation the sender set', () => {
    const properties = {
      market_id: 'm1',
      venue: 'kalshi',
      predict_implementation: 'next',
    };

    const result = withLegacyPredictVenue(properties);

    expect(result).toEqual(properties);
  });

  it('adds no implementation when the sender set only the venue', () => {
    const properties = { venue: 'kalshi' };

    const result = withLegacyPredictVenue(properties);

    expect(result).toEqual({ venue: 'kalshi' });
  });

  it('adds no venue when the sender set only the implementation', () => {
    const properties = { predict_implementation: 'next' };

    const result = withLegacyPredictVenue(properties);

    expect(result).toEqual({ predict_implementation: 'next' });
  });

  it('stamps properties whose venue keys are present but undefined', () => {
    const properties = { venue: undefined, predict_implementation: undefined };

    const result = withLegacyPredictVenue(properties);

    expect(result).toEqual({
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
  });

  it('leaves every other property, including search_query, unchanged', () => {
    const properties = { search_query: '  Trump ', results_count: 0 };

    const result = withLegacyPredictVenue(properties);

    expect(result).toMatchObject(properties);
  });
});

describe('getLegacyMarketVenueProperties', () => {
  it('reports polymarket and legacy for a market Polymarket served', () => {
    const result = getLegacyMarketVenueProperties({ providerId: 'polymarket' });

    expect(result).toEqual({
      venue: 'polymarket',
      predict_implementation: 'legacy',
    });
  });

  it('reports nothing for a market another provider served', () => {
    const result = getLegacyMarketVenueProperties({ providerId: 'other' });

    expect(result).toEqual({});
  });
});
