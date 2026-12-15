/** Reads the current MetaMetrics setting for Predict API requests. */
export type AnalyticsEnabledGetter = () => boolean;

/** Request-time MetaMetrics setting header for Predict API requests. */
export const PREDICT_API_ANALYTICS_ENABLED_HEADER =
  'x-metamask-analyticsenabled';

interface PredictClientHeadersOptions {
  clientVersion: string;
  clientPlatform: string;
}

export interface PredictApiHeadersOptions extends PredictClientHeadersOptions {
  getAnalyticsEnabled: AnalyticsEnabledGetter;
}

/** Client identification headers shared by the Predict API and venue registry. */
export const buildPredictClientHeaders = ({
  clientVersion,
  clientPlatform,
}: PredictClientHeadersOptions): Record<string, string> => ({
  'x-metamask-clientproduct': 'metamask-mobile',
  'x-metamask-clientversion': clientVersion,
  'x-metamask-clientplatform': clientPlatform,
});

/** Reads the setting; any error or non-true value reports false. */
const readAnalyticsEnabled = (
  getAnalyticsEnabled: AnalyticsEnabledGetter,
): boolean => {
  try {
    const enabled: unknown = getAnalyticsEnabled();
    return enabled === true;
  } catch {
    return false;
  }
};

/**
 * Client identification headers for every Predict API request. The
 * analytics header is read from `getAnalyticsEnabled` on each call so a
 * Settings change applies to the next request.
 */
export const buildPredictApiHeaders = ({
  clientVersion,
  clientPlatform,
  getAnalyticsEnabled,
}: PredictApiHeadersOptions): Record<string, string> => ({
  ...buildPredictClientHeaders({ clientVersion, clientPlatform }),
  [PREDICT_API_ANALYTICS_ENABLED_HEADER]: readAnalyticsEnabled(
    getAnalyticsEnabled,
  )
    ? 'true'
    : 'false',
});
