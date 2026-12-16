import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';

export interface PerpsMarketLookupParams {
  /** Market as carried by the route; may be partial (deep links, activity). */
  routeMarket: Partial<PerpsMarketData> | undefined;
  /** Exchange named by the entry point; wins over the routed row's own one. */
  routeProviderId?: PerpsProviderType;
  /** Exchange assumed for rows that carry no `providerId`. */
  defaultProviderId?: PerpsProviderType;
}

/**
 * Exchange the screen should show: the entry point's explicit choice, then the
 * routed row's own exchange, then the caller's default.
 */
const getEffectiveProviderId = ({
  routeMarket,
  routeProviderId,
  defaultProviderId,
}: PerpsMarketLookupParams): PerpsProviderType | undefined =>
  routeProviderId ?? routeMarket?.providerId ?? defaultProviderId;

/**
 * Whether the full markets catalog is needed to resolve the market: the route
 * lacks a formatted `maxLeverage`, a HIP-3 row lacks `marketType`, or the entry
 * point asks for another exchange than the routed row.
 */
export const needsPerpsMarketCatalog = (
  params: PerpsMarketLookupParams,
): boolean => {
  const { routeMarket, defaultProviderId } = params;
  const hasFormattedMaxLeverage =
    typeof routeMarket?.maxLeverage === 'string' &&
    routeMarket.maxLeverage.endsWith('x');
  const isHip3WithoutMarketType =
    Boolean(routeMarket?.marketSource) && !routeMarket?.marketType;
  const routedProviderId = routeMarket?.providerId ?? defaultProviderId;

  return (
    !hasFormattedMaxLeverage ||
    isHip3WithoutMarketType ||
    getEffectiveProviderId(params) !== routedProviderId
  );
};

/**
 * The catalog row for the routed market on the effective exchange, if any.
 * Symbols match case-insensitively and rows without a `providerId` count as
 * the caller's default exchange.
 */
export const findPerpsMarketRow = (
  params: PerpsMarketLookupParams & {
    markets: readonly PerpsMarketData[];
  },
): PerpsMarketData | undefined => {
  const { routeMarket, defaultProviderId, markets } = params;
  const effectiveProviderId = getEffectiveProviderId(params);
  const routeSymbol = routeMarket?.symbol?.toLowerCase();

  return markets.find(
    (candidate) =>
      candidate.symbol.toLowerCase() === routeSymbol &&
      (candidate.providerId ?? defaultProviderId) === effectiveProviderId,
  );
};

type ResolveParams<TRouteMarket> = PerpsMarketLookupParams & {
  routeMarket: TRouteMarket;
  markets: readonly PerpsMarketData[];
};

/** One lookup: the route market, or its catalog row, with the Lighter stamp. */
const resolveRow = <TRouteMarket extends Partial<PerpsMarketData> | undefined>(
  params: ResolveParams<TRouteMarket>,
): TRouteMarket | PerpsMarketData => {
  const { routeMarket } = params;
  const effectiveProviderId = getEffectiveProviderId(params);

  const resolved = needsPerpsMarketCatalog(params)
    ? (findPerpsMarketRow(params) ?? routeMarket)
    : routeMarket;
  const withLighterFallback =
    resolved &&
    resolved.providerId === undefined &&
    effectiveProviderId === PROVIDER_CONFIG.LighterProvider
      ? { ...resolved, providerId: PROVIDER_CONFIG.LighterProvider }
      : resolved;

  // Callers get back the type they routed with, or a full catalog row.
  return withLighterFallback as TRouteMarket | PerpsMarketData;
};

export interface ResolvedPerpsMarket<TRouteMarket> {
  /**
   * Which market this is: the routed row, enriched from the catalog on its own
   * exchange. The route's exchange never changes it, so watchlist, recently
   * viewed, analytics and related markets keep the grouped row (with `venues`).
   */
  identity: TRouteMarket | PerpsMarketData;
  /**
   * The market on the exchange to show and trade: `identity`'s row on the
   * route's exchange when the route names one.
   */
  venueMarket: TRouteMarket | PerpsMarketData;
  /** Effective exchange: route, then the routed row's own, then the default. */
  providerId: PerpsProviderType | undefined;
  /** Whether the full catalog is needed to resolve `venueMarket`. */
  needsCatalog: boolean;
  /** True when the catalog supplied `venueMarket`. */
  isCatalogMatch: boolean;
}

/**
 * Resolves the market shown on the market details screen (Lite and Pro) from
 * the route and the markets catalog. The route's `market` decides identity;
 * the route's `providerId` decides only the exchange.
 *
 * - Symbols match case-insensitively (deep links can differ in case).
 * - Rows without a `providerId` count as the caller's default exchange.
 * - A row without a `providerId` takes Lighter when the route names Lighter.
 */
export const resolvePerpsMarket = <
  TRouteMarket extends Partial<PerpsMarketData> | undefined,
>(
  params: ResolveParams<TRouteMarket>,
): ResolvedPerpsMarket<TRouteMarket> => {
  const needsCatalog = needsPerpsMarketCatalog(params);
  const venueMarket = resolveRow(params);
  const identityParams = { ...params, routeProviderId: undefined };
  // A route row with no exchange of its own, on a market the default exchange
  // does not list (e.g. Lighter-only), has no identity row to enrich from;
  // the venue row is the catalog row for it.
  const identityHasNoRow =
    params.routeMarket?.providerId === undefined &&
    findPerpsMarketRow(identityParams) === undefined &&
    findPerpsMarketRow(params) !== undefined;
  const identity =
    params.routeProviderId === undefined || identityHasNoRow
      ? venueMarket
      : resolveRow(identityParams);

  return {
    identity,
    venueMarket,
    providerId: getEffectiveProviderId(params),
    needsCatalog,
    isCatalogMatch: needsCatalog && findPerpsMarketRow(params) !== undefined,
  };
};
