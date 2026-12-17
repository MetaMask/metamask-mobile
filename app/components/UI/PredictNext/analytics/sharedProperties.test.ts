import {
  buildPredictEventProperties,
  isValidPredictSharedProperties,
  type PredictEventOwnProperties,
  type PredictNextSharedProperties,
  type PredictSharedProperties,
} from './sharedProperties';

const NEXT_SHARED: PredictNextSharedProperties = {
  venue: 'kalshi',
  predict_implementation: 'next',
  account_readiness: 'setup_in_progress',
  entry_point: 'deeplink',
  attribution_source: 'share',
  utm_source: 'user_shared',
  utm_medium: 'social',
  utm_campaign: 'nfl',
  predict_screen: 'predict_event',
  predict_component: 'order_sheet',
  predict_session_id: 'session-1',
  venue_environment: 'production',
};

describe('buildPredictEventProperties', () => {
  it('adds every shared property to the event properties', () => {
    expect(
      buildPredictEventProperties(NEXT_SHARED, { market_id: 'KXNFL-1' }),
    ).toEqual({ market_id: 'KXNFL-1', ...NEXT_SHARED });
  });

  it('leaves out optional shared properties that have no value', () => {
    const properties = buildPredictEventProperties({
      ...NEXT_SHARED,
      entry_point: undefined,
      utm_source: undefined,
      utm_medium: undefined,
      utm_campaign: undefined,
      predict_screen: undefined,
      predict_component: undefined,
    });

    expect(Object.keys(properties).sort()).toEqual(
      [
        'account_readiness',
        'attribution_source',
        'predict_implementation',
        'predict_session_id',
        'venue',
        'venue_environment',
      ].sort(),
    );
  });

  it('sends the resolved venue, not the one the sender named', () => {
    expect(
      buildPredictEventProperties(
        { venue: 'polymarket', predict_implementation: 'legacy' },
        { venue: 'kalshi', settings_type: 'venue_selection' },
      ),
    ).toEqual({
      venue: 'polymarket',
      predict_implementation: 'legacy',
      settings_type: 'venue_selection',
    });
  });

  it('cannot be built without venue and predict_implementation', () => {
    // @ts-expect-error venue is required on every Predict event.
    const withoutVenue: PredictSharedProperties = {
      predict_implementation: 'legacy',
    };
    // @ts-expect-error predict_implementation is required on every Predict event.
    const withoutImplementation: PredictSharedProperties = { venue: 'kalshi' };

    expect(isValidPredictSharedProperties(withoutVenue)).toBe(false);
    expect(isValidPredictSharedProperties(withoutImplementation)).toBe(false);
  });

  it('leaves out own properties with no value', () => {
    expect(
      buildPredictEventProperties(
        { venue: 'kalshi', predict_implementation: 'legacy' },
        { market_id: undefined, market_title: 'Bills at Jets' },
      ),
    ).toEqual({
      venue: 'kalshi',
      predict_implementation: 'legacy',
      market_title: 'Bills at Jets',
    });
  });

  it('accepts only own values that can be sent', () => {
    const own: PredictEventOwnProperties = {
      // @ts-expect-error a function cannot be serialised into an event.
      on_press: () => undefined,
    };

    expect(own).toBeDefined();
  });

  it('does not let a sender set a shared property', () => {
    const own: PredictEventOwnProperties = {
      // @ts-expect-error entry_point belongs to the visit, not the sender.
      entry_point: 'carousel',
    };

    expect(own).toBeDefined();
  });
});

describe('isValidPredictSharedProperties', () => {
  it('accepts a new Predict event with allowed values', () => {
    expect(isValidPredictSharedProperties(NEXT_SHARED)).toBe(true);
  });

  it('accepts a legacy Predict event with venue and implementation only', () => {
    expect(
      isValidPredictSharedProperties({
        venue: 'polymarket',
        predict_implementation: 'legacy',
      }),
    ).toBe(true);
  });

  it('accepts the region-block component and entry point', () => {
    expect(
      isValidPredictSharedProperties({
        ...NEXT_SHARED,
        entry_point: 'region_block',
        predict_component: 'region_block',
      }),
    ).toBe(true);
  });

  it.each([
    ['venue', 'manifold'],
    ['predict_implementation', 'beta'],
    ['account_readiness', 'verified'],
    ['entry_point', 'deeplink_twitter'],
    ['attribution_source', 'email'],
    ['predict_screen', 'order_sheet'],
    ['predict_component', 'header'],
    ['venue_environment', 'staging'],
    ['predict_session_id', ''],
    ['utm_source', 42],
  ])('rejects %s %p, which is not an allowed value', (name, value) => {
    expect(
      isValidPredictSharedProperties({ ...NEXT_SHARED, [name]: value }),
    ).toBe(false);
  });

  it('rejects a new Predict event missing a required property', () => {
    const withoutReadiness: Partial<PredictNextSharedProperties> = {
      ...NEXT_SHARED,
    };
    delete withoutReadiness.account_readiness;

    expect(
      isValidPredictSharedProperties(
        withoutReadiness as PredictSharedProperties,
      ),
    ).toBe(false);
  });
});
