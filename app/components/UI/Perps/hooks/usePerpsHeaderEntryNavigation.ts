import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { selectPerpsWatchlistEnabledFlag } from '../selectors/featureFlags';
import { selectPerpsWatchlistMarkets } from '../selectors/perpsController';
import { resolvePerpsHeaderEntryTarget } from '../utils/perpsHeaderEntryNavigation';
import {
  useIsPerpsProModeActive,
  type PerpsHomeNavigationTarget,
} from '../utils/perpsModeSwitch';

export interface UsePerpsHeaderEntryNavigationResult {
  /**
   * Wallet-home "go to Perps" target. Lite/casual users keep Perps Home;
   * Pro users open the market list.
   */
  getTarget: (
    extraParams?: Record<string, unknown>,
  ) => PerpsHomeNavigationTarget;
  /**
   * Destination after a committed switch into Pro (mode chooser).
   * Always opens the market list, because the caller has already chosen Pro.
   */
  getProSwitchTarget: (
    extraParams?: Record<string, unknown>,
  ) => PerpsHomeNavigationTarget;
}

export function usePerpsHeaderEntryNavigation(): UsePerpsHeaderEntryNavigationResult {
  const isProModeActive = useIsPerpsProModeActive();
  const isWatchlistEnabled = useSelector(selectPerpsWatchlistEnabledFlag);
  const watchlistSymbols = useSelector(selectPerpsWatchlistMarkets);
  const watchlistCount = Array.isArray(watchlistSymbols)
    ? watchlistSymbols.length
    : 0;

  const getTarget = useCallback(
    (extraParams?: Record<string, unknown>) =>
      resolvePerpsHeaderEntryTarget({
        isEligible: isProModeActive,
        watchlistCount,
        isWatchlistEnabled,
        extraParams,
      }),
    [isProModeActive, isWatchlistEnabled, watchlistCount],
  );

  const getProSwitchTarget = useCallback(
    (extraParams?: Record<string, unknown>) =>
      resolvePerpsHeaderEntryTarget({
        isEligible: true,
        watchlistCount,
        isWatchlistEnabled,
        extraParams,
      }),
    [isWatchlistEnabled, watchlistCount],
  );

  return {
    getTarget,
    getProSwitchTarget,
  };
}
