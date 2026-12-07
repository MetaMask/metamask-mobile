import AppConstants from '../../../../core/AppConstants';
import type { TransactionActiveAbTestEntry } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import {
  PREDICT_ANALYTICS_ENTRY_POINTS,
  type PredictAnalyticsEntryPoint,
  type PredictAttributionSource,
} from './sharedProperties';

/** What a Predict link says about where it came from. Minted by the link parser. */
export interface PredictLinkAttribution {
  /** The link's origin (`deeplink`, `push-notification`, `braze`, ...). */
  origin: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

/**
 * How a Predict visit started. It travels with the navigation into Predict and
 * stays with the visit through every screen and sheet.
 */
export interface PredictVisitEntry {
  entryPoint?: PredictAnalyticsEntryPoint;
  attributionSource: PredictAttributionSource;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  /** Active A/B test assignments to attribute downstream trades to. */
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
}

/** `utm_source` of the Predict share link. */
const SHARE_UTM_SOURCE = 'user_shared';

const { DEEPLINKS } = AppConstants;

const ATTRIBUTION_BY_ORIGIN: Record<string, PredictAttributionSource> = {
  [DEEPLINKS.ORIGIN_DEEPLINK]: 'deeplink',
  [DEEPLINKS.ORIGIN_QR_CODE]: 'deeplink',
  [DEEPLINKS.ORIGIN_IN_APP_BROWSER]: 'deeplink',
  [DEEPLINKS.ORIGIN_NOTIFICATION]: 'notification',
  [DEEPLINKS.ORIGIN_PUSH_NOTIFICATION]: 'notification',
  [DEEPLINKS.ORIGIN_BRAZE]: 'campaign',
  [DEEPLINKS.ORIGIN_CAROUSEL]: 'campaign',
  [DEEPLINKS.ORIGIN_PERPS_OUTREACH]: 'campaign',
};

/** `attribution_source` for a link. The share link wins over its origin. */
export const getLinkAttributionSource = ({
  origin,
  utmSource,
}: Pick<
  PredictLinkAttribution,
  'origin' | 'utmSource'
>): PredictAttributionSource =>
  utmSource === SHARE_UTM_SOURCE
    ? 'share'
    : Object.prototype.hasOwnProperty.call(ATTRIBUTION_BY_ORIGIN, origin)
      ? ATTRIBUTION_BY_ORIGIN[origin]
      : 'unknown';

const isEntryPoint = (value: unknown): value is PredictAnalyticsEntryPoint =>
  typeof value === 'string' &&
  (PREDICT_ANALYTICS_ENTRY_POINTS as readonly string[]).includes(value);

/** What an intent knows about how it opens Predict. */
export interface PredictVisitEntrySource {
  entryPoint?: string;
  link?: PredictLinkAttribution;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
}

/**
 * The visit entry an intent opens Predict with. Every link sends plain
 * `deeplink`, with its origin in `attribution_source` and its UTM tags from
 * the link itself. Anything else is organic.
 */
export const toPredictVisitEntry = ({
  entryPoint,
  link,
  transactionActiveAbTests,
}: PredictVisitEntrySource): PredictVisitEntry => ({
  ...(link
    ? {
        entryPoint: 'deeplink',
        attributionSource: getLinkAttributionSource(link),
        ...(link.utmSource ? { utmSource: link.utmSource } : {}),
        ...(link.utmMedium ? { utmMedium: link.utmMedium } : {}),
        ...(link.utmCampaign ? { utmCampaign: link.utmCampaign } : {}),
      }
    : {
        ...(isEntryPoint(entryPoint) ? { entryPoint } : {}),
        attributionSource: 'organic',
      }),
  ...(transactionActiveAbTests?.length ? { transactionActiveAbTests } : {}),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * A legacy link entry point is the origin with `_<utm_source>` appended
 * (`deeplink_twitter`). Origins hold no `_`, so the first one splits them.
 */
const fromLegacyLinkEntryPoint = (entryPoint: string): PredictVisitEntry => {
  const separator = entryPoint.indexOf('_');
  const origin = separator < 0 ? entryPoint : entryPoint.slice(0, separator);
  const utmSource =
    separator < 0 ? undefined : entryPoint.slice(separator + 1) || undefined;
  return toPredictVisitEntry({ link: { origin, utmSource } });
};

/**
 * The visit entry the `Predict` root route was opened with. PredictNext
 * targets carry `predictEntry`. Before the Active Venue resolves, Home opens
 * with today's legacy params, so their `entryPoint` and A/B tests are read
 * instead. A route opened with neither is an organic visit.
 */
export const readPredictVisitEntry = (
  rootParams: unknown,
): PredictVisitEntry => {
  if (!isRecord(rootParams)) {
    return { attributionSource: 'organic' };
  }
  const { predictEntry, params } = rootParams;
  if (isRecord(predictEntry)) {
    return predictEntry as unknown as PredictVisitEntry;
  }
  if (!isRecord(params)) {
    return { attributionSource: 'organic' };
  }
  const transactionActiveAbTests = Array.isArray(
    params.transactionActiveAbTests,
  )
    ? (params.transactionActiveAbTests as TransactionActiveAbTestEntry[])
    : undefined;
  const { entryPoint } = params;
  if (typeof entryPoint === 'string' && !isEntryPoint(entryPoint)) {
    return {
      ...fromLegacyLinkEntryPoint(entryPoint),
      ...(transactionActiveAbTests?.length ? { transactionActiveAbTests } : {}),
    };
  }
  return toPredictVisitEntry({
    entryPoint: typeof entryPoint === 'string' ? entryPoint : undefined,
    transactionActiveAbTests,
  });
};
