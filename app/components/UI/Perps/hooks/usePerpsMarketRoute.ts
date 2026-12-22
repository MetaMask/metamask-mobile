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
  /**
   * Exchange named by the entry point. Changes the venue market, never the
   * identity. Lite omits it and applies its "Trade on" pick through its venue
   * hook.
   */
  routeProviderId?: PerpsProviderType;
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

  const { markets, isLoading, error, hasResolvedInitialData } = usePerpsMarkets(
    {
      fullCatalog: true,
      skipInitialFetch:
        !alsoFetchCatalog &&
        !needsPerpsMarketCatalog({
          routeMarket,
          routeProviderId,
          defaultProviderId,
        }),
    },
  );

  const resolved = useMemo(
    () =>
      resolvePerpsMarket({
        routeMarket,
        routeProviderId,
        defaultProviderId,
        markets,
      }),
    [defaultProviderId, routeProviderId, markets, routeMarket],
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
