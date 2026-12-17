import { parsePredictVenueCatalog } from '../contracts/v1/venueCatalog';
import cases from '../contracts/v1/fixtures/venue-restriction-cases.json';
import type { PredictVenueId } from '../types';
import {
  evaluateVenueRestrictions,
  type PredictUserLocation,
  type VenueRestrictionResult,
} from './evaluateVenueRestrictions';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn(), error: jest.fn() },
}));

interface RestrictionCase {
  name: string;
  restrictions: unknown[] | null;
  location: PredictUserLocation | null;
  category: string;
  result: 'allowed' | 'blocked_venue' | 'blocked_category';
}

const EXPECTED: Record<RestrictionCase['result'], VenueRestrictionResult> = {
  allowed: { status: 'allowed' },
  blocked_venue: { status: 'blocked', scope: 'venue' },
  blocked_category: { status: 'blocked', scope: 'category' },
};

const catalogWith = (restrictions: unknown[] | null) => ({
  venueId: 'kalshi',
  actions: ['buy', 'sell'],
  feeds: {},
  searchSupported: true,
  ...(restrictions === null ? {} : { restrictions }),
});

// The case table is va-mmcx-predict-api's `test/fixtures/
// venue-restriction-cases.json`, copied unchanged. Copy it again when the
// API changes it, so both ends keep asserting the same answers.
describe('the Predict API venue restriction cases', () => {
  it.each((cases.cases as RestrictionCase[]).map((c) => [c.name, c]))(
    '%s',
    (_, { restrictions, location, category, result }) => {
      const { restrictions: rules } = parsePredictVenueCatalog(
        catalogWith(restrictions),
        'kalshi' as PredictVenueId,
      );

      expect(
        evaluateVenueRestrictions(rules, location ?? undefined, category),
      ).toEqual(EXPECTED[result]);
    },
  );
});
