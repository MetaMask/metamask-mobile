import { createSelector } from 'reselect';
import ReduxService from '../../../../../core/redux';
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

/**
 * Market serving the user, for code that runs outside React. A store that
 * cannot resolve one leaves the requested route unknown, which is what
 * hydration assumed before the route was passed.
 *
 * @returns The open market serving the effective location, or undefined.
 */
export const readVbaMarket = (): VbaMarket | undefined => {
  try {
    return selectVbaMarket(ReduxService.store.getState());
  } catch {
    return undefined;
  }
};
