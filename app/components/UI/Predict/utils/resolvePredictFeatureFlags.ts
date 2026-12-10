import {
  VersionGatedFeatureFlag,
  validatedVersionGatedFeatureFlag,
} from '../../../../util/remoteFeatureFlag';
import {
  DEFAULT_EXTENDED_SPORTS_MARKETS_FLAG,
  DEFAULT_FEE_COLLECTION_FLAG,
  DEFAULT_HIDDEN_MARKETS_FLAG,
  DEFAULT_LIVE_SPORTS_FLAG,
  DEFAULT_MARKET_HIGHLIGHTS_FLAG,
  DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
  DEFAULT_PREDICT_SPORTS_FEED_FLAG,
  DEFAULT_WIMBLEDON_TAB_FLAG,
} from '../constants/flags';
import {
  DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES,
  filterSupportedLeagues,
} from '../constants/sports';
import {
  normalizeEnabledSportsMarketTypes,
  normalizeSportsMarketTypes,
} from '../providers/polymarket/outcomeGrouping';
import {
  parse,
  PredictFeeCollectionSchema,
  PredictHiddenMarketsSchema,
  PredictHomeCategoriesSchema,
  PredictSportsFeedSchema,
  PredictWimbledonTabSchema,
} from '../schemas';
import {
  PredictCryptoPriceFeedFlag,
  PredictExtendedSportsMarketsFlag,
  PredictFeatureFlags,
  PredictHiddenMarketsFlag,
  PredictLiveSportsFlag,
  PredictMarketHighlightsFlag,
  PredictWimbledonTabFlag,
} from '../types/flags';
import { unwrapRemoteFeatureFlag } from './flags';

export interface RawFeatureFlags {
  remoteFeatureFlags?: Record<string, unknown>;
}

// PolyBolt's format: 1 to 512 printable ASCII characters. It answers a
// malformed key with auth_invalid, which blocks the whole feed.
const CHAINLINK_API_KEY_FORMAT = /^[\x20-\x7E]{1,512}$/u;

/**
 * Reads the Chainlink API key from `predictCryptoPriceFeed`. A missing or
 * disabled flag, an app below `minimumVersion`, or a key that is empty or not
 * in PolyBolt's format all give no key, so the feed connects without one.
 *
 * @param flag - Raw `predictCryptoPriceFeed` value, direct or wrapped.
 * @returns The key, or undefined.
 */
function resolveChainlinkApiKey(flag: unknown): string | undefined {
  const cryptoPriceFeed =
    unwrapRemoteFeatureFlag<PredictCryptoPriceFeedFlag>(flag);
  if (!validatedVersionGatedFeatureFlag(cryptoPriceFeed)) {
    return undefined;
  }

  const key = cryptoPriceFeed?.chainlinkApiKey;
  if (typeof key !== 'string') {
    return undefined;
  }

  const trimmed = key.trim();
  return CHAINLINK_API_KEY_FORMAT.test(trimmed) ? trimmed : undefined;
}

function resolveBooleanFlag(flag: unknown, fallback = false): boolean {
  if (typeof flag === 'boolean') {
    return flag;
  }

  const unwrapped = unwrapRemoteFeatureFlag<{ enabled?: unknown }>(flag);
  if (typeof unwrapped?.enabled === 'boolean') {
    return unwrapped.enabled;
  }

  return fallback;
}

function resolveVersionGatedBooleanFlag(
  flag: unknown,
  fallback = false,
): boolean {
  return (
    validatedVersionGatedFeatureFlag(
      unwrapRemoteFeatureFlag<VersionGatedFeatureFlag>(flag),
    ) ?? fallback
  );
}

/**
 * Resolves the Predict feature flags used by both the controller and selectors.
 *
 * Reads the effective flag values from `remoteFeatureFlags`, which already has
 * `localOverrides` applied, so the dev override screen still works.
 *
 * @param rawState - Raw RemoteFeatureFlagController state slices used by Predict.
 * @returns The normalized Predict feature flag set.
 */
