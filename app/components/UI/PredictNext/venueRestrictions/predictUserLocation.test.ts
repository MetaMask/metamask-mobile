import { UNKNOWN_LOCATION } from '@metamask/geolocation-controller';
import type { RootState } from '../../../../reducers';
import {
  selectPredictUserLocation,
  toPredictUserLocation,
} from './predictUserLocation';

describe('toPredictUserLocation', () => {
  it('prefixes the controller region with its country', () => {
    expect(
      toPredictUserLocation({ location: 'US-UT', country: 'US', region: 'UT' }),
    ).toEqual({ country: 'US', region: 'US-UT' });
  });

  it('keeps the region of a country the location code leaves out', () => {
    expect(
      toPredictUserLocation({ location: 'PT', country: 'PT', region: '11' }),
    ).toEqual({ country: 'PT', region: 'PT-11' });
  });

  it('returns the country alone when the region is unknown', () => {
    expect(
      toPredictUserLocation({ location: 'PT', country: 'PT', region: null }),
    ).toEqual({ country: 'PT' });
  });

  it('falls back to the location code when country and region are absent', () => {
    expect(toPredictUserLocation({ location: 'US-CA' })).toEqual({
      country: 'US',
      region: 'US-CA',
    });
    expect(
      toPredictUserLocation({ location: 'pt', country: null, region: null }),
    ).toEqual({ country: 'PT' });
  });

  it('upper-cases what it reads', () => {
    expect(
      toPredictUserLocation({ location: 'us-ut', country: 'us', region: 'ut' }),
    ).toEqual({ country: 'US', region: 'US-UT' });
  });

  it.each([
    ['no state', undefined],
    ['the unknown sentinel', { location: UNKNOWN_LOCATION }],
    [
      'the default state',
      { location: UNKNOWN_LOCATION, country: null, region: null },
    ],
    ['an empty location', { location: '' }],
    ['a malformed country', { location: 'USA', country: 'USA' }],
  ])('returns undefined for %s', (_, state) => {
    expect(toPredictUserLocation(state)).toBeUndefined();
  });

  it('ignores a malformed region', () => {
    expect(
      toPredictUserLocation({
        location: 'US',
        country: 'US',
        region: 'Utah state',
      }),
    ).toEqual({ country: 'US' });
  });
});

describe('selectPredictUserLocation', () => {
  it('reads GeolocationController state', () => {
    const state = {
      engine: {
        backgroundState: {
          GeolocationController: {
            location: 'US-NY',
            country: 'US',
            region: 'NY',
            status: 'complete',
          },
        },
      },
    } as unknown as RootState;

    expect(selectPredictUserLocation(state)).toEqual({
      country: 'US',
      region: 'US-NY',
    });
  });

  it('keeps the same result reference when only status or lastFetchedAt changes', () => {
    const first = {
      engine: {
        backgroundState: {
          GeolocationController: {
            location: 'US-NY',
            country: 'US',
            region: 'NY',
            status: 'complete',
            lastFetchedAt: 1000,
          },
        },
      },
    } as unknown as RootState;
    const second = {
      engine: {
        backgroundState: {
          GeolocationController: {
            location: 'US-NY',
            country: 'US',
            region: 'NY',
            status: 'loading',
            lastFetchedAt: 2000,
          },
        },
      },
    } as unknown as RootState;

    expect(selectPredictUserLocation(second)).toBe(
      selectPredictUserLocation(first),
    );
  });
});
