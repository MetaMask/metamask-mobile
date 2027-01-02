import { AccountTreeControllerGetAccountsFromSelectedAccountGroupAction } from '@metamask/account-tree-controller';
import { AccountsControllerGetSelectedAccountAction } from '@metamask/accounts-controller';
import {
  BaseController,
  ControllerGetStateAction,
  ControllerStateChangeEvent,
  StateMetadata,
} from '@metamask/base-controller';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { isEvmAccountType } from '@metamask/keyring-api';
import {
  KeyringControllerSignPersonalMessageAction,
  KeyringControllerSignTypedMessageAction,
  PersonalMessageParams,
  SignTypedDataVersion,
  TypedMessageParams,
} from '@metamask/keyring-controller';
import type { Messenger } from '@metamask/messenger';
import {
  NetworkControllerFindNetworkClientIdByChainIdAction,
  NetworkControllerGetNetworkClientByIdAction,
  NetworkControllerGetStateAction,
} from '@metamask/network-controller';
import {
  RemoteFeatureFlagControllerGetStateAction,
  RemoteFeatureFlagControllerStateChangeEvent,
} from '@metamask/remote-feature-flag-controller';
import type { SubscriptionControllerGetBenefitsAction } from '@metamask/subscription-controller';
import { errorCodes } from '@metamask/rpc-errors';
import {
  TransactionControllerEstimateGasAction,
  TransactionControllerGetGasFeeTokensAction,
  TransactionControllerTransactionConfirmedEvent,
  TransactionControllerTransactionFailedEvent,
  TransactionControllerTransactionRejectedEvent,
  TransactionControllerTransactionStatusUpdatedEvent,
  TransactionControllerTransactionSubmittedEvent,
  TransactionMeta,
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex, hexToNumber, numberToHex } from '@metamask/utils';
import { formatUnits, Interface } from 'ethers/lib/utils';
import performance from 'react-native-performance';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import Logger, { type LoggerErrorOptions } from '../../../../util/Logger';

import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { addTransactionBatch } from '../../../../util/transaction-controller';
import { AssetType } from '../../../Views/confirmations/types/token';
import { PREDICT_CONSTANTS, PREDICT_ERROR_CODES } from '../constants/errors';
import {
  MAX_TRACKED_PREDICT_BUY_TERMINALS,
  type PredictBuyTerminalStatus,
  PredictEventValues,
  PredictTradeStatus,
  type PredictTradeStatusValue,
} from '../constants/eventNames';

import { GEO_BLOCKED_COUNTRIES } from '../constants/geoblock';

import { PREDICT_BALANCE_PLACEHOLDER_ADDRESS } from '../constants/transactions';
import { PolymarketProvider } from '../providers/polymarket/PolymarketProvider';
import { calculateFees } from '../providers/polymarket/utils';
import { isExpectedPolymarketRequestAbort } from '../providers/polymarket/fetchWithTimeout';
import { AppState } from 'react-native';
import ReduxService from '../../../../core/redux';
import {
  isPolymarketEdgeBlockedError,
  isPolymarketPauseError,
  setPolymarketUnavailable,
  canRetryPolymarket,
  beginPolymarketSession,
  isPredictWalletLocked,
  setPredictWalletLocked,
} from '../providers/polymarket/edgeBlock';
import {
  COLLATERAL_ONRAMP_ADDRESS,
  COLLATERAL_TOKEN_DECIMALS,
  MATIC_CONTRACTS_V2,
  POLYMARKET_PROVIDER_ID,
  USDC_E_ADDRESS,
} from '../providers/polymarket/constants';
import { Signer } from '../providers/types';

import {
  AccountState,
  ActiveOrderState,
  ClaimParams,
  ConnectionStatus,
  ConnectionStatusCallback,
  CryptoPriceHistoryPoint,
  CryptoPriceSubscriptionOptions,
  CryptoPriceUpdateCallback,
  GameUpdateCallback,
  GetAccountStateParams,
  GetActivityParams,
  GetBalanceParams,
  GetCryptoPriceHistoryParams,
  GetCryptoTargetPriceParams,
  GetMarketsParams,
  GetMarketsResult,
  GetPositionsParams,
  GetPriceHistoryParams,
  GetPriceParams,
  GetPriceResponse,
  GetSeriesParams,
  OrderPreview,
  PendingOrderPreview,
  PlaceOrderParams,
  PredictPositionStatus,
  PredictAccountMeta,
  PredictActivityPage,
  PredictBalance,
  PredictBuyAttempt,
  PredictBuyAttemptContext,
  PredictClaim,
  PredictClaimStatus,
  PredictEligibility,
  PredictFeePolicy,
  PredictFilterOption,
  PredictFilterOptionsParams,
  PredictMarket,
  PredictMarketListParams,
  PredictMarketListResponse,
  PredictOrderErrorStage,
  PredictPosition,
  PredictPriceHistoryPoint,
  PredictTradeAnalyticsProperties,
  PredictWithdraw,
  PredictWithdrawStatus,
  PrepareDepositParams,
  PrepareWithdrawParams,
  PreviewOrderParams,
  PreviewMaxBuyOrderParams,
  PriceUpdateCallback,
  OrderbookCallback,
  Result,
  SearchMarketsParams,
  Side,
  StartPredictBuyAttemptArgs,
  UnrealizedPnL,
} from '../types';
import { PredictFeatureFlags, PredictHiddenMarketsFlag } from '../types/flags';

import {
  classifyPredictBuyFailure,
  mapClaimFailureReason,
  sanitizePredictFailureReason,
} from '../utils/analytics';
import { resolveCryptoTargetPrice } from '../utils/cryptoUpDown';
import { validateMarketBettable } from '../utils/marketState';
import { getPredictClaimOutcomeVersion } from '../utils/marketVersion';
import { generateOrderId } from '../utils/orders';
import { isActionableClaimablePosition } from '../utils/positions';
import { ensureError, reportPredictError } from '../utils/predictErrorHandler';
import {
  resolvePredictFeePolicy,
  syncPreviewWithFeePolicy,
} from '../utils/predictFeePolicy';
import { resolvePredictFeatureFlags } from '../utils/resolvePredictFeatureFlags';
import {
  findLiveMarket,
  findNearestMarket,
  SERIES_MAX_EVENTS,
} from '../utils/series';
import { validateDepositTransactions } from '../utils/validateTransactions';
import { PredictAnalytics } from './PredictAnalytics';
import type { PredictControllerMethodActions } from './PredictController-method-action-types';
import { withTrace, type TraceableController } from './utils/withTrace';

export const PREDICT_BLOCK_TRACKER_TIMEOUT_MS = 10_000;
/**
 * The provider's HTTP requests time out after 35 seconds. This longer
 * controller deadline also bounds non-HTTP provider work without allowing a
 * request to remain pending indefinitely.
 */
export const PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS = 60_000;

/**
 * Rejects an operation that does not settle within its deadline.
 *
 * @param request - Promise returned by the underlying operation.
 * @param timeoutMs - Maximum time to wait.
 * @param timeoutMessage - Error message used when the deadline expires.
 * @returns The operation result.
 */
async function withTimeout<T>(
  request: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error(timeoutMessage)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

/**
 * State shape for PredictController
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PredictControllerState = {
  eligibility: PredictEligibility;

  // Error handling
  lastError: string | null;
  lastUpdateTimestamp: number;

  // Account balances
  balances: { [address: string]: PredictBalance };

  // Claim management (this should always be ALL claimable positions)
  claimablePositions: { [address: string]: PredictPosition[] };

  // Deposit management
  pendingDeposits: { [address: string]: string };

  // Claim management (pending claim tracking per account)
  pendingClaims: { [address: string]: string };

  // Withdraw management
  // TODO: change to be per-account basis
  withdrawTransaction: PredictWithdraw | null;

  activeBuyOrders: {
    [address: string]: {
      transactionId?: string;
      state: ActiveOrderState;
      error?: string;
      /**
       * Which buy leg failed. `'payment'` = swap/deposit before order placement.
       * `'order'` (default when omitted) = order placement / fill failure.
       */
      errorStage?: PredictOrderErrorStage;
      paymentTokenAddress?: string;
      paymentTokenSymbol?: string;
    };
  };

  selectedPaymentToken: {
    address: string;
    chainId: string;
    symbol?: string;
  } | null;

  // Persisted data
  accountMeta: {
    [providerId: string]: { [address: string]: PredictAccountMeta };
  };
};

/**
 * Get default PredictController state
 */
export const getDefaultPredictControllerState = (): PredictControllerState => ({
  eligibility: { status: 'checking', eligible: false },
  lastError: null,
  lastUpdateTimestamp: 0,
  balances: {},
  claimablePositions: {},
  pendingDeposits: {},
  pendingClaims: {},
  withdrawTransaction: null,
  activeBuyOrders: {},
  selectedPaymentToken: null,
  accountMeta: {},
});

/**
 * State metadata for the PredictController
 */
const metadata: StateMetadata<PredictControllerState> = {
  eligibility: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  lastError: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  lastUpdateTimestamp: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  balances: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  claimablePositions: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  pendingDeposits: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  pendingClaims: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  withdrawTransaction: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  accountMeta: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  activeBuyOrders: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  selectedPaymentToken: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
};

/**
 * PredictController events
 */
export type PredictTransactionEventType =
  | 'deposit'
  | 'depositAndOrder'
  | 'claim'
  | 'withdraw'
  | 'order';

export type PredictTransactionEventStatus =
  | 'approved'
  | 'confirmed'
  | 'failed'
  | 'rejected'
  | 'depositing';

type PredictTransactionMetricType =
  (typeof PredictEventValues.TRANSACTION_TYPE)[keyof typeof PredictEventValues.TRANSACTION_TYPE];

export interface PredictControllerTransactionStatusChangedEvent {
  type: 'PredictController:transactionStatusChanged';
  payload: [
    {
      type: PredictTransactionEventType;
      status: PredictTransactionEventStatus;
      senderAddress: string;
      transactionId?: string;
      amount?: number;
      marketId?: string;
      isPostDepositOrderFailure?: boolean;
    },
  ];
}

export type PredictTransactionStatusChangedPayload =
  PredictControllerTransactionStatusChangedEvent['payload'][0];

export type PredictControllerEvents =
  // EngineService still subscribes to the legacy `stateChange` event.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  | ControllerStateChangeEvent<'PredictController', PredictControllerState>
  | PredictControllerTransactionStatusChangedEvent;

interface TransactionReceiptLog {
  address?: string;
  data?: string;
  topics?: string | string[];
}

interface ClaimAmountFromSimulationOptions {
  treatMissingRelevantTokenChangesAsZero?: boolean;
}

const PAYOUT_REDEMPTION_INTERFACE = new Interface([
  'event PayoutRedemption(address indexed redeemer, address indexed collateralToken, bytes32 indexed parentCollectionId, bytes32 conditionId, uint256[] indexSets, uint256 payout)',
]);

const TRANSFER_EVENT_INTERFACE = new Interface([
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]);

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const PREDICT_CLAIM_COLLATERAL_ADDRESSES = new Set([
  MATIC_CONTRACTS_V2.collateral.toLowerCase(),
  USDC_E_ADDRESS.toLowerCase(),
]);

/**
 * The action which can be used to retrieve the state of the PredictController.
 */
export type PredictControllerGetStateAction = ControllerGetStateAction<
  'PredictController',
  PredictControllerState
>;

/**
 * PredictController actions
 */
export type PredictControllerActions =
  | PredictControllerGetStateAction
  | PredictControllerMethodActions;

/**
 * External actions the PredictController can call
 */
type AllowedActions =
  // Keep the legacy action in the messenger contract until its delegation is removed separately.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  | AccountsControllerGetSelectedAccountAction
  | AccountTreeControllerGetAccountsFromSelectedAccountGroupAction
  | NetworkControllerGetStateAction
  | NetworkControllerFindNetworkClientIdByChainIdAction
  | NetworkControllerGetNetworkClientByIdAction
  | TransactionControllerEstimateGasAction
  | TransactionControllerGetGasFeeTokensAction
  | KeyringControllerSignTypedMessageAction
  | KeyringControllerSignPersonalMessageAction
  | RemoteFeatureFlagControllerGetStateAction
  | SubscriptionControllerGetBenefitsAction;

/**
 * External events the PredictController can subscribe to
 */
type AllowedEvents =
  | TransactionControllerTransactionSubmittedEvent
  | TransactionControllerTransactionConfirmedEvent
  | TransactionControllerTransactionFailedEvent
  | TransactionControllerTransactionRejectedEvent
  | TransactionControllerTransactionStatusUpdatedEvent
  | RemoteFeatureFlagControllerStateChangeEvent;

/**
 * PredictController messenger constraints
 */
export type PredictControllerMessenger = Messenger<
  'PredictController',
  PredictControllerActions | AllowedActions,
  PredictControllerEvents | AllowedEvents
>;

/**
 * PredictController options
 */
export interface PredictControllerOptions {
  messenger: PredictControllerMessenger;
  state?: Partial<PredictControllerState>;
}

const MESSENGER_EXPOSED_METHODS = [
  'beforePublish',
  'beforeSign',
  'claimWithConfirmation',
  'clearActiveOrder',
  'clearActiveOrderTransactionId',
  'clearOrderError',
  'clearPendingDeposit',
  'clearWithdrawTransaction',
  'confirmClaim',
  'depositWithConfirmation',
  'enterPayWithAnyToken',
  'getAccountState',
  'getActivity',
  'getBalance',
  'getConnectionStatus',
  'getCryptoTargetPrice',
  'getMarket',
  'getMarketSeries',
  'getMarkets',
  'getPositions',
  'getCryptoPriceHistory',
  'getPriceHistory',
  'getPrices',
  'getUnrealizedPnL',
  'initPayWithAnyToken',
  'isWithdrawGasFeeTokenAvailable',
  'listFilterOptions',
  'listMarkets',
  'onPlaceOrderSuccess',
  'placeOrder',
  'prepareWithdraw',
  'publish',
  'previewOrder',
  'refreshEligibility',
  'searchMarkets',
  'selectPaymentToken',
  'setSelectedPaymentToken',
  'subscribeToConnectionStatus',
  'subscribeToCryptoPrices',
  'subscribeToGameUpdates',
  'subscribeToMarketPrices',
  'subscribeToOrderbook',
  'trackActivityViewed',
  'trackBannerAction',
  'trackBetslipDismissed',
  'trackCategoryClicked',
  'trackFeedFilterChanged',
  'trackFeedTabChanged',
  'trackFeedViewed',
  'trackGeoBlockTriggered',
  'trackHomeSectionInteraction',
  'trackHomeViewed',
  'trackMarketDetailsOpened',
  'trackPositionViewed',
  'trackPortfolioPositionsButtonTapped',
  'trackPortfolioTransactionInitiated',
  'trackPositionsScreenViewed',
  'trackPositionsTabViewed',
  'trackPredictOrderEvent',
  'trackSearchInteracted',
  'trackShareAction',
] as const;

const ERC20_TRANSFER_FUNCTION_SELECTOR = '0xa9059cbb';

/**
 * Window applied when fetching series markets for highlight resolution.
 * The future bound must be wide enough to contain the currently-live market
 * for any supported recurrence (5m / 15m / 1h / 4h / daily). The past bound
 * exists only so `findNearestMarket` can pin a recently-expired market when
 * no future market is in range — `findLiveMarket` itself ignores past data.
 * Limit reuses the canonical `SERIES_MAX_EVENTS` so the provider's default
 * `endDate ASC` ordering can't truncate the live slot for fast recurrences
 * (a 5m series produces ~12 past events inside the past buffer alone).
 */
const HIGHLIGHT_SERIES_PAST_WINDOW_MS = 60 * 60 * 1000;
const HIGHLIGHT_SERIES_FUTURE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How long an optimistic balance (set right after an order fills) stays
 * authoritative. Settlement happens off-device on Polygon, so there is no
 * local tx-confirmed event for it — this window is a safety cap generously
 * sized to outlast settlement, and any confirmed Predict transaction event
 * (deposit, withdraw, claim) clears the cached balance early so a fresh
 * on-chain value is fetched.
 */
export const OPTIMISTIC_BALANCE_MAX_AGE_MS = 30 * 1000;

/**
 * PredictController - Protocol-agnostic prediction markets trading controller
 *
 * Provides a unified interface for prediction markets trading across multiple protocols.
 * Features dual data flow architecture:
 * - Trading actions use Redux for persistence and optimistic updates
 * - Live data uses direct callbacks for maximum performance
 */
export class PredictController extends BaseController<
  'PredictController',
  PredictControllerState,
  PredictControllerMessenger
