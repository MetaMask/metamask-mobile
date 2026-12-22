import {
  UNKNOWN_LOCATION,
  type GeolocationControllerState,
} from '@metamask/geolocation-controller';
import { createSelector } from 'reselect';
import type { RootState } from '../../../../reducers';
import { selectGeolocationControllerState } from '../../../../selectors/geolocationController';
import type { PredictUserLocation } from './evaluateVenueRestrictions';

const COUNTRY_CODE = /^[A-Z]{2}$/;
const SUBDIVISION_CODE = /^[A-Z0-9]{1,3}$/;

const parseCountry = (value: string | null | undefined): string | undefined => {
  const country = value?.trim().toUpperCase();
  return country && COUNTRY_CODE.test(country) ? country : undefined;
};

/** `UT` (Cloudflare's code, without the country) becomes `US-UT`. */
const withRegion = (
  country: string,
  subdivision: string | null | undefined,
): PredictUserLocation => {
  const code = subdivision?.trim().toUpperCase();
  return code && SUBDIVISION_CODE.test(code)
    ? { country, region: `${country}-${code}` }
    : { country };
};

/**
 * The Predict User's location in the catalog's codes (`{ country: 'US',
 * region: 'US-UT' }`), or undefined when the country is unknown. The
 * controller's `country` and `region` come first. Its `location` (`US-UT`,
 * `PT`) is the fallback, and carries a region only for the US and Canada.
 */
export const toPredictUserLocation = (
  state:
    | Partial<
        Pick<GeolocationControllerState, 'location' | 'country' | 'region'>
      >
    | undefined,
): PredictUserLocation | undefined => {
  if (!state) {
    return undefined;
  }
  const country = parseCountry(state.country);
  if (country) {
    return withRegion(country, state.region);
  }
  if (!state.location || state.location === UNKNOWN_LOCATION) {
    return undefined;
  }
  const [locationCountry, locationRegion] = state.location.split('-');
  const fallbackCountry = parseCountry(locationCountry);
  return fallbackCountry
    ? withRegion(fallbackCountry, locationRegion)
    : undefined;
};

/** The Predict User's location from `GeolocationController`, as above. */
export const selectPredictUserLocation = createSelector(
  (state: RootState) => selectGeolocationControllerState(state)?.country,
  (state: RootState) => selectGeolocationControllerState(state)?.region,
  (state: RootState) => selectGeolocationControllerState(state)?.location,
  (country, region, location) =>
    toPredictUserLocation({ country, region, location }),
);
