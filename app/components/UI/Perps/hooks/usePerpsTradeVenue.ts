import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';

import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { selectPerpsDefaultProvider } from '../selectors/perpsController';
import { selectAvailableProviderIds } from '../selectors/marketListPreferences';
import { usePerpsMarkets } from './usePerpsMarkets';
import { usePerpsProvider } from './usePerpsProvider';

/** Params for {@link usePerpsTradeVenue}. */
export interface UsePerpsTradeVenueParams {
  routeMarket: Pick<PerpsMarketData, 'symbol' | 'providerId'> | undefined;
  /** Venue named by the route, when the entry point expresses one. */
  routeProviderId?: PerpsProviderType;
}

/** Per-order venue state for the Lite market page. */
export interface UsePerpsTradeVenueResult {
  /** Venues that list the market, default venue first. */
  venues: PerpsMarketData[];
  /** The venue this order will go to. */
  tradeVenueId: PerpsProviderType;
  /**
   * The picked venue's own market row (its symbol and providerId). Undefined
   * until the catalog has the market, and when multi-provider mode is off.
   */
  selectedVenueMarket: PerpsMarketData | undefined;
  /**
   * Whether the "Trade on" row opens the venue picker: multi-provider mode is
   * enabled and two or more venues list the market.
   */
  isSelectorVisible: boolean;
  /**
   * The provider to pass to order placement. `undefined` when
   * multi-provider mode is off, so navigation falls back to the active
   * provider exactly as before.
   */
  orderProviderId: PerpsProviderType | undefined;
}

/**
 * Which exchange the order on the Lite market page goes to.
 *
 * The venue is per-order state on this screen — it never switches the
 * global active provider or the saved default. Resolution order: a route
 * provider, then the routed row's own venue, then the saved default provider,
 * then the market's first venue; each only when it lists the market.
 */
export function usePerpsTradeVenue({
  routeMarket,
  routeProviderId,
}: UsePerpsTradeVenueParams): UsePerpsTradeVenueResult {
  const { isMultiProviderEnabled } = usePerpsProvider();
  const defaultProvider =
    useSelector(selectPerpsDefaultProvider) ?? PROVIDER_CONFIG.DefaultProvider;
  const availableProviderIds = useSelector(selectAvailableProviderIds);
  // Every venue of the routed market's group, from the same grouped rows as
  // the market list (without its exchange filter). Zero-volume rows stay in:
  // a thin venue is still a venue the user can trade on.
  const { markets } = usePerpsMarkets({
    selectedProviderIds: availableProviderIds,
    showZeroVolume: true,
  });
  const marketSymbol = routeMarket?.symbol ?? '';
  const symbol = marketSymbol.toLowerCase();
  const routeVenueId = routeMarket?.providerId;
  // A route without a providerId (deep links) matches on symbol alone.
  const venues = useMemo(
    () =>
      markets.find((row) =>
        row.venues?.some(
          (venue) =>
            venue.symbol.toLowerCase() === symbol &&
            (!routeVenueId ||
              (venue.providerId ?? defaultProvider) === routeVenueId),
        ),
      )?.venues ?? [],
    [markets, symbol, routeVenueId, defaultProvider],
  );

  const venueIds = venues.map((venue) => venue.providerId ?? defaultProvider);

  const isSelectorVisible = isMultiProviderEnabled && venues.length > 1;

  // The route provider is the pick: a "Trade on" choice is written to the
  // route, and a new market's route replaces it. First that lists the market:
  // the route param, then the routed row's own venue (a list filtered to one
  // exchange), then the default. While the catalog has no venues yet, keep the
  // route's choice rather than dropping it.
  const tradeVenueId =
    [routeProviderId, routeVenueId, defaultProvider].find(
      (id) => id !== undefined && venueIds.includes(id),
    ) ??
    venueIds[0] ??
    routeProviderId ??
    routeVenueId ??
    defaultProvider;

  const selectedVenueMarket = isMultiProviderEnabled
    ? venues.find(
        (venue) => (venue.providerId ?? defaultProvider) === tradeVenueId,
      )
    : undefined;

  return {
    venues,
    tradeVenueId,
    selectedVenueMarket,
    isSelectorVisible,
    orderProviderId: isMultiProviderEnabled ? tradeVenueId : undefined,
  };
}
