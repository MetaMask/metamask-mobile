import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import { CandlePeriod, PERPS_CONSTANTS } from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import { setPerpsChartPreferredCandlePeriod } from '../../../../actions/settings';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import Logger from '../../../../util/Logger';
import {
  getPerpsChartAnalyticsProperties,
  PERPS_CONFIGURED_CHART_LIBRARY,
} from '../utils/chartAnalytics';
import { usePerpsEventTracking } from './usePerpsEventTracking';

interface UsePerpsChartInteractionsOptions {
  asset?: string;
  /** Resets the chart library back to the configured one when it changes. */
  resetKey: string;
  chartErrorMessage: string;
}

export const usePerpsChartInteractions = ({
  asset,
  resetKey,
  chartErrorMessage,
}: UsePerpsChartInteractionsOptions) => {
  const configuredChartLibrary = PERPS_CONFIGURED_CHART_LIBRARY;
  const [effectiveChartLibrary, setEffectiveChartLibrary] = useState(
    configuredChartLibrary,
  );
  const chartAnalyticsProperties = useMemo(
    () => getPerpsChartAnalyticsProperties(effectiveChartLibrary),
    [effectiveChartLibrary],
  );

  useEffect(() => {
    setEffectiveChartLibrary(configuredChartLibrary);
  }, [configuredChartLibrary, resetKey]);

  const resetChartLibrary = useCallback(() => {
    setEffectiveChartLibrary(configuredChartLibrary);
  }, [configuredChartLibrary]);

  const dispatch = useDispatch();
  const { track } = usePerpsEventTracking();

  const handleCandlePeriodChange = useCallback(
    (newPeriod: CandlePeriod) => {
      dispatch(setPerpsChartPreferredCandlePeriod(newPeriod));
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.ASSET]: asset || '',
        ...chartAnalyticsProperties,
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.CANDLE_PERIOD_CHANGED,
        [PERPS_EVENT_PROPERTY.CANDLE_PERIOD]: newPeriod,
      });
    },
    [asset, chartAnalyticsProperties, dispatch, track],
  );

  const handleChartError = useCallback(
    (error?: Error | string) => {
      const errorMessage =
        typeof error === 'string'
          ? error
          : (error?.message ?? chartErrorMessage);

      Logger.error(new Error(errorMessage), {
        tags: { feature: PERPS_CONSTANTS.FeatureName },
      });
      track(MetaMetricsEvents.PERPS_ERROR, {
        [PERPS_EVENT_PROPERTY.ERROR_TYPE]: PERPS_EVENT_VALUE.ERROR_TYPE.WARNING,
        [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: errorMessage,
        [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
          PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_MARKET_DETAILS,
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.ASSET_DETAILS,
        [PERPS_EVENT_PROPERTY.ASSET]: asset || '',
        ...chartAnalyticsProperties,
      });

      // Fall back to the Lightweight chart after an Advanced chart failure.
      setEffectiveChartLibrary(PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT);
    },
    [asset, chartAnalyticsProperties, chartErrorMessage, track],
  );

  return {
    effectiveChartLibrary,
    chartAnalyticsProperties,
    handleCandlePeriodChange,
    handleChartError,
    resetChartLibrary,
  };
};
