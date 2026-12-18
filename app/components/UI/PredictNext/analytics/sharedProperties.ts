import type { AnalyticsEventProperties } from '@metamask/analytics-controller';
import type { Json } from '@metamask/type-utils';
import type {
  PredictConfiguredVenue,
  PredictImplementation,
} from '../implementation/types';
import { PredictEventValues } from './eventVocabulary';

/** Properties that identify Predict's native trade funnel. */
export const PREDICT_TRADE_FUNNEL_PROPERTIES = {
  trade_type: 'Predict',
  implementation_type: 'native',
} as const;

/** Venues an event may name. The schema rejects any other value. */
export const PREDICT_ANALYTICS_VENUES = [
  PredictEventValues.VENUE.KALSHI,
  PredictEventValues.VENUE.POLYMARKET,
] as const satisfies readonly PredictConfiguredVenue[];

export const PREDICT_IMPLEMENTATIONS = [
  PredictEventValues.PREDICT_IMPLEMENTATION.NEXT,
  PredictEventValues.PREDICT_IMPLEMENTATION.LEGACY,
] as const satisfies readonly PredictImplementation[];

/** Can this user trade yet. See `accountReadiness.ts` for the mapping. */
export const PREDICT_ACCOUNT_READINESS = [
  'ready',
  'setup_required',
  'setup_in_progress',
  'ineligible',
  'unknown',
] as const;
export type PredictAccountReadiness =
  (typeof PREDICT_ACCOUNT_READINESS)[number];

/** Where the visit came from. See `visitEntry.ts` for the mapping. */
export const PREDICT_ATTRIBUTION_SOURCES = [
  'organic',
  'deeplink',
  'notification',
  'campaign',
  'share',
  'unknown',
] as const;
export type PredictAttributionSource =
  (typeof PREDICT_ATTRIBUTION_SOURCES)[number];

/** The Kalshi or Polymarket environment, not the Predict API's. */
export const PREDICT_ANALYTICS_VENUE_ENVIRONMENTS = [
  'production',
  'sandbox',
  'unknown',
] as const;
export type PredictAnalyticsVenueEnvironment =
  (typeof PREDICT_ANALYTICS_VENUE_ENVIRONMENTS)[number];

/** The Predict screen that sent an event. Sheets are components, not screens. */
export const PREDICT_ANALYTICS_SCREENS = [
  'predict_home',
  'predict_feed',
  'predict_event',
  'predict_search',
  'predict_portfolio',
  'predict_deposit',
  'predict_withdraw',
] as const;
export type PredictAnalyticsScreen = (typeof PREDICT_ANALYTICS_SCREENS)[number];

/** The card or surface that opened the Order sheet (Analytics 9). */
export const PREDICT_ORDER_ORIGIN_COMPONENTS = [
  'home_trending_card',
  'home_games_card',
  'feed_preview_card',
  'feed_card',
  'search_result_card',
  'homepage_discovery_card',
  'explore_trending_card',
  'event_market_card',
  'event_position_card',
  'up_down_card',
] as const;
export type PredictOrderOriginComponent =
  (typeof PREDICT_ORDER_ORIGIN_COMPONENTS)[number];

/** The part of a screen that sent an event. */
export const PREDICT_ANALYTICS_COMPONENTS = [
  'order_sheet',
  'price_details_sheet',
  'rules_sheet',
  'event_info_sheet',
  'window_settlement_sheet',
  'get_started_banner',
  'venue_picker',
  'region_block',
  'deposit_in_progress_sheet',
  'deposit_status_line',
  'portfolio_summary_card',
  'portfolio_recovery_panel',
  'live_now_carousel',
  ...PREDICT_ORDER_ORIGIN_COMPONENTS,
] as const;
export type PredictAnalyticsComponent =
  (typeof PREDICT_ANALYTICS_COMPONENTS)[number];

type LegacyEntryPointValue =
  (typeof PredictEventValues.ENTRY_POINT)[keyof typeof PredictEventValues.ENTRY_POINT];

/**
 * How the user reached Predict: the legacy surfaces, plus `deeplink` for every
 * link, `notification`, `venue_picker`, `region_block`, and the reserved
 * `step_up_prompt`. Never free text: a link's origin goes in
 * `attribution_source` instead.
 */
