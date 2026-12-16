import type { MarketTypeFilter } from '@metamask/perps-controller';
import Routes from '../../../../constants/navigation/Routes';
import {
  resolvePerpsHomeNavigationTarget,
  type PerpsHomeNavigationTarget,
} from './perpsModeSwitch';

/**
 * Isolates the wallet-home Perps section header from other `home_section`
 * taps (asset tiles, explore pill) on Perp Screen Viewed.
 *
 * Client-local until `@metamask/perps-controller` adds this value to
 * `PERPS_EVENT_VALUE.BUTTON_LOCATION`. Pro asset-details Screen Viewed
 * forwards the route param when an entry point sets it.
 */
export const PERPS_SECTION_HEADER_BUTTON_LOCATION = 'perps_section_header';

export interface ResolvePerpsHeaderEntryTargetArgs {
  /** Pro mode is active, or the user is committing a switch into Pro. */
  isEligible: boolean;
  watchlistCount: number;
  /**
   * When false, saved symbols cannot be shown, so the market list opens on All.
   * Defaults to on so callers that have not read the flag keep Watchlist.
   */
  isWatchlistEnabled?: boolean;
  extraParams?: Record<string, unknown>;
}

const marketListParams = (
  watchlistCount: number,
  extraParams: Record<string, unknown>,
): Record<string, unknown> => {
  if (watchlistCount > 0) {
    return {
      ...extraParams,
      showWatchlistOnly: true,
    };
  }

  // Explicit All tab. Omitting these lets a saved category or watchlist
  // filter win, which would skip the empty-watchlist default.
  const allTab: MarketTypeFilter = 'all';
  return {
    ...extraParams,
    showWatchlistOnly: false,
    defaultMarketTypeFilter: allTab,
  };
};

/**
 * Resolves where a Pro entry point opens.
 *
 * Ineligible (Lite/casual) callers keep the Perps Home target. Eligible
 * callers open the market list on Watchlist when the watchlist feature is on
 * and it has at least one symbol, otherwise All.
 */
export const resolvePerpsHeaderEntryTarget = ({
  isEligible,
  watchlistCount,
  isWatchlistEnabled = true,
  extraParams = {},
}: ResolvePerpsHeaderEntryTargetArgs): PerpsHomeNavigationTarget => {
  if (!isEligible) {
    return resolvePerpsHomeNavigationTarget(false, extraParams);
  }

  const visibleWatchlistCount = isWatchlistEnabled ? watchlistCount : 0;

  return {
    screen: Routes.PERPS.MARKET_LIST,
    params: marketListParams(visibleWatchlistCount, extraParams),
  };
};
