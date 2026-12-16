import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import { selectPerpsOrderProvider } from '../selectors/perpsController';
import {
  needsPerpsMarketCatalog,
  resolvePerpsMarket,
  type ResolvedPerpsMarket,
} from '../utils/resolvePerpsMarket';
import { usePerpsMarkets } from './usePerpsMarkets';

interface UsePerpsMarketRouteParams<
  TRouteMarket extends Partial<PerpsMarketData> | undefined,
> {
  /** Market carried by the route; may be partial (deep links, activity). */
  routeMarket: TRouteMarket;
  /** Exchange named by the entry point, or picked in "Trade on". */
  routeProviderId?: PerpsProviderType;
  /**
   * Whether the route exchange changes the market. Pro follows it; Lite shows
   * the routed market and applies the pick through its venue hook.
   */
  useRouteProvider?: boolean;
  /** Fetch the catalog even when the route market is complete. */
  alsoFetchCatalog?: boolean;
}

/**
 * The market the details screens (Lite and Pro) show for the current route,
 * with one default exchange and one catalog fetch rule for both.
 */
export const usePerpsMarketRoute = <
  TRouteMarket extends Partial<PerpsMarketData> | undefined,
>({
  routeMarket,
  routeProviderId,
  useRouteProvider = true,
  alsoFetchCatalog = false,
}: UsePerpsMarketRouteParams<TRouteMarket>): ResolvedPerpsMarket<TRouteMarket> & {
  defaultProviderId: PerpsProviderType;
  markets: PerpsMarketData[];
  isLoading: boolean;
  error: string | null;
  hasResolvedInitialData: boolean | undefined;
} => {
  const defaultProviderId =
    useSelector(selectPerpsOrderProvider) ?? PROVIDER_CONFIG.DefaultProvider;
  const effectiveRouteProviderId = useRouteProvider
    ? routeProviderId
    : undefined;

  const { markets, isLoading, error, hasResolvedInitialData } = usePerpsMarkets(
    {
      fullCatalog: true,
      skipInitialFetch:
        !alsoFetchCatalog &&
        !needsPerpsMarketCatalog({
          routeMarket,
          routeProviderId: effectiveRouteProviderId,
          defaultProviderId,
        }),
    },
  );

  const resolved = useMemo(
    () =>
      resolvePerpsMarket({
        routeMarket,
        routeProviderId: effectiveRouteProviderId,
        defaultProviderId,
        markets,
      }),
    [defaultProviderId, effectiveRouteProviderId, markets, routeMarket],
  );

  return {
    ...resolved,
    defaultProviderId,
    markets,
    isLoading,
    error,
    hasResolvedInitialData,
  };
};
