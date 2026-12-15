import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';

/**
 * Chart library configured for Perps charts. The advanced chart is the only
 * configured library; the effective library can still drop to lightweight when
 * the advanced chart errors and the fallback chart is rendered.
 */
export const PERPS_CONFIGURED_CHART_LIBRARY: string =
  PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED;

export const getPerpsChartAnalyticsProperties = (chartLibrary: string) => ({
  [PERPS_EVENT_PROPERTY.CHART_LIBRARY]: chartLibrary,
  [PERPS_EVENT_PROPERTY.ASSET_TYPE]: PERPS_EVENT_VALUE.ASSET_TYPE.PERP,
});

export type PerpsChartAnalyticsProperties = ReturnType<
  typeof getPerpsChartAnalyticsProperties
>;
