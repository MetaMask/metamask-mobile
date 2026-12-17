import { useCallback, useEffect, useMemo, useState } from 'react';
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
  /** Applies a user selection. Only reachable while the selector is visible. */
  selectVenue: (providerId: PerpsProviderType) => void;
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

  // Key the explicit pick to the market and route. Never let a selection
  // from the previous market reach order navigation during the render before
  // an effect can reset state. Catalog refreshes may reorder venues without
  // clobbering a valid pick; if the venue disappears, use the resolution order.
  const [selection, setSelection] = useState<{
    marketSymbol: string;
    routeProviderId: PerpsProviderType | undefined;
    providerId: PerpsProviderType;
  } | null>(null);
  // Clear the old choice after a route change so returning to the original
  // market cannot revive it. The keyed check below already protects the
  // first render, before this cleanup effect runs.
  useEffect(() => {
    setSelection(null);
  }, [marketSymbol, routeProviderId]);
  // A pick only counts for its own market and route. While venues are briefly
  // empty it is kept.
  const pickedVenueId =
    selection?.marketSymbol === marketSymbol &&
    selection.routeProviderId === routeProviderId &&
    (venueIds.length === 0 || venueIds.includes(selection.providerId))
      ? selection.providerId
      : undefined;
  // First that lists the market: the route param, then the routed row's own
  // venue (a list filtered to one exchange), then the default.
  const tradeVenueId =
    pickedVenueId ??
    [routeProviderId, routeVenueId, defaultProvider].find(
      (id) => id !== undefined && venueIds.includes(id),
    ) ??
    venueIds[0] ??
    routeVenueId ??
    defaultProvider;

  const selectVenue = useCallback(
    (providerId: PerpsProviderType) => {
      setSelection({ marketSymbol, routeProviderId, providerId });
    },
    [marketSymbol, routeProviderId],
  );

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
    selectVenue,
    orderProviderId: isMultiProviderEnabled ? tradeVenueId : undefined,
  };
}