export type PredictAnalyticsEntryPoint =
  | LegacyEntryPointValue
  | 'deeplink'
  | 'notification'
  | 'venue_picker'
  | 'region_block'
  | 'step_up_prompt';

export const PREDICT_ANALYTICS_ENTRY_POINTS: readonly PredictAnalyticsEntryPoint[] =
  [
    ...Object.values(PredictEventValues.ENTRY_POINT),
    'deeplink',
    'notification',
    'venue_picker',
    'region_block',
    'step_up_prompt',
  ];

/** Properties every Predict event carries, old and new. */
export interface PredictLegacySharedProperties {
  venue: PredictConfiguredVenue;
  predict_implementation: 'legacy';
}

/** Properties every new Predict event carries. */
export interface PredictNextSharedProperties {
  venue: PredictConfiguredVenue;
  predict_implementation: 'next';
  account_readiness: PredictAccountReadiness;
  /** Absent only when the caller that opened Predict named no entry point. */
  entry_point?: PredictAnalyticsEntryPoint;
  attribution_source: PredictAttributionSource;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  /** Absent outside Predict: wallet homepage, Explore, wallet Activity. */
  predict_screen?: PredictAnalyticsScreen;
  predict_component?: PredictAnalyticsComponent;
  predict_session_id: string;
  venue_environment: PredictAnalyticsVenueEnvironment;
}

export type PredictSharedProperties =
  | PredictLegacySharedProperties
  | PredictNextSharedProperties;

type PredictSharedPropertyName = keyof PredictNextSharedProperties;

/**
 * An event's own properties. Shared properties are not the sender's to set,
 * except `venue`, which names the Venue the event is about when that is not
 * the Active Venue.
 */
export type PredictEventOwnProperties = Record<string, Json | undefined> & {
  venue?: PredictConfiguredVenue;
} & {
  [Name in Exclude<PredictSharedPropertyName, 'venue'>]?: never;
};

const isOneOf = <Value extends string>(
  values: readonly Value[],
  value: unknown,
): value is Value =>
  typeof value === 'string' && (values as readonly string[]).includes(value);

const isOptionalOneOf = <Value extends string>(
  values: readonly Value[],
  value: unknown,
): boolean => value === undefined || isOneOf(values, value);

const isOptionalText = (value: unknown): boolean =>
  value === undefined || typeof value === 'string';

/**
 * Whether every shared property holds an allowed value. Types keep callers
 * honest; this keeps values that arrive untyped (route params, links) from
 * reaching the schema.
 */
export const isValidPredictSharedProperties = (
  shared: PredictSharedProperties,
): boolean => {
  if (
    !isOneOf(PREDICT_ANALYTICS_VENUES, shared.venue) ||
    !isOneOf(PREDICT_IMPLEMENTATIONS, shared.predict_implementation)
  ) {
    return false;
  }
  if (shared.predict_implementation === 'legacy') {
    return true;
  }
  return (
    isOneOf(PREDICT_ACCOUNT_READINESS, shared.account_readiness) &&
    isOptionalOneOf(PREDICT_ANALYTICS_ENTRY_POINTS, shared.entry_point) &&
    isOneOf(PREDICT_ATTRIBUTION_SOURCES, shared.attribution_source) &&
    isOptionalText(shared.utm_source) &&
    isOptionalText(shared.utm_medium) &&
    isOptionalText(shared.utm_campaign) &&
    isOptionalOneOf(PREDICT_ANALYTICS_SCREENS, shared.predict_screen) &&
    isOptionalOneOf(PREDICT_ANALYTICS_COMPONENTS, shared.predict_component) &&
    typeof shared.predict_session_id === 'string' &&
    shared.predict_session_id.length > 0 &&
    isOneOf(PREDICT_ANALYTICS_VENUE_ENVIRONMENTS, shared.venue_environment)
  );
};

/**
 * An event's properties: its own, then the shared ones, which always win.
 * Absent optional properties are left out rather than sent empty.
 */
export const buildPredictEventProperties = (
  shared: PredictSharedProperties,
  own: PredictEventOwnProperties = {},
): AnalyticsEventProperties => {
  const properties: AnalyticsEventProperties = {};
  for (const [name, value] of Object.entries(own)) {
    if (name !== 'venue' && value !== undefined) {
      properties[name] = value;
    }
  }
  for (const [name, value] of Object.entries(shared)) {
    if (value !== undefined) {
      properties[name] = value;
    }
  }
  return properties;
};
