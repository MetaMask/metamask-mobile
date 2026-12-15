import { createSelector } from 'reselect';
import {
  selectMoneyMovementNeobank,
  selectNeobankMarkets,
  selectNeobankOfframpMarkets,
} from '../../../../../selectors/featureFlagController/moneyAccount';
import { selectGeolocationLocation } from '../../../../../selectors/geolocationController';
import {
  getVbaMarketForCountry,
  type VbaMarket,
} from '../../../../../util/region/getVbaSourceCurrency';

/**
 * Open market serving the effective location, for code that runs outside
 * React. Resolves the same market as `useVbaEligibility`.
 */
export const selectVbaMarket = createSelector(
  [selectMoneyMovementNeobank, selectNeobankMarkets, selectGeolocationLocation],
  ({ regionOverride }, markets, location): VbaMarket | undefined =>
    getVbaMarketForCountry(markets, regionOverride ?? location),
);

/**
 * Open bank withdrawal market serving the effective location. Undefined means
 * withdrawal to a bank is closed for this user.
 */
export const selectVbaOfframpMarket = createSelector(
  [
    selectMoneyMovementNeobank,
    selectNeobankOfframpMarkets,
    selectGeolocationLocation,
  ],
  ({ regionOverride }, markets, location): VbaMarket | undefined =>
    getVbaMarketForCountry(markets, regionOverride ?? location),
);
