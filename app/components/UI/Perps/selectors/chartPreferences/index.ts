import { createSelector } from 'reselect';
import { RootState } from '../../../../../reducers';
import {
  isMovingAverage,
  TOKEN_DETAILS_TOGGLE_INDICATORS,
} from '../../../Charts/AdvancedChart/indicatorRegistry';
import {
  CandlePeriod,
  DEFAULT_CANDLE_PERIOD,
} from '@metamask/perps-controller';

const selectSettings = (state: RootState) => state.settings;

export const selectPerpsChartPreferences = createSelector(
  selectSettings,
  (settingsState: Record<string, unknown>) => {
    const preferences = settingsState.perpsChartPreferences as
      | Record<string, unknown>
      | undefined;
    return {
      preferredCandlePeriod:
        (preferences?.preferredCandlePeriod as string) ?? DEFAULT_CANDLE_PERIOD,
    };
  },
);

export const selectPerpsChartPreferredCandlePeriod = createSelector(
  selectPerpsChartPreferences,
  (preferences): CandlePeriod => {
    const period = preferences.preferredCandlePeriod;
    // Validate that the stored value is a valid CandlePeriod
    if (Object.values(CandlePeriod).includes(period as CandlePeriod)) {
      return period as CandlePeriod;
    }
    // Fallback to default if invalid
    return DEFAULT_CANDLE_PERIOD;
  },
);

const DEFAULT_PERPS_CHART_INDICATORS: string[] = ['Volume'];
const SELECTABLE_INDICATORS = new Set(
  TOKEN_DETAILS_TOGGLE_INDICATORS.map(({ name }) => name),
);

const selectSavedIndicators = (state: RootState): unknown =>
  (state.settings as { perpsChartPreferences?: { indicators?: unknown } })
    .perpsChartPreferences?.indicators;

/**
 * Saved indicator names for the Perps chart. Defaults to Volume only and
 * drops names the shared registry does not offer in the indicator bar.
 */
export const selectPerpsChartIndicators = createSelector(
  selectSavedIndicators,
  (saved): string[] => {
    if (!Array.isArray(saved)) {
      return DEFAULT_PERPS_CHART_INDICATORS;
    }
    return saved.filter(
      (name): name is string =>
        typeof name === 'string' &&
        (SELECTABLE_INDICATORS.has(name) || isMovingAverage(name)),
    );
  },
);

/** Whether fill pills (B / S) show on the Perps chart. On unless turned off. */
export const selectPerpsChartShowFills = (state: RootState): boolean =>
  (state.settings as { perpsChartPreferences?: { showFills?: unknown } })
    .perpsChartPreferences?.showFills !== false;