> {
  private provider: PolymarketProvider;
  private eligibilityRefreshPromise: Promise<PredictEligibility> | null = null;

  /**
   * In-flight `getPrices` calls keyed by sorted outcome token ids. Concurrent
   * callers share one provider request and its trace; the entry is removed
   * when the request settles so later refreshes always hit the provider.
   */
  private readonly inFlightPriceRequests = new Map<
    string,
    Promise<GetPriceResponse>
  >();

  private pendingOrderPreviews: {
    [transactionId: string]: PendingOrderPreview;
  } = {};

  /**
   * In-memory claim analytics context keyed by lowercased signer address.
   * Captured when a claim is initiated and consumed when the claim transaction
   * reaches a terminal status, so `succeeded`/`failed` events keep entry-point
   * attribution. Keyed by address (not transactionId) because the claim has no
   * transaction id at initiation time.
   */
  private pendingClaimAnalytics: {
    [address: string]: PredictTradeAnalyticsProperties;
  } = {};

  /**
   * Tracks which claim transactions have already emitted a terminal
   * `PREDICT_TRADE_TRANSACTION` event, keyed by transaction id. Keyed per
   * transaction (not per address) so a delayed/duplicate `transactionStatusUpdated`
   * for an earlier claim cannot emit a spurious terminal event for, or suppress
   * the real terminal event of, a newer in-flight claim on the same address.
   * Each claim creates a unique transaction id, so no per-attempt reset is needed.
   */
  private claimTerminalEmitted = new Set<string>();

  private flowTerminalMetricEmitted = new Set<string>();

  private predictBuyTerminalEmitted = new Set<string>();

  private predictBuyTerminalEmissionOrder: string[] = [];

  private predictBuyAttempts = new Map<string, PredictBuyAttemptContext>();

  private retryablePredictBuyAttemptIdsByAddress = new Map<string, string>();

  /**
   * Claims that reached the relayer as more than one batch. Their transaction
   * carries only the last batch's hash, so its receipt under-reports the payout
   * and the amount has to come from the claimed positions instead.
   */
  private readonly chunkedClaimTransactionIds = new Set<string>();

  /** Settled losers from the original claim snapshot, keyed by lowercase address. */
  private readonly pendingClaimLosers = new Map<string, PredictPosition[]>();

  private readonly claimLoserSweepsInFlight = new Set<string>();

  private readonly queuedClaimLosers = new Map<
    string,
    Map<string, PredictPosition>
  >();

  /**
   * Accounts whose last claim failed, keyed by lowercased address. Their next
   * claim refetches positions instead of trusting the cached snapshot.
   */
  private readonly claimablePositionsToRefetch = new Set<string>();

  private readonly traceable: TraceableController = {
    update: (updater) => this.update(updater),
    getErrorContext: (method, extra) => this.getErrorContext(method, extra),
  };

  public readonly analytics: PredictAnalytics;

  constructor({ messenger, state = {} }: PredictControllerOptions) {
    super({
      name: 'PredictController',
      metadata,
      messenger,
      state: { ...getDefaultPredictControllerState(), ...state },
    });

    this.messenger.registerMethodActionHandlers(
      this,
      MESSENGER_EXPOSED_METHODS,
    );

    this.provider = new PolymarketProvider({
      getFeatureFlags: () => this.resolveFeatureFlags(),
      getSelectedAddress: () => this.getEvmAccountAddress(),
    });

    this.analytics = new PredictAnalytics({
      getEligibility: () => this.state.eligibility,
    });

    this.messenger.subscribe(
      'TransactionController:transactionStatusUpdated',
      this.handleTransactionStatusUpdate.bind(this),
    );

    // Remote flags can load or change after the crypto price socket opens,
    // and the Chainlink key in them only takes effect on a new connection.
    this.messenger.subscribe(
      'RemoteFeatureFlagController:stateChange',
      () => this.provider.refreshCryptoPriceFeedCredentials(),
      (flagState) =>
        JSON.stringify(
          flagState.remoteFeatureFlags?.predictCryptoPriceFeed ?? null,
        ),
    );

    // Login can cover a still-mounted Predict screen. Pause before foreground
    // refetches, including the interval while a timed lock is being resolved.
    beginPolymarketSession();
    const { store } = ReduxService;
    const unlocked = (): boolean =>
      Boolean(
        store.getState().engine.backgroundState.KeyringController?.isUnlocked,
      );
    let started = false;
    let wasUnlocked = unlocked();
    let pendingLock: (() => boolean) | undefined;
    let backgrounded = AppState.currentState === 'background';
    const resume = (): void => {
      setPredictWalletLocked(backgrounded || !wasUnlocked);
      if (!isPredictWalletLocked() && (!started || canRetryPolymarket())) {
        started = true;
        this.refreshEligibility().catch(() => undefined);
      }
    };
    const unsubscribe = store.subscribe(() => {
      const next = unlocked();
      // AppLock dispatches checkForDeeplink after clearing its pending flag
      // even when the lock was skipped and isUnlocked never changed.
      if (pendingLock?.()) return;
      if (pendingLock || next !== wasUnlocked) {
        pendingLock = undefined;
        wasUnlocked = next;
        resume();
      }
    });
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        backgrounded = true;
        setPredictWalletLocked(true);
      } else if (nextState === 'active') {
        backgrounded = false;
        // AppLock imports Engine, so resolve it only after Engine construction.
        const { default: appLock } =
          // eslint-disable-next-line @typescript-eslint/no-require-imports -- synchronous guard before foreground refetches
          require('../../../../core/AppLock/AppLockService') as typeof import('../../../../core/AppLock/AppLockService');
        pendingLock = appLock.isAutoLockPending()
          ? appLock.isAutoLockPending
          : undefined;
        if (!pendingLock) {
          wasUnlocked = unlocked();
          resume();
        }
      }
    });
    this.cleanupEligibility = (): void => {
      unsubscribe();
      subscription.remove();
    };
    resume();
  }

  private readonly cleanupEligibility: () => void;

  override destroy(): void {
    this.cleanupEligibility();
    super.destroy();
  }

  /**
   * Generate standard error context for Logger.error calls with searchable tags and context.
   * Enables Sentry dashboard filtering by feature and provider.
   *
   * @param method - The method name where the error occurred
   * @param extra - Optional additional context fields (becomes searchable context data)
   * @returns LoggerErrorOptions with tags (searchable) and context (searchable)
   * @private
   *
   * @example
   * Logger.error(error, this.getErrorContext('placeOrder', { marketId: 'abc', operation: 'validate' }));
   * // Creates searchable tags: feature:predict, provider:polymarket
   * // Creates searchable context: predict_controller.method:placeOrder, predict_controller.marketId:abc
   */
  private getErrorContext(
    method: string,
    extra?: Record<string, unknown>,
  ): LoggerErrorOptions {
    return {
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        // Note: PredictController doesn't track active provider in state like PerpsController
        // If we add provider tracking, we can include it here: provider: this.state.activeProvider
      },
      context: {
        name: PREDICT_CONSTANTS.CONTROLLER_NAME,
        data: {
          method,
          ...extra,
        },
      },
    };
  }

  /**
   * Get signer for the currently selected account
   * @param address - Optionally specify the address to use
   * @returns Signer object
   * @private
   */
  private getSigner(address?: string): Signer {
    const selectedAddress = address ?? this.requireEvmAccountAddress();

    return {
      address: selectedAddress,
      signTypedMessage: (
        _params: TypedMessageParams,
        _version: SignTypedDataVersion,
      ) =>
        this.messenger.call(
          'KeyringController:signTypedMessage',
          _params,
          _version,
        ),
      signPersonalMessage: (_params: PersonalMessageParams) =>
        this.messenger.call('KeyringController:signPersonalMessage', _params),
    };
  }

  private resolveFeatureFlags(): PredictFeatureFlags {
    const remoteFeatureFlagState = this.messenger.call(
      'RemoteFeatureFlagController:getState',
    );
    return resolvePredictFeatureFlags(remoteFeatureFlagState);
  }

  /**
   * Resolves the current Predict membership fee hint through the scoped
   * messenger. The waiver is skipped when
   * `predictSubscriptionFeeWaiverEnabled` is off, unless
   * `MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED` is `"true"`. Benefit lookup
   * failures never grant a fee waiver.
   *
   * @param address - Signer address to link to the subscription.
   * @returns The fail-closed Predict fee policy.
   */
  private async getPredictFeePolicy(
    address: string,
  ): Promise<PredictFeePolicy | undefined> {
    const skipFeatureFlagCheck =
      process.env.MM_PREDICT_SUBSCRIPTION_FEE_WAIVER_ENABLED === 'true';

    if (!skipFeatureFlagCheck) {
      const { isMembershipFeeWaiverEnabled } = this.resolveFeatureFlags();

      if (!isMembershipFeeWaiverEnabled) {
        return undefined;
      }
    }

    try {
      const benefits = await this.messenger.call(
        'SubscriptionController:getBenefits',
        { address },
      );

      if (benefits.addressRegistered !== true) {
        return undefined;
      }

      return resolvePredictFeePolicy({
        benefits,
      });
    } catch {
      return undefined;
    }
  }

  /**
   * Prices a submit preview with the same subscription fee assignment preview
   * uses. Runs only when membership appears after the preview was priced at
   * the standard rate, so the builder code and Permit2 amount match.
   *
   * @param preview - Order preview that may now carry a membership policy.
   * @returns The preview with waived service fees when the policy is new.
   */
  private async priceSubmitPreviewWithFeePolicy(
    preview: OrderPreview,
  ): Promise<OrderPreview> {
    const currentFees = preview.fees;
    const feePolicy = preview.feePolicy;

    if (!feePolicy || !currentFees || currentFees.metamaskFee <= 0) {
      return preview;
    }

    const { feeCollection } = this.resolveFeatureFlags();
    let userBetAmount = preview.minAmountReceived;

    if (preview.side === Side.BUY) {
      userBetAmount = preview.maxAmountSpent;
    }

    const subscriptionFees = await calculateFees({
      feeCollection,
      feePolicy,
      marketId: preview.marketId,
      userBetAmount,
    });
    const fees = { ...subscriptionFees.fees };
    let originalFees = { ...fees };

    if (subscriptionFees.originalFees) {
      originalFees = { ...subscriptionFees.originalFees };
    }

    const { marketFee } = currentFees;

    if (marketFee !== undefined) {
      fees.marketFee = marketFee;
      originalFees.marketFee = marketFee;
    }

    return {
      ...preview,
      fees,
      originalFees,
    };
  }

  private getEvmAccountAddress(): string | undefined {
    const accounts = this.messenger.call(
      'AccountTreeController:getAccountsFromSelectedAccountGroup',
    );
    const evmAccount = accounts.find(
      (account) => account && isEvmAccountType(account.type),
    );
    return evmAccount?.address;
  }

  private requireEvmAccountAddress(): string {
    const address = this.getEvmAccountAddress();

    if (!address) {
      throw new Error('EVM account address is required');
    }

    return address;
  }

  private async invalidateQueryCache(chainId: number) {
    const networkClientId = this.messenger.call(
      'NetworkController:findNetworkClientIdByChainId',
      numberToHex(chainId),
    );
    const networkClient = this.messenger.call(
      'NetworkController:getNetworkClientById',
      networkClientId,
    );
    try {
      await withTimeout(
        networkClient.blockTracker.checkForLatestBlock(),
        PREDICT_BLOCK_TRACKER_TIMEOUT_MS,
        `Block tracker update timed out after ${PREDICT_BLOCK_TRACKER_TIMEOUT_MS}ms`,
      );
    } catch (error) {
      DevLogger.log('PredictController: Error invalidating query cache', {
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      });
      reportPredictError(
        error,
        this.getErrorContext('invalidateQueryCache', {
          chainId,
        }),
      );
    }
  }

  async getMarkets(params: GetMarketsParams): Promise<GetMarketsResult> {
    return withTrace(
      this.traceable,
      {
        method: 'getMarkets',
        trace: {
          name: TraceName.PredictGetMarkets,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
            ...(params.category && { category: params.category }),
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          category: params.category,
          hasAfterCursor: Boolean(params.afterCursor),
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKETS_FAILED,
        traceData: (result) => ({
          marketCount: result.markets.length,
          hasNextCursor: Boolean(result.nextCursor),
        }),
      },
      async () => {
        const featureFlags = this.resolveFeatureFlags();
        const { markets: allMarkets, nextCursor } =
          await this.provider.getMarkets(params);

        let markets = allMarkets.filter(
          (market): market is PredictMarket => market !== undefined,
        );

        const isFirstPage = !params.afterCursor;
        const highlights = featureFlags.marketHighlightsFlag.highlights ?? [];
        const shouldFetchHighlights =
          highlights.length > 0 && isFirstPage && params.category;

        if (shouldFetchHighlights) {
          const entry = highlights.find((h) => h.category === params.category);
          const highlightedMarketIds = entry?.markets ?? [];
          const highlightedSeriesIds = entry?.series ?? [];

          if (
            highlightedMarketIds.length > 0 ||
            highlightedSeriesIds.length > 0
          ) {
            const [fromMarketIds, fromSeriesIds] = await Promise.all([
              highlightedMarketIds.length > 0 && this.provider.getMarketsByIds
                ? this.provider.getMarketsByIds(highlightedMarketIds)
                : Promise.resolve<PredictMarket[]>([]),
              this.resolveSeriesHighlights(highlightedSeriesIds),
            ]);

            const fetchedHighlightedMarkets = [
              ...fromMarketIds,
              ...fromSeriesIds,
            ];

            const highlightedMarkets = fetchedHighlightedMarkets
              .filter((market) => market.status === 'open')
              .map((market) => ({
                ...market,
                isHighlighted: true,
              }));

            const highlightedIdSet = new Set<string>();
            const uniqueHighlighted = highlightedMarkets.filter((market) => {
              if (highlightedIdSet.has(market.id)) {
                return false;
              }
              highlightedIdSet.add(market.id);
              return true;
            });
            markets = markets.filter(
              (market) => !highlightedIdSet.has(market.id),
            );

            markets = [...uniqueHighlighted, ...markets];
          }
        }

        markets = this.filterHiddenMarkets(
          markets,
          featureFlags.hiddenMarketsFlag,
          params.category,
        );

        return { markets, nextCursor };
      },
    );
  }

  /**
   * Removes remotely hidden markets (by id or slug) from category feed
   * results. Used to pull broken markets (e.g. stale end dates polluting the
   * Ending Soon tab) without an app release.
   */
  private filterHiddenMarkets(
    markets: PredictMarket[],
    hiddenMarketsFlag: PredictHiddenMarketsFlag,
    category?: string,
  ): PredictMarket[] {
    if (!category) {
      return markets;
    }

    const entry = hiddenMarketsFlag.hidden.find(
      (hidden) => hidden.category === category,
    );
    if (!entry || (entry.marketIds.length === 0 && entry.slugs.length === 0)) {
      return markets;
    }

    const hiddenMarketIds = new Set(entry.marketIds);
    const hiddenSlugs = new Set(entry.slugs);

    return markets.filter(
      (market) =>
        !hiddenMarketIds.has(market.id) && !hiddenSlugs.has(market.slug),
    );
  }

  private async resolveSeriesHighlights(
    seriesIds: string[],
  ): Promise<PredictMarket[]> {
    if (seriesIds.length === 0 || !this.provider.getMarketSeries) {
      return [];
    }

    const nowMs = Date.now();
    const endDateMin = new Date(
      nowMs - HIGHLIGHT_SERIES_PAST_WINDOW_MS,
    ).toISOString();
    const endDateMax = new Date(
      nowMs + HIGHLIGHT_SERIES_FUTURE_WINDOW_MS,
    ).toISOString();

    const resolved = await Promise.all(
      seriesIds.map(async (seriesId) => {
        try {
          const seriesMarkets =
            (await this.provider.getMarketSeries?.({
              seriesId,
              endDateMin,
              endDateMax,
              limit: SERIES_MAX_EVENTS,
            })) ?? [];
          return (
            findLiveMarket(seriesMarkets) ?? findNearestMarket(seriesMarkets)
          );
        } catch (error) {
          DevLogger.log(
            'PredictController: failed to resolve series highlight',
            {
              seriesId,
              error: error instanceof Error ? error.message : 'Unknown error',
            },
          );
          return undefined;
        }
      }),
    );

    return resolved.filter(
      (market): market is PredictMarket => market !== undefined,
    );
  }

  async listMarkets(
    params: PredictMarketListParams,
  ): Promise<PredictMarketListResponse> {
    return withTrace(
      this.traceable,
      {
        method: 'listMarkets',
        trace: {
          name: TraceName.PredictListMarkets,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          hasAfterCursor: Boolean(params.afterCursor),
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKETS_FAILED,
        traceData: (result) => ({
          marketCount: result.markets.length,
          hasNextCursor: Boolean(result.nextCursor),
        }),
      },
      async () => {
        const { markets, nextCursor } = await this.provider.listMarkets(params);

        return {
          markets: markets.filter(
            (market): market is PredictMarket => market !== undefined,
          ),
          nextCursor,
        };
      },
    );
  }

  async listFilterOptions(
    params: PredictFilterOptionsParams,
  ): Promise<PredictFilterOption[]> {
    return withTrace(
      this.traceable,
      {
        method: 'listFilterOptions',
        trace: {
          name: TraceName.PredictListFilterOptions,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          source: params.source,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKETS_FAILED,
        traceData: (result) => ({
          optionCount: result.length,
        }),
      },
      async () => this.provider.listFilterOptions(params),
    );
  }

  async searchMarkets(
    params: SearchMarketsParams,
  ): Promise<{ markets: PredictMarket[]; totalResults: number }> {
    const query = params.q.trim();

    if (!query) {
      return { markets: [], totalResults: 0 };
    }

    return withTrace(
      this.traceable,
      {
        method: 'searchMarkets',
        trace: {
          name: TraceName.PredictGetMarkets,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          hasSearchQuery: Boolean(query),
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKETS_FAILED,
        traceData: (result) => ({ marketCount: result.markets.length }),
      },
      async () =>
        this.provider.searchMarkets({
          ...params,
          q: query,
        }),
    );
  }

  async getCarouselMarkets(): Promise<PredictMarket[]> {
    return withTrace(
      this.traceable,
      {
        method: 'getCarouselMarkets',
        trace: {
          name: TraceName.PredictGetMarkets,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: { providerId: POLYMARKET_PROVIDER_ID },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKETS_FAILED,
        traceData: (markets) => ({ marketCount: markets.length }),
      },
      async () => (await this.provider.getCarouselMarkets?.()) ?? [],
    );
  }

  /**
   * Get detailed information for a single market
   */
  async getMarket({
    marketId,
  }: {
    marketId: string | number;
  }): Promise<PredictMarket> {
    const resolvedMarketId = String(marketId);

    if (!resolvedMarketId) {
      throw new Error('marketId is required');
    }

    return withTrace(
      this.traceable,
      {
        method: 'getMarket',
        trace: {
          name: TraceName.PredictGetMarket,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: {
          marketId: resolvedMarketId,
          providerId: POLYMARKET_PROVIDER_ID,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.MARKET_DETAILS_FAILED,
      },
      async () => {
        try {
          return await this.provider.getMarketDetails({
            marketId: resolvedMarketId,
          });
        } catch (error) {
          if (error instanceof Error) throw error;
          throw new Error(PREDICT_ERROR_CODES.MARKET_DETAILS_FAILED);
        }
      },
    );
  }

  async getMarketSeries(params: GetSeriesParams): Promise<PredictMarket[]> {
    return this.provider.getMarketSeries(params);
  }

  async getCryptoTargetPrice(
    params: GetCryptoTargetPriceParams & { eventId: string },
  ): Promise<number | null> {
    return withTrace(
      this.traceable,
      {
        method: 'getCryptoTargetPrice',
        trace: {
          name: TraceName.PredictGetCryptoTargetPrice,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
            symbol: params.symbol,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          eventId: params.eventId,
          symbol: params.symbol,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.UNKNOWN_ERROR,
        updateErrorState: false,
      },
      async () => {
        let price: number | null = null;
        try {
          price = (await this.provider.getCryptoTargetPrice?.(params)) ?? null;
        } catch {
          // Provider threw — fall through to groupItemThreshold fallback.
        }

        if (typeof price === 'number' && price > 0) {
          return price;
        }

        Logger.log(
          `[${PREDICT_CONSTANTS.FEATURE_NAME}] Crypto target price API failed for event ${params.eventId}, falling back to market metadata`,
        );

        try {
          const market = await this.provider.getMarketDetails({
            marketId: params.eventId,
          });
          return resolveCryptoTargetPrice(market, undefined) ?? null;
        } catch {
          return null;
        }
      },
    );
  }

  async getPriceHistory(
    params: GetPriceHistoryParams,
  ): Promise<PredictPriceHistoryPoint[]> {
    return withTrace(
      this.traceable,
      {
        method: 'getPriceHistory',
        trace: {
          name: TraceName.PredictGetPriceHistory,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
            ...(params.interval && { interval: params.interval }),
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          marketId: params.marketId,
          fidelity: params.fidelity,
          interval: params.interval,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.PRICE_HISTORY_FAILED,
        traceData: (history) => ({ pointCount: history.length }),
      },
      async () => {
        const history = await this.provider.getPriceHistory(params);
        return history ?? [];
      },
    );
  }

  async getCryptoPriceHistory(
    params: GetCryptoPriceHistoryParams,
  ): Promise<CryptoPriceHistoryPoint[]> {
    return withTrace(
      this.traceable,
      {
        method: 'getCryptoPriceHistory',
        trace: {
          name: TraceName.PredictGetCryptoPriceHistory,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
            symbol: params.symbol,
            variant: params.variant,
            ...(params.twapWindowSeconds !== undefined && {
              twapWindowSeconds: params.twapWindowSeconds,
            }),
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          symbol: params.symbol,
          eventStartTime: params.eventStartTime,
          variant: params.variant,
          endDate: params.endDate,
          twapWindowSeconds: params.twapWindowSeconds,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.CRYPTO_PRICE_HISTORY_FAILED,
        traceData: (history) => ({ pointCount: history.length }),
      },
      async () => {
        const history = await this.provider.getCryptoPriceHistory?.(params);
        return history ?? [];
      },
    );
  }

  async getPrices(params: GetPriceParams): Promise<GetPriceResponse> {
    const requestKey = JSON.stringify(
      params.queries
        .map((query) => query.outcomeTokenId)
        .sort((a, b) => a.localeCompare(b)),
    );
    const inFlightRequest = this.inFlightPriceRequests.get(requestKey);

    if (inFlightRequest) {
      const response = await inFlightRequest;
      return this.mapPriceResponseToQueries(response, params.queries);
    }

    const request = withTrace(
      this.traceable,
      {
        method: 'getPrices',
        trace: {
          name: TraceName.PredictGetPrices,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
          data: {
            queryCount: params.queries?.length ?? 0,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          queriesCount: params.queries?.length,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.UNKNOWN_ERROR,
        traceData: (response) => ({
          priceCount: response.results?.length ?? 0,
        }),
      },
      async () => this.provider.getPrices({ queries: params.queries }),
    );

    this.inFlightPriceRequests.set(requestKey, request);

    const clearInFlightRequest = (): void => {
      if (this.inFlightPriceRequests.get(requestKey) === request) {
        this.inFlightPriceRequests.delete(requestKey);
      }
    };
    // Handle rejection here too so the cleanup chain never surfaces as an
    // unhandled rejection; callers still receive the shared rejection.
    request
      .then(clearInFlightRequest, clearInFlightRequest)
      .catch(() => undefined);

    const response = await request;
    return this.mapPriceResponseToQueries(response, params.queries);
  }

  private mapPriceResponseToQueries(
    response: GetPriceResponse,
    queries: GetPriceParams['queries'],
  ): GetPriceResponse {
    if (!Array.isArray(response.results) || response.results.length === 0) {
      return response;
    }

    const resultByTokenId = new Map(
      response.results.map((result) => [result.outcomeTokenId, result]),
    );
    const results: GetPriceResponse['results'] = [];

    for (const query of queries) {
      const result = resultByTokenId.get(query.outcomeTokenId);
      if (!result) {
        continue;
      }
      results.push({
        marketId: query.marketId,
        outcomeId: query.outcomeId,
        outcomeTokenId: query.outcomeTokenId,
        entry: { ...result.entry },
      });
    }

    return { ...response, results };
  }

  async getPositions(params: GetPositionsParams): Promise<PredictPosition[]> {
    const selectedAddress = params.address ?? this.getSigner().address;

    return withTrace(
      this.traceable,
      {
        method: 'getPositions',
        trace: {
          name: TraceName.PredictGetPositions,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
            claimable: params.claimable ?? false,
          },
        },
        errorContext: {
          providerId: POLYMARKET_PROVIDER_ID,
          claimable: params.claimable,
          marketId: params.marketId,
        },
        fallbackErrorCode: PREDICT_ERROR_CODES.POSITIONS_FAILED,
        traceData: (positions) => ({ positionCount: positions.length }),
        updateErrorState: false,
        onSuccess: (positions) => {
          this.update((state) => {
            state.lastError = null;
            state.lastUpdateTimestamp = Date.now();
            // A pending claim was prepared from the current snapshot; the
            // confirmation footer, `beforeSign` and `confirmClaim` all read it
            // back. A concurrent refetch (or a transient empty response) must
            // not clobber it mid-flight (PRED-1321).
            if (this.findPendingClaimAddress(selectedAddress)) {
              return;
            }
            // Callers pass this address in different casings (checksummed
            // signer vs lowercased `txParams.from`). Write into the existing
            // key so a single account never has two entries in the map.
            const addressKey =
              this.findClaimablePositionsAddress(selectedAddress) ??
              selectedAddress;
            if (params.claimable === true) {
              state.claimablePositions[addressKey] = [...positions];
            } else if (params.claimable === undefined) {
              state.claimablePositions[addressKey] = positions.filter(
                (p) => p.claimable,
              );
            }
          });
        },
      },
      async () => {
        try {
          return await withTimeout(
            this.provider.getPositions({
              ...params,
              address: selectedAddress,
            }),
            PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS,
            `Predict positions request timed out after ${PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS}ms`,
          );
        } catch (error) {
          this.update((state) => {
            state.lastError =
              error instanceof Error
                ? error.message
                : PREDICT_ERROR_CODES.POSITIONS_FAILED;
            state.lastUpdateTimestamp = Date.now();
          });
          throw error;
        }
      },
    );
  }

  async getActivity(
    params: GetActivityParams = {},
  ): Promise<PredictActivityPage> {
    return withTrace(
      this.traceable,
      {
        method: 'getActivity',
        trace: {
          name: TraceName.PredictGetActivity,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: { providerId: POLYMARKET_PROVIDER_ID },
        fallbackErrorCode: PREDICT_ERROR_CODES.ACTIVITY_NOT_AVAILABLE,
        traceData: (page) => ({ activityCount: page.activities.length }),
      },
      async () => {
        const { address, limit, cursor } = params;
        const selectedAddress = address ?? this.getSigner().address;
        const activityParams: GetActivityParams & { address: string } = {
          address: selectedAddress,
        };

        if (limit !== undefined) {
          activityParams.limit = limit;
        }

        if (cursor !== undefined) {
          activityParams.cursor = cursor;
        }

        return this.provider.getActivity(activityParams);
      },
    );
  }

  async getUnrealizedPnL({
    address,
  }: {
    address?: string;
  }): Promise<UnrealizedPnL> {
    return withTrace(
      this.traceable,
      {
        method: 'getUnrealizedPnL',
        trace: {
          name: TraceName.PredictGetUnrealizedPnL,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: { providerId: POLYMARKET_PROVIDER_ID },
        fallbackErrorCode: 'Failed to fetch unrealized P&L',
      },
      async () => {
        const selectedAddress = address ?? this.getSigner().address;
        return this.provider.getUnrealizedPnL({ address: selectedAddress });
      },
    );
  }

  /**
   * Track Predict trade transaction analytics event
   * Uses a single consolidated event with status discriminator
   * @public
   */
  public async trackPredictOrderEvent(
    args: Parameters<PredictAnalytics['trackPredictOrderEvent']>[0],
  ): Promise<void> {
    return this.analytics.trackPredictOrderEvent(args);
  }

  public trackTradeConsidered(): void {
    this.analytics.trackTradeConsidered();
  }

  public startPredictBuyAttempt({
    amountUsd,
    paymentMethod,
    analyticsProperties,
    sharePrice,
    orderType,
    activeAbTests,
  }: StartPredictBuyAttemptArgs): PredictBuyAttempt {
    this.cancelRetryablePredictBuyAttempt(
      'User started a new attempt after a retryable order failure',
    );

    const address = this.requireEvmAccountAddress().toLowerCase();
    const attempt: PredictBuyAttempt = {
      attemptId: generateOrderId(),
      amountUsd,
      paymentMethod,
    };

    this.predictBuyAttempts.set(attempt.attemptId, {
      attempt,
      address,
      analyticsProperties,
      sharePrice,
      orderType,
      activeAbTests,
    });

    this.trackPredictOrderEvent({
      status: PredictTradeStatus.ATTEMPT_STARTED,
      amountUsd,
      analyticsProperties,
      sharePrice,
      orderType,
      attemptId: attempt.attemptId,
      paymentMethod,
      activeAbTests,
    });

    return attempt;
  }

  /**
   * Clears the cached balance entry for `address` (or the selected EVM account)
   * so the next `getBalance` read fetches from the provider instead of
   * returning a cached or optimistic value.
   *
   * @param address - Account whose cached balance should be cleared; defaults
   * to the selected EVM account.
   */
  public invalidateBalanceCache(address?: string): void {
    const targetAddress = address ?? this.getEvmAccountAddress();
    if (!targetAddress) {
      return;
    }

    const normalizedTarget = targetAddress.toLowerCase();
    const hasCachedBalance = Object.keys(this.state.balances).some(
      (key) => key.toLowerCase() === normalizedTarget,
    );
    if (!hasCachedBalance) {
      return;
    }

    this.update((state) => {
      for (const key of Object.keys(state.balances)) {
        if (key.toLowerCase() === normalizedTarget) {
          delete state.balances[key];
        }
      }
    });
  }

  /**
   * Whether an order is still waiting for the positions API to reflect it.
   * Position readers poll while this is true.
   *
   * @param address - Account to check; defaults to the selected EVM account.
   * @returns True while an order's position change hasn't shown up yet.
   */
  public isPositionsSettling(address?: string): boolean {
    const targetAddress = address ?? this.getEvmAccountAddress();
    if (!targetAddress) {
      return false;
    }
    return this.provider.isPositionsSettling(targetAddress);
  }

  public getRetryablePredictBuyAttempt(): PredictBuyAttempt | undefined {
    const address = this.getEvmAccountAddress()?.toLowerCase();
    if (!address) {
      return undefined;
    }

    const attemptId = this.retryablePredictBuyAttemptIdsByAddress.get(address);
    return attemptId
      ? this.predictBuyAttempts.get(attemptId)?.attempt
      : undefined;
  }

  public cancelRetryablePredictBuyAttempt(
    failureReason = 'User cancelled after a retryable order failure',
  ): boolean {
    const address = this.getEvmAccountAddress()?.toLowerCase();
    if (!address) {
      return false;
    }

    const attemptId = this.retryablePredictBuyAttemptIdsByAddress.get(address);
    const context = attemptId
      ? this.predictBuyAttempts.get(attemptId)
      : undefined;
    if (!context) {
      return false;
    }

    this.trackPredictBuyTerminalEvent({
      status: PredictTradeStatus.CANCELLED,
      amountUsd: context.attempt.amountUsd,
      analyticsProperties: context.analyticsProperties,
      sharePrice: context.sharePrice,
      orderType: context.orderType,
      attemptId: context.attempt.attemptId,
      paymentMethod: context.attempt.paymentMethod,
      failureStage: PredictEventValues.FAILURE_STAGE.ORDER,
      failureCategory: PredictEventValues.FAILURE_CATEGORY.USER_REJECTED,
      failureReason,
      activeAbTests: context.activeAbTests,
    });

    return true;
  }

  public trackPredictBuyTerminalEvent(
    args: Omit<
      Parameters<PredictAnalytics['trackPredictOrderEvent']>[0],
      'status'
    > & {
      status: PredictBuyTerminalStatus;
      attemptId: string;
    },
  ): void {
    if (this.predictBuyTerminalEmitted.has(args.attemptId)) {
      return;
    }

    this.predictBuyTerminalEmitted.add(args.attemptId);
    this.predictBuyTerminalEmissionOrder.push(args.attemptId);
    if (
      this.predictBuyTerminalEmissionOrder.length >
      MAX_TRACKED_PREDICT_BUY_TERMINALS
    ) {
      const oldestAttemptId = this.predictBuyTerminalEmissionOrder.shift();
      if (oldestAttemptId) {
        this.predictBuyTerminalEmitted.delete(oldestAttemptId);
      }
    }

    const context = this.predictBuyAttempts.get(args.attemptId);
    if (
      context &&
      this.retryablePredictBuyAttemptIdsByAddress.get(context.address) ===
        args.attemptId
    ) {
      this.retryablePredictBuyAttemptIdsByAddress.delete(context.address);
    }
    this.predictBuyAttempts.delete(args.attemptId);

    this.trackPredictOrderEvent(args);
  }

  private markPredictBuyAttemptRetryable(
    attemptId: string,
    address: string,
  ): void {
    if (!this.predictBuyAttempts.has(attemptId)) {
      return;
    }

    this.retryablePredictBuyAttemptIdsByAddress.set(
      address.toLowerCase(),
      attemptId,
    );
  }

  private trackPredictFlowMetric({
    transactionType,
    status,
    amountUsd,
    analyticsProperties,
    failureReason,
  }: {
    transactionType: PredictTransactionMetricType;
    status: PredictTradeStatusValue;
    amountUsd?: number;
    analyticsProperties?: PredictTradeAnalyticsProperties;
    failureReason?: string;
  }): void {
    const flowAnalyticsProperties: PredictTradeAnalyticsProperties = {
      entryPoint: PredictEventValues.ENTRY_POINT.BACKGROUND,
      ...(analyticsProperties ?? {}),
      transactionType,
    };

    this.trackPredictOrderEvent({
      status,
      analyticsProperties: flowAnalyticsProperties,
      ...(amountUsd !== undefined && {
        amountUsd,
      }),
      ...(status === PredictTradeStatus.FAILED &&
        failureReason && {
          failureReason,
        }),
    });
  }

  private trackTransactionSubmissionMetric({
    status,
    failureReason,
  }: {
    status: PredictTradeStatusValue;
    failureReason?: string;
  }): void {
    this.trackPredictFlowMetric({
      transactionType:
        PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_TRANSACTION_SUBMISSION,
      status,
      ...(failureReason && {
        failureReason,
      }),
    });
  }

  /**
   * Logs an error that occurred after a transaction batch was already
   * submitted. At that point the flow is genuinely in flight, so callers
   * swallow the error (keeping any pending-state locks for the
   * terminal-status handler) instead of surfacing a false failure.
   */
  private logPostSubmissionBookkeepingError(
    method: string,
    error: Error,
  ): void {
    Logger.error(
      error,
      this.getErrorContext(method, {
        providerId: POLYMARKET_PROVIDER_ID,
        operation: 'post_submission_bookkeeping',
      }),
    );
  }

  /**
   * Tracks the terminal flow metric for an error thrown before the
   * transaction batch was submitted, classifying user cancellations.
   *
   * @returns whether the error was a user cancellation
   */
  private trackFlowSubmissionFailureMetric({
    transactionType,
    error,
  }: {
    transactionType: PredictTransactionMetricType;
    error: unknown;
  }): boolean {
    const isUserCancelled = this.isUserCancelledTransactionError(error);

    this.trackPredictFlowMetric({
      transactionType,
      status: isUserCancelled
        ? PredictTradeStatus.CANCELLED
        : PredictTradeStatus.FAILED,
      failureReason: sanitizePredictFailureReason(ensureError(error)),
    });

    return isUserCancelled;
  }

  private isUserCancelledTransactionError(error: unknown): boolean {
    // Prefer the language-independent EIP-1193 code (4001) emitted by
    // `providerErrors.userRejectedRequest()` over message matching, which can
    // silently flip cancelled/failed if upstream error wording changes.
    const errorCode = (error as { code?: unknown } | null | undefined)?.code;
    if (errorCode === errorCodes.provider.userRejectedRequest) {
      return true;
    }

    const message = ensureError(error).message.toLowerCase();
    return (
      message.includes('user denied transaction signature') ||
      message.includes('user rejected') ||
      message.includes('user cancelled') ||
      message.includes('user canceled')
    );
  }

  private async submitPredictTransactionBatch({
    params,
    missingBatchIdError,
  }: {
    params: Parameters<typeof addTransactionBatch>[0];
    missingBatchIdError: string;
  }): Promise<string> {
    try {
      const batchResult = await addTransactionBatch({
        ...params,
        overwriteUpgrade: true,
      });

      if (!batchResult?.batchId) {
        throw new Error(missingBatchIdError);
      }

      this.trackTransactionSubmissionMetric({
        status: PredictTradeStatus.SUCCEEDED,
      });

      return batchResult.batchId;
    } catch (error) {
      const e = ensureError(error);
      const isUserCancelled = this.isUserCancelledTransactionError(error);

      this.trackTransactionSubmissionMetric({
        status: isUserCancelled
          ? PredictTradeStatus.CANCELLED
          : PredictTradeStatus.FAILED,
        failureReason: sanitizePredictFailureReason(e),
      });

      throw error;
    }
  }

  public trackMarketDetailsOpened(
    args: Parameters<PredictAnalytics['trackMarketDetailsOpened']>[0],
  ): void {
    this.analytics.trackMarketDetailsOpened(args);
  }

  public trackPositionViewed(
    args: Parameters<PredictAnalytics['trackPositionViewed']>[0],
  ): void {
    this.analytics.trackPositionViewed(args);
  }

  public trackActivityViewed(
    args: Parameters<PredictAnalytics['trackActivityViewed']>[0],
  ): void {
    this.analytics.trackActivityViewed(args);
  }

  public trackPortfolioPositionsButtonTapped(
    args: Parameters<
      PredictAnalytics['trackPortfolioPositionsButtonTapped']
    >[0],
  ): void {
    this.analytics.trackPortfolioPositionsButtonTapped(args);
  }

  public trackPortfolioTransactionInitiated(
    args: Parameters<PredictAnalytics['trackPortfolioTransactionInitiated']>[0],
  ): void {
    this.analytics.trackPortfolioTransactionInitiated(args);
  }

  public trackPositionsScreenViewed(
    args: Parameters<PredictAnalytics['trackPositionsScreenViewed']>[0],
  ): void {
    this.analytics.trackPositionsScreenViewed(args);
  }

  public trackPositionsTabViewed(
    args: Parameters<PredictAnalytics['trackPositionsTabViewed']>[0],
  ): void {
    this.analytics.trackPositionsTabViewed(args);
  }

  public trackGeoBlockTriggered(
    args: Parameters<PredictAnalytics['trackGeoBlockTriggered']>[0],
  ): void {
    this.analytics.trackGeoBlockTriggered(args);
  }

  public trackFeedViewed(
    args: Parameters<PredictAnalytics['trackFeedViewed']>[0],
  ): void {
    this.analytics.trackFeedViewed(args);
  }

  public trackBannerAction(
    args: Parameters<PredictAnalytics['trackBannerAction']>[0],
  ): void {
    this.analytics.trackBannerAction(args);
  }

  public trackCategoryClicked(
    args: Parameters<PredictAnalytics['trackCategoryClicked']>[0],
  ): void {
    this.analytics.trackCategoryClicked(args);
  }

  public trackShareAction(
    args: Parameters<PredictAnalytics['trackShareAction']>[0],
  ): void {
    this.analytics.trackShareAction(args);
  }

  /**
   * Track Predict Search Interacted analytics event
   *
   * @public
   */
  public trackSearchInteracted(
    args: Parameters<PredictAnalytics['trackSearchInteracted']>[0],
  ): void {
    this.analytics.trackSearchInteracted(args);
  }

  /**
   * Track Predict Home Viewed analytics event (redesigned home)
   *
   * @public
   */
  public trackHomeViewed(
    args: Parameters<PredictAnalytics['trackHomeViewed']>[0],
  ): void {
    this.analytics.trackHomeViewed(args);
  }

  /**
   * Track Predict Home Section Interaction analytics event
   * (section viewed / tapped / see-all)
   *
   * @public
   */
  public trackHomeSectionInteraction(
    args: Parameters<PredictAnalytics['trackHomeSectionInteraction']>[0],
  ): void {
    this.analytics.trackHomeSectionInteraction(args);
  }

  /**
   * Track Predict Feed Tab Changed analytics event (generic feed)
   *
   * @public
   */
  public trackFeedTabChanged(
    args: Parameters<PredictAnalytics['trackFeedTabChanged']>[0],
  ): void {
    this.analytics.trackFeedTabChanged(args);
  }

  /**
   * Track Predict Feed Filter Changed analytics event (generic feed)
   *
   * @public
   */
  public trackFeedFilterChanged(
    args: Parameters<PredictAnalytics['trackFeedFilterChanged']>[0],
  ): void {
    this.analytics.trackFeedFilterChanged(args);
  }

  /**
   * Track Predict Betslip Dismissed analytics event
   *
   * @public
   */
  public trackBetslipDismissed(
    args: Parameters<PredictAnalytics['trackBetslipDismissed']>[0],
  ): void {
    this.analytics.trackBetslipDismissed(args);
  }

  async previewOrder(params: PreviewOrderParams): Promise<OrderPreview> {
    try {
      const provider = this.provider;

      const signer = this.getSigner();
      const feePolicy = await this.getPredictFeePolicy(signer.address);
      const paramsWithFeePolicy = syncPreviewWithFeePolicy(params, feePolicy);

      return provider.previewOrder({
        ...paramsWithFeePolicy,
        signer,
      });
    } catch (error) {
      if (!isPolymarketPauseError(error)) {
        // Log to Sentry with preview context (no sensitive amounts)
        Logger.error(
          ensureError(error),
          this.getErrorContext('previewOrder', {
            providerId: POLYMARKET_PROVIDER_ID,
            side: params.side,
            marketId: params.marketId,
            outcomeId: params.outcomeId,
          }),
        );
      }

      throw error;
    }
  }

  async previewMaxBuyOrder(
    params: PreviewMaxBuyOrderParams,
  ): Promise<OrderPreview | null> {
    try {
      const provider = this.provider;
      const signer = this.getSigner();
      const feePolicy = await this.getPredictFeePolicy(signer.address);
      const paramsWithFeePolicy = syncPreviewWithFeePolicy(params, feePolicy);

      return provider.previewMaxBuyOrder({
        ...paramsWithFeePolicy,
        signer,
      });
    } catch (error) {
      if (!isPolymarketPauseError(error)) {
        Logger.error(
          ensureError(error),
          this.getErrorContext('previewMaxBuyOrder', {
            providerId: POLYMARKET_PROVIDER_ID,
            side: Side.BUY,
            marketId: params.marketId,
            outcomeId: params.outcomeId,
          }),
        );
      }

      throw error;
    }
  }

  private handlePostDepositOrderFailure({
    activeOrderAddress,
    errorMessage,
    pendingOrder,
    preview,
    marketId,
  }: {
    activeOrderAddress: string;
    errorMessage: string;
    pendingOrder: PendingOrderPreview;
    preview: OrderPreview;
    marketId?: string;
  }): void {
    this.update((state) => {
      state.lastError = errorMessage;
      state.lastUpdateTimestamp = Date.now();
      const activeOrder = state.activeBuyOrders[activeOrderAddress];
      if (activeOrder) {
        activeOrder.state = ActiveOrderState.PREVIEW;
        delete activeOrder.error;
        delete activeOrder.errorStage;
      }
      state.selectedPaymentToken = null;
    });

    this.provider.clearOptimisticPosition(
      activeOrderAddress,
      preview.outcomeTokenId,
    );

    this.messenger.publish('PredictController:transactionStatusChanged', {
      type: 'order',
      status: 'failed',
      senderAddress: activeOrderAddress,
      marketId,
      amount: pendingOrder.depositedAmount ?? preview.maxAmountSpent,
      isPostDepositOrderFailure: true,
    });

    if (this.state.activeBuyOrders[activeOrderAddress]?.transactionId) {
      this.update((state) => {
        if (state.activeBuyOrders[activeOrderAddress]) {
          state.activeBuyOrders[activeOrderAddress].transactionId = undefined;
        }
      });
      this.initPayWithAnyToken().catch((error) => {
        Logger.error(
          ensureError(error),
          this.getErrorContext('placeOrder', {
            operation: 'initPayWithAnyToken',
          }),
        );
      });
    }
  }

  async placeOrder(params: PlaceOrderParams): Promise<Result> {
    const activeOrderAddress =
      params.address ?? this.requireEvmAccountAddress();
    const { predictWithAnyTokenEnabled } = this.resolveFeatureFlags();
    const isBuyWithAnyToken =
      predictWithAnyTokenEnabled && params.preview.side === Side.BUY;
    const isExistingPendingOrder =
      !!params.transactionId &&
      !!this.pendingOrderPreviews[params.transactionId];

    let previewWithFeePolicy: OrderPreview;

    try {
      const feePolicy = await this.getPredictFeePolicy(activeOrderAddress);
      const syncedPreview = syncPreviewWithFeePolicy(params.preview, feePolicy);
      previewWithFeePolicy =
        await this.priceSubmitPreviewWithFeePolicy(syncedPreview);
      await validateMarketBettable({
        provider: this.provider,
        preview: previewWithFeePolicy,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.MARKET_BETTABLE_CHECK_FAILED;
      const pendingOrder = params.transactionId
        ? this.pendingOrderPreviews[params.transactionId]
        : undefined;
      const isPostDepositOrderFailure =
        isBuyWithAnyToken && pendingOrder !== undefined;

      if (isPostDepositOrderFailure) {
        this.handlePostDepositOrderFailure({
          activeOrderAddress,
          errorMessage,
          pendingOrder,
          preview: params.preview,
          marketId: params.analyticsProperties?.marketId,
        });
      } else {
        this.update((state) => {
          state.lastError = errorMessage;
          state.lastUpdateTimestamp = Date.now();
          if (isBuyWithAnyToken && state.activeBuyOrders[activeOrderAddress]) {
            state.activeBuyOrders[activeOrderAddress].state =
              ActiveOrderState.PREVIEW;
            state.activeBuyOrders[activeOrderAddress].error = errorMessage;
            state.activeBuyOrders[activeOrderAddress].errorStage = 'order';
          }
        });

        if (isBuyWithAnyToken && isExistingPendingOrder) {
          this.provider.clearOptimisticPosition(
            activeOrderAddress,
            params.preview.outcomeTokenId,
          );
        }
      }

      const isBackgroundOrder =
        params.transactionId !== undefined &&
        params.transactionId !==
          this.state.activeBuyOrders[activeOrderAddress]?.transactionId;

      if (
        !isPostDepositOrderFailure &&
        isBuyWithAnyToken &&
        isExistingPendingOrder &&
        isBackgroundOrder
      ) {
        this.messenger.publish('PredictController:transactionStatusChanged', {
          type: 'order',
          status: 'failed',
          senderAddress: activeOrderAddress,
          marketId: params.analyticsProperties?.marketId,
        });
      }

      if (params.attempt && params.preview.side === Side.BUY) {
        const failure = classifyPredictBuyFailure(
          errorMessage,
          PredictEventValues.FAILURE_STAGE.ORDER,
        );
        this.trackPredictBuyTerminalEvent({
          status: PredictTradeStatus.FAILED,
          amountUsd: params.attempt.amountUsd,
          analyticsProperties: params.analyticsProperties,
          sharePrice: params.preview.sharePrice,
          orderType: params.preview.orderType,
          attemptId: params.attempt.attemptId,
          paymentMethod: params.attempt.paymentMethod,
          failureStage: failure.failureStage,
          failureCategory: failure.failureCategory,
          failureReason: failure.failureReason,
          activeAbTests: params.activeAbTests,
        });
      }

      if (
        params.transactionId &&
        this.pendingOrderPreviews[params.transactionId]
      ) {
        delete this.pendingOrderPreviews[params.transactionId];
      }

      throw new Error(errorMessage);
    }

    if (
      predictWithAnyTokenEnabled &&
      this.state.activeBuyOrders[activeOrderAddress]?.state ===
        ActiveOrderState.PAY_WITH_ANY_TOKEN &&
      !isExistingPendingOrder
    ) {
      const transactionId = params.transactionId;
      if (transactionId) {
        this.pendingOrderPreviews[transactionId] = {
          preview: previewWithFeePolicy,
          signerAddress: activeOrderAddress,
          analyticsProperties: params.analyticsProperties,
          activeAbTests: params.activeAbTests,
          attempt: params.attempt,
        };
      }
      this.update((state) => {
        if (state.activeBuyOrders[activeOrderAddress]) {
          state.activeBuyOrders[activeOrderAddress].state =
            ActiveOrderState.DEPOSITING;
          state.activeBuyOrders[activeOrderAddress].transactionId =
            transactionId;
          state.activeBuyOrders[activeOrderAddress].paymentTokenAddress =
            state.selectedPaymentToken?.address;
          state.activeBuyOrders[activeOrderAddress].paymentTokenSymbol =
            state.selectedPaymentToken?.symbol;
        }
      });

      try {
        await this.provider.createOptimisticPositionFromPreview({
          address: activeOrderAddress,
          preview: previewWithFeePolicy,
        });
      } catch (error) {
        DevLogger.log(
          'PredictController: Failed to create optimistic position at deposit',
          { error: error instanceof Error ? error.message : String(error) },
        );
      }

      this.trackPredictOrderEvent({
        status: PredictTradeStatus.SWAP_INITIATED,
        amountUsd: params.attempt?.amountUsd ?? params.preview?.maxAmountSpent,
        analyticsProperties: params.analyticsProperties,
        sharePrice: params.preview?.sharePrice,
        orderType: params.preview.orderType,
        paymentTokenAddress:
          params.preview.side === Side.BUY
            ? this.state.activeBuyOrders[activeOrderAddress]
                ?.paymentTokenAddress
            : undefined,
        paymentTokenSymbol:
          params.preview.side === Side.BUY
            ? this.state.activeBuyOrders[activeOrderAddress]?.paymentTokenSymbol
            : undefined,
        attemptId: params.attempt?.attemptId,
        paymentMethod: params.attempt?.paymentMethod,
        activeAbTests: params.activeAbTests,
      });

      this.messenger.publish('PredictController:transactionStatusChanged', {
        type: 'order',
        status: 'depositing',
        senderAddress: activeOrderAddress,
        marketId: params.analyticsProperties?.marketId,
      });

      return {
        success: false,
        response: { status: 'deposit_in_progress' },
      } as unknown as Result;
    }

    if (isBuyWithAnyToken) {
      this.update((state) => {
        if (state.activeBuyOrders[activeOrderAddress]) {
          state.activeBuyOrders[activeOrderAddress].state =
            ActiveOrderState.PLACING_ORDER;
          state.activeBuyOrders[activeOrderAddress].paymentTokenAddress =
            state.activeBuyOrders[activeOrderAddress].paymentTokenAddress ??
            state.selectedPaymentToken?.address;
          state.activeBuyOrders[activeOrderAddress].paymentTokenSymbol =
            state.activeBuyOrders[activeOrderAddress].paymentTokenSymbol ??
            state.selectedPaymentToken?.symbol;
        }
      });
    }

    const paymentTokenAddress = isBuyWithAnyToken
      ? (this.state.activeBuyOrders[activeOrderAddress]?.paymentTokenAddress ??
        this.state.selectedPaymentToken?.address)
      : undefined;

    const paymentTokenSymbol = isBuyWithAnyToken
      ? (this.state.activeBuyOrders[activeOrderAddress]?.paymentTokenSymbol ??
        this.state.selectedPaymentToken?.symbol)
      : undefined;

    const startTime = performance.now();
    const { analyticsProperties } = params;

    const sharePrice = previewWithFeePolicy?.sharePrice;
    const amountUsd =
      params.attempt?.amountUsd ??
      (previewWithFeePolicy.side === Side.BUY
        ? previewWithFeePolicy?.maxAmountSpent
        : previewWithFeePolicy?.minAmountReceived);

    // Start Sentry trace for place order operation
    const traceId = `place-order-${Date.now()}`;
    let traceData:
      | { success: boolean; error?: string; side?: string }
      | undefined;

    trace({
      name: TraceName.PredictPlaceOrder,
      op: TraceOperation.PredictOrderSubmission,
      id: traceId,
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        providerId: POLYMARKET_PROVIDER_ID,
        side: previewWithFeePolicy.side,
      },
      data: {
        ...(analyticsProperties?.marketId && {
          marketId: analyticsProperties.marketId,
        }),
      },
    });

    try {
      const provider = this.provider;

      const signer = this.getSigner(activeOrderAddress);

      // Track Predict Trade Transaction with submitted status (fire and forget)
      this.trackPredictOrderEvent({
        status: PredictTradeStatus.SUBMITTED,
        amountUsd,
        analyticsProperties,
        sharePrice,
        orderType: previewWithFeePolicy.orderType,
        paymentTokenAddress,
        paymentTokenSymbol,
        attemptId: params.attempt?.attemptId,
        paymentMethod: params.attempt?.paymentMethod,
        activeAbTests: params.activeAbTests,
      });

      const maxAttempts = isExistingPendingOrder ? 2 : 1;
      let result:
        | Awaited<ReturnType<PolymarketProvider['placeOrder']>>
        | undefined;

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          // Invalidate before each attempt to avoid nonce issues.
          await this.invalidateQueryCache(provider.chainId);
          result = await provider.placeOrder({
            ...params,
            preview: previewWithFeePolicy,
            signer,
          });

          if (result.success || attempt === maxAttempts) {
            break;
          }
        } catch (error) {
          if (attempt === maxAttempts) {
            throw error;
          }
        }
      }

      // The loop always assigns result before it exits without throwing.
      // This guard also protects against future changes to the attempt count.
      if (!result) {
        throw new Error(PREDICT_ERROR_CODES.PLACE_ORDER_FAILED);
      }

      // Track Predict Action Completed or Failed
      const completionDuration = performance.now() - startTime;

      if (!result.success) {
        throw new Error(result.error);
      }

      if (isBuyWithAnyToken) {
        this.update((state) => {
          if (state.activeBuyOrders[activeOrderAddress]) {
            state.activeBuyOrders[activeOrderAddress].state =
              ActiveOrderState.SUCCESS;
          }
        });
      }

      const { spentAmount, receivedAmount } = result.response;

      const cachedBalanceEntry = this.state.balances[signer.address];
      const cachedBalance = cachedBalanceEntry?.balance ?? 0;
      // Without a known finite baseline, leave the cache untouched so the next
      // read fetches from chain. When a finite entry already exists and an
      // optimistic write is skipped (e.g. non-finite/zero fill or non-finite
      // fee), `getBalance` keeps serving that pre-trade balance until its
      // `validUntil` expires (~1s for a real fetch, or up to
      // OPTIMISTIC_BALANCE_MAX_AGE_MS after an earlier optimistic write) rather
      // than risking a `NaN` write that renders as `$0.00`.
      const hasBalanceBaseline =
        cachedBalanceEntry !== undefined &&
        Number.isFinite(cachedBalanceEntry.balance);
      let realAmountUsd = amountUsd;
      let realSharePrice = sharePrice;
      try {
        if (previewWithFeePolicy.side === Side.BUY) {
          const totalFee = previewWithFeePolicy.fees?.totalFee ?? 0;
          realAmountUsd = parseFloat(spentAmount);
          realSharePrice = parseFloat(spentAmount) / parseFloat(receivedAmount);
          const rawNextBalance = cachedBalance - (realAmountUsd + totalFee);
          const nextBalance = Math.max(0, rawNextBalance);

          if (
            hasBalanceBaseline &&
            Number.isFinite(realAmountUsd) &&
            realAmountUsd > 0 &&
            Number.isFinite(rawNextBalance) &&
            Number.isFinite(nextBalance)
          ) {
            // Optimistically update balance. Held until a confirmed
            // transaction event clears it, capped so it can't outlive
            // on-chain settlement.
            this.update((state) => {
              state.balances[signer.address] = {
                balance: nextBalance,
                validUntil: Date.now() + OPTIMISTIC_BALANCE_MAX_AGE_MS,
              };
            });
          }
        } else {
          const serviceFee = previewWithFeePolicy.fees?.totalFee ?? 0;
          const marketFee = previewWithFeePolicy.fees?.marketFee ?? 0;
          realAmountUsd = parseFloat(receivedAmount);
          realSharePrice = parseFloat(receivedAmount) / parseFloat(spentAmount);
          const rawNetAmountUsd = realAmountUsd - serviceFee - marketFee;
          const netAmountUsd = Math.max(0, rawNetAmountUsd);
          const nextBalance = cachedBalance + netAmountUsd;

          if (
            hasBalanceBaseline &&
            Number.isFinite(realAmountUsd) &&
            realAmountUsd > 0 &&
            Number.isFinite(rawNetAmountUsd) &&
            Number.isFinite(netAmountUsd) &&
            Number.isFinite(nextBalance)
          ) {
            // Optimistically update balance. Held until a confirmed
            // transaction event clears it, capped so it can't outlive
            // on-chain settlement.
            this.update((state) => {
              state.balances[signer.address] = {
                balance: nextBalance,
                validUntil: Date.now() + OPTIMISTIC_BALANCE_MAX_AGE_MS,
              };
            });
          }
        }
      } catch (_e) {
        // If we can't get real share price, continue without it
      }

      if (isBuyWithAnyToken) {
        this.messenger.publish('PredictController:transactionStatusChanged', {
          type: 'order',
          status: 'confirmed',
          senderAddress: signer.address,
          marketId: analyticsProperties?.marketId,
        });
      }

      // Track Predict Trade Transaction with succeeded status (fire and forget)
      const successEvent = {
        status: PredictTradeStatus.SUCCEEDED,
        amountUsd: params.attempt?.amountUsd ?? realAmountUsd,
        analyticsProperties,
        completionDuration,
        sharePrice: realSharePrice,
        orderType: previewWithFeePolicy.orderType,
        paymentTokenAddress,
        paymentTokenSymbol,
        tradeCompletedAmountUsd: realAmountUsd,
        attemptId: params.attempt?.attemptId,
        paymentMethod: params.attempt?.paymentMethod,
        activeAbTests: params.activeAbTests,
      };

      if (params.attempt) {
        this.trackPredictBuyTerminalEvent({
          ...successEvent,
          attemptId: params.attempt.attemptId,
        });
      } else {
        this.trackPredictOrderEvent(successEvent);
      }

      traceData = { success: true, side: previewWithFeePolicy.side };
      return result as unknown as Result;
    } catch (error) {
      const completionDuration = performance.now() - startTime;
      const errorMessage =
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.PLACE_ORDER_FAILED;
      const pendingOrder = params.transactionId
        ? this.pendingOrderPreviews[params.transactionId]
        : undefined;
      const isPostDepositOrderFailure =
        isBuyWithAnyToken && pendingOrder !== undefined;

      if (params.attempt && previewWithFeePolicy.side === Side.BUY) {
        const failure = classifyPredictBuyFailure(
          error,
          PredictEventValues.FAILURE_STAGE.ORDER,
        );
        const failureEvent = {
          amountUsd: params.attempt.amountUsd,
          analyticsProperties,
          sharePrice,
          completionDuration,
          failureReason: failure.failureReason,
          failureStage: failure.failureStage,
          failureCategory: failure.failureCategory,
          orderType: previewWithFeePolicy.orderType,
          paymentTokenAddress,
          paymentTokenSymbol,
          attemptId: params.attempt.attemptId,
          paymentMethod: params.attempt.paymentMethod,
          activeAbTests: params.activeAbTests,
        };

        if (failure.isRetryable) {
          this.markPredictBuyAttemptRetryable(
            params.attempt.attemptId,
            activeOrderAddress,
          );
          this.trackPredictOrderEvent({
            ...failureEvent,
            status: PredictTradeStatus.ORDER_FAILED,
          });
        } else {
          this.trackPredictBuyTerminalEvent({
            ...failureEvent,
            status: failure.isUserRejected
              ? PredictTradeStatus.CANCELLED
              : PredictTradeStatus.FAILED,
          });
        }
      } else {
        this.trackPredictOrderEvent({
          status: PredictTradeStatus.FAILED,
          amountUsd,
          analyticsProperties,
          sharePrice,
          completionDuration,
          failureReason: errorMessage,
          orderType: previewWithFeePolicy.orderType,
          paymentTokenAddress,
          paymentTokenSymbol,
          activeAbTests: params.activeAbTests,
        });
      }

      if (isPostDepositOrderFailure) {
        this.handlePostDepositOrderFailure({
          activeOrderAddress,
          errorMessage,
          pendingOrder,
          preview: previewWithFeePolicy,
          marketId: analyticsProperties?.marketId,
        });
      } else {
        // Update error state for Sentry integration
        this.update((state) => {
          state.lastError = errorMessage;
          state.lastUpdateTimestamp = Date.now();
          if (isBuyWithAnyToken && state.activeBuyOrders[activeOrderAddress]) {
            state.activeBuyOrders[activeOrderAddress].state =
              ActiveOrderState.PREVIEW;
            state.activeBuyOrders[activeOrderAddress].error = errorMessage;
            state.activeBuyOrders[activeOrderAddress].errorStage = 'order';
          }
          if (isBuyWithAnyToken) {
            state.selectedPaymentToken = null;
          }
        });

        if (isBuyWithAnyToken) {
          this.provider.clearOptimisticPosition(
            activeOrderAddress,
            previewWithFeePolicy.outcomeTokenId,
          );
        }
      }

      traceData = { success: false, error: errorMessage };

      const isBackgroundOrder =
        params.transactionId !== undefined &&
        params.transactionId !==
          this.state.activeBuyOrders[activeOrderAddress]?.transactionId;

      if (
        !isPostDepositOrderFailure &&
        isBuyWithAnyToken &&
        isBackgroundOrder
      ) {
        this.messenger.publish('PredictController:transactionStatusChanged', {
          type: 'order',
          status: 'failed',
          senderAddress: activeOrderAddress,
          marketId: analyticsProperties?.marketId,
        });
      }

      // Log to Sentry with order context (excluding sensitive data like amounts)
      Logger.error(
        ensureError(error),
        this.getErrorContext('placeOrder', {
          providerId: POLYMARKET_PROVIDER_ID,
          marketId: analyticsProperties?.marketId,
          marketTitle: analyticsProperties?.marketTitle,
          transactionType: analyticsProperties?.transactionType,
          entryPoint: analyticsProperties?.entryPoint,
          outcomeVersion: previewWithFeePolicy.outcomeVersion,
          completionDuration,
        }),
      );

      if (
        isBuyWithAnyToken &&
        this.state.activeBuyOrders[activeOrderAddress]?.transactionId
      ) {
        this.update((state) => {
          if (state.activeBuyOrders[activeOrderAddress]) {
            state.activeBuyOrders[activeOrderAddress].transactionId = undefined;
          }
        });
        this.initPayWithAnyToken().catch((err) => {
          Logger.error(
            ensureError(err),
            this.getErrorContext('placeOrder', {
              operation: 'initPayWithAnyToken',
            }),
          );
        });
      }

      // Log error for debugging and future Sentry integration
      DevLogger.log('PredictController: Place order failed', {
        error: errorMessage,
        errorDetails: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString(),
        providerId: POLYMARKET_PROVIDER_ID,
        params,
      });

      throw new Error(errorMessage);
    } finally {
      if (
        params.transactionId &&
        this.pendingOrderPreviews[params.transactionId]
      ) {
        delete this.pendingOrderPreviews[params.transactionId];
      }
      endTrace({
        name: TraceName.PredictPlaceOrder,
        id: traceId,
        data: traceData,
      });
    }
  }

  async claimWithConfirmation(params: ClaimParams = {}): Promise<PredictClaim> {
    const analyticsContext = params.analyticsProperties;
    // Start Sentry trace for claim operation
    const traceId = `claim-${Date.now()}`;
    let traceData:
      | {
          success: boolean;
          error?: string;
          reason?: string;
          positionCount?: number;
        }
      | undefined;

    trace({
      name: TraceName.PredictClaim,
      op: TraceOperation.PredictOperation,
      id: traceId,
      tags: {
        feature: PREDICT_CONSTANTS.FEATURE_NAME,
        providerId: POLYMARKET_PROVIDER_ID,
      },
    });

    const signer = this.getSigner();
    let submittedClaim: PredictClaim | undefined;

    try {
      const provider = this.provider;

      // Skip if there's already a pending claim for this account
      if (this.state.pendingClaims[signer.address]) {
        traceData = { success: false, reason: 'already_pending' };
        return {
          batchId: this.state.pendingClaims[signer.address],
          chainId: 0,
          status: PredictClaimStatus.PENDING,
        };
      }

      // The confirmation footer only renders Confirm for WON/REDEEMABLE
      // positions. Require at least one before opening the confirmation, and
      // refresh once before deciding there is nothing to claim: controller
      // state is not persisted, so the map can be empty or stale even though
      // the CTA that brought us here was correct (PRED-1321).
      const refetchKey = signer.address.toLowerCase();
      let claimablePositions = this.claimablePositionsToRefetch.has(refetchKey)
        ? undefined
        : this.getClaimablePositionsByAddress(signer.address);

      if (!claimablePositions?.some(isActionableClaimablePosition)) {
        claimablePositions = await this.getPositions({
          address: signer.address,
          claimable: true,
        });
        this.claimablePositionsToRefetch.delete(refetchKey);
      }

      if (!claimablePositions?.some(isActionableClaimablePosition)) {
        throw new Error('No claimable positions found');
      }

      const losers = claimablePositions.filter(
        ({ status }) => status === PredictPositionStatus.LOST,
      );
      if (losers.length > 0) {
        this.pendingClaimLosers.set(refetchKey, losers);
      }

      // Stash claim analytics context so the terminal-status handler can fire
      // `succeeded`/`failed` with entry-point attribution. Captured here (before
      // `confirmClaim` clears `claimablePositions`) so single-market context is
      // available at terminal time.
      this.pendingClaimAnalytics[signer.address.toLowerCase()] =
        this.buildClaimAnalyticsProperties(
          analyticsContext,
          claimablePositions,
        );

      // Set pending claim placeholder before preparing the transaction
      this.update((state) => {
        state.pendingClaims[signer.address] = 'pending';
      });

      // Invalidate query cache (to avoid nonce issues)
      await this.invalidateQueryCache(provider.chainId);

      // Prepare claim transaction - can fail if safe address not found, signing fails, etc.
      const prepareClaimResult = await provider.prepareClaim({
        positions: claimablePositions,
        signer,
      });

      if (!prepareClaimResult) {
        throw new Error('Failed to prepare claim transaction');
      }

      const { transactions, chainId } = prepareClaimResult;

      if (!transactions || transactions.length === 0) {
        throw new Error('No transactions returned from claim preparation');
      }

      if (!chainId) {
        throw new Error('Chain ID not provided by claim preparation');
      }

      // Keep only the positions the provider prepared for payout. Skipped
      // positions are picked up by the refresh after the claim confirms.
      const claimedPositions = prepareClaimResult.positions;
      if (
        claimedPositions &&
        claimedPositions.length < claimablePositions.length
      ) {
        claimablePositions = claimedPositions;
        this.update((state) => {
          const addressKey =
            this.findClaimablePositionsAddress(signer.address) ??
            signer.address;
          state.claimablePositions[addressKey] = [...claimedPositions];
        });
      }

      // Re-stash the claim analytics with the claimed positions and their
      // market versions, which are only known after prepareClaim.
      this.pendingClaimAnalytics[signer.address.toLowerCase()] =
        this.buildClaimAnalyticsProperties(
          analyticsContext,
          claimablePositions,
          prepareClaimResult.marketVersions,
        );

      // Find network client - can fail if chain is not supported
      const networkClientId = this.messenger.call(
        'NetworkController:findNetworkClientIdByChainId',
        numberToHex(chainId),
      );

      if (!networkClientId) {
        throw new Error(
          `Network client not found for chain ID: ${numberToHex(chainId)}`,
        );
      }

      const accountState = await provider.getAccountState({
        ownerAddress: signer.address,
      });

      const isDepositWallet = accountState.walletType === 'deposit-wallet';

      const gasFeeToken = isDepositWallet
        ? undefined
        : (MATIC_CONTRACTS_V2.collateral as Hex);

      // Add transaction batch - can fail if transaction submission fails
      const batchId = await this.submitPredictTransactionBatch({
        params: {
          from: signer.address as Hex,
          origin: ORIGIN_METAMASK,
          isInternal: true,
          networkClientId,
          disableHook: true,
          disableSequential: true,
          gasFeeToken,
          transactions,
        },
        missingBatchIdError:
          'Failed to get batch ID from claim transaction submission',
      });
      submittedClaim = {
        batchId,
        chainId,
        status: PredictClaimStatus.PENDING,
      };

      // Store the real batchId for pending claim tracking
      this.update((state) => {
        state.pendingClaims[signer.address] = batchId;
      });

      this.update((state) => {
        state.lastError = null; // Clear any previous errors
        state.lastUpdateTimestamp = Date.now();
      });

      traceData = { success: true, positionCount: claimablePositions.length };
      return submittedClaim;
    } catch (error) {
      const e = ensureError(error);

      if (submittedClaim) {
        // Keep the pending-claim lock and analytics stash for the
        // terminal-status handler, and return the pending claim so the caller
        // does not record a false failure for a local bookkeeping error.
        traceData = { success: true, error: e.message };
        this.logPostSubmissionBookkeepingError('claimWithConfirmation', e);
        return submittedClaim;
      }

      this.clearPendingClaimForAddress({ address: signer.address });

      if (this.isUserCancelledTransactionError(error)) {
        traceData = { success: false, reason: 'user_cancelled' };

        const claimAnalytics =
          this.pendingClaimAnalytics[signer.address.toLowerCase()] ??
          this.buildClaimAnalyticsProperties(analyticsContext);
        this.trackPredictOrderEvent({
          status: PredictTradeStatus.CANCELLED,
          analyticsProperties: claimAnalytics,
        });
        delete this.pendingClaimAnalytics[signer.address.toLowerCase()];

        // ignore error, as the user cancelled the tx
        return {
          batchId: 'NA',
          chainId: 0,
          status: PredictClaimStatus.CANCELLED,
        };
      }

      const errorMessage =
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.CLAIM_FAILED;

      traceData = { success: false, error: errorMessage };

      // Log to Sentry with claim context (no user address or amounts)
      Logger.error(
        e,
        this.getErrorContext('claimWithConfirmation', {
          providerId: POLYMARKET_PROVIDER_ID,
          outcomeVersion:
            this.pendingClaimAnalytics[signer.address.toLowerCase()]
              ?.outcomeVersion,
        }),
      );

      // Log error for debugging and future Sentry integration
      DevLogger.log('PredictController: Claim failed', {
        error: errorMessage,
        errorDetails: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString(),
        providerId: POLYMARKET_PROVIDER_ID,
      });

      // Update error state for Sentry integration
      this.update((state) => {
        state.lastError = errorMessage;
        state.lastUpdateTimestamp = Date.now();
      });

      // The hook's catch handler tracks the `failed` event for re-thrown
      // (pre-tx) errors, so just clear the stash here to avoid a double-fire.
      delete this.pendingClaimAnalytics[signer.address.toLowerCase()];

      // Re-throw the error so the hook can handle it and show the toast
      throw error;
    } finally {
      endTrace({
        name: TraceName.PredictClaim,
        id: traceId,
        data: traceData,
      });
    }
  }

  /**
   * Builds the analytics properties for a claim `PREDICT_TRADE_TRANSACTION`
   * event. Always sets `transaction_type: mm_predict_claim`. When a single
   * market is being claimed, `market_id`/`market_title` are populated; for
   * multi-market claims they are omitted in favor of `claimable_positions_count`.
   * `outcome_version` is set when the positions' market versions are passed.
   */
  private buildClaimAnalyticsProperties(
    analyticsContext?: PredictTradeAnalyticsProperties,
    claimablePositions?: PredictPosition[],
    marketVersions?: Record<string, string | undefined>,
  ): PredictTradeAnalyticsProperties {
    const properties: PredictTradeAnalyticsProperties = {
      entryPoint: PredictEventValues.ENTRY_POINT.BACKGROUND,
      ...analyticsContext,
      transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_CLAIM,
    };

    if (claimablePositions && claimablePositions.length > 0) {
      properties.claimablePositionsCount = claimablePositions.length;

      const distinctMarketIds = new Set(
        claimablePositions.map((position) => position.marketId),
      );
      if (distinctMarketIds.size === 1) {
        const [singlePosition] = claimablePositions;
        properties.marketId = properties.marketId ?? singlePosition.marketId;
        properties.marketTitle = properties.marketTitle ?? singlePosition.title;
      }
    }

    const outcomeVersion = getPredictClaimOutcomeVersion(
      claimablePositions,
      marketVersions,
    );
    if (outcomeVersion) {
      properties.outcomeVersion = outcomeVersion;
    }

    return properties;
  }

  /**
   * Fires the terminal claim `PREDICT_TRADE_TRANSACTION` event
   * (`succeeded`/`failed`) using the stashed analytics context and the claim
   * amount captured before claimable positions are cleared.
   *
   * Idempotent per transaction: if a terminal event was already emitted for this
   * transaction id (e.g. by the footer resolution-lag guard, or a repeated
   * terminal `transactionStatusUpdated`), this is a no-op. The stash is left
   * untouched on skip so a stale update cannot clear a newer claim's attribution.
   */
  private trackClaimTransactionOutcome({
    status,
    amount,
    address,
    transactionMeta,
  }: {
    status: PredictTransactionEventStatus;
    amount?: number;
    address: string;
    transactionMeta: TransactionMeta;
  }): void {
    const transactionId = transactionMeta.id;

    if (this.claimTerminalEmitted.has(transactionId)) {
      return;
    }

    const normalizedAddress = address.toLowerCase();
    const analyticsProperties =
      this.pendingClaimAnalytics[normalizedAddress] ??
      this.buildClaimAnalyticsProperties();

    if (status === 'confirmed') {
      this.trackPredictOrderEvent({
        status: PredictTradeStatus.SUCCEEDED,
        amountUsd: amount,
        analyticsProperties,
      });
    } else if (status === 'rejected') {
      this.trackPredictOrderEvent({
        status: PredictTradeStatus.CANCELLED,
        amountUsd: amount,
        analyticsProperties,
      });
    } else {
      const errorMessage = transactionMeta.error?.message;
      this.trackPredictOrderEvent({
        status: PredictTradeStatus.FAILED,
        amountUsd: amount,
        analyticsProperties,
        failureReason: mapClaimFailureReason(errorMessage),
        ...(typeof errorMessage === 'string' &&
          errorMessage.length > 0 && {
            errorMessage: sanitizePredictFailureReason(errorMessage),
          }),
      });
    }

    this.claimTerminalEmitted.add(transactionId);
    delete this.pendingClaimAnalytics[normalizedAddress];
  }

  /**
   * Emits a terminal `failed`/`pending_resolution` claim event for the
   * resolution-lag (no-positions-won) guard surfaced on the claim confirmation
   * footer (Sentry 5JA7). Participates in the same per-transaction idempotency
   * guard as {@link trackClaimTransactionOutcome} (keyed by `transactionId`), so
   * the eventual `rejected` status update for the same transaction does not emit
   * a duplicate terminal event.
   */
  public trackClaimResolutionLagFailure({
    transactionId,
    address,
  }: {
    transactionId?: string;
    address?: string;
  }): void {
    if (transactionId && this.claimTerminalEmitted.has(transactionId)) {
      return;
    }

    const normalizedAddress = (
      address ?? this.getSigner().address
    ).toLowerCase();

    const analyticsProperties =
      this.pendingClaimAnalytics[normalizedAddress] ??
      this.buildClaimAnalyticsProperties();

    this.trackPredictOrderEvent({
      status: PredictTradeStatus.FAILED,
      analyticsProperties,
      failureReason: PredictEventValues.CLAIM_FAILURE_REASON.PENDING_RESOLUTION,
    });

    if (transactionId) {
      this.claimTerminalEmitted.add(transactionId);
    }
    delete this.pendingClaimAnalytics[normalizedAddress];
  }

  private getTerminalFlowTransactionType(
    type: PredictTransactionEventType,
  ): PredictTransactionMetricType | null {
    switch (type) {
      case 'deposit':
      case 'depositAndOrder':
        return PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_DEPOSIT;
      case 'withdraw':
        return PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_WITHDRAW;
      case 'claim':
      case 'order':
        return null;
    }
  }

  private getTerminalFlowStatus(
    status: PredictTransactionEventStatus,
  ): PredictTradeStatusValue | null {
    switch (status) {
      case 'confirmed':
        return PredictTradeStatus.SUCCEEDED;
      case 'failed':
        return PredictTradeStatus.FAILED;
      case 'rejected':
        return PredictTradeStatus.CANCELLED;
      case 'approved':
      case 'depositing':
        return null;
    }
  }

  private getTerminalFlowFailureReason({
    type,
    transactionMeta,
  }: {
    type: PredictTransactionEventType;
    transactionMeta: TransactionMeta;
  }): string {
    if (transactionMeta.error?.message) {
      return sanitizePredictFailureReason(transactionMeta.error.message);
    }

    switch (type) {
      case 'withdraw':
        return PREDICT_ERROR_CODES.WITHDRAW_FAILED;
      case 'deposit':
      case 'depositAndOrder':
        return PREDICT_ERROR_CODES.DEPOSIT_FAILED;
      case 'claim':
      case 'order':
        return PREDICT_ERROR_CODES.UNKNOWN_ERROR;
    }
  }

  private trackTerminalFlowOutcomeMetric({
    type,
    status,
    amount,
    transactionMeta,
  }: {
    type: PredictTransactionEventType;
    status: PredictTransactionEventStatus;
    amount?: number;
    transactionMeta: TransactionMeta;
  }): void {
    const transactionType = this.getTerminalFlowTransactionType(type);
    const tradeStatus = this.getTerminalFlowStatus(status);

    if (!transactionType || !tradeStatus) {
      return;
    }

    const metricKey = `${transactionMeta.id}:${transactionType}`;
    if (this.flowTerminalMetricEmitted.has(metricKey)) {
      return;
    }

    this.trackPredictFlowMetric({
      transactionType,
      status: tradeStatus,
      ...(amount !== undefined && {
        amountUsd: amount,
      }),
      ...(tradeStatus === PredictTradeStatus.FAILED && {
        failureReason: this.getTerminalFlowFailureReason({
          type,
          transactionMeta,
        }),
      }),
    });
    this.flowTerminalMetricEmitted.add(metricKey);
  }

  public confirmClaim({ address }: { address?: string }): void {
    const provider = this.provider;

    const matchedAddress = this.findClaimablePositionsAddress(
      address ?? this.getSigner().address,
    );

    if (!matchedAddress) {
      return;
    }

    const signer = this.getSigner(matchedAddress);
    const claimedPositions = this.state.claimablePositions[matchedAddress];
    if (!claimedPositions || claimedPositions.length === 0) {
      return;
    }

    provider.confirmClaim?.({
      positions: claimedPositions,
      signer,
    });

    this.update((state) => {
      state.claimablePositions[matchedAddress] = [];
    });
  }

  private isLocallyGeoblocked(region: { country: string }): boolean {
    return GEO_BLOCKED_COUNTRIES.some(
      ({ country }) => country === region.country,
    );
  }

  /**
   * Refresh eligibility status.
   *
   * Concurrent callers share one in-flight request. A confirmed
   * `eligible` / `ineligible` result stays in state while a re-check is in
   * flight, so a routine foreground refresh or a slow geoblock check never
   * blocks a user who was already confirmed; only the first check (or a
   * retry after `unavailable`) reports `checking`. A definitive result
   * requires a country; failures and incomplete responses become
   * `unavailable` so they are never described as a geo-restriction.
   */
  public async refreshEligibility(): Promise<PredictEligibility> {
    if (isPredictWalletLocked()) {
      return this.state.eligibility;
    }
    if (this.eligibilityRefreshPromise) {
      return this.eligibilityRefreshPromise;
    }

    this.eligibilityRefreshPromise = this.performEligibilityRefresh().finally(
      () => {
        this.eligibilityRefreshPromise = null;
      },
    );
    return this.eligibilityRefreshPromise;
  }

  private async performEligibilityRefresh(): Promise<PredictEligibility> {
    DevLogger.log('PredictController: Refreshing eligibility');
    const { status: previousStatus } = this.state.eligibility;
    const hasConfirmedResult =
      previousStatus === 'eligible' || previousStatus === 'ineligible';
    if (!hasConfirmedResult) {
      this.update((state) => {
        state.eligibility = { status: 'checking', eligible: false };
      });
    }

    if (process.env.MM_PREDICT_SKIP_GEOBLOCK === 'true') {
      const eligibility: PredictEligibility = {
        status: 'eligible',
        country: 'N/A',
        eligible: true,
      };
      this.update((state) => {
        state.eligibility = eligibility;
      });
      setPolymarketUnavailable(false);
      return eligibility;
    }

    try {
      const geoBlockResponse = await this.provider.isEligible();
      const country = geoBlockResponse.country?.trim();
      if (!country) {
        throw new Error('Geoblock check returned an incomplete response');
      }

      const status =
        geoBlockResponse.isEligible && !this.isLocallyGeoblocked({ country })
          ? 'eligible'
          : 'ineligible';
      const eligibility: PredictEligibility = {
        status,
        country,
        eligible: status === 'eligible',
      };
      this.update((state) => {
        state.eligibility = eligibility;
      });
      setPolymarketUnavailable(false);
      return eligibility;
    } catch (error) {
      if (isPolymarketEdgeBlockedError(error)) {
        setPolymarketUnavailable(false);
        // Polymarket's edge rejected the region before the geoblock API could
        // answer. That is a definitive "cannot trade here", not an outage, so
        // it must not be retried. The country is not known; 'UNKNOWN' matches
        // Perps' geolocation convention. `reportPredictError` downgrades this
        // error to a breadcrumb, so it never opens a Sentry issue.
        const eligibility: PredictEligibility = {
          status: 'ineligible',
          country: 'UNKNOWN',
          eligible: false,
        };
        this.update((state) => {
          state.eligibility = eligibility;
        });
        reportPredictError(
          error,
          this.getErrorContext('refreshEligibility.provider', {
            providerId: POLYMARKET_PROVIDER_ID,
          }),
        );
        return eligibility;
      }

      const eligibility: PredictEligibility = {
        status: 'unavailable',
        eligible: false,
      };
      this.update((state) => {
        state.eligibility = eligibility;
      });
      setPolymarketUnavailable(true);
      this.reportEligibilityRefreshFailure(error);
      return eligibility;
    }
  }

  private reportEligibilityRefreshFailure(error: unknown): void {
    const errorContext = this.getErrorContext('refreshEligibility.provider', {
      providerId: POLYMARKET_PROVIDER_ID,
    });

    DevLogger.log('PredictController: Eligibility refresh failed', {
      error:
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.UNKNOWN_ERROR,
      timestamp: new Date().toISOString(),
    });

    if (isExpectedPolymarketRequestAbort(error)) {
      Logger.log(
        'Predict geoblock request ended by expected timeout/cancellation:',
        error instanceof Error ? error.message : String(error),
        errorContext,
      );
      return;
    }

    reportPredictError(error, errorContext);
  }

  /**
   * Subscribes to real-time game updates via WebSocket.
   *
   * @param gameId - Unique identifier of the game to subscribe to
   * @param callback - Function invoked when game state changes (score, period, status)
   * @returns Unsubscribe function to clean up the subscription
   */
  public subscribeToGameUpdates(
    gameId: string,
    callback: GameUpdateCallback,
  ): () => void {
    const provider = this.provider;
    if (!provider?.subscribeToGameUpdates) {
      return () => undefined;
    }
    return provider.subscribeToGameUpdates(gameId, callback);
  }

  /**
   * Subscribes to real-time market price updates via WebSocket.
   *
   * @param tokenIds - Array of token IDs to subscribe to price updates for
   * @param callback - Function invoked when prices change (includes bestBid/bestAsk)
   * @returns Unsubscribe function to clean up the subscription
   */
  public subscribeToMarketPrices(
    tokenIds: string[],
    callback: PriceUpdateCallback,
  ): () => void {
    const provider = this.provider;
    if (!provider?.subscribeToMarketPrices) {
      return () => undefined;
    }
    return provider.subscribeToMarketPrices(tokenIds, callback);
  }

  /**
   * Subscribes to real-time orderbook (depth) updates for a single outcome
   * token via WebSocket. The first emission is seeded from a REST snapshot by
   * the provider so consumers render immediately.
   *
   * @param tokenId - The outcome token ID to subscribe to orderbook updates for
   * @param callback - Function invoked with each OrderbookSnapshot (bids desc, asks asc)
   * @returns Unsubscribe function to clean up the subscription
   */
  public subscribeToOrderbook(
    tokenId: string,
    callback: OrderbookCallback,
  ): () => void {
    const provider = this.provider;
    if (!provider?.subscribeToOrderbook) {
      return () => undefined;
    }
    return provider.subscribeToOrderbook(tokenId, callback);
  }

  /**
   * Subscribes to real-time crypto price updates via RTDS WebSocket.
   *
   * @param symbols - Array of crypto symbols to subscribe to (e.g., ['btcusdt'])
   * @param callback - Function invoked when a crypto price update is received
   * @returns Unsubscribe function to clean up the subscription
   */
  public subscribeToCryptoPrices(
    symbols: string[],
    callback: CryptoPriceUpdateCallback,
    options?: CryptoPriceSubscriptionOptions,
  ): () => void {
    const provider = this.provider;
    if (!provider?.subscribeToCryptoPrices) {
      return () => undefined;
    }
    return options
      ? provider.subscribeToCryptoPrices(symbols, callback, options)
      : provider.subscribeToCryptoPrices(symbols, callback);
  }

  /**
   * Subscribes to WebSocket connection-status changes for live data feeds.
   * The callback fires immediately with the current status and thereafter only
   * on real transitions, replacing per-subscriber polling.
   *
   * @param callback - Function invoked with the current {@link ConnectionStatus}.
   * @returns Unsubscribe function to clean up the subscription.
   */
  public subscribeToConnectionStatus(
    callback: ConnectionStatusCallback,
  ): () => void {
    const provider = this.provider;
    if (!provider?.subscribeToConnectionStatus) {
      return () => undefined;
    }
    return provider.subscribeToConnectionStatus(callback);
  }

  /**
   * Gets the current WebSocket connection status for live data feeds.
   *
   * @returns Connection status for sports, market, and RTDS data WebSocket channels
   */
  public getConnectionStatus(): ConnectionStatus {
    const provider = this.provider;
    if (!provider?.getConnectionStatus) {
      return {
        sportsConnected: false,
        marketConnected: false,
        rtdsConnected: false,
      };
    }
    return provider.getConnectionStatus();
  }

  public updateStateForTesting(
    updater: (state: PredictControllerState) => void,
  ): void {
    this.update(updater);
  }

  public clearOrderError(): void {
    const address = this.getEvmAccountAddress();

    if (!address) {
      return;
    }

    this.update((state) => {
      if (state.activeBuyOrders[address]) {
        delete state.activeBuyOrders[address].error;
        delete state.activeBuyOrders[address].errorStage;
      }
    });
  }

  public onPlaceOrderSuccess(): void {
    const address = this.getEvmAccountAddress();

    if (!address) {
      return;
    }

    this.update((state) => {
      state.activeBuyOrders[address] = {
        state: ActiveOrderState.PREVIEW,
      };
    });
    this.setSelectedPaymentToken(null);
  }

  public clearActiveOrderTransactionId(): void {
    const address = this.getEvmAccountAddress();

    if (!address) {
      return;
    }

    this.update((state) => {
      if (state.activeBuyOrders[address]?.transactionId) {
        state.activeBuyOrders[address].transactionId = undefined;
      }
    });
  }

  public selectPaymentToken(token: AssetType | null): void {
    const isBalanceToken =
      !token || token.address === PREDICT_BALANCE_PLACEHOLDER_ADDRESS;

    this.cancelRetryablePredictBuyAttempt(
      'User changed payment method after a retryable order failure',
    );

    this.setSelectedPaymentToken(
      isBalanceToken
        ? null
        : {
            address: token.address,
            chainId: token.chainId ?? '',
            symbol: token.symbol,
          },
    );

    const address = this.getEvmAccountAddress();
    if (!address) {
      return;
    }

    const activeOrder = this.state.activeBuyOrders[address];
    if (!activeOrder) {
      return;
    }

    this.clearOrderError();

    if (activeOrder.state === ActiveOrderState.PAY_WITH_ANY_TOKEN) {
      if (!isBalanceToken) {
        return;
      }
      this.update((state) => {
        if (state.activeBuyOrders[address]) {
          state.activeBuyOrders[address].state = ActiveOrderState.PREVIEW;
        }
      });
      return;
    }

    if (activeOrder.state === ActiveOrderState.PREVIEW) {
      if (isBalanceToken) {
        return;
      }
      this.update((state) => {
        if (state.activeBuyOrders[address]) {
          state.activeBuyOrders[address].state =
            ActiveOrderState.PAY_WITH_ANY_TOKEN;
        }
      });
    }
  }

  /**
   * Moves an active buy order from `PREVIEW` to `PAY_WITH_ANY_TOKEN` without
   * setting an ERC-20 `selectedPaymentToken` (used when funding from Money
   * Account, whose pay token lives on `TransactionPayController`).
   *
   * Also clears any stale ERC-20 `selectedPaymentToken` so subsequent order
   * analytics and failure banners do not attribute the buy to a previous token.
   */
  public enterPayWithAnyToken({
    clearError = true,
  }: { clearError?: boolean } = {}): void {
    const address = this.getEvmAccountAddress();
    const activeOrder = address
      ? this.state.activeBuyOrders[address]
      : undefined;
    const shouldClearToken = this.state.selectedPaymentToken !== null;
    const shouldTransition = activeOrder?.state === ActiveOrderState.PREVIEW;

    if (!shouldClearToken && !shouldTransition) {
      return;
    }

    if (clearError) {
      this.cancelRetryablePredictBuyAttempt(
        'User changed payment method after a retryable order failure',
      );
    }

    if (shouldClearToken) {
      this.setSelectedPaymentToken(null);
    }

    if (!address || !activeOrder) {
      return;
    }

    if (clearError) {
      this.clearOrderError();
    }

    if (shouldTransition) {
      this.update((state) => {
        if (state.activeBuyOrders[address]) {
          state.activeBuyOrders[address].state =
            ActiveOrderState.PAY_WITH_ANY_TOKEN;
        }
      });
    }
  }

  public clearActiveOrder(): void {
    const address = this.getEvmAccountAddress();

    if (!address) {
      return;
    }

    this.update((state) => {
      delete state.activeBuyOrders[address];
    });
  }

  public setSelectedPaymentToken(
    token: PredictControllerState['selectedPaymentToken'],
  ): void {
    this.update((state) => {
      state.selectedPaymentToken = token;
    });
  }

  public async depositWithConfirmation(
    _params: PrepareDepositParams = {},
  ): Promise<Result<{ batchId: string }>> {
    const provider = this.provider;
    let submittedBatchId: string | undefined;

    try {
      const signer = this.getSigner();

      // Clear any previous deposit transaction
      this.update((state) => {
        if (state.pendingDeposits[signer.address]) {
          delete state.pendingDeposits[signer.address];
        }
      });

      const depositPreparation = await provider.prepareDeposit({
        signer,
      });

      if (!depositPreparation) {
        throw new Error('Deposit preparation returned undefined');
      }

      const { transactions, chainId } = depositPreparation;

      if (!transactions || transactions.length === 0) {
        throw new Error('No transactions returned from deposit preparation');
      }

      if (!chainId) {
        throw new Error('Chain ID not provided by deposit preparation');
      }

      const parsedChainId = hexToNumber(chainId);
      if (isNaN(parsedChainId)) {
        throw new Error(`Invalid chain ID format: ${chainId}`);
      }

      DevLogger.log('PredictController: depositWithConfirmation transactions', {
        count: transactions.length,
        transactions: transactions.map((tx, index) => ({
          index,
          type: tx?.type,
          to: tx?.params?.to,
          dataLength: tx?.params?.data?.length ?? 0,
        })),
      });

      validateDepositTransactions(transactions, {
        providerId: POLYMARKET_PROVIDER_ID,
      });

      const networkClientId = this.messenger.call(
        'NetworkController:findNetworkClientIdByChainId',
        chainId,
      );

      if (!networkClientId) {
        throw new Error(`Network client not found for chain ID: ${chainId}`);
      }

      this.update((state) => {
        state.pendingDeposits[signer.address] = 'pending';
      });

      const batchId = await this.submitPredictTransactionBatch({
        params: {
          from: signer.address as Hex,
          origin: ORIGIN_METAMASK,
          isInternal: true,
          networkClientId,
          disableHook: true,
          disableSequential: true,
          transactions,
        },
        missingBatchIdError:
          'Failed to get batch ID from transaction submission',
      });
      submittedBatchId = batchId;

      this.update((state) => {
        state.pendingDeposits[signer.address] = batchId;
      });

      return {
        success: true,
        response: {
          batchId,
        },
      };
    } catch (error) {
      const e = ensureError(error);

      if (submittedBatchId !== undefined) {
        // Keep the pending-deposit entry (the terminal-status handler clears
        // it by address) and return the batchId so the caller does not
        // surface a false deposit failure for a local bookkeeping error.
        this.logPostSubmissionBookkeepingError('depositWithConfirmation', e);
        return {
          success: true,
          response: { batchId: submittedBatchId },
        };
      }

      const isUserCancelled = this.trackFlowSubmissionFailureMetric({
        transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_DEPOSIT,
        error,
      });

      if (isUserCancelled) {
        // Clear pending state before returning
        this.clearPendingDeposit();
        // ignore error, as the user cancelled the tx
        return {
          success: true,
          response: { batchId: 'NA' },
        };
      }
      // Log to Sentry with deposit context (no sensitive amounts)
      Logger.error(
        e,
        this.getErrorContext('depositWithConfirmation', {
          providerId: POLYMARKET_PROVIDER_ID,
        }),
      );

      this.clearPendingDeposit();

      throw new Error(
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.DEPOSIT_FAILED,
      );
    }
  }

  /**
   * Prepares and submits a deposit transaction batch using the
   * `predictDepositAndOrder` transaction type. This triggers the new
   * deposit-and-order confirmation screen instead of the standard deposit screen.
   *
   * The flow reuses `provider.prepareDeposit` but overrides the transaction
   * type so the confirmation routing in `info-root.tsx` renders
   * `PredictPayWithAnyTokenInfo`.
   *
   */
  public async initPayWithAnyToken(): Promise<Result<{ batchId: string }>> {
    const provider = this.provider;
    const address = this.requireEvmAccountAddress();
    let submittedBatchId: string | undefined;

    if (!this.state.activeBuyOrders[address]) {
      this.update((state) => {
        state.activeBuyOrders[address] = { state: ActiveOrderState.PREVIEW };
      });
    }

    const currentState = this.state.activeBuyOrders[address]?.state;

    // Reset stale SUCCESS from a background-completed order
    if (currentState === ActiveOrderState.SUCCESS) {
      this.onPlaceOrderSuccess();
    }

    try {
      const signer = this.getSigner();

      const depositPreparation = await provider.prepareDeposit({
        signer,
      });

      if (!depositPreparation) {
        throw new Error('Deposit preparation returned undefined');
      }

      const { transactions, chainId } = depositPreparation;

      if (!transactions || transactions.length === 0) {
        throw new Error('No transactions returned from deposit preparation');
      }

      if (!chainId) {
        throw new Error('Chain ID not provided by deposit preparation');
      }

      // Override transaction types to predictDepositAndOrder so the
      // confirmation routing renders the deposit-and-order info component.
      const depositAndOrderTransactions = transactions.map((tx) => ({
        ...tx,
        type:
          tx.type === TransactionType.predictDeposit
            ? TransactionType.predictDepositAndOrder
            : tx.type,
      }));

      DevLogger.log(
        'PredictController: payWithAnyTokenConfirmation transactions',
        {
          count: depositAndOrderTransactions.length,
          transactions: depositAndOrderTransactions.map((tx, index) => ({
            index,
            type: tx?.type,
            to: tx?.params?.to,
            dataLength: tx?.params?.data?.length ?? 0,
          })),
        },
      );

      validateDepositTransactions(depositAndOrderTransactions, {
        providerId: POLYMARKET_PROVIDER_ID,
      });

      const networkClientId = this.messenger.call(
        'NetworkController:findNetworkClientIdByChainId',
        chainId,
      );

      if (!networkClientId) {
        throw new Error(`Network client not found for chain ID: ${chainId}`);
      }

      const batchId = await this.submitPredictTransactionBatch({
        params: {
          from: signer.address as Hex,
          origin: ORIGIN_METAMASK,
          isInternal: true,
          networkClientId,
          disableHook: true,
          disableSequential: true,
          skipInitialGasEstimate: true,
          transactions: depositAndOrderTransactions,
        },
        missingBatchIdError:
          'Failed to get batch ID from transaction submission',
      });
      submittedBatchId = batchId;

      // Keep payment-stage errors sticky so reopen still shows the Add funds
      // banner after a depositAndOrder failure + successful re-init (PRED-1026).
      this.update((state) => {
        if (
          state.activeBuyOrders[address] &&
          state.activeBuyOrders[address].errorStage !== 'payment'
        ) {
          delete state.activeBuyOrders[address].error;
          delete state.activeBuyOrders[address].errorStage;
        }
      });

      return {
        success: true,
        response: {
          batchId,
        },
      };
    } catch (error) {
      const e = ensureError(error);

      if (submittedBatchId !== undefined) {
        // Report success so a local bookkeeping error does not get treated as
        // a failure of the in-flight deposit-and-order batch.
        this.logPostSubmissionBookkeepingError('initPayWithAnyToken', e);
        return {
          success: true,
          response: { batchId: submittedBatchId },
        };
      }

      const isUserCancelled = this.trackFlowSubmissionFailureMetric({
        transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_DEPOSIT,
        error,
      });

      if (isUserCancelled) {
        return {
          success: true,
          response: { batchId: 'NA' },
        };
      }

      Logger.error(
        e,
        this.getErrorContext('initPayWithAnyToken', {
          providerId: POLYMARKET_PROVIDER_ID,
        }),
      );

      const errorMessage = e.message || PREDICT_ERROR_CODES.DEPOSIT_FAILED;
      this.update((state) => {
        if (state.activeBuyOrders[address]) {
          state.activeBuyOrders[address].error = errorMessage;
          state.activeBuyOrders[address].errorStage = 'payment';
        }
      });

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  public clearPendingDeposit(): void {
    const selectedAddress = this.getSigner().address;
    this.clearPendingDepositForAddress({ address: selectedAddress });
  }

  public clearPendingClaim(): void {
    const selectedAddress = this.getSigner().address;
    this.clearPendingClaimForAddress({ address: selectedAddress });
  }

  private clearPendingDepositForAddress({
    address,
  }: {
    address: string;
  }): void {
    const normalizedAddress = address.toLowerCase();
    this.update((state) => {
      const matchedAddress = Object.keys(state.pendingDeposits).find(
        (addressKey) => addressKey.toLowerCase() === normalizedAddress,
      );

      if (matchedAddress) {
        delete state.pendingDeposits[matchedAddress];
      }
    });
  }

  private clearPendingClaimForAddress({ address }: { address: string }): void {
    const normalizedAddress = address.toLowerCase();
    this.pendingClaimLosers.delete(normalizedAddress);
    this.update((state) => {
      const matchedAddress = Object.keys(state.pendingClaims).find(
        (addressKey) => addressKey.toLowerCase() === normalizedAddress,
      );

      if (matchedAddress) {
        delete state.pendingClaims[matchedAddress];
      }
    });
  }

  private handleTransactionStatusUpdate({
    transactionMeta,
  }: {
    transactionMeta: TransactionMeta;
  }): void {
    const nestedTransactionType = transactionMeta?.nestedTransactions?.find(
      ({ type }) =>
        type === TransactionType.predictDeposit ||
        type === TransactionType.predictDepositAndOrder ||
        type === TransactionType.predictClaim ||
        type === TransactionType.predictWithdraw,
    )?.type;

    if (!nestedTransactionType) {
      return;
    }

    if (
      nestedTransactionType === TransactionType.predictDeposit &&
      !this.isPendingDepositTransaction(transactionMeta)
    ) {
      return;
    }

    const type = this.mapTransactionTypeToPredictTransactionEventType(
      nestedTransactionType,
    );
    const status = this.mapTransactionStatusToPredictTransactionEventStatus(
      transactionMeta.status,
    );

    if (!type || !status) {
      return;
    }

    const fallbackAddress = this.getEvmAccountAddress()?.toLowerCase();
    const address =
      (transactionMeta.txParams.from as string | undefined)?.toLowerCase() ??
      fallbackAddress;
    const transactionId = transactionMeta.id;

    if (!address) {
      Logger.error(
        new Error('EVM account address is required'),
        this.getErrorContext('handleTransactionStatusUpdate', {
          operation: 'resolve_sender_address',
          type,
          status,
          transactionId,
        }),
      );
      return;
    }
    const amount = this.getTransactionAmount({
      type,
      status,
      transactionMeta,
      address,
    });

    try {
      this.handleTransactionSideEffects(
        type,
        status,
        address,
        transactionMeta,
        amount,
      );
    } catch (error) {
      Logger.error(
        ensureError(error),
        this.getErrorContext('handleTransactionStatusUpdate', {
          operation: 'handleTransactionSideEffects',
          type,
          status,
          address,
          transactionId,
        }),
      );
    }

    this.messenger.publish('PredictController:transactionStatusChanged', {
      type,
      status,
      senderAddress: address,
      ...(transactionId ? { transactionId } : {}),
      ...(amount !== undefined ? { amount } : {}),
    });

    this.trackTerminalFlowOutcomeMetric({
      type,
      status,
      amount,
      transactionMeta,
    });

    // Track terminal claim outcome on PREDICT_TRADE_TRANSACTION. `amount` is
    // captured above before `handleTransactionSideEffects` -> `confirmClaim`
    // clears claimable positions, so `amount_usd` reflects the claimed value.
    if (
      type === 'claim' &&
      (status === 'confirmed' || status === 'failed' || status === 'rejected')
    ) {
      this.trackClaimTransactionOutcome({
        status,
        amount,
        address,
        transactionMeta,
      });
    }
  }

  private async syncDepositWalletBalanceAllowanceIfNeeded({
    transactionMeta,
    address,
  }: {
    transactionMeta: TransactionMeta;
    address: string;
  }): Promise<void> {
    try {
      await this.provider.syncDepositWalletBalanceAllowanceForDepositTransaction(
        {
          transactionMeta,
          signerAddress: address,
        },
      );
    } catch (error) {
      DevLogger.log(
        'PredictController: Deposit wallet balance-allowance sync failed',
        {
          error: error instanceof Error ? error.message : 'Unknown error',
          transactionId: transactionMeta.id,
        },
      );
      Logger.error(
        ensureError(error),
        this.getErrorContext('syncDepositWalletBalanceAllowanceIfNeeded', {
          operation: 'deposit_wallet_balance_allowance_sync',
          transactionId: transactionMeta.id,
        }),
      );
    }
  }

  private handleTransactionSideEffects(
    type: PredictTransactionEventType,
    status: PredictTransactionEventStatus,
    address: string,
    transactionMeta: TransactionMeta,
    amount?: number,
  ): void {
    const isTerminal =
      status === 'confirmed' || status === 'failed' || status === 'rejected';

    if (type === 'deposit' && isTerminal) {
      this.clearPendingDepositForAddress({ address });
    }

    if (status === 'confirmed') {
      // Any confirmed Predict transaction changes on-chain funds and possibly
      // wallet deployment — drop the cached account state and balance so the
      // next read fetches fresh values instead of stale or optimistic ones.
      this.provider.invalidateAccountState(address);
      this.update((state) => {
        // Balance entries may be keyed by checksummed addresses (signer
        // address) while `address` is lowercased — match case-insensitively.
        for (const key of Object.keys(state.balances)) {
          if (key.toLowerCase() === address.toLowerCase()) {
            delete state.balances[key];
          }
        }
      });
    }

    let depositWalletSyncPromise: Promise<void> | undefined;
    if (
      (type === 'deposit' || type === 'depositAndOrder') &&
      status === 'confirmed'
    ) {
      depositWalletSyncPromise = this.syncDepositWalletBalanceAllowanceIfNeeded(
        {
          transactionMeta,
          address,
        },
      );
    }

    if (type === 'depositAndOrder' && status === 'confirmed') {
      const transactionId = transactionMeta.id;
      const pendingOrder = transactionId
        ? this.pendingOrderPreviews[transactionId]
        : null;

      if (!pendingOrder) {
        return;
      }

      pendingOrder.depositedAmount = amount;

      // Track swap/deposit success — the token swap confirmed, order placement begins
      this.trackPredictOrderEvent({
        status: PredictTradeStatus.SWAP_SUCCESS,
        amountUsd: pendingOrder.attempt?.amountUsd,
        analyticsProperties: pendingOrder.analyticsProperties,
        paymentTokenAddress:
          this.state.activeBuyOrders[address]?.paymentTokenAddress,
        paymentTokenSymbol:
          this.state.activeBuyOrders[address]?.paymentTokenSymbol,
        orderType: pendingOrder.preview?.orderType,
        attemptId: pendingOrder.attempt?.attemptId,
        paymentMethod: pendingOrder.attempt?.paymentMethod,
        activeAbTests: pendingOrder.activeAbTests,
      });

      const {
        preview,
        signerAddress,
        analyticsProperties: pendingAnalytics,
        activeAbTests: pendingActiveAbTests,
        attempt,
      } = pendingOrder;

      (depositWalletSyncPromise ?? Promise.resolve())
        .then(() =>
          this.placeOrder({
            analyticsProperties: pendingAnalytics,
            activeAbTests: pendingActiveAbTests,
            preview,
            address: signerAddress,
            transactionId,
            attempt,
          }),
        )
        .catch((error) => {
          Logger.error(
            ensureError(error),
            this.getErrorContext('handleTransactionSideEffects', {
              operation: 'placeOrder',
            }),
          );
        });
    }

    if (type === 'depositAndOrder' && status === 'failed') {
      const transactionId = transactionMeta.id;

      // Extract market context before deleting the pending order preview
      const pendingOrder = transactionId
        ? this.pendingOrderPreviews[transactionId]
        : null;
      const marketId = pendingOrder?.analyticsProperties?.marketId;
      const outcomeTokenId = pendingOrder?.preview?.outcomeTokenId;

      const isBackgroundOrder =
        transactionId !== undefined &&
        transactionId !== this.state.activeBuyOrders[address]?.transactionId;

      const failedActiveOrder = this.state.activeBuyOrders[address];
      const failedPaymentTokenAddress = failedActiveOrder?.paymentTokenAddress;
      const failedPaymentTokenSymbol = failedActiveOrder?.paymentTokenSymbol;

      if (transactionId) {
        delete this.pendingOrderPreviews[transactionId];
      }

      if (outcomeTokenId) {
        this.provider.clearOptimisticPosition(address, outcomeTokenId);
      }

      const swapError =
        transactionMeta.error ?? PREDICT_ERROR_CODES.DEPOSIT_FAILED;
      const errorMessage =
        transactionMeta.error?.message ?? PREDICT_ERROR_CODES.DEPOSIT_FAILED;

      if (pendingOrder?.attempt) {
        const failure = classifyPredictBuyFailure(
          swapError,
          PredictEventValues.FAILURE_STAGE.SWAP,
        );
        this.trackPredictBuyTerminalEvent({
          status: failure.isUserRejected
            ? PredictTradeStatus.CANCELLED
            : PredictTradeStatus.FAILED,
          amountUsd: pendingOrder.attempt.amountUsd,
          analyticsProperties: pendingOrder.analyticsProperties,
          paymentTokenAddress: failedPaymentTokenAddress,
          paymentTokenSymbol: failedPaymentTokenSymbol,
          failureReason: failure.failureReason,
          failureStage: failure.failureStage,
          failureCategory: failure.failureCategory,
          orderType: pendingOrder.preview.orderType,
          attemptId: pendingOrder.attempt.attemptId,
          paymentMethod: pendingOrder.attempt.paymentMethod,
          activeAbTests: pendingOrder.activeAbTests,
        });
      } else if (failedActiveOrder) {
        this.trackPredictOrderEvent({
          status: PredictTradeStatus.SWAP_FAILED,
          analyticsProperties: pendingOrder?.analyticsProperties,
          paymentTokenAddress: failedPaymentTokenAddress,
          paymentTokenSymbol: failedPaymentTokenSymbol,
          failureReason: errorMessage,
          activeAbTests: pendingOrder?.activeAbTests,
        });
      } else {
        // Background deposit with no active PWAT order — track as a generic failure
        this.trackPredictOrderEvent({
          status: PredictTradeStatus.FAILED,
          analyticsProperties: pendingOrder?.analyticsProperties,
          failureReason: errorMessage,
          paymentTokenAddress: failedPaymentTokenAddress,
          paymentTokenSymbol: failedPaymentTokenSymbol,
          orderType: pendingOrder?.preview?.orderType,
          activeAbTests: pendingOrder?.activeAbTests,
        });
      }

      if (failedActiveOrder) {
        this.update((state) => {
          if (state.activeBuyOrders[address]) {
            state.activeBuyOrders[address].state =
              ActiveOrderState.PAY_WITH_ANY_TOKEN;
            state.activeBuyOrders[address].error = errorMessage;
            state.activeBuyOrders[address].errorStage = 'payment';
            state.activeBuyOrders[address].transactionId = undefined;
          }
        });
        this.initPayWithAnyToken().catch((error) => {
          Logger.error(
            ensureError(error),
            this.getErrorContext('handleTransactionSideEffects', {
              operation: 'initPayWithAnyToken',
            }),
          );
        });
      }

      if (isBackgroundOrder) {
        this.messenger.publish('PredictController:transactionStatusChanged', {
          type: 'order',
          status: 'failed',
          senderAddress: address,
          marketId,
        });
      }
    }

    if (type === 'depositAndOrder' && status === 'rejected') {
      const transactionId = transactionMeta.id;
      const rejectedPendingOrder = transactionId
        ? this.pendingOrderPreviews[transactionId]
        : null;

      if (transactionId) {
        delete this.pendingOrderPreviews[transactionId];
      }

      const rejectedActiveOrder = this.state.activeBuyOrders[address];
      if (rejectedPendingOrder?.attempt) {
        const failure = classifyPredictBuyFailure(
          {
            code: errorCodes.provider.userRejectedRequest,
            message:
              transactionMeta.error?.message ?? 'User rejected transaction',
          },
          PredictEventValues.FAILURE_STAGE.SWAP,
        );
        this.trackPredictBuyTerminalEvent({
          status: PredictTradeStatus.CANCELLED,
          amountUsd: rejectedPendingOrder.attempt.amountUsd,
          analyticsProperties: rejectedPendingOrder.analyticsProperties,
          paymentTokenAddress: rejectedActiveOrder?.paymentTokenAddress,
          paymentTokenSymbol: rejectedActiveOrder?.paymentTokenSymbol,
          failureReason: failure.failureReason,
          failureStage: failure.failureStage,
          failureCategory: failure.failureCategory,
          orderType: rejectedPendingOrder.preview.orderType,
          attemptId: rejectedPendingOrder.attempt.attemptId,
          paymentMethod: rejectedPendingOrder.attempt.paymentMethod,
          activeAbTests: rejectedPendingOrder.activeAbTests,
        });
      } else if (rejectedActiveOrder) {
        this.trackPredictOrderEvent({
          status: PredictTradeStatus.CANCELLED,
          analyticsProperties: rejectedPendingOrder?.analyticsProperties,
          paymentTokenAddress: rejectedActiveOrder.paymentTokenAddress,
          paymentTokenSymbol: rejectedActiveOrder.paymentTokenSymbol,
          activeAbTests: rejectedPendingOrder?.activeAbTests,
        });
      }

      if (this.state.activeBuyOrders[address]) {
        this.update((state) => {
          if (state.activeBuyOrders[address]) {
            state.activeBuyOrders[address].state = ActiveOrderState.PREVIEW;
            state.activeBuyOrders[address].transactionId = undefined;
          }
        });
        this.setSelectedPaymentToken(null);
      }
    }

    let claimLosers: PredictPosition[] | undefined;
    if (type === 'claim' && isTerminal) {
      claimLosers = this.pendingClaimLosers.get(address);
      this.clearPendingClaimForAddress({ address });
    }

    if (type === 'claim' && status === 'confirmed') {
      this.confirmClaim({ address });
      this.getPositions({ address, claimable: true }).catch(() => undefined);
      if (claimLosers?.length) {
        this.sweepClaimLosers(address, claimLosers).catch(() => undefined);
      }
    }

    if (type === 'claim' && status === 'failed') {
      // A claim can go out as several relayer batches, so a later batch can
      // fail after an earlier one redeemed its positions. Any refetch can
      // write the cache back before the API catches up, so dropping it is not
      // enough: flag the account and make the retry read positions itself.
      this.claimablePositionsToRefetch.add(address.toLowerCase());
      this.getPositions({ address, claimable: true }).catch(() => undefined);
    }

    if (type === 'withdraw' && isTerminal) {
      this.clearWithdrawTransaction();
    }

    if (isTerminal) {
      this.chunkedClaimTransactionIds.delete(transactionMeta.id);
    }

    if (status === 'confirmed') {
      this.getBalance({ address }).catch(() => undefined);
    }
  }

  /** Remove confirmed sweep IDs from this account before refreshing its claimable list. */
  private async sweepClaimLosers(
    address: string,
    positions: PredictPosition[],
  ): Promise<void> {
    // Transaction status updates already normalize the sender address.
    if (this.claimLoserSweepsInFlight.has(address)) {
      const queued =
        this.queuedClaimLosers.get(address) ??
        new Map<string, PredictPosition>();
      positions.forEach((position) => queued.set(position.id, position));
      this.queuedClaimLosers.set(address, queued);
      return;
    }

    this.claimLoserSweepsInFlight.add(address);
    let sweptIds: string[] | undefined;
    try {
      sweptIds = await this.provider.sweepClaimLosers?.({
        positions,
        signer: this.getSigner(address),
      });
      if (!sweptIds?.length) {
        return;
      }

      const sweptIdSet = new Set(sweptIds);
      const addressKey = this.findClaimablePositionsAddress(address);
      if (addressKey) {
        this.update((state) => {
          state.claimablePositions[addressKey] = state.claimablePositions[
            addressKey
          ].filter(({ id }) => !sweptIdSet.has(id));
        });
      }
      await this.getPositions({ address, claimable: true });
    } finally {
      this.claimLoserSweepsInFlight.delete(address);
      const queued = this.queuedClaimLosers.get(address);
      if (queued?.size) {
        this.queuedClaimLosers.delete(address);
        const sweptIdSet = new Set(sweptIds ?? []);
        const remaining = [...queued.values()].filter(
          ({ id }) => !sweptIdSet.has(id),
        );
        if (remaining.length) {
          this.sweepClaimLosers(address, remaining).catch(() => undefined);
        }
      }
    }
  }

  private isPendingDepositTransaction(
    transactionMeta: TransactionMeta,
  ): boolean {
    const { batchId, txParams } = transactionMeta;
    const normalizedFrom = txParams.from?.toLowerCase();

    return Object.entries(this.state.pendingDeposits).some(
      ([address, pendingValue]) => {
        const addressMatch =
          !normalizedFrom || address.toLowerCase() === normalizedFrom;
        if (!addressMatch) {
          return false;
        }

        // Before addTransactionBatch resolves, pendingDeposits stores 'pending'
        // as a placeholder. At that point the transactionMeta may not yet have a
        // batchId, so we match any pending deposit for the same sender.
        if (pendingValue === 'pending') {
          return true;
        }

        // Once the real batchId is stored, require an exact match.
        return Boolean(batchId) && pendingValue === batchId;
      },
    );
  }

  private getClaimAmountByAddress(address: string): number {
    return this.getClaimablePositionsByAddress(address)
      .filter(isActionableClaimablePosition)
      .reduce((sum, position) => sum + position.currentValue, 0);
  }

  private getClaimAmountFromReceipt(
    logs: TransactionReceiptLog[] | undefined,
  ): number | undefined {
    if (!logs?.length) {
      return undefined;
    }

    let ctfPayoutRaw = 0n;
    let pUsdMintRaw = 0n;
    let legacySweepRaw = 0n;
    let hasCtfPayout = false;
    let hasPUsdMint = false;

    for (const log of logs) {
      const logAddress = log.address?.toLowerCase();
      const topics = this.normalizeLogTopics(log.topics);
      if (!topics || !log.data) {
        continue;
      }

      if (logAddress === MATIC_CONTRACTS_V2.conditionalTokens.toLowerCase()) {
        // CTF-protocol claims emit PayoutRedemption from the ConditionalTokens
        // contract.
        try {
          const parsedLog = PAYOUT_REDEMPTION_INTERFACE.parseLog({
            topics,
            data: log.data,
          });
          const payout = parsedLog.args.payout?.toString();

          if (payout === undefined) {
            continue;
          }

          ctfPayoutRaw += BigInt(payout);
          hasCtfPayout = true;
        } catch (_error) {
          continue;
        }
      } else if (logAddress === MATIC_CONTRACTS_V2.collateral.toLowerCase()) {
        // Positions-protocol (v2) redemption mints collateral and emits no
        // CTF event, so read the payout from collateral ERC20 `Transfer`
        // logs sourced by the zero address. The token filter keeps
        // ERC721-shaped `Transfer` events (identical signature) from other
        // contracts out of the sum.
        try {
          const parsedLog = TRANSFER_EVENT_INTERFACE.parseLog({
            topics,
            data: log.data,
          });
          const from = parsedLog.args.from?.toString()?.toLowerCase();
          const value = parsedLog.args.value?.toString();

          if (!from || value === undefined || from !== ZERO_ADDRESS) {
            continue;
          }

          pUsdMintRaw += BigInt(value);
          hasPUsdMint = true;
        } catch (_error) {
          continue;
        }
      } else if (logAddress === USDC_E_ADDRESS.toLowerCase()) {
        try {
          const parsedLog = TRANSFER_EVENT_INTERFACE.parseLog({
            topics,
            data: log.data,
          });
          const to = parsedLog.args.to?.toString()?.toLowerCase();
          const value = parsedLog.args.value?.toString();

          if (
            !to ||
            value === undefined ||
            to !== COLLATERAL_ONRAMP_ADDRESS.toLowerCase()
          ) {
            continue;
          }

          legacySweepRaw += BigInt(value);
        } catch (_error) {
          continue;
        }
      }
    }

    // Claim batches can wrap legacy USDC.e before redemption. Remove that
    // maintenance mint before using the remaining pUSD mint as settlement.
    const claimPUsdMintRaw =
      pUsdMintRaw > legacySweepRaw ? pUsdMintRaw - legacySweepRaw : 0n;

    // In a mixed claim, the settlement mint already includes the CTF
    // redemption. Adding both event totals would count the CTF leg twice.
    if (hasPUsdMint && claimPUsdMintRaw > 0n) {
      return parseFloat(
        formatUnits(claimPUsdMintRaw.toString(), COLLATERAL_TOKEN_DECIMALS),
      );
    }

    if (hasCtfPayout) {
      return parseFloat(
        formatUnits(ctfPayoutRaw.toString(), COLLATERAL_TOKEN_DECIMALS),
      );
    }

    return undefined;
  }

  private getClaimAmountFromSimulation(
    transactionMeta: TransactionMeta,
    {
      treatMissingRelevantTokenChangesAsZero = false,
    }: ClaimAmountFromSimulationOptions = {},
  ): number | undefined {
    const tokenBalanceChanges =
      transactionMeta.simulationData?.tokenBalanceChanges;

    if (!tokenBalanceChanges) {
      return undefined;
    }

    let hasRelevantTokenChange = false;

    const claimAmount = tokenBalanceChanges.reduce((sum, change) => {
      const address = change.address?.toLowerCase();

      if (
        change.isDecrease ||
        change.standard !== 'erc20' ||
        !address ||
        !PREDICT_CLAIM_COLLATERAL_ADDRESSES.has(address) ||
        typeof change.difference !== 'string'
      ) {
        return sum;
      }

      try {
        const difference = parseFloat(
          formatUnits(change.difference, COLLATERAL_TOKEN_DECIMALS),
        );
        hasRelevantTokenChange = true;
        return sum + difference;
      } catch (error) {
        DevLogger.log(
          'PredictController: Failed to parse claim simulation difference',
          {
            difference: change.difference,
            error: error instanceof Error ? error.message : 'Unknown error',
          },
        );
        return sum;
      }
    }, 0);

    if (hasRelevantTokenChange) {
      return claimAmount;
    }

    return treatMissingRelevantTokenChangesAsZero ? 0 : undefined;
  }

  private getActualClaimAmount(
    transactionMeta: TransactionMeta,
    options?: ClaimAmountFromSimulationOptions,
  ): number | undefined {
    const receiptAmount = this.getClaimAmountFromReceipt(
      transactionMeta.txReceipt?.logs as TransactionReceiptLog[] | undefined,
    );

    if (receiptAmount !== undefined) {
      return receiptAmount;
    }

    return this.getClaimAmountFromSimulation(transactionMeta, options);
  }

  private normalizeLogTopics(
    topics: string | string[] | undefined,
  ): string[] | undefined {
    if (!topics) {
      return undefined;
    }

    return Array.isArray(topics) ? topics : undefined;
  }

  private getTransactionAmount({
    type,
    status,
    transactionMeta,
    address,
  }: {
    type: PredictTransactionEventType;
    status: PredictTransactionEventStatus;
    transactionMeta: TransactionMeta;
    address: string;
  }): number | undefined {
    if (
      (type === 'deposit' || type === 'depositAndOrder') &&
      status === 'confirmed'
    ) {
      const totalFiat = Number(transactionMeta.metamaskPay?.totalFiat ?? 0);
      const bridgeFeeFiat = Number(
        transactionMeta.metamaskPay?.bridgeFeeFiat ?? 0,
      );
      const networkFeeFiat = Number(
        transactionMeta.metamaskPay?.networkFeeFiat ?? 0,
      );

      const values = [totalFiat, bridgeFeeFiat, networkFeeFiat];
      if (values.some((value) => Number.isNaN(value))) {
        return undefined;
      }

      return Math.max(totalFiat - bridgeFeeFiat - networkFeeFiat, 0);
    }

    if (type === 'claim') {
      // A chunked claim's receipt only covers the final batch, so read the
      // positions it redeemed instead of a fraction of the payout.
      if (
        status === 'confirmed' &&
        this.chunkedClaimTransactionIds.has(transactionMeta.id)
      ) {
        return this.getClaimAmountByAddress(address);
      }

      const actualClaimAmount = this.getActualClaimAmount(transactionMeta, {
        treatMissingRelevantTokenChangesAsZero: status === 'confirmed',
      });

      if (status === 'confirmed') {
        return actualClaimAmount ?? 0;
      }

      return actualClaimAmount ?? this.getClaimAmountByAddress(address);
    }

    if (type === 'withdraw' && status === 'confirmed') {
      const stateAmount = this.state.withdrawTransaction?.amount;
      if (typeof stateAmount === 'number' && !Number.isNaN(stateAmount)) {
        return stateAmount;
      }

      const receivingAmount = Number(
        transactionMeta.assetsFiatValues?.receiving,
      );
      return Number.isNaN(receivingAmount) ? undefined : receivingAmount;
    }

    return undefined;
  }

  private static readonly transactionTypeMap: Partial<
    Record<TransactionType, PredictTransactionEventType>
  > = {
    [TransactionType.predictDeposit]: 'deposit',
    [TransactionType.predictDepositAndOrder]: 'depositAndOrder',
    [TransactionType.predictClaim]: 'claim',
    [TransactionType.predictWithdraw]: 'withdraw',
  };

  private static readonly transactionStatusMap: Partial<
    Record<TransactionStatus, PredictTransactionEventStatus>
  > = {
    [TransactionStatus.approved]: 'approved',
    [TransactionStatus.confirmed]: 'confirmed',
    [TransactionStatus.failed]: 'failed',
    [TransactionStatus.rejected]: 'rejected',
  };

  private mapTransactionTypeToPredictTransactionEventType(
    transactionType: TransactionType,
  ): PredictTransactionEventType | null {
    return PredictController.transactionTypeMap[transactionType] ?? null;
  }

  private mapTransactionStatusToPredictTransactionEventStatus(
    transactionStatus: TransactionStatus,
  ): PredictTransactionEventStatus | null {
    return PredictController.transactionStatusMap[transactionStatus] ?? null;
  }

  public async getAccountState(
    params: GetAccountStateParams = {},
  ): Promise<AccountState> {
    return withTrace(
      this.traceable,
      {
        method: 'getAccountState',
        trace: {
          name: TraceName.PredictGetAccountState,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: { providerId: POLYMARKET_PROVIDER_ID },
        updateErrorState: false,
      },
      async () => {
        const selectedAddress = this.getSigner().address;
        return this.provider.getAccountState({
          ...params,
          ownerAddress: selectedAddress,
        });
      },
    );
  }

  public async getBalance(params: GetBalanceParams): Promise<number> {
    const address = params.address ?? this.requireEvmAccountAddress();
    let wasCached = false;

    return withTrace(
      this.traceable,
      {
        method: 'getBalance',
        trace: {
          name: TraceName.PredictGetBalance,
          op: TraceOperation.PredictDataFetch,
          tags: {
            feature: PREDICT_CONSTANTS.FEATURE_NAME,
            providerId: POLYMARKET_PROVIDER_ID,
          },
        },
        errorContext: { providerId: POLYMARKET_PROVIDER_ID },
        updateErrorState: false,
        traceData: () => ({ cached: wasCached }),
        onSuccess: (balance) => {
          if (wasCached || !Number.isFinite(balance)) {
            return;
          }

          this.update((state) => {
            state.balances[address] = {
              balance,
              validUntil: Date.now() + 1000,
            };
          });
        },
      },
      async () => {
        const cachedBalance = this.state.balances[address];
        if (
          cachedBalance &&
          cachedBalance.validUntil > Date.now() &&
          Number.isFinite(cachedBalance.balance)
        ) {
          wasCached = true;
          return cachedBalance.balance;
        }

        await this.invalidateQueryCache(this.provider.chainId);
        const balance = await withTimeout(
          this.provider.getBalance({ ...params, address }),
          PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS,
          `Predict balance request timed out after ${PREDICT_PORTFOLIO_REQUEST_TIMEOUT_MS}ms`,
        );

        if (!Number.isFinite(balance)) {
          throw new Error(
            `Invalid Predict balance returned by provider: ${balance}`,
          );
        }

        return balance;
      },
    );
  }

  /**
   * Checks whether the gas station can pay a withdraw of `amountRaw` in pUSD.
   *
   * The withdraw confirmation simulates an unsigned `pUSD.transfer` from the
   * EOA, which holds no pUSD, so its gas fee token list is always empty before
   * `beforeSign` swaps in the Safe call. This quotes gas fee tokens for the
   * real Safe call instead. Deposit-wallet withdraws always return `true`
   * because the relayer pays their gas.
   *
   * @param params - The parameters.
   * @param params.address - The EOA that owns the Predict account.
   * @param params.amountRaw - The pUSD amount to withdraw, in raw units.
   * @returns `true` when pUSD can pay the withdraw gas.
   */
  public async isWithdrawGasFeeTokenAvailable({
    address,
    amountRaw,
  }: {
    address: string;
    amountRaw: string;
  }): Promise<boolean> {
    const simulation = await this.provider.getWithdrawSimulation?.({
      amountRaw: BigInt(amountRaw),
      signer: this.getSigner(address),
    });

    if (!simulation) {
      return true;
    }

    const gasFeeTokens = await this.messenger.call(
      'TransactionController:getGasFeeTokens',
      simulation,
    );
    const gasFeeToken = MATIC_CONTRACTS_V2.collateral.toLowerCase();

    return gasFeeTokens.some(
      (token) => token.tokenAddress.toLowerCase() === gasFeeToken,
    );
  }

  public async prepareWithdraw(
    _params: PrepareWithdrawParams = {},
  ): Promise<Result<string>> {
    let submittedBatchId: string | undefined;

    try {
      const provider = this.provider;

      const signer = this.getSigner();

      const { chainId, transaction, predictAddress } =
        await provider.prepareWithdraw({
          signer,
        });

      const accountState = await provider.getAccountState({
        ownerAddress: signer.address,
      });

      const isDepositWallet = accountState.walletType === 'deposit-wallet';

      const gasFeeToken = isDepositWallet
        ? undefined
        : (MATIC_CONTRACTS_V2.collateral as Hex);

      this.update((state) => {
        state.withdrawTransaction = {
          chainId: hexToNumber(chainId),
          status: PredictWithdrawStatus.IDLE,
          providerId: POLYMARKET_PROVIDER_ID,
          predictAddress: predictAddress as Hex,
          transactionId: '',
          amount: 0,
        };
      });

      const batchId = await this.submitPredictTransactionBatch({
        params: {
          from: signer.address as Hex,
          origin: ORIGIN_METAMASK,
          isInternal: true,
          networkClientId: this.messenger.call(
            'NetworkController:findNetworkClientIdByChainId',
            chainId,
          ),
          disableHook: true,
          disableSequential: true,
          requireApproval: true,
          transactions: [transaction],
          gasFeeToken,
        },
        missingBatchIdError:
          'Failed to get batch ID from transaction submission',
      });
      submittedBatchId = batchId;

      this.update((state) => {
        if (state.withdrawTransaction) {
          state.withdrawTransaction.transactionId = batchId;
        }
      });

      return {
        success: true,
        response: batchId,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : PREDICT_ERROR_CODES.WITHDRAW_FAILED;

      const e = ensureError(error);

      if (submittedBatchId !== undefined) {
        // Keep `withdrawTransaction` (the terminal-status handler clears it)
        // and report success so a local bookkeeping error does not surface a
        // false failure for the in-flight withdraw.
        this.logPostSubmissionBookkeepingError('prepareWithdraw', e);
        return {
          success: true,
          response: submittedBatchId,
        };
      }

      const isUserCancelled = this.trackFlowSubmissionFailureMetric({
        transactionType:
          PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_WITHDRAW,
        error,
      });

      if (isUserCancelled) {
        // ignore error, as the user cancelled the tx
        return {
          success: true,
          response: 'User cancelled transaction',
        };
      }

      // Update error state for Sentry integration
      this.update((state) => {
        state.lastError = errorMessage;
        state.lastUpdateTimestamp = Date.now();
        state.withdrawTransaction = null; // Clear any partial withdraw transaction
      });

      // Log error for debugging and future Sentry integration
      DevLogger.log('PredictController: Prepare withdraw failed', {
        error: errorMessage,
        errorDetails: error instanceof Error ? error.stack : undefined,
        timestamp: new Date().toISOString(),
        providerId: POLYMARKET_PROVIDER_ID,
      });

      Logger.error(
        ensureError(error),
        this.getErrorContext('prepareWithdraw', {
          providerId: POLYMARKET_PROVIDER_ID,
        }),
      );

      throw new Error(errorMessage);
    }
  }

  public async beforePublish(request: {
    transactionMeta: TransactionMeta;
  }): Promise<boolean> {
    return this.provider.beforePublishDepositWalletDeposit({
      transactionMeta: request.transactionMeta,
      getSigner: (address?: string) => this.getSigner(address),
    });
  }

  private findPendingClaimAddress(address: string): string | undefined {
    const normalizedAddress = address.toLowerCase();
    return Object.keys(this.state.pendingClaims).find(
      (addressKey) => addressKey.toLowerCase() === normalizedAddress,
    );
  }

  /**
   * `claimablePositions` is keyed by whichever casing first wrote it
   * (checksummed signer address or lowercased `txParams.from`). Every read
   * and write goes through this lookup so one account never ends up with two
   * entries that the footer and the claim flow disagree on (PRED-1321).
   */
  private findClaimablePositionsAddress(address: string): string | undefined {
    const normalizedAddress = address.toLowerCase();
    return Object.keys(this.state.claimablePositions).find(
      (addressKey) => addressKey.toLowerCase() === normalizedAddress,
    );
  }

  private getClaimablePositionsByAddress(address: string): PredictPosition[] {
    const matchedAddress = this.findClaimablePositionsAddress(address);
    return matchedAddress
      ? (this.state.claimablePositions[matchedAddress] ?? [])
      : [];
  }

  private getPendingClaimContext(transactionMeta: TransactionMeta):
    | {
        senderAddress: string;
        matchedAddress: string;
        pendingValue: string;
        positions: PredictPosition[];
        signer: Signer;
      }
    | undefined {
    const isClaim = transactionMeta.nestedTransactions?.some(
      (tx) => tx.type === TransactionType.predictClaim,
    );

    if (!isClaim) {
      return undefined;
    }

    const senderAddress = transactionMeta.txParams.from as string | undefined;
    if (!senderAddress) {
      return undefined;
    }

    const matchedAddress = this.findPendingClaimAddress(senderAddress);

    if (!matchedAddress) {
      return undefined;
    }

    const pendingValue = this.state.pendingClaims[matchedAddress];

    if (
      pendingValue !== 'pending' &&
      transactionMeta.batchId &&
      pendingValue !== transactionMeta.batchId
    ) {
      throw new Error('Pending claim batch does not match transaction batch');
    }

    const claimablePositions =
      this.getClaimablePositionsByAddress(matchedAddress);
    if (claimablePositions.length === 0) {
      throw new Error('No claimable positions found for pending claim');
    }

    return {
      senderAddress,
      matchedAddress,
      pendingValue,
      positions: [...claimablePositions],
      signer: this.getSigner(senderAddress),
    };
  }

  private async beforeSignWithdrawIfNeeded(request: {
    transactionMeta: TransactionMeta;
  }): Promise<
    | {
        updateTransaction?: (transaction: TransactionMeta) => void;
      }
    | undefined
  > {
    const activeWithdrawTransaction = this.state.withdrawTransaction;

    if (!activeWithdrawTransaction) {
      return;
    }

    if (
      activeWithdrawTransaction.transactionId &&
      request.transactionMeta.id !== activeWithdrawTransaction.transactionId
    ) {
      // MetaMask Pay creates a follow-up transaction after the original withdraw
      // is signed. Only the active withdraw transaction should be signed here.
      return;
    }

    const withdrawTransaction =
      request.transactionMeta?.nestedTransactions?.find(
        (tx) => tx.type === TransactionType.predictWithdraw,
      );

    if (!withdrawTransaction) {
      return;
    }

    const provider = this.provider;

    if (!provider.signWithdraw) {
      return;
    }

    const signer = this.getSigner(request.transactionMeta.txParams.from);
    const withdrawDataPrefix = withdrawTransaction.data?.slice(0, 10);

    if (
      withdrawDataPrefix?.toLowerCase() !== ERC20_TRANSFER_FUNCTION_SELECTOR
    ) {
      // signWithdraw expects the original ERC20 transfer calldata. Pay-created
      // batches may already contain signed Safe calldata and should pass through.
      return;
    }

    const accountState = await provider.getAccountState({
      ownerAddress: signer.address,
    });
    const chainId = activeWithdrawTransaction.chainId;

    if (accountState.walletType === 'safe') {
      // Invalidate query cache to avoid using a stale Safe nonce.
      await this.invalidateQueryCache(chainId);
    }

    const { callData, amount, walletType } = await provider.signWithdraw({
      callData: withdrawTransaction?.data as Hex,
      signer,
    });

    if (walletType === 'deposit-wallet') {
      this.update((state) => {
        if (state.withdrawTransaction) {
          state.withdrawTransaction.amount = amount;
          state.withdrawTransaction.status = PredictWithdrawStatus.PENDING;
        }
      });

      return {
        updateTransaction: (transaction: TransactionMeta) => {
          transaction.assetsFiatValues = {
            ...transaction.assetsFiatValues,
            receiving: String(amount),
          };
        },
      };
    }

    const networkClientId = this.messenger.call(
      'NetworkController:findNetworkClientIdByChainId',
      numberToHex(chainId),
    );

    const newParams = {
      ...withdrawTransaction,
      from: request.transactionMeta.txParams.from,
      data: callData,
      to: activeWithdrawTransaction.predictAddress as Hex,
    };

    let updatedGas: Hex;
    try {
      const estimateResult = await this.messenger.call(
        'TransactionController:estimateGas',
        newParams,
        networkClientId,
      );
      updatedGas = estimateResult.gas as Hex;
    } catch (error) {
      // Fail the withdraw before signing. Returning without the swap would
      // leave the EOA `pUSD.transfer`, which the EOA can't fund, and swapping
      // without a new estimate would broadcast the Safe call with a gas limit
      // that was never estimated for it.
      DevLogger.log('PredictController: Gas estimation failed in beforeSign', {
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      });
      Logger.error(
        ensureError(error),
        this.getErrorContext('beforeSignWithdrawIfNeeded', {
          operation: 'estimate_withdraw_gas',
          transactionId: request.transactionMeta.id,
        }),
      );
      this.update((state) => {
        if (state.withdrawTransaction) {
          state.withdrawTransaction.status = PredictWithdrawStatus.ERROR;
        }
      });

      throw error;
    }

    this.update((state) => {
      if (state.withdrawTransaction) {
        state.withdrawTransaction.amount = amount;
        state.withdrawTransaction.status = PredictWithdrawStatus.PENDING;
      }
    });

    return {
      updateTransaction: (transaction: TransactionMeta) => {
        transaction.txParams.data = callData;
        transaction.txParams.to =
          activeWithdrawTransaction.predictAddress as Hex;
        transaction.assetsFiatValues = {
          ...transaction.assetsFiatValues,
          receiving: String(amount),
        };
        transaction.txParams.gas = updatedGas;
        // Keep the legacy field synchronized for existing transaction consumers.
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        transaction.txParams.gasLimit = updatedGas;
      },
    };
  }

  public async beforeSign(request: {
    transactionMeta: TransactionMeta;
  }): Promise<
    | {
        updateTransaction?: (transaction: TransactionMeta) => void;
      }
    | undefined
  > {
    const withdrawResult = await this.beforeSignWithdrawIfNeeded(request);
    if (withdrawResult) {
      return withdrawResult;
    }

    const claimContext = this.getPendingClaimContext(request.transactionMeta);
    if (!claimContext) {
      return undefined;
    }

    return this.provider.beforeSignClaim?.({
      transactionMeta: request.transactionMeta,
      signer: claimContext.signer,
      positions: claimContext.positions,
    });
  }

  public async publish(request: {
    transactionMeta: TransactionMeta;
  }): Promise<{ transactionHash?: string }> {
    const claimContext = this.getPendingClaimContext(request.transactionMeta);

    if (!claimContext) {
      return { transactionHash: undefined };
    }

    if (!this.provider.publishClaim) {
      return { transactionHash: undefined };
    }

    const result = await this.provider.publishClaim({
      transactionMeta: request.transactionMeta,
      signer: claimContext.signer,
      positions: claimContext.positions,
    });

    if ((result.batchCount ?? 0) > 1) {
      this.chunkedClaimTransactionIds.add(request.transactionMeta.id);
    }

    return { transactionHash: result.transactionHash };
  }

  public clearWithdrawTransaction(): void {
    this.update((state) => {
      state.withdrawTransaction = null;
    });
  }
}

export type {
  PredictControllerBeforePublishAction,
  PredictControllerBeforeSignAction,
  PredictControllerClaimWithConfirmationAction,
  PredictControllerClearActiveOrderAction,
  PredictControllerClearActiveOrderTransactionIdAction,
  PredictControllerClearOrderErrorAction,
  PredictControllerClearPendingDepositAction,
  PredictControllerClearWithdrawTransactionAction,
  PredictControllerConfirmClaimAction,
  PredictControllerDepositWithConfirmationAction,
  PredictControllerGetAccountStateAction,
  PredictControllerGetActivityAction,
  PredictControllerGetBalanceAction,
  PredictControllerGetConnectionStatusAction,
  PredictControllerGetMarketAction,
  PredictControllerGetMarketsAction,
  PredictControllerGetPositionsAction,
  PredictControllerGetPriceHistoryAction,
  PredictControllerGetPricesAction,
  PredictControllerGetUnrealizedPnLAction,
  PredictControllerInitPayWithAnyTokenAction,
  PredictControllerOnPlaceOrderSuccessAction,
  PredictControllerPlaceOrderAction,
  PredictControllerPrepareWithdrawAction,
  PredictControllerPreviewOrderAction,
  PredictControllerPublishAction,
  PredictControllerRefreshEligibilityAction,
  PredictControllerSelectPaymentTokenAction,
  PredictControllerSetSelectedPaymentTokenAction,
  PredictControllerSubscribeToGameUpdatesAction,
  PredictControllerSubscribeToMarketPricesAction,
  PredictControllerTrackActivityViewedAction,
  PredictControllerTrackBannerActionAction,
  PredictControllerTrackFeedViewedAction,
  PredictControllerTrackGeoBlockTriggeredAction,
  PredictControllerTrackMarketDetailsOpenedAction,
  PredictControllerTrackPositionViewedAction,
  PredictControllerTrackPredictOrderEventAction,
  PredictControllerTrackSearchInteractedAction,
  PredictControllerTrackShareActionAction,
} from './PredictController-method-action-types';
