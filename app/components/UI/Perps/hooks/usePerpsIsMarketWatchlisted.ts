import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import {
  selectIsWatchlistMarket,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { selectPerpsControllerState } from '../selectors/perpsController';
import type { PerpsMarketRow } from './usePerpsMarkets';

/**
 * Returns a predicate that tells whether a market row is saved in the
 * watchlist. It matches every saved reference format (legacy symbol, venue
 * and symbol, and the cross-venue market key), so a grouped row is found
 * whichever exchange was the default when it was starred.
 *
 * @returns Predicate over a market row.
 */
export const usePerpsIsMarketWatchlisted = (): ((
  market: PerpsMarketData,
) => boolean) => {
  const perpsControllerState = useSelector(selectPerpsControllerState);

  return useCallback(
    (market: PerpsMarketData) => {
      if (!perpsControllerState) {
        return false;
      }
      return selectIsWatchlistMarket(
        perpsControllerState,
        market.symbol,
        market.marketKey,
        (market as PerpsMarketRow).venues,
      );
    },
    [perpsControllerState],
  );
};
