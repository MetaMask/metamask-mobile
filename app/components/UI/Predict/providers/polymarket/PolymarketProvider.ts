import {
  SignTypedDataVersion,
  type TypedMessageParams,
} from '@metamask/keyring-controller';
import {
  CHAIN_IDS,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { Hex, numberToHex } from '@metamask/utils';
import { getAddress, Interface, parseUnits } from 'ethers/lib/utils';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { DevLogger } from '../../../../../core/SDKConnect/utils/DevLogger';
import Logger, { type LoggerErrorOptions } from '../../../../../util/Logger';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import { analytics } from '../../../../../util/analytics/analytics';
import { UserProfileProperty } from '../../../../../util/metrics/UserSettingsAnalyticsMetaData/UserProfileAnalyticsMetaData.types';
import {
  generateTransferData,
  isSmartContractAddress,
} from '../../../../../util/transactions';
import { PREDICT_CONSTANTS, PREDICT_ERROR_CODES } from '../../constants/errors';
import {
  PredictEventProperties,
  PredictEventValues,
  PredictTradeStatus,
  type PredictTradeStatusValue,
} from '../../constants/eventNames';
import { filterSupportedLeagues } from '../../constants/sports';
import { reportPredictError } from '../../utils/predictErrorHandler';
import { getPrimarySportsCardOutcomes } from '../../utils/sports';
import { resolveReferencePriceWindow } from '../../utils/referencePriceWindow';
import { PREDICT_ACTIVITY_PAGE_SIZE } from '../../constants/transactions';
import { SERIES_MAX_EVENTS } from '../../utils/series';
import { withLegacyPredictVenue } from '../../utils/legacyVenueAnalytics';
import { isActionableClaimablePosition } from '../../utils/positions';
import {
  CryptoPriceHistoryPoint,
  CryptoPriceSubscriptionOptions,
  GetCryptoPriceHistoryParams,
  GetPriceHistoryParams,
  GetCryptoTargetPriceParams,
  GetPriceParams,
  GetPriceResponse,
  GetSeriesParams,
  PredictActivityPage,
  PredictCategory,
  PredictFeePolicy,
  PredictMarket,
  PredictPosition,
  PredictPositionStatus,
  PredictPriceHistoryPoint,
  PredictSportsLeague,
  PriceResult,
  Side,
  UnrealizedPnL,
} from '../../types';
import {
  AccountState,
  BeforeSignClaimParams,
  BeforeSignClaimResult,
  ClaimOrderParams,
  ClaimOrderResponse,
  ConnectionStatus,
  ConnectionStatusCallback,
  CryptoPriceUpdateCallback,
  GameUpdateCallback,
  GeoBlockResponse,
  GetActivityParams,
  GetAccountStateParams,
  GetBalanceParams,
  GetMarketsParams,
  GetMarketsResult,
  GetPositionsParams,
  OrderbookCallback,
  OrderPreview,
  OrderResult,
  PlaceOrderParams,
  PredictFilterOption,
  PredictFilterOptionsParams,
  PredictMarketListParams,
  PredictMarketListResponse,
  PredictProvider,
  PrepareDepositParams,
  PrepareDepositResponse,
  PrepareWithdrawParams,
  PrepareWithdrawResponse,
  PreviewMaxBuyOrderParams,
  PreviewOrderParams,
  PriceUpdateCallback,
  PublishClaimParams,
  PublishClaimResult,
  SearchMarketsParams,
  Signer,
  SignWithdrawParams,
  SignWithdrawResponse,
  GetWithdrawSimulationParams,
  GetWithdrawSimulationResponse,
} from '../types';
import {
  COLLATERAL_TOKEN_DECIMALS,
  ORDER_RATE_LIMIT_MS,
  POLYGON_MAINNET_CHAIN_ID,
  POLYMARKET_PROVIDER_ID,
  SAFE_EXEC_GAS_LIMIT,
  V1_MARKET_VERSION,
  V2_MARKET_VERSION,
} from './constants';
import {
  computeProxyAddress,
  createPermit2FeeAuthorization,
  getSafeTransferAmount,
  getSafeTransferAmountRaw,
} from './safe/utils';
import { Permit2FeeAuthorization } from './safe/types';
import {
  ApiKeyCreds,
  OrderResponse,
  OrderType,
  SignatureType,
  PolymarketApiEvent,
  PolymarketApiEventsKeysetResponse,
  PolymarketApiMarket,
  PolymarketApiTeam,
  PolymarketDataApiV2Response,
  PolymarketPositionV2,
  PolymarketActivityV2,
  PolymarketUserPnlV2Response,
} from './types';
import {
  createApiKey,
  encodeErc20Transfer,
  fetchEventsFromPolymarketApi,
  fetchMarketsFromPolymarketApi,
  fetchRelatedTagsFromPolymarketApi,
  mapPolymarketActivityV2,
  mapPolymarketPositionsV2,
  normalizeRelatedTagsToFilterOptions,
  fetchCarouselFromPolymarketApi,
  getBalance,
  isPartialPayoutCandidate,
  getL2Headers,
  fetchChildEventsFromGammaApi,
  getMarketDetailsFromGammaApi,
  getOrderBook,
  getPolymarketEndpoints,
  getRawBalance,
  mergeChildEventsIntoParent,
  parsePolymarketActivity,
  parsePolymarketEvents,
  parseMarketOutcomeTokenIds,
  parsePolymarketPositions,
  previewOrder,
  previewMaxBuyOrder,
  searchEventsFromPolymarketApi,
} from './utils';
import { PredictFeatureFlags } from '../../types/flags';
import {
  extractNeededTeamsFromEvents,
  getEventLeague,
  isLiveSportsEvent,
} from '../../utils/gameParser';
import { GameCache } from './GameCache';
import { TeamsCache } from './TeamsCache';
import { WebSocketManager } from './WebSocketManager';
import type { PolyBoltCredentials } from './polyboltCryptoFeed';
import {
  getPolymarketProtocolForMarketVersion,
  getProtocolWithdrawTokenAddress,
  POLYMARKET_POSITIONS_PROTOCOL,
  POLYMARKET_V2_PROTOCOL,
  type PolymarketProtocolDefinition,
  type PolymarketTradeProtocol,
} from './protocol/definitions';
import {
  buildProtocolUnsignedOrder,
  getPreviewFeeRateBpsForProtocol,
  getProtocolVerifyingContract,
  serializeProtocolRelayerOrder,
  signProtocolOrder,
} from './protocol/orderCodec';
import {
  fetchClobOrderStatus,
  isTerminalOrderStatus,
  isUnconfirmedInsertStatus,
  submitProtocolClobOrder,
} from './protocol/transport';
import {
  buildClaimTransaction,
  partitionClaimPositions,
  planDepositWalletClaim,
  type ClaimMarketVersions,
} from './preflight/claim';
import { buildDepositMaintenanceTransaction } from './preflight/deposit';
import { planDepositWalletPreflight } from './preflight/depositWallet';
import { buildLegacySafeMigrationSweepTransaction } from './preflight/legacySafeMigration';
import { buildTradeAllowancesTx } from './preflight/trade';
import {
  buildUnsignedWithdrawTransaction,
  buildWithdrawTransaction,
} from './preflight/withdraw';
import {
  batchDepositWalletClaimCalls,
  DEPOSIT_WALLET_TRANSACTION_POLL_INTERVAL_MS,
  DepositWalletBatchSubmissionDeadlineError,
  DepositWalletTransactionWaitTimeoutError,
  executeDepositWalletBatch,
  getDepositWalletRelayerTransactionId,
  requestDepositWalletCreate,
  resolveDepositWalletAddress,
  syncDepositWalletCollateralBalanceAllowance,
  syncDepositWalletPositionBalanceAllowance,
  toDepositWalletCalls,
  waitForDepositWalletDeployed,
  waitForDepositWalletTransaction,
} from './depositWallet';
import {
  fetchWithTimeout,
  POLYMARKET_GEOBLOCK_TIMEOUT_MS,
  POLYMARKET_READ_TIMEOUT_MS,
  isExpectedPolymarketRequestAbort,
} from './fetchWithTimeout';
import {
  clearPolymarketEdgeBlocked,
  isPolymarketEdgeBlocked,
  isPolymarketEdgeBlockedError,
} from './edgeBlock';

/** Page size for Data API v2 paginated reads (positions). */
const PREDICT_POSITIONS_PAGE_SIZE = 100;
/**
 * Polls a claim batch waits for `STATE_CONFIRMED` before the next batch is
 * submitted (one poll per second). Larger than the single-transaction default
 * because a batch carries up to `CLAIM_MAX_CALLS_PER_BATCH` redeems.
 */
const CLAIM_BATCH_CONFIRMATION_MAX_POLLS = 60;
const CLAIM_LOSER_SWEEP_BUDGET_MS = 60_000;
/** Confirmation window a batch needs; start no batch that cannot finish. */
const CLAIM_LOSER_SWEEP_MIN_REMAINING_MS = 15_000;
/**
 * Upper bound on empty-page cursor hops per activity read. Data API v2 has no
 * server-side lost-redeem filter, so a fetched page can map to zero visible
 * rows while its envelope still carries a `next_cursor`. The provider follows
 * such cursors itself (see `fetchActivity`) so the UI never receives an empty
 * page that would stall `onEndReached` paging; this cap bounds the work if a
 * pathological upstream keeps returning cursors without any visible rows.
 */
const PREDICT_ACTIVITY_MAX_EMPTY_PAGE_HOPS = 5;
/**
 * Upper bound on cursor-followed pages per positions read, so a pathological
 * response can never loop unbounded. 5 pages × 100 rows = 500 positions.
 */
const PREDICT_POSITIONS_MAX_PAGES = 5;
/**
 * Data API v2 `bucket_seconds` bounds. Callers pass `fidelity` in minutes (the
 * unit of the retired CLOB `/prices-history` route); it is converted to
 * seconds and clamped to this range at the request boundary.
 */
const PRICE_HISTORY_MIN_BUCKET_SECONDS = 60;
const PRICE_HISTORY_MAX_BUCKET_SECONDS = 86_400;
/**
 * Upper bound on cursor-followed pages per price-history read. A page holds up
 * to 10,000 points and the chart buckets keep series far below that, so more
 * than one page is already unusual; the cap only guards against a runaway walk.
 */
const PRICE_HISTORY_MAX_PAGES = 5;
/**
 * Fill-confirmation window for orders accepted without a known fill. Market
 * matching delays are a few seconds at most.
 */
const ORDER_FILL_MAX_POLLS = 8;
const ORDER_FILL_POLL_INTERVAL_MS = 1_000;
/** Overall budget for fill confirmation, so a slow CLOB cannot hold the buy. */
const ORDER_FILL_DEADLINE_MS = 12_000;
/** Per-read timeout; the shared default is 35s, far too long for a poll. */
const ORDER_FILL_REQUEST_TIMEOUT_MS = 3_000;

/** Data API v2 `/prices-history` response envelope (fields the app reads). */
interface PolymarketPriceHistoryPage {
  data?: { timestamp?: unknown; price?: unknown }[];
  pagination?: { next_cursor?: string | null };
}

/** Error for a non-2xx `/v2/prices-history` response. */
class PolymarketPriceHistoryHttpError extends Error {
  readonly status: number;

  readonly retryAfter: string | null;

  constructor(status: number, retryAfter: string | null) {
    super(`Failed to get price history (HTTP ${status})`);
    this.name = 'PolymarketPriceHistoryHttpError';
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/**
 * Normalizes a CLOB order fill amount (`makingAmount` / `takingAmount`) to a
 * finite numeric string, falling back to `'0'` for missing, non-string,
 * whitespace-only, or non-finite values.
 */
export function normalizeFillAmount(value: unknown): string {
  if (typeof value !== 'string') {
    return '0';
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return '0';
  }

  const parsed = parseFloat(trimmed);
  return Number.isFinite(parsed) ? trimmed : '0';
}

/** Converts a fidelity in minutes to a Data API v2 `bucket_seconds` value. */
const fidelityToBucketSeconds = (fidelityMinutes: number): number =>
  Math.min(
    PRICE_HISTORY_MAX_BUCKET_SECONDS,
    Math.max(
      PRICE_HISTORY_MIN_BUCKET_SECONDS,
      Math.round(fidelityMinutes * 60),
    ),
  );

/**
 * Narrows the geoblock payload to the fields the app relies on. Returns `null`
 * unless `blocked` is a boolean and `country` is a non-empty string, so an
 * incomplete response is never mistaken for a definitive result.
 */
const parseGeoBlockPayload = (
  data: unknown,
): { blocked: boolean; country: string } | null => {
  if (!data || typeof data !== 'object') {
    return null;
  }
  const { blocked, country } = data as { blocked?: unknown; country?: unknown };
  if (typeof blocked !== 'boolean') {
    return null;
  }
  if (typeof country !== 'string' || country.trim() === '') {
    return null;
  }
  return { blocked, country };
};

export type SignTypedMessageFn = (
  params: TypedMessageParams,
  version: SignTypedDataVersion,
) => Promise<string>;

enum OptimisticUpdateType {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  REMOVE = 'REMOVE',
  // An order the API doesn't reflect yet, with no optimistic row to show
  SETTLE = 'SETTLE',
}

interface OptimisticPositionUpdate {
  type: OptimisticUpdateType;
  outcomeTokenId: string;
  outcomeId?: string;
  marketId: string;
  timestamp: number;

  // For CREATE and UPDATE types
  optimisticPosition?: PredictPosition;
  expectedSize: number; // The expected size after the operation (0 for REMOVE)
  /** True when created from a deposit preview before `placeOrder` runs. */
  fromPreview?: boolean;

  // For REMOVE type
  positionId?: string;
  /** Consecutive complete unfiltered active reads that omitted this position. */
  absentReadCount?: number;

  // Set by placeOrder only: the order side and the API position size before
  // the order. Claims leave them unset and never count as settling.
  side?: Side;
  baselineSize?: number;
}

const OPTIMISTIC_UPDATE_TIMEOUT_MS = 60_000;

const isPositiveAmount = (amount: number): boolean =>
  Number.isFinite(amount) && amount > 0;

const ERC20_TRANSFER_INTERFACE = new Interface([
  'function transfer(address to, uint256 value)',
]);

/**
 * Whether an error from the crypto price history fetch is an expected,
 * transient availability issue (low-level network failure or a non-OK HTTP
 * response from the upstream endpoint) rather than an unexpected bug. These are
 * routinely produced while polling an unreachable endpoint and should not raise
 * error-level Sentry events.
 */
const isTransientPriceHistoryError = (error: Error): boolean =>
  error instanceof TypeError ||
  /network request failed|failed to get crypto price history/i.test(
    error.message,
  );

/**
 * Polymarket's names for the Chainlink TWAP variants of its 1h and daily crypto
 * windows. `hourly` and `daily` are the Binance variants: they return the
 * Binance open even when the TWAP parameters are set. The other windows use one
 * name for both.
 */
const TWAP_CRYPTO_PRICE_VARIANTS: Record<string, string> = {
  hourly: 'onehour',
  daily: 'oneday',
};

/**
 * The `variant` to send to Polymarket's crypto price endpoints.
 *
 * @param variant - Variant derived from the series recurrence.
 * @param referenceWindow - TWAP lookback window; undefined for a spot market.
 * @returns The variant that matches the market's price source.
 */
const resolveCryptoPriceVariant = (
  variant: string,
  referenceWindow: number | undefined,
): string =>
  referenceWindow === undefined
    ? variant
    : (TWAP_CRYPTO_PRICE_VARIANTS[variant] ?? variant);

/**
 * TTL for cached account states. Deployed wallets are stable, so a longer TTL
 * is safe; a "not deployed" result is expected to change (e.g. right after a
 * first deposit) and must expire quickly so a transient RPC failure or race
 * can't pin a stale state indefinitely.
 */
export const ACCOUNT_STATE_CACHE_TTL_MS = 5 * 60 * 1000;
export const ACCOUNT_STATE_NOT_DEPLOYED_CACHE_TTL_MS = 30 * 1000;

interface CachedAccountState {
  accountState: AccountState;
  expiresAt: number;
}

export class PolymarketProvider implements PredictProvider {
  readonly providerId = POLYMARKET_PROVIDER_ID;
  readonly name = 'Polymarket';
  readonly chainId = POLYGON_MAINNET_CHAIN_ID;
  readonly #getFeatureFlags: () => PredictFeatureFlags;
  readonly #getSelectedAddress: () => string | undefined;

  /**
   * One API key derivation per address, stored as soon as it starts. Live
   * crypto cards subscribe together, so concurrent callers must share the
   * pending request rather than each prompting a signature and creating a
   * duplicate CLOB key. A failed derivation is dropped so the next call
   * retries.
   */
  #apiKeysByProtocolAddress: Map<string, Promise<ApiKeyCreds>> = new Map();
  #accountStateByAddress: Map<string, CachedAccountState> = new Map();
  #safeAddressesWithZeroLegacyUsdceBalance = new Set<string>();
  /**
   * The Gamma market version of every outcome token this session has seen —
   * populated whenever markets are parsed and by Gamma lookups for tokens
   * no fetch has covered yet (sells). A market's version never changes, so
   * entries are set-if-absent and never invalidated. The 'v1' default for
   * markets whose Gamma payload omits the field is applied at population
   * time, so a hit is always a resolved version.
   */
  #marketVersionsByOutcomeTokenId: Map<string, Promise<string>> = new Map();
  #lastBuyOrderTimestampByAddress: Map<string, number> = new Map();
  #buyOrderInProgressByAddress: Map<string, boolean> = new Map();
  readonly #claimLoserSweepsInFlight = new Set<string>();
  /**
   * CLOB credentials the crypto price feed last authenticated with, kept so a
   * Chainlink key that arrives or rotates later can reach PolyBolt.
   */
  #cryptoFeedClobCredentials: ApiKeyCreds | undefined;
  #optimisticPositionUpdatesByAddress = new Map<
    string,
    Map<string, OptimisticPositionUpdate>
  >();

  private static readonly FALLBACK_CATEGORY: PredictCategory = 'trending';

  constructor({
    getFeatureFlags,
    getSelectedAddress = () => undefined,
  }: {
    getFeatureFlags: () => PredictFeatureFlags;
    getSelectedAddress?: () => string | undefined;
  }) {
    this.#getFeatureFlags = getFeatureFlags;
    this.#getSelectedAddress = getSelectedAddress;
  }

  #getAccountStateCacheKey(ownerAddress: string): string {
    return getAddress(ownerAddress).toLowerCase();
  }

  #getCachedAccountState(ownerAddress: string): AccountState | undefined {
    const cacheKey = this.#getAccountStateCacheKey(ownerAddress);
    const cached = this.#accountStateByAddress.get(cacheKey);

    if (!cached) {
      return undefined;
    }

    if (cached.expiresAt <= Date.now()) {
      this.#accountStateByAddress.delete(cacheKey);
      return undefined;
    }

    return cached.accountState;
  }

  #setCachedAccountState(
    ownerAddress: string,
    accountState: AccountState,
  ): void {
    const ttl = accountState.isDeployed
      ? ACCOUNT_STATE_CACHE_TTL_MS
      : ACCOUNT_STATE_NOT_DEPLOYED_CACHE_TTL_MS;

    this.#accountStateByAddress.set(
      this.#getAccountStateCacheKey(ownerAddress),
      { accountState, expiresAt: Date.now() + ttl },
    );
  }

  public invalidateAccountState(ownerAddress: string): void {
    try {
      this.#accountStateByAddress.delete(
        this.#getAccountStateCacheKey(ownerAddress),
      );
    } catch (error) {
      DevLogger.log('PolymarketProvider: Failed to invalidate account state', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  #getSupportedLeagues(): PredictSportsLeague[] {
    const { liveSportsLeagues } = this.#getFeatureFlags();
    return filterSupportedLeagues(liveSportsLeagues);
  }

  #getExtendedSportsMarketsLeagues(): string[] {
    return this.#getFeatureFlags().extendedSportsMarketsLeagues;
  }

  #getEnabledSportsMarketTypes(): string[] {
    return this.#getFeatureFlags().enabledSportsMarketTypes;
  }

  /** True while the Protocol V2 markets kill switch is on. */
  #shouldHideV2Markets(): boolean {
    return this.#getFeatureFlags().disablePolymarketV2Markets;
  }

  #canGroupAllActiveMarkets(event: PolymarketApiEvent): boolean {
    const enabledMarketTypes = new Set(this.#getEnabledSportsMarketTypes());

    return event.markets
      .filter((market) => market.active !== false)
      .every(
        (market) =>
          Boolean(market.sportsMarketType) &&
          enabledMarketTypes.has(market.sportsMarketType?.toLowerCase() ?? ''),
      );
  }

  #createTeamLookup(
    enabled: boolean,
  ):
    | ((
        league: PredictSportsLeague,
        abbreviation: string,
      ) => PolymarketApiTeam | undefined)
    | undefined {
    return enabled
      ? (league, abbreviation) =>
          TeamsCache.getInstance().getTeam(league, abbreviation)
      : undefined;
  }

  /**
   * Ensure all sport teams referenced by the given events are loaded into
   * the cache. No-op when live sports is disabled (empty supportedLeagues).
   */
  async #ensureTeamsLoadedForEvents(
    events: PolymarketApiEvent[],
    supportedLeagues: PredictSportsLeague[],
  ): Promise<void> {
    if (supportedLeagues.length === 0) {
      return;
    }

    const neededTeams = extractNeededTeamsFromEvents(events, supportedLeagues);

    await TeamsCache.getInstance().ensureTeamsLoadedBatch(neededTeams);
  }

  async #parseEventsToMarkets({
    events,
    category,
    filterEmptyOutcomes = false,
  }: {
    events: PolymarketApiEvent[];
    category: PredictCategory;
    filterEmptyOutcomes?: boolean;
  }): Promise<PredictMarket[]> {
    const supportedLeagues = this.#getSupportedLeagues();
    const liveSportsEnabled = supportedLeagues.length > 0;

    await this.#ensureTeamsLoadedForEvents(events, supportedLeagues);

    const teamLookup = this.#createTeamLookup(liveSportsEnabled);

    this.#cacheMarketVersionsFromEvents(events);

    let markets = parsePolymarketEvents(events, {
      category,
      sortMarketsBy: 'price',
      teamLookup,
      extendedSportsMarketsLeagues: this.#getExtendedSportsMarketsLeagues(),
      enabledSportsMarketTypes: this.#getEnabledSportsMarketTypes(),
      hideV2Markets: this.#shouldHideV2Markets(),
    });

    if (filterEmptyOutcomes) {
      markets = markets.filter((m) => m.outcomes.length > 0);
    }

    return liveSportsEnabled
      ? GameCache.getInstance().overlayOnMarkets(markets)
      : markets;
  }

  /**
   * Extended sports positions can point to child events like player props or
   * halftime markets, but the details view should resolve back to the parent
   * game and merge the child markets into that game when the league supports it.
   */
  async #resolveSportMarketFromPolymarket({
    event,
    extendedSportsMarketsLeagues,
    includeChildEvents,
  }: {
    event: PolymarketApiEvent;
    extendedSportsMarketsLeagues: string[];
    includeChildEvents: boolean;
  }): Promise<{
    resolvedEvent: PolymarketApiEvent;
    childMarketIds?: string[];
  }> {
    if (!includeChildEvents) {
      return { resolvedEvent: event };
    }

    const eventLeague = getEventLeague(event, extendedSportsMarketsLeagues);
    if (!eventLeague || !extendedSportsMarketsLeagues.includes(eventLeague)) {
      return { resolvedEvent: event };
    }

    // Preserve direct child pages until every active market can render in the
    // curated parent view. Remove this guard once all sports types are grouped.
    if (
      event.parentEventId !== undefined &&
      event.parentEventId !== null &&
      !this.#canGroupAllActiveMarkets(event)
    ) {
      return { resolvedEvent: event };
    }

    const resolvedEventId = event.parentEventId ?? event.id;

    try {
      const allEvents = await fetchChildEventsFromGammaApi({
        parentEventId: resolvedEventId,
      });
      return {
        resolvedEvent: mergeChildEventsIntoParent(allEvents),
        childMarketIds: allEvents.map(
          (resolvedChildEvent) => resolvedChildEvent.id,
        ),
      };
    } catch (childFetchError) {
      DevLogger.log(
        'Failed to fetch child events, using resolved event only:',
        childFetchError,
      );
      return { resolvedEvent: event };
    }
  }

  /**
   * Generate standard error context for Logger.error calls with searchable tags and context.
   * Enables Sentry dashboard filtering by feature and provider.
   * @param method - The method name where the error occurred
   * @param extra - Optional additional context fields (becomes searchable context data)
   * @returns LoggerErrorOptions with tags (searchable) and context (searchable)
   * @private
   */
  private getErrorContext(
    method: string,
    extra?: Record<string, unknown>,
  ): LoggerErrorOptions {
    return {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        provider: POLYMARKET_PROVIDER_ID,
      },
      context: {
        name: 'PolymarketProvider',
        data: {
          method,
          ...extra,
        },
      },
    };
  }

  #hasPermit2Config(params: {
    permit2Enabled?: boolean;
    executors?: string[];
  }): boolean {
    return (
      params.permit2Enabled === true &&
      Array.isArray(params.executors) &&
      params.executors.length > 0
    );
  }

  #shouldUseFakOrderType({
    permit2Enabled,
    executors,
    fakOrdersEnabled,
  }: {
    permit2Enabled?: boolean;
    executors?: string[];
    fakOrdersEnabled: boolean;
  }): boolean {
    return (
      this.#hasPermit2Config({ permit2Enabled, executors }) &&
      fakOrdersEnabled === true
    );
  }

  #decorateOrderPreview({
    preview,
    outcomeVersion,
    feeCollection,
    fakOrdersEnabled,
    signer,
    feePolicy,
  }: {
    preview: OrderPreview;
    outcomeVersion: string;
    feeCollection: PredictFeatureFlags['feeCollection'];
    fakOrdersEnabled: boolean;
    signer: Signer;
    feePolicy?: PredictFeePolicy;
  }): OrderPreview {
    const orderType = this.#shouldUseFakOrderType({
      permit2Enabled: feeCollection.permit2Enabled,
      executors: feeCollection.executors,
      fakOrdersEnabled,
    })
      ? OrderType.FAK
      : OrderType.FOK;

    const decoratedPreview: OrderPreview = {
      ...preview,
      outcomeVersion,
      feeRateBps: getPreviewFeeRateBpsForProtocol(),
      orderType,
      ...(feePolicy ? { feePolicy } : {}),
    };

    return this.isRateLimited(signer.address)
      ? { ...decoratedPreview, rateLimited: true }
      : decoratedPreview;
  }

  #getProtocol(): PolymarketProtocolDefinition {
    return POLYMARKET_V2_PROTOCOL;
  }

  #getLegacyUsdceBalanceCacheKey(safeAddress: string): string {
    return getAddress(safeAddress).toLowerCase();
  }

  async #getLegacyUsdceBalance({
    safeAddress,
    protocol,
  }: {
    safeAddress: string;
    protocol: PolymarketProtocolDefinition;
  }): Promise<bigint> {
    const cacheKey = this.#getLegacyUsdceBalanceCacheKey(safeAddress);

    if (this.#safeAddressesWithZeroLegacyUsdceBalance.has(cacheKey)) {
      return 0n;
    }

    const balance = await getRawBalance({
      address: safeAddress,
      tokenAddress: protocol.collateral.legacyUsdceToken,
    });

    if (balance === 0n) {
      this.#safeAddressesWithZeroLegacyUsdceBalance.add(cacheKey);
    }

    return balance;
  }

  #pickExecutor(executors: string[]): string {
    const randomIndex = new Uint32Array(1);
    global.crypto.getRandomValues(randomIndex);

    return executors[randomIndex[0] % executors.length];
  }

  #getPlaceOrderType({
    preview,
    feeCollection,
    fakOrdersEnabled,
    permit2FeeReady,
    permit2AllowanceReady,
    manualFeeCollectionSupported = true,
  }: {
    preview: OrderPreview;
    feeCollection: PredictFeatureFlags['feeCollection'];
    fakOrdersEnabled: boolean;
    permit2FeeReady: boolean;
    permit2AllowanceReady: boolean;
    manualFeeCollectionSupported?: boolean;
  }): OrderType {
    if (
      !this.#shouldUseFakOrderType({
        permit2Enabled: feeCollection.permit2Enabled,
        executors: feeCollection.executors,
        fakOrdersEnabled,
      })
    ) {
      return OrderType.FOK;
    }

    const hasFees = preview.fees !== undefined && preview.fees.totalFee > 0;

    if (
      !hasFees ||
      !manualFeeCollectionSupported ||
      (permit2FeeReady && permit2AllowanceReady)
    ) {
      return OrderType.FAK;
    }

    return OrderType.FOK;
  }

  #throwPlaceOrderError({
    error,
    side,
  }: {
    error?: string;
    side: Side;
  }): never {
    if (error?.includes(`order couldn't be fully filled`)) {
      throw new Error(
        side === Side.BUY
          ? PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED
          : PREDICT_ERROR_CODES.SELL_ORDER_NOT_FULLY_FILLED,
      );
    }

    if (
      error?.includes(`not available in your region`) ||
      error?.includes(`unable to access this provider`)
    ) {
      throw new Error(PREDICT_ERROR_CODES.NOT_ELIGIBLE);
    }

    throw new Error(error ?? PREDICT_ERROR_CODES.PLACE_ORDER_FAILED);
  }

  /**
   * Submits an order on the protocol its market version routes to (see
   * {@link #resolveTradeProtocol}). Order build, signing, allowances, fee
   * authorization, and submission use `protocol`. The deposit-wallet setup
   * beyond allowances, the legacy USDC.e read, and the legacy-Safe sweep use
   * the CTF definition on both paths, because they move CTF-era assets that
   * no v2 market changes.
   */
  async #submitTradeOrder({
    signer,
    preview,
    protocol,
  }: {
    signer: Signer;
    preview: OrderPreview;
    protocol: PolymarketTradeProtocol;
  }) {
    const ctfProtocol =
      protocol.key === 'positions' ? POLYMARKET_V2_PROTOCOL : protocol;
    const accountState = await this.getAccountState({
      ownerAddress: signer.address,
    });
    const isDepositWallet = accountState.walletType === 'deposit-wallet';
    const tradingWalletAddress = accountState.address;
    const verifyingContract = getProtocolVerifyingContract({
      protocol,
      negRisk: preview.negRisk,
    });

    let depositWalletSetupUpdatedState = false;
    if (isDepositWallet) {
      depositWalletSetupUpdatedState = await this.ensureDepositWalletReady({
        ownerAddress: signer.address,
        depositWalletAddress: tradingWalletAddress,
        protocol,
        getSigner: () => signer,
        operation: 'deposit_wallet_order_preflight',
      });
    }

    const order = buildProtocolUnsignedOrder({
      protocol,
      preview: {
        ...preview,
        feeRateBps: getPreviewFeeRateBpsForProtocol(),
      },
      makerAddress: tradingWalletAddress,
      signerAddress: isDepositWallet
        ? tradingWalletAddress
        : getAddress(signer.address),
      builderCode: preview.feePolicy?.builderCode,
      signatureType: isDepositWallet
        ? SignatureType.POLY_1271
        : SignatureType.POLY_GNOSIS_SAFE,
    });

    const signature = await signProtocolOrder({
      signer,
      protocol,
      order,
      verifyingContract,
    });

    const signedOrder = {
      ...order,
      signature,
    };
    const signerApiKey = await this.getApiKey({
      address: signer.address,
    });

    if (isDepositWallet) {
      // A positions sell refreshes the CONDITIONAL-V2 position balance even
      // when the wallet setup did not change — see the sync method.
      if (protocol.key === 'positions' && preview.side === Side.SELL) {
        await this.syncDepositWalletPositionBalanceAllowanceForSell({
          protocol,
          tokenId: preview.outcomeTokenId,
          signerAddress: signer.address,
          apiKey: signerApiKey,
        });
      } else if (depositWalletSetupUpdatedState) {
        await this.syncDepositWalletBalanceAllowanceForOrderIfNeeded({
          protocol: ctfProtocol,
          signerAddress: signer.address,
          apiKey: signerApiKey,
        });
      }
    }

    const { feeCollection, fakOrdersEnabled } = this.#getFeatureFlags();
    const shouldUsePermit2 =
      !isDepositWallet &&
      this.#hasPermit2Config({
        permit2Enabled: preview.fees?.permit2Enabled,
        executors: preview.fees?.executors,
      });

    let feeAuthorization: Permit2FeeAuthorization | undefined;
    let executor: string | undefined;
    let permit2FeeReady = false;

    if (shouldUsePermit2 && preview.fees && preview.fees.totalFee > 0) {
      const feeAmount = BigInt(
        parseUnits(preview.fees.totalFee.toString(), 6).toString(),
      );
      executor = this.#pickExecutor(preview.fees.executors ?? []);
      feeAuthorization = await createPermit2FeeAuthorization({
        safeAddress: tradingWalletAddress,
        signer,
        amount: feeAmount,
        spender: executor,
        tokenAddress: protocol.collateral.feeAuthorizationToken,
      });
      permit2FeeReady = true;
    }

    let allowancesTx: { to: string; data: string } | undefined;
    let permit2AllowanceReady = false;

    if (isDepositWallet) {
      const legacySafeAddress = computeProxyAddress(signer.address);
      const legacySafeDeployed = await isSmartContractAddress(
        legacySafeAddress,
        numberToHex(POLYGON_MAINNET_CHAIN_ID),
      );

      if (legacySafeDeployed) {
        const sweepTransaction = await buildLegacySafeMigrationSweepTransaction(
          {
            signer,
            legacySafeAddress,
            depositWalletAddress: tradingWalletAddress,
            protocol: ctfProtocol,
          },
        );

        allowancesTx = sweepTransaction?.params;
      }
    } else {
      try {
        const safeLegacyUsdceBalance = await this.#getLegacyUsdceBalance({
          safeAddress: tradingWalletAddress,
          protocol: ctfProtocol,
        });
        allowancesTx = await buildTradeAllowancesTx({
          signer,
          safeAddress: tradingWalletAddress,
          protocol: ctfProtocol,
          tradeProtocol: protocol,
          safeUsdceBalance: safeLegacyUsdceBalance,
        });
        permit2AllowanceReady = true;
      } catch (allowanceError) {
        DevLogger.log(
          `PolymarketProvider: Failed to generate ${protocol.key} allowances transaction`,
          { error: allowanceError },
        );
        Logger.error(
          allowanceError instanceof Error
            ? allowanceError
            : new Error(String(allowanceError)),
          this.getErrorContext(`placeOrder:${protocol.key}AllowancesTx`, {
            operation: `generate_allowances_tx_${protocol.key}`,
          }),
        );
        throw new Error(`Failed to prepare ${protocol.key} trade preflight`);
      }
    }

    const orderType = this.#getPlaceOrderType({
      preview,
      feeCollection,
      fakOrdersEnabled,
      permit2FeeReady,
      permit2AllowanceReady,
      manualFeeCollectionSupported: !isDepositWallet,
    });

    const clobOrder = serializeProtocolRelayerOrder({
      signedOrder,
      owner: signerApiKey.apiKey,
      orderType,
      side: preview.side,
    });
    const body = JSON.stringify(clobOrder);
    const headers = await getL2Headers({
      l2HeaderArgs: {
        method: 'POST',
        requestPath: `/order`,
        body,
      },
      address: signer.address,
      apiKey: signerApiKey,
    });

    const orderResult = await submitProtocolClobOrder({
      protocol,
      headers,
      clobOrder,
      feeAuthorization,
      executor,
      allowancesTx,
    });

    if (!orderResult.success) {
      DevLogger.log('PolymarketProvider: Place order failed', {
        error: orderResult.error,
        errorDetails: undefined,
        side: preview.side,
        outcomeTokenId: preview.outcomeTokenId,
      });
      this.#throwPlaceOrderError({
        error: orderResult.error,
        side: preview.side,
      });
    }

    return this.#confirmOrderFill({
      orderResponse: orderResult.response,
      clobBaseUrl: protocol.transport.clobBaseUrl,
      signerAddress: signer.address,
      apiKey: signerApiKey,
      side: preview.side,
      maxAmountSpent: preview.maxAmountSpent,
    });
  }

  /**
   * Orders on markets with a matching delay (sports) are accepted with
   * `"0"` fill amounts and matched only after the delay, so the insert
   * response does not say whether a FAK order filled. Polls the order until
   * its fill is final. Throws when it ends without a fill; returns the insert
   * response unchanged when the outcome stays unknown, so callers keep the
   * settling path instead of reporting a failure that invites a second buy.
   *
   * @param params - Order context.
   * @param params.orderResponse - `POST /order` response.
   * @param params.clobBaseUrl - CLOB host of the order's protocol.
   * @param params.signerAddress - Address that signs the L2 headers.
   * @param params.apiKey - CLOB API key that owns the order.
   * @param params.side - Order side, used for fill amounts and errors.
   * @returns The response with fill amounts from the matched size, or the
   * original response when the fill stays unknown.
   */
  async #confirmOrderFill({
    orderResponse,
    clobBaseUrl,
    signerAddress,
    apiKey,
    side,
    maxAmountSpent,
  }: {
    orderResponse: OrderResponse;
    clobBaseUrl: string;
    signerAddress: string;
    apiKey: ApiKeyCreds;
    side: Side;
    maxAmountSpent: number;
  }): Promise<OrderResponse> {
    const orderId = orderResponse.orderID;
    const hasNoFill =
      !isPositiveAmount(
        parseFloat(normalizeFillAmount(orderResponse.makingAmount)),
      ) ||
      !isPositiveAmount(
        parseFloat(normalizeFillAmount(orderResponse.takingAmount)),
      );
    const needsConfirmation =
      isUnconfirmedInsertStatus(orderResponse.status) ||
      (!orderResponse.status && hasNoFill);

    if (!orderId || !needsConfirmation) {
      return orderResponse;
    }

    const requestPath = `/data/order/${encodeURIComponent(orderId)}`;
    const deadline = Date.now() + ORDER_FILL_DEADLINE_MS;

    for (let attempt = 0; attempt < ORDER_FILL_MAX_POLLS; attempt += 1) {
      await new Promise((resolve) =>
        setTimeout(resolve, ORDER_FILL_POLL_INTERVAL_MS),
      );
      if (Date.now() >= deadline) {
        break;
      }

      let order;
      try {
        const headers = await getL2Headers({
          l2HeaderArgs: { method: 'GET', requestPath },
          address: signerAddress,
          apiKey,
        });
        order = await fetchClobOrderStatus({
          clobBaseUrl,
          orderId,
          headers,
          timeoutMs: ORDER_FILL_REQUEST_TIMEOUT_MS,
        });
      } catch (error) {
        DevLogger.log('PolymarketProvider: Failed to poll order fill', {
          orderId,
          attempt,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }

      if (!order || !isTerminalOrderStatus(order.status)) {
        continue;
      }

      const sizeMatched = parseFloat(order.size_matched ?? '');
      const isMatched = order.status?.trim().toLowerCase() === 'matched';
      if (!Number.isFinite(sizeMatched) || (sizeMatched <= 0 && isMatched)) {
        return orderResponse;
      }

      if (sizeMatched <= 0) {
        throw new Error(
          side === Side.BUY
            ? PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED
            : PREDICT_ERROR_CODES.SELL_ORDER_NOT_FULLY_FILLED,
        );
      }

      const price = parseFloat(order.price ?? '');
      if (!isPositiveAmount(price)) {
        return orderResponse;
      }

      // `price` is the limit price. A FAK buy can fill below it, so the spend
      // is an upper bound: never more than the amount the user authorized.
      // Exact spend needs the trade records (`GET /data/trades`).
      const shares = String(sizeMatched);
      const estimatedSpend = sizeMatched * price;
      const boundedSpend =
        side === Side.BUY && isPositiveAmount(maxAmountSpent)
          ? Math.min(estimatedSpend, maxAmountSpent)
          : estimatedSpend;
      const collateral = String(
        Number(boundedSpend.toFixed(COLLATERAL_TOKEN_DECIMALS)),
      );
      return {
        ...orderResponse,
        makingAmount: side === Side.BUY ? collateral : shares,
        takingAmount: side === Side.BUY ? shares : collateral,
      };
    }

    DevLogger.log(
      'PolymarketProvider: Order fill still unknown after polling',
      {
        orderId,
        status: orderResponse.status,
      },
    );
    return orderResponse;
  }

  /**
   * Caches the market version of every outcome token in the given raw Gamma
   * events — the one version-resolution function, reused on both paths that
   * learn about markets: regular market fetches (before parsing) and the
   * Gamma lookup that backs {@link #ensureOutcomeVersion}. Set-if-absent: a
   * market's version never changes, and a payload in hand can be an older
   * snapshot than an already-cached read. Markets whose payload omits the
   * field are v1 — the default is applied here, at population time. Returns
   * the versions it saw, so a lookup in progress can read them without
   * awaiting its own cache entry.
   */
  #cacheMarketVersionsFromEvents(
    events: PolymarketApiEvent[],
  ): Map<string, string> {
    const versions = new Map<string, string>();
    for (const event of events) {
      for (const market of event.markets ?? []) {
        try {
          const version = market.version ?? V1_MARKET_VERSION;
          for (const outcomeTokenId of parseMarketOutcomeTokenIds(market)) {
            versions.set(outcomeTokenId, version);
            if (!this.#marketVersionsByOutcomeTokenId.has(outcomeTokenId)) {
              this.#marketVersionsByOutcomeTokenId.set(
                outcomeTokenId,
                Promise.resolve(version),
              );
            }
          }
        } catch (error) {
          // Token-id payloads are untrusted wire data — a malformed value
          // must skip this market, not fail the listing. Parsing skips the
          // same markets, and order-time resolution retries through
          // #ensureOutcomeVersion on a cache miss.
          DevLogger.log(
            'PolymarketProvider: Failed to cache market version from outcome token ids',
            {
              error: error instanceof Error ? error.message : 'Unknown error',
              eventId: event.id,
              conditionId: market.conditionId,
            },
          );
        }
      }
    }
    return versions;
  }

  /**
   * Resolves the Gamma market version of an outcome token, used before an
   * order preview is built so routing reads only from the cache. Market
   * fetches usually cover this — a sell holds a position whose market the
   * session may never have parsed, so a cache miss reads Gamma by market
   * id (once per market; failures stay uncached and retry).
   */
  async #ensureOutcomeVersion({
    marketId,
    outcomeTokenId,
  }: {
    marketId: string;
    outcomeTokenId: string;
  }): Promise<string> {
    const cached = this.#marketVersionsByOutcomeTokenId.get(outcomeTokenId);
    if (cached) {
      return cached;
    }

    const version = getMarketDetailsFromGammaApi({ marketId })
      .then(
        (event) =>
          // A token the fetched event does not describe is unknown — the CTF
          // path, same as a market whose payload omits the version.
          this.#cacheMarketVersionsFromEvents([event]).get(outcomeTokenId) ??
          V1_MARKET_VERSION,
      )
      .catch((error) => {
        DevLogger.log('PolymarketProvider: Failed to resolve market version', {
          error: error instanceof Error ? error.message : 'Unknown error',
          marketId,
          outcomeTokenId,
        });
        // Don't pin a failed lookup for the session — retry on the next
        // preview.
        this.#marketVersionsByOutcomeTokenId.delete(outcomeTokenId);
        throw error;
      });
    this.#marketVersionsByOutcomeTokenId.set(outcomeTokenId, version);
    return version;
  }

  /**
   * Chooses the trade protocol for an order from the Gamma market version
   * stamped on its preview — no resolution happens at order time. Every
   * provider preview carries the version (see previewOrder and
   * previewMaxBuyOrder), so a preview without one is a programming error.
   */
  #resolveTradeProtocol({
    preview,
  }: {
    preview: OrderPreview;
  }): PolymarketTradeProtocol {
    if (preview.outcomeVersion === undefined) {
      // A loud failure beats silently routing an unknown version down the
      // CTF path.
      throw new Error(
        `No market version on the preview for outcome token ${preview.outcomeTokenId}`,
      );
    }
    return getPolymarketProtocolForMarketVersion(preview.outcomeVersion);
  }

  public async getMarketDetails({
    marketId,
  }: {
    marketId: string;
  }): Promise<PredictMarket> {
    // Details always include v2 markets, so a position or deeplink can still
    // open one while the kill switch hides it from listings.
    return this.#getMarketDetails({ marketId, hideV2Markets: false });
  }

  async #getMarketDetails({
    marketId,
    hideV2Markets,
  }: {
    marketId: string;
    hideV2Markets: boolean;
  }): Promise<PredictMarket> {
    if (!marketId) {
      throw new Error('marketId is required');
    }

    try {
      const event = await getMarketDetailsFromGammaApi({
        marketId,
      });

      const supportedLeagues = this.#getSupportedLeagues();
      const liveSportsEnabled = supportedLeagues.length > 0;
      const extendedSportsMarketsLeagues =
        this.#getExtendedSportsMarketsLeagues();
      const isSportsEvent =
        liveSportsEnabled &&
        isLiveSportsEvent(
          event,
          supportedLeagues,
          extendedSportsMarketsLeagues,
        );

      let mergedEvent = event;
      let childMarketIds: string[] | undefined;
      if (isSportsEvent) {
        const resolvedSportMarket =
          await this.#resolveSportMarketFromPolymarket({
            event,
            extendedSportsMarketsLeagues,
            includeChildEvents: true,
          });
        mergedEvent = resolvedSportMarket.resolvedEvent;
        childMarketIds = resolvedSportMarket.childMarketIds;

        await this.#ensureTeamsLoadedForEvents([mergedEvent], supportedLeagues);
      }

      const teamLookup = this.#createTeamLookup(isSportsEvent);

      this.#cacheMarketVersionsFromEvents([mergedEvent]);

      const [parsedMarket] = parsePolymarketEvents([mergedEvent], {
        category: PolymarketProvider.FALLBACK_CATEGORY,
        teamLookup,
        extendedSportsMarketsLeagues,
        enabledSportsMarketTypes: this.#getEnabledSportsMarketTypes(),
        hideV2Markets,
      });

      if (!parsedMarket) {
        throw new Error('Failed to parse market details');
      }

      const result = isSportsEvent
        ? GameCache.getInstance().overlayOnMarket(parsedMarket)
        : parsedMarket;

      if (childMarketIds) {
        result.childMarketIds = childMarketIds;
      }

      return result;
    } catch (error) {
      DevLogger.log('Error getting market details via Polymarket API:', error);
      throw error;
    }
  }

  public async getMarketsByIds(marketIds: string[]): Promise<PredictMarket[]> {
    if (!marketIds || marketIds.length === 0) {
      return [];
    }

    try {
      // Highlights are a listing: with the kill switch on, an all-v2 market
      // fails to parse and is dropped like any other failed id.
      const hideV2Markets = this.#shouldHideV2Markets();
      const marketPromises = marketIds.map((marketId) =>
        this.#getMarketDetails({ marketId, hideV2Markets }).catch((error) => {
          DevLogger.log(
            `PolymarketProvider: Failed to fetch market ${marketId}`,
            error,
          );
          return null;
        }),
      );

      const results = await Promise.all(marketPromises);

      return results.filter(
        (market): market is PredictMarket => market !== null,
      );
    } catch (error) {
      DevLogger.log('Error fetching markets by IDs:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('getMarketsByIds', {
            marketIdsCount: marketIds.length,
          }),
        );
      }

      return [];
    }
  }

  public getActivity(
    _params: GetActivityParams & { address: string },
  ): Promise<PredictActivityPage> {
    return this.fetchActivity(_params);
  }

  public claimWinnings(): Promise<void> {
    throw new Error('Method not implemented.');
  }

  private async getApiKey({
    address,
  }: {
    address: string;
  }): Promise<ApiKeyCreds> {
    const cacheKey = address;
    const cachedApiKey = this.#apiKeysByProtocolAddress.get(cacheKey);
    if (cachedApiKey) {
      return cachedApiKey;
    }

    const apiKeyCreds = createApiKey({
      address,
    }).catch((error: unknown) => {
      this.#apiKeysByProtocolAddress.delete(cacheKey);
      throw error;
    });
    this.#apiKeysByProtocolAddress.set(cacheKey, apiKeyCreds);
    return apiKeyCreds;
  }

  private isRateLimited(address: string): boolean {
    if (this.#buyOrderInProgressByAddress.get(address)) {
      return true;
    }

    const lastTimestamp = this.#lastBuyOrderTimestampByAddress.get(address);
    if (!lastTimestamp) {
      return false;
    }
    const elapsed = Date.now() - lastTimestamp;
    return elapsed < ORDER_RATE_LIMIT_MS;
  }

  public async getMarkets(
    params?: GetMarketsParams,
  ): Promise<GetMarketsResult> {
    try {
      const { events, category, nextCursor } =
        await fetchEventsFromPolymarketApi(params);

      const markets = await this.#parseEventsToMarkets({
        events,
        category,
      });

      return { markets, nextCursor };
    } catch (error) {
      DevLogger.log('Error getting markets via Polymarket API:', error);

      const errorContext = this.getErrorContext('getMarkets', {
        category: params?.category,
        hasAfterCursor: Boolean(params?.afterCursor),
      });
      if (isExpectedPolymarketRequestAbort(error)) {
        Logger.log(
          'Predict markets request ended by expected timeout/cancellation:',
          error instanceof Error ? error.message : String(error),
          errorContext,
        );
      } else {
        reportPredictError(error, errorContext);
      }

      throw error;
    }
  }

  public async listMarkets(
    params: PredictMarketListParams,
  ): Promise<PredictMarketListResponse> {
    try {
      const { events, nextCursor } =
        await fetchMarketsFromPolymarketApi(params);

      const markets = await this.#parseEventsToMarkets({
        events,
        category: PolymarketProvider.FALLBACK_CATEGORY,
      });

      return { markets, nextCursor };
    } catch (error) {
      DevLogger.log('Error listing markets via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('listMarkets', {
            hasAfterCursor: Boolean(params?.afterCursor),
          }),
        );
      }

      throw error;
    }
  }

  public async listFilterOptions(
    params: PredictFilterOptionsParams,
  ): Promise<PredictFilterOption[]> {
    const slug = params.baseTagSlug ?? 'all';

    try {
      const tags = await fetchRelatedTagsFromPolymarketApi(slug);

      return normalizeRelatedTagsToFilterOptions(tags, {
        source: params.source,
        baseParams: params.baseParams,
        limit: params.limit,
      });
    } catch (error) {
      // Dynamic filters are best-effort and non-blocking: on any failure return
      // an empty list so the UI can keep static filters and hide dynamic ones.
      DevLogger.log('Error listing filter options via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('listFilterOptions', {
            source: params.source,
            slug,
          }),
        );
      }

      return [];
    }
  }

  public async searchMarkets(
    params: SearchMarketsParams,
  ): Promise<{ markets: PredictMarket[]; totalResults: number }> {
    const query = params.q.trim();

    if (!query) {
      return { markets: [], totalResults: 0 };
    }

    try {
      const { events, totalResults } = await searchEventsFromPolymarketApi({
        ...params,
        q: query,
      });

      const markets = await this.#parseEventsToMarkets({
        events,
        category: PolymarketProvider.FALLBACK_CATEGORY,
        filterEmptyOutcomes: true,
      });

      return { markets, totalResults };
    } catch (error) {
      DevLogger.log('Error searching markets via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('searchMarkets', {
            hasSearchQuery: Boolean(query),
          }),
        );
      }

      throw error;
    }
  }

  public async getMarketSeries(
    params: GetSeriesParams,
  ): Promise<PredictMarket[]> {
    const { GAMMA_API_ENDPOINT } = getPolymarketEndpoints();
    const limit = params.limit ?? SERIES_MAX_EVENTS;

    try {
      const queryParams = new URLSearchParams({
        series_id: params.seriesId,
        end_date_min: params.endDateMin,
        end_date_max: params.endDateMax,
        limit: String(limit),
        order: 'endDate',
        ascending: 'true',
      });

      const response = await fetchWithTimeout(
        `${GAMMA_API_ENDPOINT}/events/keyset?${queryParams.toString()}`,
      );

      if (!response.ok) {
        throw new Error(
          `Failed to fetch series events, request failed: ${response.status}`,
        );
      }

      const responseData =
        (await response.json()) as PolymarketApiEventsKeysetResponse;

      if (!Array.isArray(responseData.events)) {
        throw new Error('Malformed keyset series events response');
      }

      const events = responseData.events;

      if (events.length === 0) {
        return [];
      }

      const supportedLeagues = this.#getSupportedLeagues();
      const liveSportsEnabled = supportedLeagues.length > 0;

      await this.#ensureTeamsLoadedForEvents(events, supportedLeagues);

      const teamLookup = this.#createTeamLookup(liveSportsEnabled);

      this.#cacheMarketVersionsFromEvents(events);

      return parsePolymarketEvents(events, {
        category: PolymarketProvider.FALLBACK_CATEGORY,
        teamLookup,
        extendedSportsMarketsLeagues: this.#getExtendedSportsMarketsLeagues(),
        enabledSportsMarketTypes: this.#getEnabledSportsMarketTypes(),
        hideV2Markets: this.#shouldHideV2Markets(),
      });
    } catch (error) {
      DevLogger.log('Error fetching series events via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('getMarketSeries', {
            seriesId: params.seriesId,
          }),
        );
      }

      throw error;
    }
  }

  public async getCarouselMarkets(): Promise<PredictMarket[]> {
    try {
      const supportedLeagues = this.#getSupportedLeagues();
      const liveSportsEnabled = supportedLeagues.length > 0;

      const items = await fetchCarouselFromPolymarketApi();
      // Polymarket's carousel API occasionally returns sports events that have
      // already finished (ended: true). Filter them out here so ended games
      // never reach the carousel UI. Non-sports events have `ended` undefined
      // and pass through unchanged.
      const events = items
        .map((item) => item.event)
        .filter((event) => !event.ended);

      await this.#ensureTeamsLoadedForEvents(events, supportedLeagues);

      const teamLookup = this.#createTeamLookup(liveSportsEnabled);

      this.#cacheMarketVersionsFromEvents(events);

      const parsedMarkets = parsePolymarketEvents(events, {
        category: 'trending',
        sortMarketsBy: 'price',
        teamLookup,
        extendedSportsMarketsLeagues: this.#getExtendedSportsMarketsLeagues(),
        enabledSportsMarketTypes: this.#getEnabledSportsMarketTypes(),
        hideV2Markets: this.#shouldHideV2Markets(),
      })
        .filter((m) => m.status === 'open' && m.outcomes.length > 0)
        .map((market) => {
          // Carousel cards only have room for a single "winning team /
          // winning side" bet. When Polymarket returns an event with
          // multiple markets (e.g. an e-sports match with Match Winner +
          // O/U 2.5 Games), collapse to just the moneyline outcome so
          // users see the primary bet instead of a random pair of secondary
          // markets. World Cup games prefer team-to-advance when available.
          const primaryOutcomes = getPrimarySportsCardOutcomes(
            market.outcomes,
            market.game?.league,
          );
          return primaryOutcomes === market.outcomes
            ? market
            : { ...market, outcomes: primaryOutcomes };
        });

      return liveSportsEnabled
        ? GameCache.getInstance().overlayOnMarkets(parsedMarkets)
        : parsedMarkets;
    } catch (error) {
      DevLogger.log('Error fetching carousel markets:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('getCarouselMarkets', {}),
        );
      }

      return [];
    }
  }

  public async getPriceHistory({
    marketId,
    fidelity,
    interval,
    startTs,
    endTs,
  }: GetPriceHistoryParams): Promise<PredictPriceHistoryPoint[]> {
    if (!marketId) {
      throw new Error('marketId parameter is required');
    }

    const searchParams = new URLSearchParams({ token_id: marketId });

    // Data API v2 takes exactly one window form. An explicit range wins, as it
    // did on the CLOB route; it is capped at 15 days, so long ranges (MAX)
    // must use an interval preset.
    if (startTs !== undefined && endTs !== undefined) {
      searchParams.set('start', String(startTs));
      searchParams.set('end', String(endTs));
    } else if (interval) {
      searchParams.set('interval', interval);
    } else {
      // Without a window the endpoint answers 400, so skip the request.
      return [];
    }

    // Omitting bucket_seconds lets the server size the bucket to the window.
    if (
      typeof fidelity === 'number' &&
      Number.isFinite(fidelity) &&
      fidelity > 0
    ) {
      searchParams.set(
        'bucket_seconds',
        String(fidelityToBucketSeconds(fidelity)),
      );
    }

    try {
      const { DATA_API_ENDPOINT } = getPolymarketEndpoints();
      const points: PredictPriceHistoryPoint[] = [];
      let cursor: string | null = null;
      let pages = 0;

      do {
        // A cursor is only valid alongside the original query parameters.
        const pageParams = new URLSearchParams(searchParams);
        if (cursor) {
          pageParams.set('cursor', cursor);
        }

        const response = await fetchWithTimeout(
          `${DATA_API_ENDPOINT}/v2/prices-history?${pageParams.toString()}`,
          { method: 'GET' },
        );

        if (!response.ok) {
          // 429 and 503 carry Retry-After. The call makes no further request;
          // the next attempt comes from the UI (remount or timeframe change).
          throw new PolymarketPriceHistoryHttpError(
            response.status,
            response.headers?.get('Retry-After') ?? null,
          );
        }

        const page = (await response.json()) as PolymarketPriceHistoryPage;
        if (!Array.isArray(page?.data)) {
          break;
        }

        for (const entry of page.data) {
          if (
            typeof entry?.timestamp === 'number' &&
            Number.isFinite(entry.timestamp) &&
            typeof entry?.price === 'number' &&
            Number.isFinite(entry.price)
          ) {
            points.push({ timestamp: entry.timestamp, price: entry.price });
          }
        }

        cursor = page.pagination?.next_cursor ?? null;
        pages += 1;
      } while (cursor && pages < PRICE_HISTORY_MAX_PAGES);

      return points;
    } catch (error) {
      DevLogger.log('Error getting price history via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('getPriceHistory', {
            marketId,
            fidelity,
            interval,
            startTs,
            endTs,
            ...(error instanceof PolymarketPriceHistoryHttpError && {
              status: error.status,
              retryAfter: error.retryAfter,
            }),
          }),
        );
      }

      return [];
    }
  }

  public async getCryptoPriceHistory(
    params: GetCryptoPriceHistoryParams,
  ): Promise<CryptoPriceHistoryPoint[]> {
    const { symbol, eventStartTime, endDate, twapWindowSeconds } = params;
    const referenceWindow = resolveReferencePriceWindow(twapWindowSeconds);
    const variant = resolveCryptoPriceVariant(params.variant, referenceWindow);

    try {
      const normalizedSymbol = symbol.trim().toUpperCase();
      if (!normalizedSymbol) {
        throw new Error('symbol parameter is required');
      }

      const { CRYPTO_PRICE_HISTORY_ENDPOINT } = getPolymarketEndpoints();
      const searchParams = new URLSearchParams({
        symbol: normalizedSymbol,
        eventStartTime,
        variant,
      });
      if (endDate) {
        searchParams.set('endDate', endDate);
      }
      if (referenceWindow !== undefined) {
        searchParams.set('twapEnabled', 'true');
        searchParams.set('twapLookbackSeconds', referenceWindow.toString());
      }

      const response = await fetchWithTimeout(
        `${CRYPTO_PRICE_HISTORY_ENDPOINT}?${searchParams.toString()}`,
        { method: 'GET' },
      );
      if (!response.ok) {
        throw new Error(
          `Failed to get crypto price history, request failed: ${response.status}`,
        );
      }

      const data: unknown = await response.json();
      if (!Array.isArray(data)) {
        return [];
      }

      return data.filter(
        (entry): entry is CryptoPriceHistoryPoint =>
          typeof entry === 'object' &&
          entry !== null &&
          'timestamp' in entry &&
          typeof entry.timestamp === 'number' &&
          Number.isFinite(entry.timestamp) &&
          'value' in entry &&
          typeof entry.value === 'number' &&
          Number.isFinite(entry.value),
      );
    } catch (error) {
      DevLogger.log(
        'Error getting crypto price history via Polymarket price history API:',
        error,
      );

      const normalizedError =
        error instanceof Error ? error : new Error(String(error));
      const errorContext = this.getErrorContext('getCryptoPriceHistory', {
        symbol,
        eventStartTime,
        variant,
        endDate,
        twapWindowSeconds,
      } as Record<string, unknown>);

      // Transient network/availability failures are expected while polling and
      // would otherwise flood Sentry with error-level events. Record them as
      // breadcrumbs (Logger.log) instead, and reserve Logger.error for
      // unexpected failures.
      if (isTransientPriceHistoryError(normalizedError)) {
        Logger.log(
          'Predict crypto price history fetch failed (transient network/availability):',
          normalizedError.message,
          errorContext,
        );
      } else if (!isPolymarketEdgeBlockedError(normalizedError)) {
        Logger.error(normalizedError, errorContext);
      }

      throw error;
    }
  }

  public async getCryptoTargetPrice(
    params: GetCryptoTargetPriceParams,
  ): Promise<number | null> {
    const referenceWindow = resolveReferencePriceWindow(
      params.twapWindowSeconds,
    );

    try {
      const { CRYPTO_PRICE_ENDPOINT } = getPolymarketEndpoints();
      const queryParams = new URLSearchParams({
        symbol: params.symbol,
        eventStartTime: params.eventStartTime,
        variant: resolveCryptoPriceVariant(params.variant, referenceWindow),
        endDate: params.endDate,
      });
      if (referenceWindow !== undefined) {
        queryParams.set('twapEnabled', 'true');
        queryParams.set('twapLookbackSeconds', referenceWindow.toString());
      }

      const response = await fetchWithTimeout(
        `${CRYPTO_PRICE_ENDPOINT}?${queryParams.toString()}`,
      );
      if (!response.ok) {
        throw new Error(`Crypto target price API returned ${response.status}`);
      }

      const data: unknown = await response.json();
      const parsed = data as { openPrice?: number } | undefined;
      if (typeof parsed?.openPrice !== 'number' || parsed.openPrice <= 0) {
        throw new Error('Crypto target price API returned unexpected shape');
      }
      return parsed.openPrice;
    } catch (error) {
      DevLogger.log(
        'Error getting crypto target price via Polymarket API:',
        error,
      );

      return null;
    }
  }

  /**
   * Get current prices for multiple tokens from CLOB /prices endpoint
   *
   * IMPORTANT: Polymarket's /prices endpoint returns the side of the book, not
   * the price for an action. The `BUY` field is the best bid (top of the buy
   * side of the book) and the `SELL` field is the best ask (top of the sell
   * side). We therefore map them to our action-oriented semantics, where
   * `entry.buy` is the best ask (what you'd pay to buy) and `entry.sell` is the
   * best bid (what you'd receive to sell).
   *
   * @param params - Query parameters with marketId, outcomeId, and outcomeTokenId
   * @returns Structured price response with results
   */
  public async getPrices({
    queries,
  }: GetPriceParams): Promise<GetPriceResponse> {
    if (!queries || queries.length === 0) {
      throw new Error('queries parameter is required and must not be empty');
    }

    try {
      const { CLOB_ENDPOINT } = getPolymarketEndpoints();

      const bookParams = queries.flatMap((query) => [
        { token_id: query.outcomeTokenId, side: Side.BUY },
        { token_id: query.outcomeTokenId, side: Side.SELL },
      ]);

      const response = await fetchWithTimeout(`${CLOB_ENDPOINT}/prices`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bookParams),
      });

      if (!response.ok) {
        const responseText = await response.text();
        throw new Error(
          `POST /prices failed: ${response.status} ${responseText}`,
        );
      }

      type PolymarketPricesResponse = Record<
        string,
        Partial<Record<Side, string>>
      >;
      const data = (await response.json()) as PolymarketPricesResponse;

      // Guard against malformed upstream payloads: a non-numeric string would
      // otherwise produce NaN and propagate into UI/analytics calculations.
      const toFinitePrice = (value: string | undefined): number => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
      };

      const results: PriceResult[] = queries.map((query) => {
        const priceData = data[query.outcomeTokenId];
        return {
          marketId: query.marketId,
          outcomeId: query.outcomeId,
          outcomeTokenId: query.outcomeTokenId,
          entry: {
            // Polymarket SELL = best ask = price to buy; BUY = best bid = price to sell.
            buy: toFinitePrice(priceData?.SELL),
            sell: toFinitePrice(priceData?.BUY),
          },
        };
      });

      return {
        providerId: this.providerId,
        results,
      };
    } catch (error) {
      DevLogger.log('Error getting prices via Polymarket API:', error);

      reportPredictError(
        error,
        this.getErrorContext('getPrices', {
          queriesCount: queries.length,
        }),
      );

      return {
        providerId: this.providerId,
        results: [],
      };
    }
  }

  /**
   * Create or update an optimistic position after a successful BUY order
   */
  private async createOrUpdateOptimisticPosition({
    address,
    type,
    marketId,
    outcomeId,
    outcomeTokenId,
    spentAmount,
    receivedAmount,
    existingPosition,
    preview,
    fromPreview = false,
  }: {
    address: string;
    type: OptimisticUpdateType.CREATE | OptimisticUpdateType.UPDATE;
    marketId: string;
    outcomeId: string;
    outcomeTokenId: string;
    spentAmount: number;
    receivedAmount: number;
    existingPosition?: PredictPosition;
    preview: OrderPreview;
    fromPreview?: boolean;
  }): Promise<void> {
    // Defensive check: should never create optimistic updates for claimable positions
    if (existingPosition?.claimable) {
      DevLogger.log(
        'PolymarketProvider: Attempted to create optimistic update on claimable position',
        {
          outcomeTokenId,
          claimable: existingPosition.claimable,
        },
      );
      return; // Silently return without creating optimistic update
    }

    // Calculate the expected final size after this purchase
    // If there's an existing position, add to it; otherwise it's a new position
    const currentSize = existingPosition?.size ?? 0;
    const expectedSize = currentSize + receivedAmount;

    // Calculate new position values
    let newAmount: number;
    let newInitialValue: number;
    let newAvgPrice: number;
    let newCurrentValue: number;
    let optimisticPosition: PredictPosition;

    if (existingPosition) {
      // Update existing position
      newAmount = existingPosition.amount + receivedAmount;
      newInitialValue = existingPosition.initialValue + spentAmount;
      newAvgPrice = newInitialValue / newAmount;
      newCurrentValue = newAmount * existingPosition.price;

      optimisticPosition = {
        ...existingPosition,
        amount: newAmount,
        size: expectedSize,
        initialValue: newInitialValue,
        avgPrice: newAvgPrice,
        currentValue: newCurrentValue,
        cashPnl: newCurrentValue - newInitialValue,
        percentPnl:
          ((newCurrentValue - newInitialValue) / newInitialValue) * 100,
        optimistic: true,
      };
    } else {
      // Create new position
      newAmount = receivedAmount;
      newInitialValue = spentAmount;
      newAvgPrice = spentAmount / receivedAmount;
      newCurrentValue = receivedAmount * preview.sharePrice;

      // Fetch market details for complete position data
      let marketDetails: PredictMarket | undefined;
      try {
        marketDetails = await this.getMarketDetails({ marketId });
      } catch (error) {
        DevLogger.log(
          'PolymarketProvider: Failed to fetch market details for optimistic position',
          error,
        );
      }

      const outcome = marketDetails?.outcomes.find((o) => o.id === outcomeId);
      const outcomeToken = outcome?.tokens.find((t) => t.id === outcomeTokenId);

      optimisticPosition = {
        id: outcomeTokenId,
        providerId: this.providerId,
        marketId,
        outcomeId,
        outcome: outcomeToken?.title ?? 'Unknown',
        outcomeTokenId,
        currentValue: newCurrentValue,
        title: outcome?.title ?? 'Unknown Market',
        icon: outcome?.image ?? marketDetails?.image ?? '',
        amount: newAmount,
        price: preview.sharePrice,
        status: PredictPositionStatus.OPEN,
        size: expectedSize,
        outcomeIndex:
          outcome?.tokens.findIndex((t) => t.id === outcomeTokenId) ?? 0,
        percentPnl:
          ((newCurrentValue - newInitialValue) / newInitialValue) * 100,
        cashPnl: newCurrentValue - newInitialValue,
        claimable: false,
        initialValue: newInitialValue,
        avgPrice: newAvgPrice,
        endDate: marketDetails?.endDate ?? new Date().toISOString(),
        negRisk: preview.negRisk,
        optimistic: true,
      };
    }

    this.#getOrCreateOptimisticUpdates(address).set(outcomeTokenId, {
      type,
      outcomeTokenId,
      outcomeId,
      marketId,
      timestamp: Date.now(),
      optimisticPosition,
      expectedSize, // The size we expect to see when API confirms
      baselineSize: currentSize,
      fromPreview,
    });

    DevLogger.log('PolymarketProvider: Created optimistic position update', {
      type,
      outcomeTokenId,
      expectedSize,
    });
  }

  /**
   * Mark a position for optimistic removal after a SELL or CLAIM operation
   */
  private removeOptimisticPosition({
    address,
    positionId,
    outcomeTokenId,
    marketId,
    side,
    baselineSize,
  }: {
    address: string;
    positionId: string;
    outcomeTokenId: string;
    marketId: string;
    side?: Side;
    baselineSize?: number;
  }): void {
    this.#getOrCreateOptimisticUpdates(address).set(outcomeTokenId, {
      type: OptimisticUpdateType.REMOVE,
      outcomeTokenId,
      marketId,
      timestamp: Date.now(),
      positionId,
      expectedSize: 0, // For REMOVE, we expect size to be 0 (position gone)
      side,
      baselineSize,
    });

    DevLogger.log(
      'PolymarketProvider: Marked position for optimistic removal',
      {
        positionId,
        outcomeTokenId,
      },
    );
  }

  /**
   * Track an order the API doesn't reflect yet. Preserves any existing
   * optimistic overlay (`CREATE`, `UPDATE`, or `REMOVE`) so preview rows stay
   * visible and sold rows stay hidden while settling continues.
   */
  #markPositionSettling({
    address,
    outcomeTokenId,
    marketId,
    side,
    baselineSize,
  }: {
    address: string;
    outcomeTokenId: string;
    marketId: string;
    side: Side;
    baselineSize: number | undefined;
  }): void {
    const updates = this.#getOrCreateOptimisticUpdates(address);
    const existing = updates.get(outcomeTokenId);

    if (existing) {
      updates.set(outcomeTokenId, {
        ...existing,
        timestamp: Date.now(),
        side,
        baselineSize,
        fromPreview: false,
        absentReadCount: undefined,
      });
    } else {
      updates.set(outcomeTokenId, {
        type: OptimisticUpdateType.SETTLE,
        outcomeTokenId,
        marketId,
        timestamp: Date.now(),
        expectedSize: baselineSize ?? 0,
        side,
        baselineSize,
      });
    }

    DevLogger.log('PolymarketProvider: Waiting for position to settle', {
      outcomeTokenId,
      side,
      baselineSize,
    });
  }

  /**
   * The API size of a position before an order. Returns `undefined` when the
   * pre-order lookup failed so settlement does not treat existing shares as a
   * fresh fill. For a real in-flight overlay (not a deposit preview), uses
   * `Math.max(storedBaseline, position.size)` so a second order waits for its
   * own fill instead of settling on the first order's size.
   */
  #getApiPositionSize({
    address,
    outcomeTokenId,
    position,
    lookupSucceeded,
  }: {
    address: string;
    outcomeTokenId: string;
    position?: PredictPosition;
    lookupSucceeded: boolean;
  }): number | undefined {
    if (!lookupSucceeded) {
      return undefined;
    }
    if (!position?.optimistic) {
      return position?.size ?? 0;
    }
    const existingUpdate =
      this.#getOptimisticUpdates(address)?.get(outcomeTokenId);
    if (!existingUpdate) {
      return position.size;
    }
    if (existingUpdate.fromPreview) {
      return existingUpdate.baselineSize;
    }
    if (existingUpdate.baselineSize === undefined) {
      return undefined;
    }
    return Math.max(existingUpdate.baselineSize, position.size);
  }

  #getOptimisticUpdates(
    address: string,
  ): Map<string, OptimisticPositionUpdate> | undefined {
    return this.#optimisticPositionUpdatesByAddress.get(address.toLowerCase());
  }

  #getOrCreateOptimisticUpdates(
    address: string,
  ): Map<string, OptimisticPositionUpdate> {
    const key = address.toLowerCase();
    let updates = this.#optimisticPositionUpdatesByAddress.get(key);
    if (!updates) {
      updates = new Map();
      this.#optimisticPositionUpdatesByAddress.set(key, updates);
    }
    return updates;
  }

  #deleteOptimisticUpdatesIfEmpty(address: string): void {
    const key = address.toLowerCase();
    if (this.#optimisticPositionUpdatesByAddress.get(key)?.size === 0) {
      this.#optimisticPositionUpdatesByAddress.delete(key);
    }
  }

  /**
   * Whether an order placed by `address` is still waiting for the positions
   * API to reflect it. Ends when a positions read sees the change, or after
   * `OPTIMISTIC_UPDATE_TIMEOUT_MS`. Strictly read-only so `refetchInterval`
   * checks never drop timed-out overlays before `getPositions` runs.
   */
  public isPositionsSettling(address: string): boolean {
    const updates = this.#getOptimisticUpdates(address);
    if (!updates) {
      return false;
    }

    const now = Date.now();
    for (const update of updates.values()) {
      if (
        now - update.timestamp <= OPTIMISTIC_UPDATE_TIMEOUT_MS &&
        update.side !== undefined
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Create an optimistic position from a preview before the order is placed.
   * Used during the deposit phase of the pay-with-any-token flow so the
   * position appears immediately while the deposit confirms.
   *
   * On order success the provider's own placeOrder() will overwrite this
   * entry with real amounts (same outcomeTokenId key).
   */
  async createOptimisticPositionFromPreview({
    address,
    preview,
  }: {
    address: string;
    preview: OrderPreview;
  }): Promise<void> {
    const { outcomeTokenId, outcomeId } = preview;

    let existingPosition: PredictPosition | undefined;
    try {
      const positions = await this.getPositions({
        address,
        outcomeId,
        limit: 5,
      });
      existingPosition = positions.find(
        (p) => p.outcomeTokenId === outcomeTokenId && !p.claimable,
      );
    } catch {
      // Position lookup failure is non-critical; treat as new position
    }

    await this.createOrUpdateOptimisticPosition({
      address,
      type: existingPosition
        ? OptimisticUpdateType.UPDATE
        : OptimisticUpdateType.CREATE,
      marketId: preview.marketId,
      outcomeId,
      outcomeTokenId,
      spentAmount: preview.maxAmountSpent,
      receivedAmount: preview.minAmountReceived,
      existingPosition,
      preview,
      fromPreview: true,
    });
  }

  /**
   * Remove a previously created optimistic position entry.
   * Used to immediately clean up preview-based optimistic positions
   * when a deposit or order fails.
   */
  clearOptimisticPosition(address: string, outcomeTokenId: string): void {
    const addressMap = this.#getOptimisticUpdates(address);
    if (addressMap) {
      addressMap.delete(outcomeTokenId);
      this.#deleteOptimisticUpdatesIfEmpty(address);
    }
  }

  /**
   * Check if an API position has been updated to match our expected size
   * Simple comparison: if API size matches expected size, we're done
   */
  private isApiPositionUpdated(
    apiPosition: PredictPosition,
    update: OptimisticPositionUpdate,
  ): boolean {
    // If API position is claimable, it's always updated since we cannot
    // perform updates on claimable positions, other than REMOVE
    if (apiPosition.claimable) {
      return true;
    }

    const { expectedSize } = update;

    // Use a small tolerance for floating point comparison (0.1%)
    const sizeDiff = Math.abs(apiPosition.size - expectedSize);
    const sizeTolerance = Math.max(expectedSize * 0.001, 0.01); // 0.1% or 0.01 minimum
    const isUpdated = sizeDiff <= sizeTolerance;

    return isUpdated;
  }

  /**
   * Apply optimistic position updates to the API positions
   * Handles CREATE, UPDATE, REMOVE, and SETTLE operations
   */
  private applyOptimisticPositionUpdates({
    address,
    positions,
    claimable,
    marketId,
    outcomeId,
    isCompleteRead = true,
  }: {
    address: string;
    positions: PredictPosition[];
    claimable?: boolean;
    marketId?: string;
    outcomeId?: string;
    isCompleteRead?: boolean;
  }): PredictPosition[] {
    const optimisticUpdates = this.#getOptimisticUpdates(address);

    if (!optimisticUpdates || optimisticUpdates.size === 0) {
      return positions;
    }

    const now = Date.now();
    const result: PredictPosition[] = [...positions];
    const updatesToRemove: string[] = [];
    // Only a complete, unfiltered read of active positions can show that a
    // sold position is gone; a filtered, claimable, or page-capped read may
    // simply exclude it.
    const isUnfilteredActiveRead =
      isCompleteRead && !claimable && !marketId && !outcomeId;

    // Process each optimistic update
    optimisticUpdates.forEach((update, outcomeTokenId) => {
      // Safety timeout: Remove updates older than OPTIMISTIC_UPDATE_TIMEOUT_MS
      if (now - update.timestamp > OPTIMISTIC_UPDATE_TIMEOUT_MS) {
        updatesToRemove.push(outcomeTokenId);
        DevLogger.log(
          'PolymarketProvider: Removing optimistic update due to timeout',
          {
            outcomeTokenId,
            age: now - update.timestamp,
          },
        );
        return;
      }

      // Check if this update matches the query filters
      const matchesFilter =
        (!outcomeId ||
          update.outcomeId === outcomeId ||
          update.outcomeTokenId === outcomeId) &&
        (!marketId || outcomeId || update.marketId === marketId);

      const apiPositionIndex = result.findIndex(
        (p) => p.outcomeTokenId === outcomeTokenId,
      );

      switch (update.type) {
        case OptimisticUpdateType.CREATE:
        case OptimisticUpdateType.UPDATE: {
          const apiPosition =
            apiPositionIndex >= 0 ? result[apiPositionIndex] : undefined;

          if (update.side === Side.BUY) {
            const hasSettled =
              update.baselineSize !== undefined &&
              !claimable &&
              apiPosition !== undefined &&
              apiPosition.size > update.baselineSize;

            if (hasSettled) {
              updatesToRemove.push(outcomeTokenId);
              DevLogger.log(
                'PolymarketProvider: API position updated, removing optimistic update',
                {
                  outcomeTokenId,
                  apiSize: apiPosition.size,
                  baselineSize: update.baselineSize,
                },
              );
            } else if (
              update.optimisticPosition &&
              !claimable &&
              matchesFilter
            ) {
              if (apiPositionIndex >= 0 && apiPosition) {
                if (apiPosition.size < update.optimisticPosition.size) {
                  result[apiPositionIndex] = update.optimisticPosition;
                }
              } else {
                result.push(update.optimisticPosition);
              }
            }
            break;
          }

          if (apiPositionIndex >= 0 && apiPosition) {
            // Check if API position reflects our update
            if (this.isApiPositionUpdated(apiPosition, update)) {
              // API has been updated, remove optimistic update
              updatesToRemove.push(outcomeTokenId);
              DevLogger.log(
                'PolymarketProvider: API position updated, removing optimistic update',
                {
                  outcomeTokenId,
                  apiSize: apiPosition.size,
                  expectedSize: update.expectedSize,
                },
              );
            } else if (
              update.optimisticPosition &&
              !claimable &&
              matchesFilter
            ) {
              // API not yet updated, use optimistic position (only if matches filter)
              result[apiPositionIndex] = update.optimisticPosition;
            }
          } else if (update.optimisticPosition && !claimable && matchesFilter) {
            // New position not in API yet, add optimistic position (only if matches filter)
            result.push(update.optimisticPosition);
          }
          break;
        }

        case OptimisticUpdateType.REMOVE: {
          if (apiPositionIndex >= 0) {
            // Position still exists in API, remove it from results (optimistic removal)
            update.absentReadCount = 0;
            result.splice(apiPositionIndex, 1);
          } else if (update.side !== undefined && isUnfilteredActiveRead) {
            // Require two consecutive complete unfiltered reads omitting the
            // position so a stale lag between polls cannot re-expose it.
            const absentReadCount = (update.absentReadCount ?? 0) + 1;
            update.absentReadCount = absentReadCount;
            if (absentReadCount >= 2) {
              if (update.side === Side.BUY) {
                optimisticUpdates.set(outcomeTokenId, {
                  type: OptimisticUpdateType.SETTLE,
                  outcomeTokenId,
                  marketId: update.marketId,
                  timestamp: update.timestamp,
                  expectedSize: 0,
                  side: Side.BUY,
                  baselineSize: 0,
                });
              } else {
                updatesToRemove.push(outcomeTokenId);
              }
            }
          }
          // Otherwise keep the update active so it filters the position from
          // other queries until the timeout
          break;
        }

        case OptimisticUpdateType.SETTLE: {
          if (update.baselineSize === undefined) {
            break;
          }
          const apiPosition =
            apiPositionIndex >= 0 ? result[apiPositionIndex] : undefined;
          const { baselineSize } = update;
          const hasSettled =
            update.side === Side.BUY
              ? !claimable &&
                apiPosition !== undefined &&
                apiPosition.size > baselineSize
              : update.side === Side.SELL &&
                (apiPosition !== undefined
                  ? !claimable && apiPosition.size < baselineSize
                  : isUnfilteredActiveRead);
          if (hasSettled) {
            updatesToRemove.push(outcomeTokenId);
          }
          break;
        }
      }
    });

    // Clean up confirmed/timed-out updates
    if (updatesToRemove.length > 0) {
      updatesToRemove.forEach((tokenId) => {
        optimisticUpdates.delete(tokenId);
      });

      this.#deleteOptimisticUpdatesIfEmpty(address);
    }

    return result;
  }

  /**
   * Follows `/v2/positions` opaque `next_cursor` pages for a single status
   * filter, up to `PREDICT_POSITIONS_MAX_PAGES` pages.
   */
  async #fetchPositionPages({
    dataApiEndpoint,
    predictAddress,
    limit,
    status,
    outcomeId,
    marketId,
  }: {
    dataApiEndpoint: string;
    predictAddress: string;
    limit: number;
    status?: string;
    outcomeId?: string;
    marketId?: string;
  }): Promise<{ positions: PolymarketPositionV2[]; isComplete: boolean }> {
    const positions: PolymarketPositionV2[] = [];
    let cursor: string | undefined;
    let isComplete = true;
    for (let page = 0; page < PREDICT_POSITIONS_MAX_PAGES; page += 1) {
      const queryParams = new URLSearchParams({
        limit: limit.toString(),
        user: predictAddress,
        sortBy: 'CURRENT_VALUE',
      });

      if (status) {
        queryParams.set('status', status);
      }

      // Use condition (conditionId/outcomeId) if provided for targeted fetch.
      // This is mutually exclusive with event_id (marketId).
      if (outcomeId) {
        queryParams.set('condition', outcomeId);
      } else if (marketId) {
        queryParams.set('event_id', marketId);
      }

      if (cursor) {
        queryParams.set('cursor', cursor);
      }

      const positionsUrl = `${dataApiEndpoint}/v2/positions?${queryParams.toString()}`;
      const response = await fetchWithTimeout(
        positionsUrl,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        },
        { timeoutMs: POLYMARKET_READ_TIMEOUT_MS },
      );

      if (!response.ok) {
        throw new Error(
          `Failed to get positions, request failed: ${response.status}`,
        );
      }
      const positionsText = await response.text();
      let pageData: PolymarketDataApiV2Response<PolymarketPositionV2>;
      try {
        pageData = JSON.parse(
          positionsText,
        ) as PolymarketDataApiV2Response<PolymarketPositionV2>;
      } catch (parseError) {
        const snippet = positionsText.slice(0, 200).replace(/\s+/gu, ' ');
        DevLogger.log('PolymarketProvider: non-JSON positions response', {
          url: positionsUrl,
          status: response.status,
          contentType: response.headers.get('content-type'),
          bodySnippet: snippet,
        });
        throw new Error(
          `Polymarket positions returned non-JSON (status ${response.status}): ${snippet}`,
        );
      }

      if (!pageData || !Array.isArray(pageData.data)) {
        throw new Error('Invalid positions response');
      }

      positions.push(...pageData.data);

      cursor = pageData.pagination?.next_cursor ?? undefined;
      if (!cursor) {
        break;
      }
      if (page === PREDICT_POSITIONS_MAX_PAGES - 1) {
        isComplete = false;
      }
    }

    return { positions, isComplete };
  }

  public async getPositions({
    address,
    limit = PREDICT_POSITIONS_PAGE_SIZE,
    claimable,
    marketId,
    outcomeId,
  }: GetPositionsParams): Promise<PredictPosition[]> {
    const { DATA_API_ENDPOINT } = getPolymarketEndpoints();

    if (!address) {
      throw new Error('Address is required');
    }

    const predictAddress =
      this.#getCachedAccountState(address)?.address ??
      (await this.getAccountState({ ownerAddress: address })).address;

    const teamLookup = this.#createTeamLookup(
      this.#getSupportedLeagues().length > 0,
    );

    // A claimable read walks `REDEEMABLE` (every still-held settled position,
    // losers included) and its `REDEEMABLE_LOST` subset (settled with no
    // payout): the subset is the only per-row signal that tells a partial
    // payout from a loser. Everything else keeps the v2 default (the OPEN
    // superset) or the explicit OPEN filter.
    const statusFilters = !claimable
      ? [claimable === false ? 'OPEN' : undefined]
      : ['REDEEMABLE', 'REDEEMABLE_LOST'];

    const walks = await Promise.all(
      statusFilters.map((status) =>
        this.#fetchPositionPages({
          dataApiEndpoint: DATA_API_ENDPOINT,
          predictAddress,
          limit,
          status,
          outcomeId,
          marketId,
        }),
      ),
    );
    const isCompleteRead = walks.every((walk) => walk.isComplete);

    // The lost walk overlaps the first; keep each token's first occurrence.
    // Pages within a walk are trusted (keyset-ordered, distinct by contract).
    const positions: PolymarketPositionV2[] = [];
    const seenTokenIds = new Set<string>();
    for (const walk of walks) {
      for (const row of walk.positions) {
        if (!seenTokenIds.has(row.token_id)) {
          positions.push(row);
        }
      }
      for (const row of walk.positions) {
        seenTokenIds.add(row.token_id);
      }
    }

    const mappedPositions = mapPolymarketPositionsV2(positions);

    // Without a complete wallet-wide lost walk (default reads, or a claimable
    // read capped at PREDICT_POSITIONS_MAX_PAGES), check each candidate's
    // condition on its own: that returns at most one row per outcome token,
    // so the page cap cannot hide it. A failed check fails the read, so a
    // transient error is retried instead of being cached as LOST.
    const walletLostWalk = claimable ? walks[1] : undefined;
    const scopedConditionIds = walletLostWalk?.isComplete
      ? []
      : [
          ...new Set(
            mappedPositions
              .filter((position) =>
                isPartialPayoutCandidate({
                  claimable: position.redeemable,
                  cashPnl: position.cashPnl,
                  currentValue: position.currentValue,
                  curPrice: position.curPrice,
                }),
              )
              .map((position) => position.conditionId),
          ),
        ];
    const scopedLostWalks = await Promise.all(
      scopedConditionIds.map(async (conditionId) =>
        this.#fetchPositionPages({
          dataApiEndpoint: DATA_API_ENDPOINT,
          predictAddress,
          limit,
          status: 'REDEEMABLE_LOST',
          outcomeId: conditionId,
        }),
      ),
    );
    const checkedConditionIds = new Set(
      scopedConditionIds.filter(
        (_, index) => scopedLostWalks[index].isComplete,
      ),
    );
    const lostTokenIds = new Set(
      [walletLostWalk, ...scopedLostWalks].flatMap(
        (walk) => walk?.positions.map((row) => row.token_id) ?? [],
      ),
    );
    const positionsWithSettledLoss = mappedPositions.map((position) => {
      if (!position.redeemable) {
        return position;
      }
      if (lostTokenIds.has(position.asset)) {
        return { ...position, settledLoss: true };
      }
      return walletLostWalk?.isComplete ||
        checkedConditionIds.has(position.conditionId)
        ? { ...position, settledLoss: false }
        : position;
    });

    const parsedPositions = await parsePolymarketPositions({
      positions: positionsWithSettledLoss,
      teamLookup,
    });

    // Apply optimistic updates (unified for BUY/SELL/CLAIM)
    const positionsWithOptimisticUpdates = this.applyOptimisticPositionUpdates({
      address,
      positions: parsedPositions,
      claimable,
      marketId,
      outcomeId,
      isCompleteRead,
    });

    return positionsWithOptimisticUpdates;
  }

  private async fetchActivity({
    address,
    limit = PREDICT_ACTIVITY_PAGE_SIZE,
    cursor,
  }: GetActivityParams & { address: string }): Promise<PredictActivityPage> {
    const { DATA_API_ENDPOINT } = getPolymarketEndpoints();

    if (!address) {
      throw new Error('Address is required');
    }

    try {
      const predictAddress =
        this.#getCachedAccountState(address)?.address ??
        (await this.getAccountState({ ownerAddress: address })).address;

      const fetchPage = async (
        pageCursor?: string,
      ): Promise<PredictActivityPage> => {
        const queryParams = new URLSearchParams({
          user: predictAddress,
          limit: String(limit),
        });

        if (pageCursor) {
          queryParams.set('cursor', pageCursor);
        }

        const response = await fetchWithTimeout(
          `${DATA_API_ENDPOINT}/v2/activity?${queryParams.toString()}`,
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
            },
          },
        );

        if (!response.ok) {
          throw new Error(
            `Failed to get activity, request failed: ${response.status}`,
          );
        }

        const activityRaw =
          (await response.json()) as PolymarketDataApiV2Response<PolymarketActivityV2>;

        if (!activityRaw || !Array.isArray(activityRaw.data)) {
          throw new Error('Invalid activity response');
        }

        const parsedActivity = parsePolymarketActivity(
          mapPolymarketActivityV2(activityRaw.data),
        );

        if (!Array.isArray(parsedActivity)) {
          throw new Error('Invalid parsed activity response');
        }

        return {
          activities: parsedActivity,
          nextCursor: activityRaw.pagination?.next_cursor ?? undefined,
        };
      };

      // Lost redeems are dropped client-side (mapPolymarketActivityV2), so a
      // fetched page can filter down to zero rows while its envelope still
      // carries a next_cursor. Returning that page as-is would report another
      // page to useInfiniteQuery, but an empty list never trips FlatList
      // onEndReached, so remaining history would never load. Keep following
      // the cursor here until a page survives filtering or the API reports
      // exhaustion, and return the last fetched page so the UI continues from
      // its cursor. The hop count is capped (PREDICT_ACTIVITY_MAX_EMPTY_PAGE_HOPS)
      // so a pathological upstream that always returns a cursor with no visible
      // rows cannot loop unbounded; after the cap the last empty page is
      // returned as-is rather than silently truncating history.
      let page = await fetchPage(cursor);
      let emptyPageHops = 0;

      while (
        page.activities.length === 0 &&
        page.nextCursor !== undefined &&
        emptyPageHops < PREDICT_ACTIVITY_MAX_EMPTY_PAGE_HOPS
      ) {
        emptyPageHops += 1;
        page = await fetchPage(page.nextCursor);
      }

      return page;
    } catch (error) {
      DevLogger.log('Error getting activity via Polymarket API:', error);

      if (!isPolymarketEdgeBlockedError(error)) {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          this.getErrorContext('fetchActivity'),
        );
      }

      throw error;
    }
  }

  public async getUnrealizedPnL({
    address,
  }: {
    address: string;
  }): Promise<UnrealizedPnL> {
    const { DATA_API_ENDPOINT } = getPolymarketEndpoints();

    const predictAddress =
      this.#getCachedAccountState(address)?.address ??
      (await this.getAccountState({ ownerAddress: address })).address;

    const pnlResponse = await fetchWithTimeout(
      `${DATA_API_ENDPOINT}/v2/user-pnl?user=${predictAddress}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      },
    );

    if (!pnlResponse.ok) {
      throw new Error(
        `Failed to fetch unrealized P&L, request failed: ${pnlResponse.status}`,
      );
    }

    const pnlData = (await pnlResponse.json()) as PolymarketUserPnlV2Response;

    // Only a response that is not an object is unusable. A valid envelope
    // whose series is missing (data: null, or points absent/not an array)
    // simply means the user has no PnL history, so cashUpnl stays missing
    // rather than the query erroring.
    if (!pnlData || typeof pnlData !== 'object' || Array.isArray(pnlData)) {
      throw new Error('Invalid unrealized P&L response');
    }

    // cashUpnl is the latest point's unrealized_pnl; a null value stays
    // missing — never coerce it to zero.
    const latestPoint = Array.isArray(pnlData.data?.points)
      ? pnlData.data.points.at(-1)
      : undefined;
    const cashUpnl = latestPoint?.unrealized_pnl ?? undefined;

    // percentUpnl mirrors the portfolio header formula (getPositionsPnl):
    // (Σ current_value − Σ entry_cost) / Σ entry_cost over open positions.
    const openPositions = await this.getPositions({
      address,
      claimable: false,
    });
    const totals = openPositions.reduce(
      (acc, position) => ({
        currentValue: acc.currentValue + position.currentValue,
        initialValue: acc.initialValue + position.initialValue,
      }),
      { currentValue: 0, initialValue: 0 },
    );
    const percentUpnl =
      totals.initialValue > 0
        ? ((totals.currentValue - totals.initialValue) / totals.initialValue) *
          100
        : undefined;

    return {
      user: predictAddress,
      cashUpnl,
      percentUpnl,
    };
  }

  public async previewOrder(
    params: PreviewOrderParams & {
      signer: Signer;
    },
  ): Promise<OrderPreview> {
    // Fail fast on an unresolvable market version — before the CLOB round
    // trip. Market fetches usually covered this; a sell's market may need
    // one Gamma read (cached).
    const outcomeVersion = await this.#ensureOutcomeVersion({
      marketId: params.marketId,
      outcomeTokenId: params.outcomeTokenId,
    });

    const { feeCollection, fakOrdersEnabled } = this.#getFeatureFlags();
    const basePreview = await previewOrder({
      ...params,
      feeCollection,
    });

    return this.#decorateOrderPreview({
      preview: basePreview,
      outcomeVersion,
      feeCollection,
      fakOrdersEnabled,
      signer: params.signer,
      feePolicy: params.feePolicy,
    });
  }

  public async previewMaxBuyOrder(
    params: PreviewMaxBuyOrderParams & {
      signer: Signer;
    },
  ): Promise<OrderPreview | null> {
    const { signer, ...previewParams } = params;
    const outcomeVersion = await this.#ensureOutcomeVersion({
      marketId: params.marketId,
      outcomeTokenId: params.outcomeTokenId,
    });
    const { feeCollection, fakOrdersEnabled } = this.#getFeatureFlags();
    const basePreview = await previewMaxBuyOrder({
      ...previewParams,
      feeCollection,
    });

    if (!basePreview) {
      return null;
    }

    return this.#decorateOrderPreview({
      preview: basePreview,
      outcomeVersion,
      feeCollection,
      fakOrdersEnabled,
      signer,
      feePolicy: params.feePolicy,
    });
  }

  public async placeOrder(
    params: PlaceOrderParams & { signer: Signer },
  ): Promise<OrderResult> {
    const { signer, preview } = params;
    const { outcomeTokenId, side, positionId } = preview;

    // Check existing position for both BUY and SELL to validate claimable status
    let existingPosition: PredictPosition | undefined;
    let positionLookupSucceeded = false;
    if (side === Side.BUY) {
      this.#buyOrderInProgressByAddress.set(signer.address, true);
    }

    try {
      // Use outcomeId for efficient targeted lookup
      const positions = await this.getPositions({
        address: signer.address,
        outcomeId: preview.outcomeId,
        limit: 5,
      });
      positionLookupSucceeded = true;
      existingPosition = positions.find(
        (p) => p.outcomeTokenId === outcomeTokenId,
      );

      // Check if position is claimable - cannot place orders on claimable positions
      // Claimable positions mean the market is closed and API has final state
      if (existingPosition?.claimable) {
        const error = 'Cannot place orders on claimable positions';
        DevLogger.log(
          'PolymarketProvider: Order blocked on claimable position',
          {
            error,
            outcomeTokenId,
            side,
            claimable: existingPosition.claimable,
          },
        );
        if (side === Side.BUY) {
          this.#buyOrderInProgressByAddress.set(signer.address, false);
        }
        return {
          success: false,
          error,
        } as OrderResult;
      }
    } catch (error) {
      if (side === Side.BUY) {
        this.#buyOrderInProgressByAddress.set(signer.address, false);
      }
      DevLogger.log(
        'PolymarketProvider: Failed to fetch existing position',
        error,
      );
    }

    try {
      const protocol = this.#resolveTradeProtocol({ preview });
      const orderResponse = await this.#submitTradeOrder({
        signer,
        preview,
        protocol,
      });

      const normalizedSpentAmount = normalizeFillAmount(
        orderResponse.makingAmount,
      );
      const normalizedReceivedAmount = normalizeFillAmount(
        orderResponse.takingAmount,
      );

      if (side === Side.BUY) {
        this.#lastBuyOrderTimestampByAddress.set(signer.address, Date.now());

        const spentAmount = parseFloat(normalizedSpentAmount);
        const receivedAmount = parseFloat(normalizedReceivedAmount);

        if (isPositiveAmount(spentAmount) && isPositiveAmount(receivedAmount)) {
          try {
            await this.createOrUpdateOptimisticPosition({
              address: signer.address,
              type: existingPosition
                ? OptimisticUpdateType.UPDATE
                : OptimisticUpdateType.CREATE,
              marketId: preview.marketId,
              outcomeId: preview.outcomeId,
              outcomeTokenId,
              spentAmount,
              receivedAmount,
              existingPosition,
              preview,
            });
          } catch (optimisticError) {
            DevLogger.log(
              'PolymarketProvider: Failed to create optimistic position update',
              optimisticError,
            );
            Logger.error(
              optimisticError instanceof Error
                ? optimisticError
                : new Error(String(optimisticError)),
              this.getErrorContext('placeOrder:optimisticUpdate', {
                operation: 'optimistic_position_update',
                outcomeTokenId,
                side,
              }),
            );
          }
        } else {
          // The relayer accepted the order without fill amounts, so there is
          // nothing reliable to show yet: wait for the API to report the fill.
          this.#markPositionSettling({
            address: signer.address,
            outcomeTokenId,
            marketId: preview.marketId,
            side: Side.BUY,
            baselineSize: this.#getApiPositionSize({
              address: signer.address,
              outcomeTokenId,
              position: existingPosition,
              lookupSucceeded: positionLookupSucceeded,
            }),
          });
        }
      } else if (positionId) {
        this.removeOptimisticPosition({
          address: signer.address,
          positionId,
          outcomeTokenId,
          marketId: preview.marketId,
          side: Side.SELL,
          baselineSize: existingPosition?.size ?? 0,
        });
      } else if (existingPosition) {
        this.#markPositionSettling({
          address: signer.address,
          outcomeTokenId,
          marketId: preview.marketId,
          side: Side.SELL,
          baselineSize: existingPosition.size,
        });
      }

      return {
        success: true,
        response: {
          id: orderResponse.orderID ?? '',
          spentAmount: normalizedSpentAmount,
          receivedAmount: normalizedReceivedAmount,
          txHashes: orderResponse.transactionsHashes,
        },
      } as OrderResult;
    } catch (error) {
      // Catch all errors and return them in consistent format
      // instead of throwing for better error handling
      DevLogger.log('PolymarketProvider: Place order failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorDetails: error instanceof Error ? error.stack : undefined,
        side,
        outcomeTokenId,
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to place order',
      } as OrderResult;
    } finally {
      if (side === Side.BUY) {
        this.#buyOrderInProgressByAddress.set(signer.address, false);
      }
    }
  }

  async #resolveClaimMarketVersions(
    positions: PredictPosition[],
  ): Promise<ClaimMarketVersions> {
    // Gamma is fetched per event id (`position.marketId`) and shared across
    // positions; versions are keyed by condition id because one event can
    // hold several markets. A failed or unmatched lookup keeps the CTF claim.
    const eventMarkets = new Map<string, Promise<PolymarketApiMarket[]>>();

    const getMarketsForEvent = (
      marketId: string,
    ): Promise<PolymarketApiMarket[]> => {
      const cached = eventMarkets.get(marketId);
      if (cached) {
        return cached;
      }

      const markets = getMarketDetailsFromGammaApi({ marketId })
        .then((event) => event.markets ?? [])
        .catch((error) => {
          DevLogger.log('PolymarketProvider: claim version lookup failed', {
            marketId,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return [];
        });
      eventMarkets.set(marketId, markets);
      return markets;
    };

    const versions = await Promise.all(
      positions.map(async (position) => {
        const markets = await getMarketsForEvent(position.marketId);
        const market = markets.find(
          (candidate) => candidate.conditionId === position.outcomeId,
        );

        return [
          position.outcomeId,
          market?.version === V2_MARKET_VERSION ? V2_MARKET_VERSION : undefined,
        ] as const;
      }),
    );

    return Object.fromEntries(versions);
  }

  /**
   * While the Protocol V2 kill switch is on, v2 positions stay unclaimed and
   * the rest are claimed. Throws `MARKET_UNAVAILABLE` when no winning
   * position is left, so the user is never sent a claim that pays nothing.
   * With the switch off, every position is claimed.
   */
  #excludeV2ClaimPositions(
    positions: PredictPosition[],
    marketVersions: ClaimMarketVersions,
  ): PredictPosition[] {
    if (!this.#shouldHideV2Markets()) {
      return positions;
    }

    const claimPositions = positions.filter(
      (position) => marketVersions[position.outcomeId] !== V2_MARKET_VERSION,
    );

    if (!claimPositions.some(isActionableClaimablePosition)) {
      throw new Error(PREDICT_ERROR_CODES.MARKET_UNAVAILABLE);
    }

    return claimPositions;
  }

  public async prepareClaim(
    params: ClaimOrderParams,
  ): Promise<ClaimOrderResponse> {
    try {
      const { positions: requestedPositions, signer } = params;
      const protocol = this.#getProtocol();

      if (!requestedPositions || requestedPositions.length === 0) {
        throw new Error('No positions provided for claim');
      }

      // Settled losers add redeem calls but no payout. Plan only payable positions.
      const positions = requestedPositions.filter(
        isActionableClaimablePosition,
      );

      if (positions.length === 0) {
        throw new Error('No payable positions provided for claim');
      }

      if (!signer?.address) {
        throw new Error('Signer address is required for claim');
      }

      let safeAddress: Hex;
      try {
        safeAddress = computeProxyAddress(signer.address);
      } catch (error) {
        throw new Error(
          `Failed to compute safe address: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }

      const safeLegacyUsdceBalance = await this.#getLegacyUsdceBalance({
        safeAddress,
        protocol,
      });
      const marketVersions = await this.#resolveClaimMarketVersions(positions);
      const claimPositions = this.#excludeV2ClaimPositions(
        positions,
        marketVersions,
      );
      const claimTransaction = await buildClaimTransaction({
        signer,
        positions: claimPositions,
        safeAddress,
        protocol,
        marketVersions,
        safeLegacyUsdceBalance,
      });

      return {
        chainId: POLYGON_MAINNET_CHAIN_ID,
        transactions: [claimTransaction],
        positions: claimPositions,
        marketVersions,
      };
    } catch (error) {
      // Log error for debugging
      DevLogger.log('PolymarketProvider: prepareClaim failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorStack: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString(),
      });

      // Re-throw with clear error message
      throw error;
    }
  }

  public async beforeSignClaim({
    transactionMeta,
    signer,
    positions,
  }: BeforeSignClaimParams): Promise<BeforeSignClaimResult | undefined> {
    if (!positions || positions.length === 0) {
      throw new Error('No claimable positions found for claim signing');
    }

    const accountState = await this.getAccountState({
      ownerAddress: signer.address,
    });

    if (accountState.walletType === 'deposit-wallet') {
      DevLogger.log('PolymarketProvider: Deposit wallet claim beforeSign', {
        operation: 'deposit_wallet_claim_before_sign',
        walletType: 'deposit-wallet',
        signerAddress: signer.address,
        depositWalletAddress: accountState.address,
        transactionId: transactionMeta.id,
        positionCount: positions.length,
      });

      return {
        updateTransaction: (transaction: TransactionMeta) => {
          transaction.isExternalSign = true;
          transaction.selectedGasFeeToken = undefined;
          transaction.isGasFeeTokenIgnoredIfBalance = false;
          delete transaction.txParams.nonce;
        },
      };
    }

    // Safe claims keep `isGasFeeTokenIgnoredIfBalance`, so native POL can pay
    // when Sentinel returns an empty or mismatched `gasFeeTokens` list.
    // Transaction-controller preflight rejects only when native is also short.
    return undefined;
  }

  public async publishClaim({
    transactionMeta,
    signer,
    positions,
  }: PublishClaimParams): Promise<PublishClaimResult> {
    if (!positions || positions.length === 0) {
      throw new Error('No claimable positions found for claim publish');
    }

    const protocol = this.#getProtocol();
    const accountState = await this.getAccountState({
      ownerAddress: signer.address,
    });

    if (accountState.walletType !== 'deposit-wallet') {
      return { transactionHash: undefined };
    }

    if (transactionMeta.isExternalSign !== true) {
      throw new Error(
        'Deposit wallet claim publish requires external-sign transaction',
      );
    }

    let batchCount = 0;
    let callCount = 0;
    let confirmedBatchCount = 0;
    let failedBatchIndex: number | null = null;

    try {
      const marketVersions = await this.#resolveClaimMarketVersions(positions);
      const calls = await planDepositWalletClaim({
        positions,
        walletAddress: accountState.address,
        protocol,
        marketVersions,
      });

      DevLogger.log(
        'PolymarketProvider: Deposit wallet claim publish started',
        {
          operation: 'deposit_wallet_claim_publish',
          walletType: 'deposit-wallet',
          signerAddress: signer.address,
          depositWalletAddress: accountState.address,
          transactionId: transactionMeta.id,
          positionCount: positions.length,
          callCount: calls.length,
        },
      );

      // CLAIM_MAX_CALLS_PER_BATCH stays below the relayer's request cap to
      // leave room for redeem gas costs.
      // CLAIM_MAX_ROUTER_CALLS_PER_BATCH covers the inferred limit on V2 redeems.
      const batches = batchDepositWalletClaimCalls(calls);
      batchCount = batches.length;
      callCount = calls.length;
      let transactionHash: Hex | undefined;

      for (const [batchIndex, batchCalls] of batches.entries()) {
        failedBatchIndex = batchIndex;
        const isLastBatch = batchIndex === batches.length - 1;
        const executeResponse = await executeDepositWalletBatch({
          signer,
          walletAddress: accountState.address,
          calls: batchCalls,
        });
        const transactionID =
          getDepositWalletRelayerTransactionId(executeResponse);

        if (!transactionID) {
          throw new Error(
            'Polymarket deposit wallet claim response missing transactionID',
          );
        }

        // A later batch signs a fresh relayer nonce and its redeems can depend
        // on this batch's approvals, so every batch but the last has to reach
        // STATE_CONFIRMED before the next one is submitted. The last one only
        // needs a hash: the transaction record confirms it on its own.
        transactionHash = await waitForDepositWalletTransaction({
          transactionID,
          requireCompletion: !isLastBatch,
          ...(isLastBatch
            ? {}
            : { maxPolls: CLAIM_BATCH_CONFIRMATION_MAX_POLLS }),
        });
        if (!isLastBatch) {
          confirmedBatchCount += 1;
        }
        failedBatchIndex = null;

        DevLogger.log(
          'PolymarketProvider: Deposit wallet claim batch submitted',
          {
            operation: 'deposit_wallet_claim_publish',
            transactionId: transactionMeta.id,
            relayerTransactionID: transactionID,
            batchIndex,
            batchCount: batches.length,
            batchCallCount: batchCalls.length,
            transactionHash,
          },
        );
      }

      if (!transactionHash) {
        throw new Error('Polymarket deposit wallet claim submitted no batches');
      }

      DevLogger.log(
        'PolymarketProvider: Deposit wallet claim publish submitted',
        {
          operation: 'deposit_wallet_claim_publish',
          walletType: 'deposit-wallet',
          signerAddress: signer.address,
          depositWalletAddress: accountState.address,
          transactionId: transactionMeta.id,
          positionCount: positions.length,
          callCount: calls.length,
          batchCount: batches.length,
          transactionHash,
        },
      );

      return { transactionHash, batchCount };
    } catch (error) {
      DevLogger.log('PolymarketProvider: Deposit wallet claim publish failed', {
        operation: 'deposit_wallet_claim_publish',
        walletType: 'deposit-wallet',
        signerAddress: signer.address,
        depositWalletAddress: accountState.address,
        transactionId: transactionMeta.id,
        positionCount: positions.length,
        callCount,
        batchCount,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        this.getErrorContext('publishClaim', {
          operation: 'deposit_wallet_claim_publish',
          walletType: 'deposit-wallet',
          positionCount: positions.length,
          batchCount,
          confirmedBatchCount,
          failedBatchIndex,
          batchWaitTimedOut:
            error instanceof DepositWalletTransactionWaitTimeoutError,
        }),
      );

      throw error;
    }
  }

  public async sweepClaimLosers({
    positions,
    signer,
  }: {
    positions: PredictPosition[];
    signer: Signer;
  }): Promise<string[]> {
    const addressKey = signer.address.toLowerCase();
    if (this.#claimLoserSweepsInFlight.has(addressKey)) {
      return [];
    }

    const deadlineMs = Date.now() + CLAIM_LOSER_SWEEP_BUDGET_MS;
    const submitByMs = deadlineMs - CLAIM_LOSER_SWEEP_MIN_REMAINING_MS;
    const losingPositions = positions.filter(
      (position) => position.status === PredictPositionStatus.LOST,
    );
    if (losingPositions.length === 0) {
      return [];
    }

    const sweptPositionIds: string[] = [];
    let failedBatchIndex: number | null = null;
    let batchCount = 0;
    const operation = 'deposit_wallet_claim_loser_sweep';

    this.#claimLoserSweepsInFlight.add(addressKey);
    try {
      const accountState = await this.getAccountState({
        ownerAddress: signer.address,
      });
      if (accountState.walletType !== 'deposit-wallet') {
        return [];
      }

      const marketVersions =
        await this.#resolveClaimMarketVersions(losingPositions);
      const sweepPositions = this.#shouldHideV2Markets()
        ? losingPositions.filter(
            ({ outcomeId }) => marketVersions[outcomeId] !== V2_MARKET_VERSION,
          )
        : losingPositions;

      if (sweepPositions.length === 0) {
        return sweptPositionIds;
      }

      const walletAddress = accountState.address;
      const protocol = this.#getProtocol();
      const calls = await planDepositWalletClaim({
        positions: sweepPositions,
        walletAddress,
        protocol,
        marketVersions,
      });
      const batches = batchDepositWalletClaimCalls(calls);
      batchCount = batches.length;

      const { ctfPositions, v2Positions } = partitionClaimPositions({
        positions: sweepPositions,
        marketVersions,
      });
      const redeemPositions = [...ctfPositions, ...v2Positions];
      const isRedeemCall = (call: { target: string }) => {
        const target = call.target.toLowerCase();
        return [
          protocol.claim.standardTarget,
          protocol.claim.negRiskTarget,
          POLYMARKET_POSITIONS_PROTOCOL.contracts.router,
        ].some((redeemTarget) => redeemTarget.toLowerCase() === target);
      };
      // Count redeems from the calls so approvals or a later non-redeem call
      // cannot shift the position-to-call mapping.
      if (calls.filter(isRedeemCall).length !== redeemPositions.length) {
        throw new Error('Loser sweep planned an unexpected redeem call count');
      }
      let redeemOffset = 0;

      for (const [batchIndex, batchCalls] of batches.entries()) {
        failedBatchIndex = batchIndex;
        if (Date.now() > submitByMs) {
          throw new DepositWalletBatchSubmissionDeadlineError();
        }

        const response = await executeDepositWalletBatch({
          signer,
          walletAddress,
          calls: batchCalls,
          submitByMs,
        });
        const transactionID = getDepositWalletRelayerTransactionId(response);
        if (!transactionID) {
          throw new Error(
            'Polymarket deposit wallet loser sweep response missing transactionID',
          );
        }

        await waitForDepositWalletTransaction({
          transactionID,
          requireCompletion: true,
          deadlineMs,
          maxPolls: Math.min(
            CLAIM_BATCH_CONFIRMATION_MAX_POLLS,
            Math.max(
              0,
              Math.ceil(
                (deadlineMs - Date.now()) /
                  DEPOSIT_WALLET_TRANSACTION_POLL_INTERVAL_MS,
              ),
            ),
          ),
        });
        const redeemedCount = batchCalls.filter(isRedeemCall).length;
        const confirmedPositions = redeemPositions.slice(
          redeemOffset,
          redeemOffset + redeemedCount,
        );
        for (const position of confirmedPositions) {
          this.removeOptimisticPosition({
            address: signer.address,
            positionId: position.id,
            outcomeTokenId: position.outcomeTokenId,
            marketId: position.marketId,
          });
          sweptPositionIds.push(position.id);
        }
        redeemOffset += redeemedCount;
      }
    } catch (error) {
      const errorContext = this.getErrorContext('sweepClaimLosers', {
        operation,
        walletType: 'deposit-wallet',
        positionCount: losingPositions.length,
        batchCount,
        failedBatchIndex,
      });
      if (
        error instanceof DepositWalletBatchSubmissionDeadlineError ||
        error instanceof DepositWalletTransactionWaitTimeoutError
      ) {
        Logger.log(error.message, errorContext);
      } else {
        Logger.error(
          error instanceof Error ? error : new Error(String(error)),
          errorContext,
        );
      }
    } finally {
      this.#claimLoserSweepsInFlight.delete(addressKey);
    }

    return sweptPositionIds;
  }

  private async syncDepositWalletBalanceAllowanceForSignerIfNeeded({
    signerAddress,
  }: {
    signerAddress: string;
  }): Promise<void> {
    const accountState = await this.getAccountState({
      ownerAddress: signerAddress,
    });

    if (accountState.walletType !== 'deposit-wallet') {
      return;
    }

    const apiKey = await this.getApiKey({ address: signerAddress });
    await syncDepositWalletCollateralBalanceAllowance({
      protocol: this.#getProtocol(),
      signerAddress,
      apiKey,
    });
  }

  public confirmClaim({
    positions,
    signer,
  }: {
    positions: PredictPosition[];
    signer: Signer;
  }) {
    // Use unified optimistic update system for claim operations
    positions.forEach((position) => {
      this.removeOptimisticPosition({
        address: signer.address,
        positionId: position.id,
        outcomeTokenId: position.outcomeTokenId,
        marketId: position.marketId,
      });
    });

    this.syncDepositWalletBalanceAllowanceForSignerIfNeeded({
      signerAddress: signer.address,
    }).catch((error) => {
      DevLogger.log(
        'PolymarketProvider: Deposit wallet claim balance-allowance sync failed',
        {
          operation: 'deposit_wallet_claim_balance_allowance_sync',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      );

      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        this.getErrorContext('confirmClaim', {
          operation: 'deposit_wallet_claim_balance_allowance_sync',
          walletType: 'deposit-wallet',
        }),
      );
    });
  }

  /**
   * Checks the Polymarket geoblock endpoint.
   *
   * Only a complete payload (`blocked` boolean plus a non-empty `country`)
   * produces a result. Anything else throws so the controller can record the
   * check as unavailable instead of treating a connectivity failure as a
   * geo-restriction. Error classification and reporting are owned by the
   * controller, so nothing is logged here.
   */
  public async isEligible(): Promise<GeoBlockResponse> {
    const { GEOBLOCK_API_ENDPOINT } = getPolymarketEndpoints();

    const response = await fetchWithTimeout(
      GEOBLOCK_API_ENDPOINT,
      {},
      { timeoutMs: POLYMARKET_GEOBLOCK_TIMEOUT_MS },
    );
    if (!response.ok) {
      throw new Error(
        `Polymarket geoblock check failed with status ${response.status}`,
      );
    }

    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new Error('Polymarket geoblock check returned malformed JSON');
    }

    const payload = parseGeoBlockPayload(data);
    if (!payload) {
      throw new Error(
        'Polymarket geoblock check returned an incomplete response',
      );
    }

    clearPolymarketEdgeBlocked();

    return { isEligible: payload.blocked === false, country: payload.country };
  }

  /**
   * Set user trait for Polymarket account creation via MetaMask
   */
  private setPolymarketAccountCreatedTrait(): void {
    analytics.identify({
      [UserProfileProperty.CREATED_POLYMARKET_ACCOUNT_VIA_MM]: true,
    });
  }

  private trackDepositWalletCreationMetric({
    status,
    failureReason,
  }: {
    status: PredictTradeStatusValue;
    failureReason?: string;
  }): void {
    const properties = withLegacyPredictVenue({
      [PredictEventProperties.STATUS]: status,
      [PredictEventProperties.TRANSACTION_TYPE]:
        PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_WALLET_CREATION,
      [PredictEventProperties.ENTRY_POINT]:
        PredictEventValues.ENTRY_POINT.BACKGROUND,
      ...(status === PredictTradeStatus.FAILED &&
        failureReason && {
          [PredictEventProperties.FAILURE_REASON]: failureReason,
        }),
    });

    analytics.trackEvent(
      AnalyticsEventBuilder.createEventBuilder(
        MetaMetricsEvents.PREDICT_TRADE_TRANSACTION,
      )
        .addProperties(properties)
        .build(),
    );
  }

  public async prepareDeposit(
    params: PrepareDepositParams,
  ): Promise<PrepareDepositResponse> {
    const transactions: PrepareDepositResponse['transactions'] = [];
    const { signer } = params;
    const protocol = this.#getProtocol();

    if (!signer?.address) {
      throw new Error('Signer address is required for deposit preparation');
    }

    const depositTokenAddress = protocol.collateral.tradingToken;

    if (!depositTokenAddress) {
      throw new Error('Collateral contract address not configured');
    }

    const accountState = await this.getAccountState({
      ownerAddress: signer.address,
    });

    if (!accountState) {
      throw new Error('Failed to retrieve account state');
    }

    if (!accountState.address) {
      throw new Error('Account address not found in account state');
    }

    const buildDepositTransferTransaction = (toAddress: string) => {
      const depositTransactionCallData = generateTransferData('transfer', {
        toAddress,
        amount: '0x0',
      });

      if (!depositTransactionCallData) {
        throw new Error(
          'Failed to generate transfer data for deposit transaction',
        );
      }

      return {
        params: {
          to: depositTokenAddress as Hex,
          data: depositTransactionCallData as Hex,
        },
        type: TransactionType.predictDeposit,
      };
    };

    if (accountState.walletType === 'deposit-wallet') {
      const legacySafeAddress = computeProxyAddress(signer.address);
      const legacySafeDeployed = await isSmartContractAddress(
        legacySafeAddress,
        numberToHex(POLYGON_MAINNET_CHAIN_ID),
      );

      if (legacySafeDeployed) {
        const sweepTransaction = await buildLegacySafeMigrationSweepTransaction(
          {
            signer,
            legacySafeAddress,
            depositWalletAddress: accountState.address,
            protocol,
          },
        );

        if (sweepTransaction) {
          transactions.push(sweepTransaction);
        }
      }

      transactions.push(buildDepositTransferTransaction(accountState.address));

      return {
        chainId: CHAIN_IDS.POLYGON,
        transactions,
      };
    }

    if (!accountState.isDeployed) {
      throw new Error(
        'Legacy Safe account state must be deployed for deposits',
      );
    }

    transactions.push(buildDepositTransferTransaction(accountState.address));

    const preExistingSafeUsdceBalance = await this.#getLegacyUsdceBalance({
      safeAddress: accountState.address,
      protocol,
    });
    const maintenanceTransaction = await buildDepositMaintenanceTransaction({
      signer,
      safeAddress: accountState.address,
      protocol,
      preExistingSafeUsdceBalance,
    });

    if (maintenanceTransaction) {
      transactions.push(maintenanceTransaction);
    }

    return {
      chainId: CHAIN_IDS.POLYGON,
      transactions,
    };
  }

  async #hasPolymarketActivity({
    address,
  }: {
    address: string;
  }): Promise<boolean> {
    const { DATA_API_ENDPOINT } = getPolymarketEndpoints();
    const queryParams = new URLSearchParams({
      user: address,
      limit: '1',
    });
    const response = await fetchWithTimeout(
      `${DATA_API_ENDPOINT}/v2/activity?${queryParams.toString()}`,
      {},
      { timeoutMs: POLYMARKET_READ_TIMEOUT_MS },
    );

    if (!response.ok) {
      throw new Error(
        `Failed to fetch Polymarket activity, request failed: ${response.status}`,
      );
    }

    const activityRaw: unknown = await response.json();

    if (
      !activityRaw ||
      typeof activityRaw !== 'object' ||
      !Array.isArray((activityRaw as PolymarketDataApiV2Response<unknown>).data)
    ) {
      throw new Error('Polymarket activity response must be a v2 envelope');
    }

    return (
      ((activityRaw as PolymarketDataApiV2Response<unknown>).data?.length ??
        0) > 0
    );
  }

  public async getAccountState(
    params: GetAccountStateParams,
  ): Promise<AccountState> {
    try {
      const { ownerAddress, forceRefresh } = params;

      if (!ownerAddress) {
        throw new Error('Owner address is required');
      }

      const normalizedOwnerAddress = getAddress(ownerAddress);

      if (!forceRefresh) {
        const cachedAccountState = this.#getCachedAccountState(
          normalizedOwnerAddress,
        );
        if (cachedAccountState) {
          return cachedAccountState;
        }
      }

      let legacySafeAddress: Hex;
      try {
        legacySafeAddress = computeProxyAddress(normalizedOwnerAddress);
      } catch (error) {
        throw new Error(
          `Failed to compute safe address: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      }

      const legacySafeIsDeployed = await isSmartContractAddress(
        legacySafeAddress,
        numberToHex(POLYGON_MAINNET_CHAIN_ID),
      );

      if (legacySafeIsDeployed) {
        const hasActivity = await this.#hasPolymarketActivity({
          address: legacySafeAddress,
        });

        if (hasActivity) {
          const accountState: AccountState = {
            address: legacySafeAddress,
            isDeployed: true,
            walletType: 'safe',
          };
          this.#setCachedAccountState(normalizedOwnerAddress, accountState);
          return accountState;
        }
      }

      const depositWalletAddress = await resolveDepositWalletAddress({
        ownerAddress: normalizedOwnerAddress,
      });
      const depositWalletIsDeployed = await isSmartContractAddress(
        depositWalletAddress,
        numberToHex(POLYGON_MAINNET_CHAIN_ID),
      );

      if (legacySafeIsDeployed && !depositWalletIsDeployed) {
        const protocol = this.#getProtocol();
        const [legacyPusdBalance, legacyUsdceBalance] = await Promise.all([
          getRawBalance({
            address: legacySafeAddress,
            tokenAddress: protocol.collateral.tradingToken,
          }),
          getRawBalance({
            address: legacySafeAddress,
            tokenAddress: protocol.collateral.legacyUsdceToken,
          }),
        ]);

        if (legacyPusdBalance > 0n || legacyUsdceBalance > 0n) {
          const accountState: AccountState = {
            address: legacySafeAddress,
            isDeployed: true,
            walletType: 'safe',
          };
          this.#setCachedAccountState(normalizedOwnerAddress, accountState);
          return accountState;
        }
      }

      const accountState: AccountState = {
        address: depositWalletAddress,
        isDeployed: depositWalletIsDeployed,
        walletType: 'deposit-wallet',
      };

      this.#setCachedAccountState(normalizedOwnerAddress, accountState);

      return accountState;
    } catch (error) {
      DevLogger.log('PolymarketProvider: getAccountState failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorStack: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString(),
      });
      throw error;
    }
  }

  public async getBalance({ address }: GetBalanceParams): Promise<number> {
    if (!address) {
      throw new Error('address is required');
    }

    const protocol = this.#getProtocol();
    let accountState = this.#getCachedAccountState(address);

    if (!accountState) {
      try {
        accountState = await this.getAccountState({ ownerAddress: address });
      } catch (error) {
        if (
          !isPolymarketEdgeBlockedError(error) &&
          !isPolymarketEdgeBlocked()
        ) {
          throw error;
        }
        // In an edge-blocked region getAccountState's Polymarket activity probe
        // cannot decide between legacy Safe and deposit wallet. Fall through to
        // reading both on-chain balances without caching an indeterminate state.
      }
    }

    if (accountState?.walletType === 'safe') {
      const [pusdBalance, legacyUsdceBalance] = await Promise.all([
        getBalance({
          address: accountState.address,
          tokenAddress: protocol.collateral.tradingToken,
        }),
        this.#getLegacyUsdceBalance({
          safeAddress: accountState.address,
          protocol,
        }),
      ]);

      return (
        pusdBalance +
        Number(legacyUsdceBalance) / 10 ** COLLATERAL_TOKEN_DECIMALS
      );
    }

    const depositWalletAddress =
      accountState?.address ??
      (await resolveDepositWalletAddress({
        ownerAddress: getAddress(address),
      }));

    // Deposit-wallet collateral and the legacy Safe code check share no data.
    // Overlap them so the balance read waits for one round trip. Legacy
    // collateral is read only after that Safe is known to exist.
    const legacySafeAddress = computeProxyAddress(address);
    const [depositPusdRaw, legacySafeDeployed] = await Promise.all([
      getRawBalance({
        address: depositWalletAddress,
        tokenAddress: protocol.collateral.tradingToken,
      }),
      isSmartContractAddress(
        legacySafeAddress,
        numberToHex(POLYGON_MAINNET_CHAIN_ID),
      ),
    ]);

    let legacyPusdRaw = 0n;
    let legacyUsdceRaw = 0n;
    if (legacySafeDeployed) {
      [legacyPusdRaw, legacyUsdceRaw] = await Promise.all([
        getRawBalance({
          address: legacySafeAddress,
          tokenAddress: protocol.collateral.tradingToken,
        }),
        this.#getLegacyUsdceBalance({
          safeAddress: legacySafeAddress,
          protocol,
        }),
      ]);
    }

    return (
      Number(depositPusdRaw + legacyPusdRaw + legacyUsdceRaw) /
      10 ** COLLATERAL_TOKEN_DECIMALS
    );
  }

  private getErc20TransferRecipient(data?: string): Hex | undefined {
    if (!data) {
      return undefined;
    }

    try {
      const [recipient] = ERC20_TRANSFER_INTERFACE.decodeFunctionData(
        'transfer',
        data,
      );
      return getAddress(String(recipient)) as Hex;
    } catch {
      return undefined;
    }
  }

  private async getDepositWalletDepositTransaction(
    transactionMeta: TransactionMeta,
  ): Promise<
    | {
        ownerAddress: Hex;
        depositWalletAddress: Hex;
      }
    | undefined
  > {
    const ownerAddress = transactionMeta.txParams.from;

    if (!ownerAddress) {
      return undefined;
    }

    const nestedTransactions = transactionMeta.nestedTransactions ?? [];
    const predictDepositTransactions = nestedTransactions.filter(
      (transaction) =>
        transaction.type === TransactionType.predictDeposit ||
        transaction.type === TransactionType.predictDepositAndOrder,
    );

    if (predictDepositTransactions.length !== 1) {
      return undefined;
    }

    const [depositTransaction] = predictDepositTransactions;
    const protocol = this.#getProtocol();

    try {
      if (
        !depositTransaction.to ||
        getAddress(depositTransaction.to) !==
          getAddress(protocol.collateral.tradingToken)
      ) {
        return undefined;
      }
    } catch {
      return undefined;
    }

    const recipient = this.getErc20TransferRecipient(depositTransaction.data);

    if (!recipient) {
      return undefined;
    }

    const depositWalletAddress = await resolveDepositWalletAddress({
      ownerAddress,
    });

    if (getAddress(recipient) !== getAddress(depositWalletAddress)) {
      return undefined;
    }

    return {
      ownerAddress: getAddress(ownerAddress) as Hex,
      depositWalletAddress,
    };
  }

  public isDepositWalletDepositTransaction(
    transactionMeta: TransactionMeta,
  ): Promise<boolean> {
    return this.getDepositWalletDepositTransaction(transactionMeta).then(
      Boolean,
    );
  }

  private async ensureDepositWalletReady({
    ownerAddress,
    depositWalletAddress,
    protocol,
    getSigner,
    operation = 'deposit_wallet_preflight',
  }: {
    ownerAddress: string;
    depositWalletAddress: Hex;
    /** Chooses the allowance requirements the preflight repairs. */
    protocol: PolymarketTradeProtocol;
    getSigner: (address?: string) => Signer;
    operation?: string;
  }): Promise<boolean> {
    let updatedState = false;
    let depositWalletDeploymentConfirmed = false;

    DevLogger.log('PolymarketProvider: Deposit wallet preflight started', {
      operation,
      walletType: 'deposit-wallet',
      from: ownerAddress,
      depositWalletAddress,
    });

    const depositWalletIsDeployed = await isSmartContractAddress(
      depositWalletAddress,
      numberToHex(POLYGON_MAINNET_CHAIN_ID),
    );

    if (!depositWalletIsDeployed) {
      // The wallet-creation metric only covers the relayer create request.
      // Once the relayer accepts the request the wallet may be created
      // remotely even if local waiting/polling fails afterwards, and a retry
      // would skip this branch entirely, so reporting a post-acceptance
      // failure would misclassify creations that actually succeeded.
      let transactionID: string | undefined;
      try {
        const createResponse = await requestDepositWalletCreate({
          ownerAddress,
        });
        transactionID = getDepositWalletRelayerTransactionId(createResponse);

        if (!transactionID) {
          throw new Error(
            'Polymarket deposit wallet creation response missing transactionID',
          );
        }

        this.trackDepositWalletCreationMetric({
          status: PredictTradeStatus.SUCCEEDED,
        });
      } catch (error) {
        this.trackDepositWalletCreationMetric({
          status: PredictTradeStatus.FAILED,
          failureReason:
            error instanceof Error
              ? error.message
              : PREDICT_ERROR_CODES.UNKNOWN_ERROR,
        });
        throw error;
      }

      DevLogger.log('PolymarketProvider: Waiting for deposit wallet create', {
        operation: 'deposit_wallet_create',
        walletType: 'deposit-wallet',
        transactionID,
        from: ownerAddress,
        depositWalletAddress,
      });

      await waitForDepositWalletTransaction({
        transactionID,
        requireCompletion: true,
      });

      DevLogger.log(
        'PolymarketProvider: Waiting for deposit wallet relayer registry',
        {
          operation: 'deposit_wallet_relayer_registry',
          walletType: 'deposit-wallet',
          from: ownerAddress,
          depositWalletAddress,
        },
      );

      await waitForDepositWalletDeployed({
        walletAddress: depositWalletAddress,
      });
      depositWalletDeploymentConfirmed = true;

      this.#setCachedAccountState(ownerAddress, {
        address: depositWalletAddress,
        isDeployed: true,
        walletType: 'deposit-wallet',
      });
      this.setPolymarketAccountCreatedTrait();
      updatedState = true;
    }

    const preflightPlan = await planDepositWalletPreflight({
      walletAddress: depositWalletAddress,
      protocol,
    });

    DevLogger.log('PolymarketProvider: Deposit wallet preflight planned', {
      operation: 'deposit_wallet_allowance_preflight',
      walletType: 'deposit-wallet',
      from: ownerAddress,
      depositWalletAddress,
      missingRequirementsCount: preflightPlan.missingRequirements.length,
    });

    if (preflightPlan.transactions.length > 0) {
      if (!depositWalletDeploymentConfirmed) {
        await waitForDepositWalletDeployed({
          walletAddress: depositWalletAddress,
        });
      }

      const signer = getSigner(ownerAddress);
      const executeResponse = await executeDepositWalletBatch({
        signer,
        walletAddress: depositWalletAddress,
        calls: toDepositWalletCalls(preflightPlan.transactions),
      });
      const transactionID =
        getDepositWalletRelayerTransactionId(executeResponse);

      if (!transactionID) {
        throw new Error(
          'Polymarket deposit wallet batch response missing transactionID',
        );
      }

      DevLogger.log('PolymarketProvider: Waiting for deposit wallet batch', {
        operation: 'deposit_wallet_batch',
        walletType: 'deposit-wallet',
        transactionID,
        from: ownerAddress,
        depositWalletAddress,
        missingRequirementsCount: preflightPlan.missingRequirements.length,
      });

      await waitForDepositWalletTransaction({
        transactionID,
        requireCompletion: true,
      });
      updatedState = true;
    }

    DevLogger.log('PolymarketProvider: Deposit wallet preflight completed', {
      operation,
      walletType: 'deposit-wallet',
      from: ownerAddress,
      depositWalletAddress,
    });

    return updatedState;
  }

  public async beforePublishDepositWalletDeposit({
    transactionMeta,
    getSigner,
  }: {
    transactionMeta: TransactionMeta;
    getSigner: (address?: string) => Signer;
  }): Promise<boolean> {
    const depositWalletDeposit =
      await this.getDepositWalletDepositTransaction(transactionMeta);

    if (!depositWalletDeposit) {
      return true;
    }

    const { ownerAddress, depositWalletAddress } = depositWalletDeposit;
    const protocol = this.#getProtocol();

    try {
      await this.ensureDepositWalletReady({
        ownerAddress,
        depositWalletAddress,
        protocol,
        getSigner,
      });

      return true;
    } catch (error) {
      DevLogger.log('PolymarketProvider: Deposit wallet preflight failed', {
        operation: 'deposit_wallet_preflight',
        walletType: 'deposit-wallet',
        from: ownerAddress,
        depositWalletAddress,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        this.getErrorContext('beforePublishDepositWalletDeposit', {
          operation: 'deposit_wallet_preflight',
          walletType: 'deposit-wallet',
        }),
      );
      throw error;
    }
  }

  private async syncDepositWalletBalanceAllowanceForOrderIfNeeded({
    protocol,
    signerAddress,
    apiKey,
  }: {
    protocol: PolymarketProtocolDefinition;
    signerAddress: string;
    apiKey: ApiKeyCreds;
  }): Promise<void> {
    try {
      await syncDepositWalletCollateralBalanceAllowance({
        protocol,
        signerAddress,
        apiKey,
      });
    } catch (error) {
      DevLogger.log(
        'PolymarketProvider: Deposit wallet order balance-allowance sync failed',
        {
          operation: 'deposit_wallet_order_balance_allowance_sync',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      );
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        this.getErrorContext('placeOrder:depositWalletBalanceAllowanceSync', {
          operation: 'deposit_wallet_order_balance_allowance_sync',
          walletType: 'deposit-wallet',
        }),
      );
    }
  }

  /**
   * Refreshes the CONDITIONAL-V2 position balance before a positions sell.
   * Runs even when the wallet setup did not change — the position can move
   * on chain without this order touching allowances, and a stale CLOB view
   * makes the relayer reject the sell. Buys use the collateral sync in
   * {@link syncDepositWalletBalanceAllowanceForOrderIfNeeded}, which is
   * protocol-independent.
   */
  private async syncDepositWalletPositionBalanceAllowanceForSell({
    protocol,
    tokenId,
    signerAddress,
    apiKey,
  }: {
    protocol: typeof POLYMARKET_POSITIONS_PROTOCOL;
    tokenId: string;
    signerAddress: string;
    apiKey: ApiKeyCreds;
  }): Promise<void> {
    try {
      await syncDepositWalletPositionBalanceAllowance({
        protocol,
        signerAddress,
        apiKey,
        tokenId,
      });
    } catch (error) {
      DevLogger.log(
        'PolymarketProvider: Deposit wallet positions order balance-allowance sync failed',
        {
          operation: 'deposit_wallet_positions_order_balance_allowance_sync',
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      );
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        this.getErrorContext(
          'placeOrder:depositWalletPositionsBalanceAllowanceSync',
          {
            operation: 'deposit_wallet_positions_order_balance_allowance_sync',
            walletType: 'deposit-wallet',
          },
        ),
      );
    }
  }

  public async syncDepositWalletBalanceAllowanceForDepositTransaction({
    transactionMeta,
    signerAddress,
  }: {
    transactionMeta: TransactionMeta;
    signerAddress: string;
  }): Promise<void> {
    const depositWalletDeposit =
      await this.getDepositWalletDepositTransaction(transactionMeta);

    if (!depositWalletDeposit) {
      return;
    }

    const apiKey = await this.getApiKey({ address: signerAddress });
    await syncDepositWalletCollateralBalanceAllowance({
      protocol: this.#getProtocol(),
      signerAddress,
      apiKey,
    });
  }

  public async prepareWithdraw(
    params: PrepareWithdrawParams,
  ): Promise<PrepareWithdrawResponse> {
    const { signer } = params;
    const protocol = this.#getProtocol();

    if (!signer.address) {
      throw new Error('Signer address is required');
    }

    const safeAddress =
      this.#getCachedAccountState(signer.address)?.address ??
      (await this.getAccountState({ ownerAddress: signer.address })).address;

    const withdrawTokenAddress = getProtocolWithdrawTokenAddress(protocol);

    const callData = encodeErc20Transfer({
      to: signer.address,
      value: '0x0',
    });

    return {
      chainId: CHAIN_IDS.POLYGON,
      transaction: {
        params: {
          to: withdrawTokenAddress as Hex,
          data: callData,
          gas: numberToHex(SAFE_EXEC_GAS_LIMIT) as Hex,
        },
        type: TransactionType.predictWithdraw,
      },
      predictAddress: safeAddress,
    };
  }

  public async signWithdraw(
    params: SignWithdrawParams,
  ): Promise<SignWithdrawResponse> {
    const { callData, signer } = params;
    const protocol = this.#getProtocol();

    if (!signer.address) {
      throw new Error('Signer address is required');
    }

    const amount = getSafeTransferAmount(callData);
    const accountState =
      this.#getCachedAccountState(signer.address) ??
      (await this.getAccountState({ ownerAddress: signer.address }));

    if (accountState.walletType === 'deposit-wallet') {
      // Transaction Pay signs and publishes deposit-wallet batches externally.
      return {
        callData,
        amount,
        walletType: accountState.walletType,
      };
    }

    const requestedAmountRaw = getSafeTransferAmountRaw(callData);
    const safeLegacyUsdceBalance = await this.#getLegacyUsdceBalance({
      safeAddress: accountState.address,
      protocol,
    });
    const signedWithdrawTransaction = await buildWithdrawTransaction({
      signer,
      safeAddress: accountState.address,
      requestedAmountRaw,
      protocol,
      safeLegacyUsdceBalance,
    });

    return {
      callData: signedWithdrawTransaction.params.data,
      amount,
      walletType: accountState.walletType,
    };
  }

  /**
   * Builds the Safe withdraw call that `signWithdraw` would sign, with a
   * pre-validated owner signature, so gas fee tokens can be quoted before the
   * user signs. Deposit-wallet withdraws return `undefined` because the
   * relayer pays their gas.
   *
   * @param params - The parameters.
   * @param params.amountRaw - The pUSD amount to withdraw, in raw units.
   * @param params.signer - The Safe owner.
   * @returns The call to simulate, or `undefined` for deposit wallets.
   */
  public async getWithdrawSimulation({
    amountRaw,
    signer,
  }: GetWithdrawSimulationParams): Promise<GetWithdrawSimulationResponse> {
    const protocol = this.#getProtocol();
    const accountState =
      this.#getCachedAccountState(signer.address) ??
      (await this.getAccountState({ ownerAddress: signer.address }));

    if (accountState.walletType === 'deposit-wallet') {
      return undefined;
    }

    const safeLegacyUsdceBalance = await this.#getLegacyUsdceBalance({
      safeAddress: accountState.address,
      protocol,
    });
    const { to, data } = await buildUnsignedWithdrawTransaction({
      signer,
      safeAddress: accountState.address,
      requestedAmountRaw: amountRaw,
      protocol,
      safeLegacyUsdceBalance,
    });

    return {
      chainId: CHAIN_IDS.POLYGON,
      from: signer.address as Hex,
      to,
      data,
    };
  }

  public subscribeToGameUpdates(
    gameId: string,
    callback: GameUpdateCallback,
  ): () => void {
    return WebSocketManager.getInstance().subscribeToGame(gameId, callback);
  }

  public subscribeToMarketPrices(
    tokenIds: string[],
    callback: PriceUpdateCallback,
  ): () => void {
    return WebSocketManager.getInstance().subscribeToMarketPrices(
      tokenIds,
      callback,
    );
  }

  public subscribeToOrderbook(
    tokenId: string,
    callback: OrderbookCallback,
  ): () => void {
    const ws = WebSocketManager.getInstance();
    const wsUnsubscribe = ws.subscribeToOrderbook(tokenId, callback);

    // Bootstrap with a REST snapshot so the chart has data before the first
    // WS `book` event arrives. `getOrderBook` defaults to v1; `previewOrder`
    // does not currently thread v2 either, so no protocol plumbing is needed.
    getOrderBook({ tokenId })
      .then((book) => ws.seedOrderbookSnapshot(tokenId, book))
      .catch((err) => {
        DevLogger.log('PolymarketProvider: orderbook bootstrap failed', {
          err,
          tokenId,
        });
      });

    return wsUnsubscribe;
  }

  public subscribeToCryptoPrices(
    symbols: string[],
    callback: CryptoPriceUpdateCallback,
    options?: CryptoPriceSubscriptionOptions,
  ): () => void {
    const websocketManager = WebSocketManager.getInstance();
    let cancelled = false;
    let unsubscribe = () => {
      cancelled = true;
    };
    const address = this.#getSelectedAddress();
    if (!address) {
      DevLogger.log(
        'PolymarketProvider: PolyBolt crypto prices need a selected account',
      );
      return unsubscribe;
    }

    this.getApiKey({ address })
      .then((credentials) => {
        if (cancelled) {
          return;
        }

        this.#cryptoFeedClobCredentials = credentials;
        websocketManager.useCryptoFeed({
          mode: 'polybolt',
          credentials: this.#withChainlinkApiKey(credentials),
        });
        unsubscribe = options
          ? websocketManager.subscribeToCryptoPrices(symbols, callback, options)
          : websocketManager.subscribeToCryptoPrices(symbols, callback);
      })
      .catch((error: unknown) => {
        DevLogger.log('PolymarketProvider: PolyBolt API key request failed', {
          error,
        });
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }

  /**
   * Hands the crypto price feed the current Chainlink key from remote flags.
   * Call it when the flags change: PolyBolt reads the key only from a
   * connection's first auth frame, so a key that arrives or rotates opens a
   * new connection. An unchanged key does nothing.
   */
  public refreshCryptoPriceFeedCredentials(): void {
    if (!this.#cryptoFeedClobCredentials) {
      return;
    }

    WebSocketManager.getInstance().updateCryptoFeedCredentials(
      this.#withChainlinkApiKey(this.#cryptoFeedClobCredentials),
    );
  }

  #withChainlinkApiKey(credentials: ApiKeyCreds): PolyBoltCredentials {
    const { chainlinkApiKey } = this.#getFeatureFlags();
    return {
      apiKey: credentials.apiKey,
      secret: credentials.secret,
      passphrase: credentials.passphrase,
      ...(chainlinkApiKey && { chainlinkApiKey }),
    };
  }

  public subscribeToConnectionStatus(
    callback: ConnectionStatusCallback,
  ): () => void {
    return WebSocketManager.getInstance().subscribeToConnectionStatus(callback);
  }

  public getConnectionStatus(): ConnectionStatus {
    const status = WebSocketManager.getInstance().getConnectionStatus();
    return {
      sportsConnected: status.sportsConnected,
      marketConnected: status.marketConnected,
      rtdsConnected: status.rtdsConnected,
    };
  }
}