export function resolvePredictFeatureFlags(
  rawState: RawFeatureFlags,
): PredictFeatureFlags {
  const flags = {
    ...(rawState.remoteFeatureFlags ?? {}),
  };

  const liveSportsFlag =
    unwrapRemoteFeatureFlag<PredictLiveSportsFlag>(flags.predictLiveSports) ??
    DEFAULT_LIVE_SPORTS_FLAG;
  const liveSportsLeagues = liveSportsFlag.enabled
    ? filterSupportedLeagues(liveSportsFlag.leagues ?? [])
    : [];

  const rawMarketHighlightsFlag =
    unwrapRemoteFeatureFlag<PredictMarketHighlightsFlag>(
      flags.predictMarketHighlights,
    );
  const marketHighlightsFlag =
    rawMarketHighlightsFlag &&
    validatedVersionGatedFeatureFlag(
      rawMarketHighlightsFlag as unknown as VersionGatedFeatureFlag,
    )
      ? rawMarketHighlightsFlag
      : DEFAULT_MARKET_HIGHLIGHTS_FLAG;

  const rawHiddenMarketsFlag =
    unwrapRemoteFeatureFlag<PredictHiddenMarketsFlag>(
      flags.predictHiddenMarkets,
    );
  const parsedHiddenMarketsFlag = rawHiddenMarketsFlag
    ? parse(
        rawHiddenMarketsFlag,
        PredictHiddenMarketsSchema,
        DEFAULT_HIDDEN_MARKETS_FLAG,
      )
    : DEFAULT_HIDDEN_MARKETS_FLAG;
  const hiddenMarketsFlag =
    rawHiddenMarketsFlag &&
    validatedVersionGatedFeatureFlag(parsedHiddenMarketsFlag)
      ? parsedHiddenMarketsFlag
      : DEFAULT_HIDDEN_MARKETS_FLAG;

  const feeCollection = parse(
    unwrapRemoteFeatureFlag<PredictFeatureFlags['feeCollection']>(
      flags.predictFeeCollection,
    ),
    PredictFeeCollectionSchema,
    DEFAULT_FEE_COLLECTION_FLAG,
  );

  const extendedSportsFlag =
    unwrapRemoteFeatureFlag<PredictExtendedSportsMarketsFlag>(
      flags.predictExtendedSportsMarkets,
    ) ?? DEFAULT_EXTENDED_SPORTS_MARKETS_FLAG;
  const extendedSportsMarketsEnabled =
    validatedVersionGatedFeatureFlag(extendedSportsFlag);
  const extendedSportsMarketsLeagues = extendedSportsMarketsEnabled
    ? filterSupportedLeagues(extendedSportsFlag.leagues ?? [])
    : [];
  const enabledSportsMarketTypes = extendedSportsMarketsEnabled
    ? normalizeEnabledSportsMarketTypes(
        extendedSportsFlag.enabledSportsMarketTypes,
      )
    : [];
  const hasNonRegTimeSportsMarketTypes = Object.prototype.hasOwnProperty.call(
    extendedSportsFlag,
    'nonRegTimeSportsMarketTypes',
  );
  const nonRegTimeSportsMarketTypes =
    extendedSportsMarketsEnabled && hasNonRegTimeSportsMarketTypes
      ? normalizeSportsMarketTypes(
          extendedSportsFlag.nonRegTimeSportsMarketTypes,
        )
      : normalizeSportsMarketTypes(DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES);
  const fakOrdersEnabled = resolveVersionGatedBooleanFlag(
    flags.predictFakOrders,
  );
  const predictWithAnyTokenEnabled = resolveVersionGatedBooleanFlag(
    flags.predictWithAnyToken,
  );
  const predictUpDownEnabled = resolveVersionGatedBooleanFlag(
    flags.predictUpDown,
  );
  const predictPortfolioEnabled = resolveVersionGatedBooleanFlag(
    flags.predictPortfolio,
  );
  const predictHomeRedesignEnabled = resolveVersionGatedBooleanFlag(
    flags.predictHomeRedesign,
  );
  const predictSportCardLivePricesEnabled = resolveVersionGatedBooleanFlag(
    flags.predictSportCardLivePrices,
    true,
  );
  const isMembershipFeeWaiverEnabled = resolveBooleanFlag(
    flags.predictSubscriptionFeeWaiverEnabled,
  );
  const disablePolymarketV2Markets = resolveVersionGatedBooleanFlag(
    flags.predictDisablePolymarketV2Markets,
  );
  const chainlinkApiKey = resolveChainlinkApiKey(flags.predictCryptoPriceFeed);
  const parsedPredictSportsFeed = parse(
    unwrapRemoteFeatureFlag<PredictFeatureFlags['predictSportsFeed']>(
      flags.predictSportsFeed,
    ),
    PredictSportsFeedSchema,
    DEFAULT_PREDICT_SPORTS_FEED_FLAG,
  );
  const predictSportsFeed = validatedVersionGatedFeatureFlag(
    parsedPredictSportsFeed,
  )
    ? parsedPredictSportsFeed
    : DEFAULT_PREDICT_SPORTS_FEED_FLAG;
  const parsedPredictHomeCategories = parse(
    unwrapRemoteFeatureFlag<PredictFeatureFlags['predictHomeCategories']>(
      flags.predictHomeCategories,
    ),
    PredictHomeCategoriesSchema,
    DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
  );
  // An enabled flag with no renderable tiles would blank the Categories
  // section, so treat it like an invalid payload and keep the bundled rail.
  const predictHomeCategories =
    validatedVersionGatedFeatureFlag(parsedPredictHomeCategories) &&
    parsedPredictHomeCategories.categories.some(
      (category) => category.enabled !== false,
    )
      ? parsedPredictHomeCategories
      : DEFAULT_PREDICT_HOME_CATEGORIES_FLAG;
  const parsedPredictWimbledonTab = parse(
    unwrapRemoteFeatureFlag<PredictWimbledonTabFlag>(flags.predictWimbledon),
    PredictWimbledonTabSchema,
    DEFAULT_WIMBLEDON_TAB_FLAG,
  );
  const predictWimbledonTab = validatedVersionGatedFeatureFlag(
    parsedPredictWimbledonTab,
  )
    ? parsedPredictWimbledonTab
    : DEFAULT_WIMBLEDON_TAB_FLAG;

  return {
    feeCollection,
    liveSportsLeagues,
    extendedSportsMarketsLeagues,
    enabledSportsMarketTypes,
    nonRegTimeSportsMarketTypes,
    marketHighlightsFlag,
    hiddenMarketsFlag,
    fakOrdersEnabled,
    predictWithAnyTokenEnabled,
    predictUpDownEnabled,
    predictPortfolioEnabled,
    predictHomeRedesignEnabled,
    predictSportCardLivePricesEnabled,
    isMembershipFeeWaiverEnabled,
    disablePolymarketV2Markets,
    predictSportsFeed,
    predictHomeCategories,
    predictWimbledonTab,
    ...(chainlinkApiKey && { chainlinkApiKey }),
  };
}
