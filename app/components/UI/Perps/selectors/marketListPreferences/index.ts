import { createSelector } from 'reselect';
import {
  MARKET_CATEGORIES,
  type MarketTypeFilter,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import type { RootState } from '../../../../../reducers';
import { selectPerpsLighterProviderEnabledFlag } from '../featureFlags';

const VALID_MARKET_TYPE_FILTERS = new Set<MarketTypeFilter>([
  'all',
  'new',
  ...MARKET_CATEGORIES,
]);

export interface PerpsMarketListPreferences {
  marketTypeFilter: MarketTypeFilter;
  showFavoritesOnly: boolean;
}

const DEFAULT_MARKET_LIST_PREFERENCES: PerpsMarketListPreferences = {
  marketTypeFilter: 'all',
  showFavoritesOnly: false,
};

const selectSettings = (state: RootState) => state.settings;

const isMarketTypeFilter = (value: unknown): value is MarketTypeFilter =>
  typeof value === 'string' &&
  VALID_MARKET_TYPE_FILTERS.has(value as MarketTypeFilter);

const selectPerpsMarketListPreferencesRaw = createSelector(
  selectSettings,
  (settingsState: Record<string, unknown>): PerpsMarketListPreferences => {
    const preferences = settingsState.perpsMarketListPreferences as
      | Record<string, unknown>
      | undefined;

    return {
      marketTypeFilter: isMarketTypeFilter(preferences?.marketTypeFilter)
        ? preferences.marketTypeFilter
        : DEFAULT_MARKET_LIST_PREFERENCES.marketTypeFilter,
      showFavoritesOnly: preferences?.showFavoritesOnly === true,
    };
  },
);

export const selectPerpsMarketListPreferences =
  selectPerpsMarketListPreferencesRaw;

/**
 * Venues that are actually usable right now (for example Lighter is only
 * available when its flag is on).
 */
export const selectLighterEnabled = createSelector(
  (state: RootState) => state,
  (state) => selectPerpsLighterProviderEnabledFlag(state),
);

export const selectAvailableProviderIds = createSelector(
  selectLighterEnabled,
  (lighterEnabled): PerpsProviderType[] =>
    lighterEnabled ? ['hyperliquid', 'lighter'] : ['hyperliquid'],
);
