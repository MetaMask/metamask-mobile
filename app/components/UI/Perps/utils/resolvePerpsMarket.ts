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

/**
 * Resolves the market shown on the market details screen (Lite and Pro) from
 * the route and the markets catalog.
 *
 * - Symbols match case-insensitively (deep links can differ in case).
 * - Rows without a `providerId` count as the caller's default exchange.
 * - A row without a `providerId` takes Lighter when the route names Lighter.
 */
export const resolvePerpsMarket = <
  TRouteMarket extends Partial<PerpsMarketData> | undefined,
>(
  params: PerpsMarketLookupParams & {
    routeMarket: TRouteMarket;
    markets: readonly PerpsMarketData[];
  },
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
