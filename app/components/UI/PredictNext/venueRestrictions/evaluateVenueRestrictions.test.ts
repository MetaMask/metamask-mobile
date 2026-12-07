import type { PredictVenueRestriction } from '../types';
import {
  evaluateVenueRestrictions,
  type PredictUserLocation,
  type VenueRestrictionResult,
} from './evaluateVenueRestrictions';

const ALLOW_US: PredictVenueRestriction = { effect: 'allow', country: 'US' };
const DENY_UTAH: PredictVenueRestriction = {
  effect: 'deny',
  country: 'US',
  region: 'US-UT',
};
const DENY_MICHIGAN_SPORTS: PredictVenueRestriction = {
  effect: 'deny',
  country: 'US',
  region: 'US-MI',
  categories: ['sports'],
};
const DENY_PORTUGAL: PredictVenueRestriction = {
  effect: 'deny',
  country: 'PT',
};

const CALIFORNIA: PredictUserLocation = { country: 'US', region: 'US-CA' };
const UTAH: PredictUserLocation = { country: 'US', region: 'US-UT' };
const MICHIGAN: PredictUserLocation = { country: 'US', region: 'US-MI' };
const PORTUGAL: PredictUserLocation = { country: 'PT' };
const SPAIN: PredictUserLocation = { country: 'ES' };

const ALLOWED: VenueRestrictionResult = { status: 'allowed' };
const VENUE_BLOCKED: VenueRestrictionResult = {
  status: 'blocked',
  scope: 'venue',
};
const CATEGORY_BLOCKED: VenueRestrictionResult = {
  status: 'blocked',
  scope: 'category',
};

describe('evaluateVenueRestrictions', () => {
  describe('the contract cases', () => {
    it.each<
      [
        string,
        readonly PredictVenueRestriction[],
        PredictUserLocation | undefined,
        string | undefined,
        VenueRestrictionResult,
      ]
    >([
      ['[allow US], US-CA, sports', [ALLOW_US], CALIFORNIA, 'sports', ALLOWED],
      ['[allow US], PT, any', [ALLOW_US], PORTUGAL, undefined, VENUE_BLOCKED],
      ['[allow US], PT, sports', [ALLOW_US], PORTUGAL, 'sports', VENUE_BLOCKED],
      ['[allow US], unknown, any', [ALLOW_US], undefined, 'sports', ALLOWED],
      ['[], PT, any', [], PORTUGAL, 'sports', ALLOWED],
      [
        '[allow US, deny US-UT], US-UT, any',
        [ALLOW_US, DENY_UTAH],
        UTAH,
        'economics',
        VENUE_BLOCKED,
      ],
      [
        '[allow US, deny US-MI sports], US-MI, sports',
        [ALLOW_US, DENY_MICHIGAN_SPORTS],
        MICHIGAN,
        'sports',
        CATEGORY_BLOCKED,
      ],
      [
        '[allow US, deny US-MI sports], US-MI, economics',
        [ALLOW_US, DENY_MICHIGAN_SPORTS],
        MICHIGAN,
        'economics',
        ALLOWED,
      ],
      ['[deny PT], PT', [DENY_PORTUGAL], PORTUGAL, undefined, VENUE_BLOCKED],
      ['[deny PT], ES', [DENY_PORTUGAL], SPAIN, undefined, ALLOWED],
    ])('%s', (_, restrictions, location, category, expected) => {
      expect(
        evaluateVenueRestrictions(restrictions, location, category),
      ).toEqual(expected);
    });
  });

  it('matches a country-only rule in every region of that country', () => {
    expect(evaluateVenueRestrictions([ALLOW_US], UTAH)).toEqual(ALLOWED);
    expect(
      evaluateVenueRestrictions([{ effect: 'deny', country: 'US' }], UTAH),
    ).toEqual(VENUE_BLOCKED);
  });

  it('does not match a region rule when only the country is known', () => {
    expect(
      evaluateVenueRestrictions([ALLOW_US, DENY_UTAH], { country: 'US' }),
    ).toEqual(ALLOWED);
    expect(
      evaluateVenueRestrictions(
        [{ effect: 'allow', country: 'US', region: 'US-CA' }],
        { country: 'US' },
      ),
    ).toEqual(VENUE_BLOCKED);
  });

  it('lets a deny rule win over an allow rule for the same place', () => {
    expect(
      evaluateVenueRestrictions(
        [ALLOW_US, { effect: 'deny', country: 'US' }],
        CALIFORNIA,
      ),
    ).toEqual(VENUE_BLOCKED);
  });

  it('reports a whole-Venue block over a category block', () => {
    expect(
      evaluateVenueRestrictions(
        [ALLOW_US, { effect: 'deny', country: 'PT', categories: ['sports'] }],
        PORTUGAL,
        'sports',
      ),
    ).toEqual(VENUE_BLOCKED);
    expect(
      evaluateVenueRestrictions(
        [ALLOW_US, DENY_MICHIGAN_SPORTS, { effect: 'deny', country: 'US' }],
        MICHIGAN,
        'sports',
      ),
    ).toEqual(VENUE_BLOCKED);
  });

  it('blocks the whole Venue for a Market without a Category when the location is not allowed', () => {
    expect(evaluateVenueRestrictions([ALLOW_US], PORTUGAL, undefined)).toEqual(
      VENUE_BLOCKED,
    );
    expect(
      evaluateVenueRestrictions([DENY_PORTUGAL], PORTUGAL, undefined),
    ).toEqual(VENUE_BLOCKED);
    expect(
      evaluateVenueRestrictions([ALLOW_US, DENY_UTAH], UTAH, undefined),
    ).toEqual(VENUE_BLOCKED);
  });

  it('does not block a category rule when the Market has no Category', () => {
    expect(
      evaluateVenueRestrictions(
        [ALLOW_US, DENY_MICHIGAN_SPORTS],
        MICHIGAN,
        undefined,
      ),
    ).toEqual(ALLOWED);
  });
});
