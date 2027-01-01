import { AppState } from 'react-native';
import {
  addEventListener as netInfoAddEventListener,
  type NetInfoState,
} from '@react-native-community/netinfo';
import { setMeasurement } from '@sentry/react-native';
import BackgroundTimer from 'react-native-background-timer';
import performance from 'react-native-performance';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../core/Engine';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import { store } from '../../../../store';
import Device from '../../../../util/device';
import {
  trace,
  endTrace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import {
  startPerpsCufTrace,
  endPerpsCufTrace,
  endPerpsCufTraceAfter,
  watchPerpsCufAnyPositions,
  clearPendingPerpsCufTraces,
} from '../utils/perpsCufTrace';
import {
  PERPS_CUF_TAG,
  PERPS_CUF_END_REASON,
  PERPS_CUF_STREAM_TIMEOUT_MS,
} from '../constants/perpsCufTags';
import Logger from '../../../../util/Logger';
import {
  ChaseOrderSuspensionError,
  PERPS_CONSTANTS,
  PERFORMANCE_CONFIG,
  PerpsMeasurementName,
  PERPS_ERROR_CODES,
  wait,
  TradingReadinessCache,
  withPerpsConnectionAttemptContext,
  type ReconnectOptions,
} from '@metamask/perps-controller';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  PERPS_DISK_CACHE_MARKETS,
  PERPS_DISK_CACHE_USER_DATA,
  CHASE_ORDER_UI_CONFIG,
  PERPS_CONNECTION_SOURCE,
} from '../constants/perpsConfig';
import { reportSuspendedChaseOrders } from './ChaseOrderSuspensionEvents';
import {
  reportChaseOrderStoreReconciliation,
  type ChaseOrderRouteIdentity,
} from './ChaseOrderStoreReconciliationEvents';
import { getStreamManagerInstance } from '../providers/PerpsStreamManager';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectHip3ConfigVersion } from '../selectors/featureFlags';
import { ensureError } from '../../../../util/errorUtils';
import {
  getActivePerpsLoadingSessionTraceData,
  markPerpsLoadingSessionConnectionValidated,
  setPerpsLoadingSessionLifecycle,
} from '../utils/perpsLoadingSession';
import { getPerpsLifecycleContext } from '../utils/perpsLifecycleContext';
import { buildPerpsMarketContextKey } from '../utils/perpsMarketContext';

interface ConnectOptions {
  source?: string;
  suppressError?: boolean;
  preserveCaches?: boolean;
}

interface PendingReconnectRequest {
  userContextKey: string;
  force: boolean;
}

const MAX_SERIALIZED_RECONNECT_ATTEMPTS = 3;
const PROVIDER_SETTLE_POLL_MS = 50;

function logPerpsConnectionProof(
  stage: string,
  data: Record<string, string | number | boolean> = {},
): void {
  DevLogger.log(
    `[PerpsConnectionProof] ${JSON.stringify({
      stage,
      monotonic_ms: Number(performance.now().toFixed(3)),
      ...data,
    })}`,
  );
}

/**
 * Singleton manager for Perps connection state
 * This ensures that both PerpsScreenStack and PerpsModalStack
 * share the same connection state and lifecycle
 */
class PerpsConnectionManagerClass {
  private static instance: PerpsConnectionManagerClass;
  private isConnected = false;
  private isConnecting = false;
  private isInitialized = false;
  private initializedMarketContextKey: string | null = null;
  private initializedConnectionGeneration: number | null = null;
  private readonly initializedMarketContextListeners = new Set<() => void>();
  private connectionGeneration = 0;
  private readonly connectionGenerationListeners = new Set<() => void>();
  private initializedUserContextKey: string | null = null;
  private initializedChaseRouteIdentity: ChaseOrderRouteIdentity | null = null;
  private readonly initializedUserContextListeners = new Set<() => void>();
  private isDisconnecting = false;
  private error: string | null = null;
  private connectionRefCount = 0;
  private initPromise: Promise<void> | null = null;
  private initializationGeneration = 0;
  private initializationTraceId: string | null = null;
  private disconnectPromise: Promise<void> | null = null;
  private ensureConnectedPromise: Promise<void> | null = null;
  private hasPreloaded = false;
  private isPreloading = false;
  private isPricePrewarmEnabled = true;
  private isMarketDataPrewarmEnabled = true;
  private prewarmCleanups: (() => void)[] = [];
  private unsubscribeFromStore: (() => void) | null = null;
  private previousAddress: string | undefined;
  private previousPerpsNetwork: 'mainnet' | 'testnet' | undefined;
  private previousProvider: string | undefined;
  private previousHip3Version: number = 0;
  private gracePeriodTimer: number | null = null;
  private isInGracePeriod = false;
  private isGracePeriodInert = false;
  // Released without a grace period, and not held again since.
  private isAbandoned = false;
  // From the start of a controller init until the next controller disconnect.
  private isControllerOpen = false;
  private readonly providerReads = new Set<Promise<unknown>>();
  private releaseCount = 0;
  private pendingReconnectPromise: Promise<void> | null = null;
  private pendingReconnectRequest: PendingReconnectRequest | null = null;
  private connectionTimeoutRef: ReturnType<typeof setTimeout> | null = null;
  private stateChangeDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingSkipMarketNotify = false;
  private pendingConnectionGenerationAdvanced = false;
  private netInfoUnsubscribe: (() => void) | null = null;
  private wasOffline = false;
  private networkRestoreRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private networkRestoreRetryCount = 0;
  private contextChangePreparationPromise: Promise<void> | null = null;
  private isContextChangePrepared = false;

  private constructor() {
    // Private constructor to enforce singleton pattern
    // Monitoring will be set up on first connect
  }

  private getSelectedMarketContextKey(): string {
    const state = store.getState();
    return buildPerpsMarketContextKey(
      selectPerpsNetwork(state),
      selectPerpsProvider(state),
      selectHip3ConfigVersion(state),
    );
  }

  private getSelectedUserContextKey(): string {
    const state = store.getState();
    const address =
      selectSelectedInternalAccountByScope(state)(
        'eip155:1',
      )?.address.toLowerCase() ?? '';
    return `${this.getSelectedMarketContextKey()}|${address}`;
  }

  private getChaseOrderRouteIdentity(): ChaseOrderRouteIdentity {
    const state = store.getState();
    return {
      account:
        selectSelectedInternalAccountByScope(state)(
          'eip155:1',
        )?.address.toLowerCase() ?? '',
      provider: selectPerpsProvider(state) ?? '',
      network: selectPerpsNetwork(state) ?? '',
    };
  }

  private prepareForContextChange(): Promise<void> {
    if (this.isContextChangePrepared) {
      return Promise.resolve();
    }
    if (this.contextChangePreparationPromise) {
      return this.contextChangePreparationPromise;
    }
    const preparation = (async () => {
      const routeIdentity =
        this.initializedChaseRouteIdentity ?? this.getChaseOrderRouteIdentity();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeoutError = new Error('Chase context suspension timed out');
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(timeoutError),
          CHASE_ORDER_UI_CONFIG.BackgroundSuspensionTimeoutMs,
        );
      });
      let suspension = Engine.context.PerpsController.suspendChaseOrders();
      const reportLateSuccess = (pending: typeof suspension) => {
        pending
          .then((orders) => {
            reportSuspendedChaseOrders(orders);
            reportChaseOrderStoreReconciliation({
              orders,
              route: routeIdentity,
            });
          })
          .catch((error) => {
            if (error instanceof ChaseOrderSuspensionError) {
              reportSuspendedChaseOrders(error.suspendedOrders);
              reportChaseOrderStoreReconciliation({
                orders: error.suspendedOrders,
                route: routeIdentity,
              });
            }
            Logger.error(
              ensureError(
                error,
                'PerpsConnectionManager.lateContextSuspension',
              ),
              {
                tags: {
                  feature: PERPS_CONSTANTS.FeatureName,
                  component: 'PerpsConnectionManager',
                  action: 'late_chase_context_suspension',
                },
                context: {
                  name: 'PerpsConnectionManager.lateContextSuspension',
                  data: {
                    partialCount:
                      error instanceof ChaseOrderSuspensionError
                        ? error.suspendedOrders.length
                        : 0,
                  },
                },
              },
            );
          });
      };
      try {
        try {
          const orders = await Promise.race([suspension, timeout]);
          reportSuspendedChaseOrders(orders);
        } catch (error) {
          if (!(error instanceof ChaseOrderSuspensionError)) {
            if (error === timeoutError) reportLateSuccess(suspension);
            throw error;
          }
          reportSuspendedChaseOrders(error.suspendedOrders);
          suspension = Engine.context.PerpsController.suspendChaseOrders();
          try {
            const retryOrders = await Promise.race([suspension, timeout]);
            reportSuspendedChaseOrders(retryOrders);
          } catch (retryError) {
            if (retryError === timeoutError) reportLateSuccess(suspension);
            const retryPartialOrders =
              retryError instanceof ChaseOrderSuspensionError
                ? retryError.suspendedOrders
                : [];
            reportSuspendedChaseOrders(retryPartialOrders);
            const suspendedOrders = [
              ...new Map(
                [...error.suspendedOrders, ...retryPartialOrders].map(
                  (order) => [order.handle, order],
                ),
              ).values(),
            ];
            throw new ChaseOrderSuspensionError({
              suspendedOrders,
              failures:
                retryError instanceof ChaseOrderSuspensionError
                  ? retryError.failures
                  : error.failures.map((failure) => ({
                      ...failure,
                      reason: retryError,
                    })),
            });
          }
        }
        this.isContextChangePrepared = true;
      } finally {
        if (timer) clearTimeout(timer);
      }
    })().finally(() => {
      if (this.contextChangePreparationPromise === preparation) {
        this.contextChangePreparationPromise = null;
      }
    });
    this.contextChangePreparationPromise = preparation;
    return preparation;
  }

  async runWithContextChangePreparation<TResult>(
    transition: () => Promise<TResult>,
  ): Promise<TResult> {
    await this.prepareForContextChange();
    try {
      return await transition();
    } finally {
      this.isContextChangePrepared = false;
    }
  }

  private setInitializedUserContextKey(key: string | null): void {
    if (this.initializedUserContextKey === key) {
      return;
    }
    this.initializedUserContextKey = key;
    if (key !== null) {
      this.initializedChaseRouteIdentity = this.getChaseOrderRouteIdentity();
    }
    this.initializedUserContextListeners.forEach((listener) => listener());
  }

  private setInitializedMarketContextKey(key: string | null): void {
    if (key === null) {
      this.setInitializedUserContextKey(null);
    }
    const initializedGeneration =
      key === null ? null : this.connectionGeneration;
    if (
      this.initializedMarketContextKey === key &&
      this.initializedConnectionGeneration === initializedGeneration
    ) {
      return;
    }
    this.initializedMarketContextKey = key;
    this.initializedConnectionGeneration = initializedGeneration;
    this.initializedMarketContextListeners.forEach((listener) => listener());
  }

  private advanceConnectionGeneration(): void {
    this.connectionGeneration += 1;
    this.connectionGenerationListeners.forEach((listener) => listener());
  }

  /**
   * Set up monitoring for account and network changes
   */
  private setupStateMonitoring(): void {
    // Only set up if not already monitoring
    if (this.unsubscribeFromStore) {
      return;
    }

    // Get initial values
    const state = store.getState();
    const selectedEvmAccount =
      selectSelectedInternalAccountByScope(state)('eip155:1');
    this.previousAddress = selectedEvmAccount?.address;
    this.previousPerpsNetwork = selectPerpsNetwork(state);
    this.previousProvider = selectPerpsProvider(state);
    this.previousHip3Version = selectHip3ConfigVersion(state);

    // Subscribe to Redux store changes
    this.unsubscribeFromStore = store.subscribe(() => {
      const currentState = store.getState();
      const currentEvmAccount =
        selectSelectedInternalAccountByScope(currentState)('eip155:1');
      const currentAddress = currentEvmAccount?.address;
      const currentPerpsNetwork = selectPerpsNetwork(currentState);
      const currentProvider = selectPerpsProvider(currentState);
      const currentHip3Version = selectHip3ConfigVersion(currentState);

      const hasAccountChanged =
        this.previousAddress !== undefined &&
        this.previousAddress !== currentAddress;
      const hasPerpsNetworkChanged =
        this.previousPerpsNetwork !== undefined &&
        this.previousPerpsNetwork !== currentPerpsNetwork;
      const hasProviderChanged =
        this.previousProvider !== undefined &&
        this.previousProvider !== currentProvider;
      const hasHip3Changed = this.previousHip3Version !== currentHip3Version;
      const accountOnly =
        hasAccountChanged &&
        !hasProviderChanged &&
        !hasPerpsNetworkChanged &&
        !hasHip3Changed;
      const hasContextChanged =
        hasAccountChanged ||
        hasPerpsNetworkChanged ||
        hasProviderChanged ||
        hasHip3Changed;

      if (
        hasContextChanged &&
        this.pendingReconnectPromise &&
        !this.isConnected
      ) {
        this.pendingReconnectRequest = {
          userContextKey: this.getSelectedUserContextKey(),
          force: true,
        };
      }

      // If account, network, provider, or HIP-3 config changed and we're connected, trigger reconnection
      if (hasContextChanged && this.isConnected) {
        const contextChangePreparation = this.prepareForContextChange();
        DevLogger.log(
          hasHip3Changed
            ? '[DEX:WHITELIST] PerpsConnectionManager: HIP-3 config version CHANGED - triggering reconnection'
            : hasProviderChanged
              ? 'PerpsConnectionManager: Provider CHANGED - triggering reconnection'
              : 'PerpsConnectionManager: State change detected',
          {
            accountChanged: hasAccountChanged,
            networkChanged: hasPerpsNetworkChanged,
            providerChanged: hasProviderChanged,
            hip3Changed: hasHip3Changed,
            previousAddress: this.previousAddress,
            currentAddress,
            previousNetwork: this.previousPerpsNetwork,
            currentNetwork: currentPerpsNetwork,
            previousProvider: this.previousProvider,
            currentProvider,
            previousHip3Version: this.previousHip3Version,
            currentHip3Version,
          },
        );
        logPerpsConnectionProof('context_change_detected', {
          account_changed: hasAccountChanged,
          network_changed: hasPerpsNetworkChanged,
          provider_changed: hasProviderChanged,
          hip3_changed: hasHip3Changed,
          connection_generation: this.connectionGeneration,
        });

        // Immediately clear ALL cached data to prevent old account data from showing
        const streamManager = getStreamManagerInstance();

        if (hasHip3Changed) {
          DevLogger.log(
            '[DEX:WHITELIST] PerpsConnectionManager: Clearing ALL caches due to HIP-3 config change',
          );
        }

        // Block cleared channels from subscribing to the old provider during
        // the reconnect debounce. Otherwise the provider can synchronously
        // replay its prior-account cache under the newly selected identity.
        // Existing global subscriptions stay mounted on account-only changes.
        this.isInitialized = false;
        this.setInitializedUserContextKey(null);

        // Account-only switches keep market data visible (it's global, not account-specific).
        // Provider/network/HIP-3 switches must flush stale market data immediately.
        // User-scoped data must reset on every account switch.
        streamManager.positions.clearCache();
        streamManager.orders.clearCache();
        streamManager.account.clearCache();
        streamManager.fills.clearCache();
        streamManager.marginLimits.clearCache();

        // Global market state is account-independent. Preserve it for an
        // account-only switch; provider/network/DEX changes invalidate it.
        if (!accountOnly) {
          this.advanceConnectionGeneration();
          this.pendingConnectionGenerationAdvanced = true;
          this.setInitializedMarketContextKey(null);
          streamManager.prices.clearCache();
          streamManager.marketData.clearCache();
          streamManager.oiCaps.clearCache();
          streamManager.topOfBook.clearCache();
          streamManager.focusedPrice.clearCache();
          streamManager.candles.clearCache();
        }

        // Reset throttle so the next data arrival persists immediately
        streamManager.resetDiskCacheThrottles();

        // Invalidate disk-persisted cold-start cache (fire-and-forget)
        if (accountOnly) {
          StorageWrapper.removeItem(PERPS_DISK_CACHE_USER_DATA).catch(
            () => undefined,
          );
        } else {
          StorageWrapper.removeItem(PERPS_DISK_CACHE_MARKETS).catch(
            () => undefined,
          );
          StorageWrapper.removeItem(PERPS_DISK_CACHE_USER_DATA).catch(
            () => undefined,
          );
        }

        // Store flag so performReconnection can thread it into the second clearCache call.
        // AND with current value when a debounce timer is pending so that any
        // non-account-only change within the window forces a full market reset.
        this.pendingSkipMarketNotify =
          this.stateChangeDebounceTimer !== null
            ? this.pendingSkipMarketNotify && accountOnly
            : accountOnly;

        // Debounce: coalesce rapid state changes (e.g. provider switch + network
        // toggle in the same tick) into a single reconnection attempt.
        if (this.stateChangeDebounceTimer !== null) {
          clearTimeout(this.stateChangeDebounceTimer);
        }
        this.stateChangeDebounceTimer = setTimeout(async () => {
          this.stateChangeDebounceTimer = null;
          try {
            await contextChangePreparation;
          } catch (error) {
            Logger.error(
              ensureError(
                error,
                'PerpsConnectionManager.accountContextPreparation',
              ),
              {
                tags: { feature: PERPS_CONSTANTS.FeatureName },
                context: {
                  name: 'PerpsConnectionManager.accountContextPreparation',
                  data: { recovery: 'continue_reconnect' },
                },
              },
            );
          }
          this.isContextChangePrepared = false;
          try {
            await this.reconnectWithNewContext();
          } catch (error) {
            Logger.error(
              ensureError(error, 'PerpsConnectionManager.setupStateMonitoring'),
              {
                tags: { feature: PERPS_CONSTANTS.FeatureName },
                context: {
                  name: 'PerpsConnectionManager.setupStateMonitoring',
                  data: {
                    message:
                      'Error reconnecting with new account/network context',
                  },
                },
              },
            );
          }
        }, 50);
      }

      // Abandon pending CUFs on ANY session-identity change — even while
      // disconnected, since the tracked identity advances below regardless of
      // isConnected. Pending close/cancel/TP-SL/place ops and stale reconnect
      // measurements must not survive into the next session and be falsely
      // ended by that session's first delivery. Same-account soft reconnects
      // don't reach here, so their pending confirmations are kept; the new
      // reconnect measurement starts later inside performReconnection.
      if (
        hasAccountChanged ||
        hasPerpsNetworkChanged ||
        hasProviderChanged ||
        hasHip3Changed
      ) {
        clearPendingPerpsCufTraces();
      }

      // Update tracked values
      this.previousAddress = currentAddress;
      this.previousPerpsNetwork = currentPerpsNetwork;
      this.previousProvider = currentProvider;
      this.previousHip3Version = currentHip3Version;
    });

    // Listen for connectivity changes (WiFi off/on, airplane mode, etc.)
    if (!this.netInfoUnsubscribe) {
      this.netInfoUnsubscribe = netInfoAddEventListener(
        (netState: NetInfoState) => {
          const isOnline =
            netState.isInternetReachable ?? netState.isConnected ?? false;

          if (isOnline && this.wasOffline) {
            DevLogger.log(
              'PerpsConnectionManager: Network restored - validating connection',
            );
            this.reconnectAfterNetworkRestore();
          }

          if (!isOnline) {
            this.wasOffline = true;
          } else if (isOnline && this.isConnected) {
            this.wasOffline = false;
          }
        },
      );
    }

    DevLogger.log('PerpsConnectionManager: State monitoring set up');
  }

  /**
   * Validate the WebSocket connection and force-reconnect if it is stale.
   * Used by the NetInfo (offline→online) recovery path.
   *
   * @param context - Caller identifier for error reporting
   * @param skipPing - Skip ping and force reconnect after known network loss
   */
  private async validateAndReconnect(
    context: string,
    skipPing = false,
  ): Promise<void> {
    if (this.connectionRefCount <= 0 || this.isConnecting) {
      return;
    }

    if (this.isConnected && !skipPing) {
      try {
        const provider = Engine.context.PerpsController.getActiveProvider();
        await provider.ping();
        DevLogger.log(
          `PerpsConnectionManager: ${context} - connection healthy`,
        );
        return;
      } catch {
        DevLogger.log(
          `PerpsConnectionManager: ${context} - connection stale, triggering reconnection`,
        );
      }
    }

    this.isConnected = false;
    this.isInitialized = false;

    await this.reconnectWithNewContext({ force: true });
    DevLogger.log(
      `PerpsConnectionManager: ${context} - reconnection successful`,
    );
  }

  /**
   * Attempt reconnection after network restore with exponential backoff.
   * WebSocket endpoints may not be reachable immediately even though
   * NetInfo reports isInternetReachable: true.
   */
  private reconnectAfterNetworkRestore(): void {
    this.cancelNetworkRestoreRetry();
    this.networkRestoreRetryCount = 0;
    this.attemptNetworkRestoreReconnect();
  }

  private attemptNetworkRestoreReconnect(): void {
    this.validateAndReconnect('PerpsConnectionManager.netInfoListener', true)
      .then(() => {
        this.wasOffline = false;
        this.networkRestoreRetryCount = 0;
      })
      .catch((error) => {
        this.networkRestoreRetryCount++;
        if (
          this.networkRestoreRetryCount <
          PERPS_CONSTANTS.NetworkRestoreMaxRetries
        ) {
          const delay =
            PERPS_CONSTANTS.NetworkRestoreRetryBaseMs *
            this.networkRestoreRetryCount;
          DevLogger.log(
            `PerpsConnectionManager: Network restore retry ${this.networkRestoreRetryCount} in ${delay}ms`,
          );
          this.networkRestoreRetryTimer = setTimeout(() => {
            this.networkRestoreRetryTimer = null;
            this.attemptNetworkRestoreReconnect();
          }, delay);
        } else {
          Logger.error(
            ensureError(error, 'PerpsConnectionManager.netInfoListener'),
            {
              tags: { feature: PERPS_CONSTANTS.FeatureName },
              context: {
                name: 'PerpsConnectionManager.netInfoListener',
                data: {
                  message:
                    'Network restore reconnection failed after max retries',
                },
              },
            },
          );
        }
      });
  }

  private cancelNetworkRestoreRetry(): void {
    if (this.networkRestoreRetryTimer) {
      clearTimeout(this.networkRestoreRetryTimer);
      this.networkRestoreRetryTimer = null;
    }
    this.networkRestoreRetryCount = 0;
  }

  /**
   * Clean up state monitoring
   */
  private cleanupStateMonitoring(): void {
    if (this.netInfoUnsubscribe) {
      this.netInfoUnsubscribe();
      this.netInfoUnsubscribe = null;
      this.wasOffline = false;
    }
    this.cancelNetworkRestoreRetry();
    if (this.stateChangeDebounceTimer !== null) {
      clearTimeout(this.stateChangeDebounceTimer);
      this.stateChangeDebounceTimer = null;
    }
    if (this.unsubscribeFromStore) {
      this.unsubscribeFromStore();
      this.unsubscribeFromStore = null;
      this.previousAddress = undefined;
      this.previousPerpsNetwork = undefined;
      this.previousProvider = undefined;
      this.previousHip3Version = 0;
      DevLogger.log('PerpsConnectionManager: State monitoring cleaned up');
    }
    this.contextChangePreparationPromise = null;
    this.isContextChangePrepared = false;
  }

  /**
   * Cancel active grace period timer
   */
  private cancelGracePeriod(): void {
    if (this.gracePeriodTimer) {
      if (Device.isAndroid()) {
        BackgroundTimer.clearTimeout(this.gracePeriodTimer);
      } else {
        clearTimeout(this.gracePeriodTimer);
        BackgroundTimer.stop();
      }
      this.gracePeriodTimer = null;
      this.isInGracePeriod = false;
      DevLogger.log('PerpsConnectionManager: Grace period cancelled');
    }
  }

  /**
   * Clear active connection timeout timer
   */
  private clearConnectionTimeout(): void {
    if (this.connectionTimeoutRef) {
      clearTimeout(this.connectionTimeoutRef);
      this.connectionTimeoutRef = null;
      DevLogger.log('PerpsConnectionManager: Connection timeout cleared');
    }
  }

  /**
   * Start connection timeout timer
   * If connection takes longer than configured timeout, set error state
   */
  private startConnectionTimeout(suppressError = false): void {
    // Clear any existing timeout
    this.clearConnectionTimeout();

    const timeoutMs = PERPS_CONSTANTS.ConnectionAttemptTimeoutMs;
    DevLogger.log(
      `PerpsConnectionManager: Starting ${timeoutMs}ms connection timeout`,
    );

    this.connectionTimeoutRef = setTimeout(() => {
      DevLogger.log(
        `PerpsConnectionManager: Connection timeout after ${timeoutMs}ms`,
      );
      this.isConnecting = false;
      this.isConnected = false;
      this.isInitialized = false;
      this.setInitializedMarketContextKey(null);
      if (!suppressError) {
        this.setError(PERPS_ERROR_CODES.CONNECTION_TIMEOUT);
      }
      this.connectionTimeoutRef = null;
    }, timeoutMs);
  }

  private shouldSuppressConnectionError(options?: ConnectOptions): boolean {
    if (options?.suppressError !== undefined) {
      return options.suppressError;
    }

    const source = options?.source ?? PERPS_CONNECTION_SOURCE.UNSPECIFIED;

    return (
      source === PERPS_CONNECTION_SOURCE.WALLET_ROOT_MOUNT ||
      source === PERPS_CONNECTION_SOURCE.WALLET_ROOT_RETRY ||
      source === PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND
    );
  }

  /**
   * Re-register all stream channel subscriptions (candles, prices, etc.) on a
   * still-healthy connection. A ping success only proves the socket transport
   * is alive — it does NOT prove the server-side topic subscriptions survived
   * backgrounding. Mobile OSes frequently leave the WebSocket in a "zombie"
   * state after backgrounding: ping/pong still works, but HyperLiquid has
   * dropped the `candle`/`allMids` subscriptions, so no further ticks arrive
   * until something forces a resubscribe. Without this, the chart and price
   * header appear frozen after foregrounding until the user navigates away
   * and back (which happens to trigger a fresh subscription elsewhere).
   */
  private resubscribeActiveStreamChannels(advanceGeneration = true): void {
    if (advanceGeneration) {
      this.advanceConnectionGeneration();
    }
    getStreamManagerInstance().clearAllChannels();
    this.setInitializedMarketContextKey(this.getSelectedMarketContextKey());
  }

  async resumeFromForeground(options?: ConnectOptions): Promise<void> {
    const source =
      options?.source ?? PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND;
    const suppressError = this.shouldSuppressConnectionError(options);

    this.cancelGracePeriod();

    // Wallet-root always-on owns a single logical reference.
    this.connectionRefCount = Math.max(this.connectionRefCount, 1);
    this.isAbandoned = false;

    // If the existing connection is healthy, keep it instead of forcing a reconnect.
    if (this.isConnected && this.isInitialized) {
      let connectionHealthy = false;
      try {
        const provider = Engine.context.PerpsController.getActiveProvider();
        await provider.ping();
        connectionHealthy = true;
      } catch {
        // First ping failed — JS thread may be sluggish right after foregrounding.
        // Wait briefly and retry before triggering a full reconnection.
        await wait(PERPS_CONSTANTS.ForegroundPingRetryDelayMs);
        try {
          const retryProvider =
            Engine.context.PerpsController.getActiveProvider();
          await retryProvider.ping();
          connectionHealthy = true;
          DevLogger.log(
            'PerpsConnectionManager: resumeFromForeground - retry ping succeeded, connection healthy',
          );
        } catch {
          DevLogger.log(
            'PerpsConnectionManager: resumeFromForeground - retry ping also failed, falling through to soft reconnect',
          );
        }
      }
      // Released during the pings: the disconnect owns the socket now.
      if (this.connectionRefCount <= 0) {
        return;
      }
      if (connectionHealthy) {
        if (!suppressError) {
          this.clearError();
        }
        this.resubscribeActiveStreamChannels();
        markPerpsLoadingSessionConnectionValidated();
        return;
      }
    }

    // Soft reconnect: preserve cached data so no loading skeletons appear.
    // The WebSocket was likely still alive — avoid a jarring skeleton flash.
    if (source === PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND) {
      setPerpsLoadingSessionLifecycle('background_reconnect');
    }
    await this.ensureConnected({ source, suppressError, preserveCaches: true });
  }

  /**
   * Schedule disconnection after grace period
   */
  private scheduleGracePeriodDisconnection(): void {
    // Cancel any existing timer to prevent multiple timers
    this.cancelGracePeriod();

    DevLogger.log(
      `PerpsConnectionManager: Starting grace period for ${PERPS_CONSTANTS.ConnectionGracePeriodMs}ms`,
    );
    this.isInGracePeriod = true;
    this.isGracePeriodInert = false;

    if (Device.isIos()) {
      // iOS: Start background timer, schedule with setTimeout, then stop immediately
      //
      // `BackgroundTimer.stop()` below ends the background task as soon as the
      // timer is armed, so iOS suspends the JS thread for the rest of the
      // background period. A grace period armed *because the app left the
      // foreground* therefore cannot run its callback on schedule — it can only
      // run once the app resumes, and it does so ahead of the AppState `active`
      // event. Disconnecting there tears down a connection the user has just
      // come back to, and every Perps read taken during the re-initialisation
      // that follows fails with CLIENT_NOT_INITIALIZED — surfaced to the user as
      // "<asset> is not a tradable asset" (TAT-3645).
      //
      // Checking whether the app is active *at fire time* does not work:
      // `AppState.currentState` still reads `background` at that instant. So
      // capture the state at ARM time instead. Armed while backgrounded means
      // the callback is by definition running on a resume, whatever the lock
      // lasted, and `resumeFromForeground` owns the connection from here — it
      // pings and soft-reconnects only if the socket really did die. A grace
      // period armed while the app is still active (an in-app reference-count
      // drop) is unaffected: it runs on schedule and disconnects normally.
      //
      // Net effect on iOS: a grace period armed by backgrounding never
      // disconnects. That is not a behaviour regression — the timer never ran
      // during the background window before this change either, it only ran
      // late, on resume, which is the bug. Teardown while backgrounded is the
      // OS's job (it suspends the process and the socket with it), and
      // `resumeFromForeground` re-validates on the way back.
      //
      // Known consequence: iOS also reports `inactive` for transient states
      // where JS keeps running (control centre, app switcher, an incoming
      // call). A grace period armed in one of those windows is inert too, so
      // the socket outlives it. That is a resource nicety rather than a
      // correctness issue — `resumeFromForeground` still re-validates — and it
      // is deliberate: distinguishing it would need an elapsed-time threshold,
      // which is exactly what left a 20-25s blind band in an earlier revision.
      const armedWhileBackgrounded = AppState.currentState !== 'active';
      this.isGracePeriodInert = armedWhileBackgrounded;
      BackgroundTimer.start();
      this.gracePeriodTimer = setTimeout(() => {
        if (armedWhileBackgrounded) {
          DevLogger.log(
            'PerpsConnectionManager: Ignoring stale grace period timer (armed on background, fired after resume)',
          );
          this.gracePeriodTimer = null;
          this.isInGracePeriod = false;
          return;
        }

        this.performActualDisconnection().catch((error) => {
          Logger.error(
            ensureError(
              error,
              'PerpsConnectionManager.scheduleGracePeriodDisconnection',
            ),
            {
              tags: { feature: PERPS_CONSTANTS.FeatureName },
              context: {
                name: 'PerpsConnectionManager.scheduleGracePeriodDisconnection',
                data: { message: 'Error performing actual disconnection' },
              },
            },
          );
        });
      }, PERPS_CONSTANTS.ConnectionGracePeriodMs) as unknown as number;
      // Stop immediately after scheduling (not in the callback)
      BackgroundTimer.stop();
    } else if (Device.isAndroid()) {
      // Android uses BackgroundTimer.setTimeout directly
      this.gracePeriodTimer = BackgroundTimer.setTimeout(() => {
        this.performActualDisconnection().catch((error) => {
          Logger.error(
            ensureError(
              error,
              'PerpsConnectionManager.scheduleGracePeriodDisconnection',
            ),
            {
              tags: { feature: PERPS_CONSTANTS.FeatureName },
              context: {
                name: 'PerpsConnectionManager.scheduleGracePeriodDisconnection',
                data: { message: 'Error performing actual disconnection' },
              },
            },
          );
        });
      }, PERPS_CONSTANTS.ConnectionGracePeriodMs);
    }
  }

  /**
   * Perform the actual disconnection after grace period expires.
   * @param options.force - Bypass refCount guard (used by ensureConnected).
   * @param options.preserveCaches - Skip clearing stream caches (used by soft foreground resume).
   */
  private async performActualDisconnection(
    options: {
      force?: boolean;
      preserveCaches?: boolean;
    } = {},
  ): Promise<void> {
    DevLogger.log(
      `PerpsConnectionManager: Grace period expired, performing disconnection (refCount: ${this.connectionRefCount})`,
    );

    // Reset grace period state
    this.gracePeriodTimer = null;
    this.isInGracePeriod = false;

    // Only disconnect if we still have no references (unless forced)
    if (options.force || this.connectionRefCount <= 0) {
      if (this.isConnected || this.isInitialized || this.isControllerOpen) {
        // Track that we're disconnecting
        this.isDisconnecting = true;

        this.disconnectPromise = (async () => {
          try {
            DevLogger.log(
              'PerpsConnectionManager: Performing actual disconnection after grace period',
            );

            // Clean up preloaded subscriptions
            this.cleanupPreloadedSubscriptions();

            // Clear all stream caches so subscribers reset to loading state
            // and hasReceivedFirstUpdate is reset for clean reconnection.
            // Skip when preserveCaches=true (soft foreground resume): cached data
            // is still valid and clearing it would cause unnecessary loading skeletons.
            if (!options.preserveCaches) {
              this.advanceConnectionGeneration();
              const streamManager = getStreamManagerInstance();
              streamManager.positions.clearCache();
              streamManager.orders.clearCache();
              streamManager.account.clearCache();
              streamManager.prices.clearCache();
              streamManager.marketData.clearCache();
              streamManager.oiCaps.clearCache();
              streamManager.fills.clearCache();
              streamManager.marginLimits.clearCache();
              streamManager.topOfBook.clearCache();
              streamManager.focusedPrice.clearCache();
              streamManager.candles.clearCache();
              this.setInitializedMarketContextKey(null);
              // Hard teardown (streams torn down, caches cleared): abandon any
              // pending confirmation CUF as `disconnected`, or a later reconnect
              // delivery would end the stale op as a success with a duration
              // inflated by the background/disconnect gap. Skipped for a
              // preserveCaches soft resume above, where the stream continuity
              // means the confirming delivery is still legitimate. No reconnect
              // measurement span is armed during disconnect (it is armed later
              // in performReconnection, after its own clear), so none is lost.
              clearPendingPerpsCufTraces();
            }

            // Reset state before disconnecting to prevent race conditions
            this.isConnected = false;
            this.isInitialized = false;
            this.isConnecting = false;
            this.hasPreloaded = false; // Reset pre-load flag on disconnect
            this.isPreloading = false; // Reset in-flight preload guard on disconnect
            this.clearError(); // Clear any errors on disconnect

            this.isControllerOpen = false;
            await Engine.context.PerpsController.disconnect();

            DevLogger.log(
              'PerpsConnectionManager: Actual disconnection complete',
            );
          } catch (error) {
            Logger.error(
              ensureError(
                error,
                'PerpsConnectionManager.performActualDisconnection',
              ),
              {
                tags: { feature: PERPS_CONSTANTS.FeatureName },
              },
            );
          } finally {
            this.isDisconnecting = false;
            this.disconnectPromise = null;
          }
        })();

        await this.disconnectPromise;
      }
    } else {
      DevLogger.log(
        `PerpsConnectionManager: Grace period expired but refCount is now ${this.connectionRefCount}, skipping disconnection`,
      );
    }
  }

  static getInstance(): PerpsConnectionManagerClass {
    if (!PerpsConnectionManagerClass.instance) {
      PerpsConnectionManagerClass.instance = new PerpsConnectionManagerClass();
    }
    return PerpsConnectionManagerClass.instance;
  }

  /**
   * Set error state
   */
  private setError(error: string | Error): void {
    const errorMessage = error instanceof Error ? error.message : error;
    this.error = errorMessage;
    DevLogger.log('PerpsConnectionManager: Error set', errorMessage);
  }

  /**
   * Clear error state
   */
  private clearError(): void {
    if (this.error) {
      DevLogger.log('PerpsConnectionManager: Error cleared');
      this.error = null;
    }
  }

  /**
   * Reset error state (public method for UI)
   */
  resetError(): void {
    this.clearError();
  }

  /**
   * Force an error state for development/testing purposes only
   */
  forceError(error: string): void {
    if (__DEV__) {
      this.setError(error);
    }
  }

  async connect(options?: ConnectOptions): Promise<void> {
    const source = options?.source ?? 'unspecified';
    const suppressError = this.shouldSuppressConnectionError(options);

    // Cancel any active grace period when reconnecting
    if (this.isInGracePeriod) {
      DevLogger.log(
        'PerpsConnectionManager: Cancelling grace period due to reconnection',
      );
      this.cancelGracePeriod();
    }

    // Set up monitoring when first entering Perps (refCount 0 -> 1)
    if (this.connectionRefCount === 0) {
      this.setupStateMonitoring();
    }

    // Take the reference before any wait or early return, so a disconnect
    // requested in the meantime releases it.
    this.connectionRefCount++;
    this.isAbandoned = false;

    // Wait if we're still disconnecting
    if (this.isDisconnecting && this.disconnectPromise) {
      DevLogger.log(
        'PerpsConnectionManager: Waiting for disconnection to complete before connecting',
      );
      await this.disconnectPromise;
      // Add small delay to ensure cleanup is complete
      await wait(PERPS_CONSTANTS.ReconnectionCleanupDelayMs);
    }

    // Wait if we're already reconnecting
    if (this.pendingReconnectPromise) {
      DevLogger.log(
        'PerpsConnectionManager: Waiting for reconnection to complete before connecting',
      );
      await this.pendingReconnectPromise;
      // After reconnection completes, check if we still need to connect
      if (this.isConnected) {
        this.clearError();
        return Promise.resolve();
      }
    }
    // Released during a wait above.
    if (this.connectionRefCount <= 0) {
      return;
    }
    DevLogger.log(
      `PerpsConnectionManager: Connection requested (refCount: ${this.connectionRefCount}, isConnected: ${this.isConnected}, isInitialized: ${this.isInitialized})`,
    );

    // If already connecting, return the existing promise
    if (this.initPromise) {
      DevLogger.log(
        'PerpsConnectionManager: Already connecting, returning existing promise',
      );
      return this.initPromise;
    }

    // If already connected, clear any stale errors and return early
    // Note: We don't proactively check for stale connections here for performance reasons
    // Any connection issues will surface when components attempt to use the connection
    if (this.isConnected) {
      this.clearError();
      return Promise.resolve();
    }

    this.isConnecting = true;
    // Clear previous errors when starting connection attempt
    if (!suppressError) {
      this.clearError();
    }

    // Start connection timeout to prevent hanging indefinitely
    this.startConnectionTimeout(suppressError);

    const initializationGeneration = ++this.initializationGeneration;
    let initPromise: Promise<void> = Promise.resolve();
    initPromise = (async () => {
      const traceId = uuidv4();
      this.initializationTraceId = traceId;
      const loadingSessionTraceData = getActivePerpsLoadingSessionTraceData();
      const connectionStartTime = performance.now();
      let traceData: Record<string, string | number | boolean> | undefined;

      try {
        const traceSpan = trace({
          name: TraceName.PerpsConnectionEstablishment,
          id: traceId,
          op: TraceOperation.PerpsOperation,
          data: loadingSessionTraceData,
        });

        DevLogger.log('PerpsConnectionManager: Initializing connection');

        // Stage 1: Initialize providers
        const initStart = performance.now();
        await withPerpsConnectionAttemptContext(
          { source, suppressError },
          async () => {
            this.isControllerOpen = true;
            await Engine.context.PerpsController.init();
          },
        );
        if (initializationGeneration !== this.initializationGeneration) return;
        this.isInitialized = true;
        if (this.isAbandoned) {
          this.clearConnectionTimeout();
          traceData = { success: false, reason: 'released' };
          return;
        }
        setMeasurement(
          PerpsMeasurementName.PerpsProviderInit,
          performance.now() - initStart,
          'millisecond',
          traceSpan,
        );

        // Validate connection with WebSocket health check ping before marking as connected
        // This ensures the WebSocket connection is actually responsive without expensive API calls
        DevLogger.log(
          'PerpsConnectionManager: Validating connection with WebSocket health check ping',
        );
        const healthCheckStart = performance.now();
        const provider = Engine.context.PerpsController.getActiveProvider();
        await provider.ping();
        if (initializationGeneration !== this.initializationGeneration) return;
        setMeasurement(
          PerpsMeasurementName.PerpsConnectionHealthCheck,
          performance.now() - healthCheckStart,
          'millisecond',
          traceSpan,
        );

        // Check if timeout fired during health check - respect timeout decision.
        // The timeout handler always sets isConnecting=false (even when
        // suppressError is true), so checking that flag detects the timeout
        // regardless of whether an error was surfaced to the UI.
        if (
          !this.isConnecting ||
          this.error === PERPS_ERROR_CODES.CONNECTION_TIMEOUT
        ) {
          traceData = {
            success: false,
            error: 'Connection timeout during health check',
          };
          return; // Skip to finally block for trace cleanup
        }

        // Clear connection timeout after successful health check
        this.clearConnectionTimeout();

        // Mark as connected - WebSocket connection validated and ready
        this.isConnected = true;
        this.isConnecting = false;
        this.setInitializedMarketContextKey(this.getSelectedMarketContextKey());
        // Clear errors on successful connection
        this.clearError();

        // Track WebSocket connection establishment performance (pure connection)
        const connectionDuration = performance.now() - connectionStartTime;

        // Log connection performance measurement with consistent marker
        DevLogger.log(
          `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsConn: Connection established`,
          {
            metric: PerpsMeasurementName.PerpsWebsocketConnectionEstablishment,
            duration: `${connectionDuration.toFixed(0)}ms`,
          },
        );

        setMeasurement(
          PerpsMeasurementName.PerpsWebsocketConnectionEstablishment,
          connectionDuration,
          'millisecond',
          traceSpan,
        );

        DevLogger.log('PerpsConnectionManager: Successfully connected');

        // Stage 3: Pre-load positions and orders subscriptions to populate cache
        const preloadStart = performance.now();
        const preloadedUserContextKey = this.getSelectedUserContextKey();
        if (!this.isAbandoned) {
          await this.preloadSubscriptions();
        }
        if (initializationGeneration !== this.initializationGeneration) return;
        if (
          this.isInitialized &&
          preloadedUserContextKey === this.getSelectedUserContextKey()
        ) {
          this.setInitializedUserContextKey(preloadedUserContextKey);
        }
        setMeasurement(
          PerpsMeasurementName.PerpsSubscriptionsPreload,
          performance.now() - preloadStart,
          'millisecond',
          traceSpan,
        );

        // Track total connection time including preload (user-perceived performance)
        const totalConnectionDuration = performance.now() - connectionStartTime;

        // Log connection with preload performance measurement
        DevLogger.log(
          `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsConn: Connection with preload completed`,
          {
            metric: PerpsMeasurementName.PerpsWebsocketConnectionWithPreload,
            duration: `${totalConnectionDuration.toFixed(0)}ms`,
          },
        );

        setMeasurement(
          PerpsMeasurementName.PerpsWebsocketConnectionWithPreload,
          totalConnectionDuration,
          'millisecond',
          traceSpan,
        );

        traceData = {
          success: true,
        };
      } catch (error) {
        if (initializationGeneration !== this.initializationGeneration) return;
        this.isConnecting = false;
        this.isConnected = false;
        this.isInitialized = false;
        this.setInitializedMarketContextKey(null);

        // Clear connection timeout on error
        this.clearConnectionTimeout();

        traceData = {
          success: false,
          error: ensureError(error, 'PerpsConnectionManager.connect').message,
        };

        // Set error state for UI
        const errorInstance = ensureError(
          error,
          'PerpsConnectionManager.connect',
        );
        if (!suppressError) {
          this.setError(errorInstance);
        }
        DevLogger.log('PerpsConnectionManager: Connection failed', error);
        throw error;
      } finally {
        if (this.initializationTraceId === traceId) {
          endTrace({
            name: TraceName.PerpsConnectionEstablishment,
            id: traceId,
            data: {
              ...loadingSessionTraceData,
              ...traceData,
            },
          });
          this.initializationTraceId = null;
        }
        if (this.initPromise === initPromise) {
          this.initPromise = null;
          // Not awaited: a caller that returns meanwhile must start a new
          // connect, not join this finished one.
          void this.disconnectIfUnreferenced();
        }
      }
    })();

    this.initPromise = initPromise;
    return initPromise;
  }

  /**
   * Force reconnection with new account/network context
   * Used when user switches accounts or networks
   * @param options - Reconnection options
   */
  async reconnectWithNewContext(options?: ReconnectOptions): Promise<void> {
    const force = options?.force ?? false;

    if (force) {
      // Force mode: Cancel all pending operations and start fresh
      DevLogger.log(
        'PerpsConnectionManager: Force reconnection - cancelling pending operations',
      );

      // Cancel grace period immediately on force reconnect
      this.cancelGracePeriod();

      // Clear connection timeout if active
      this.clearConnectionTimeout();

      // Initialization cannot be cancelled safely. Let it settle before the
      // forced reconnect replaces its controller and stream ownership.
      if (this.initPromise) {
        const pendingInitialization = this.initPromise;
        this.initializationGeneration += 1;
        if (this.initializationTraceId) {
          endTrace({
            name: TraceName.PerpsConnectionEstablishment,
            id: this.initializationTraceId,
            data: { success: false, reason: 'superseded' },
          });
          this.initializationTraceId = null;
        }
        await Promise.race([
          pendingInitialization.catch(() => undefined),
          wait(PERPS_CONSTANTS.ConnectionAttemptTimeoutMs),
        ]);
        if (this.initPromise === pendingInitialization) {
          this.initPromise = null;
        }
      }
    } else {
      // Wait for pending initialization if exists
      if (this.initPromise) {
        DevLogger.log(
          'PerpsConnectionManager: Waiting for pending initialization before reconnecting',
        );
        await this.initPromise;
        // A context change can land while the initial preload is in flight.
        // Keep reconnecting when that connection belongs to the prior user.
        if (this.isConnected && this.isSelectedUserContextReady()) {
          return;
        }
      }

      // If already reconnecting, return existing promise
      if (this.pendingReconnectPromise) {
        this.pendingReconnectRequest = {
          userContextKey: this.getSelectedUserContextKey(),
          force: this.pendingReconnectRequest?.force ?? false,
        };
        return this.pendingReconnectPromise;
      }
    }

    if (this.pendingReconnectPromise) {
      this.pendingReconnectRequest = {
        userContextKey: this.getSelectedUserContextKey(),
        force: true,
      };
      return this.pendingReconnectPromise;
    }

    // Create a new reconnection promise
    const reconnectPromise = this.performSerializedReconnection();
    this.pendingReconnectPromise = reconnectPromise;

    try {
      await reconnectPromise;
    } finally {
      if (this.pendingReconnectPromise === reconnectPromise) {
        this.pendingReconnectPromise = null;
        void this.disconnectIfUnreferenced();
      }
    }
  }

  private async performSerializedReconnection(): Promise<void> {
    let lastError: Error | undefined;
    let lastAttemptFailed = false;

    for (
      let attempt = 1;
      attempt <= MAX_SERIALIZED_RECONNECT_ATTEMPTS;
      attempt += 1
    ) {
      this.pendingReconnectRequest = null;
      // Nobody is left to reconnect for. The next connect reads the new context.
      if (this.isAbandoned) {
        this.pendingSkipMarketNotify = false;
        this.pendingConnectionGenerationAdvanced = false;
        return;
      }
      try {
        await this.performReconnection();
        lastError = undefined;
        lastAttemptFailed = false;
      } catch (error) {
        lastError = ensureError(
          error,
          'PerpsConnectionManager.performSerializedReconnection',
        );
        lastAttemptFailed = true;
      }

      const pendingRequest = this.getPendingReconnectRequest();
      const shouldRetry =
        pendingRequest?.force === true ||
        (pendingRequest !== null &&
          pendingRequest.userContextKey !== this.initializedUserContextKey) ||
        (this.isConnected && !this.isSelectedUserContextReady());
      if (!shouldRetry) {
        if (lastAttemptFailed && lastError) {
          throw lastError;
        }
        return;
      }
    }

    logPerpsConnectionProof('reconnect_attempt_limit_reached', {
      max_attempts: MAX_SERIALIZED_RECONNECT_ATTEMPTS,
    });
    if (
      !lastAttemptFailed &&
      this.isConnected &&
      this.isSelectedUserContextReady()
    ) {
      return;
    }
    throw (
      lastError ??
      new Error(
        `Perps reconnect did not settle after ${MAX_SERIALIZED_RECONNECT_ATTEMPTS} attempts`,
      )
    );
  }

  private getPendingReconnectRequest(): PendingReconnectRequest | null {
    return this.pendingReconnectRequest;
  }

  /**
   * Performs the actual reconnection logic
   */
  private async performReconnection(): Promise<void> {
    const traceId = uuidv4();
    const reconnectionStartTime = performance.now();
    let traceData: Record<string, string | number | boolean> | undefined;

    if (getPerpsLifecycleContext() === 'background_resume') {
      setPerpsLoadingSessionLifecycle('background_reconnect');
    }

    DevLogger.log(
      'PerpsConnectionManager: Reconnecting with new account/network context',
    );
    logPerpsConnectionProof('reconnect_started', {
      reconnect_id: traceId,
      connection_generation: this.connectionGeneration,
    });

    // Abandon any pending confirmation CUF (and any stale reconnect span) from
    // the previous session BEFORE arming this reconnection's own span. The
    // streams are being torn down and resubscribed here, so a stale op must not
    // be ended by the new subscription's first delivery (which would record a
    // success with a duration inflated by the offline/reconnect gap). This also
    // covers reconnect paths that do not route through the identity-change or
    // hard-disconnect clears — notably NetInfo offline->online.
    clearPendingPerpsCufTraces();

    // Freshness CUF: reconnect start -> first fresh positions delivery. Armed
    // AFTER the clear above so it is never abandoned by it.
    const reconnectCufOpId = startPerpsCufTrace({
      name: TraceName.PerpsWebSocketReconnectToFreshData,
    });
    watchPerpsCufAnyPositions(reconnectCufOpId);
    endPerpsCufTraceAfter(
      {
        id: reconnectCufOpId,
        data: {
          [PERPS_CUF_TAG.SUCCESS]: false,
          [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.STREAM_TIMEOUT,
        },
      },
      PERPS_CUF_STREAM_TIMEOUT_MS,
    );

    // Set connecting state immediately to prevent race conditions
    this.isConnecting = true;

    // Start connection timeout to prevent hanging indefinitely
    this.startConnectionTimeout();

    try {
      const traceSpan = trace({
        name: TraceName.PerpsAccountSwitchReconnection,
        id: traceId,
        op: TraceOperation.PerpsOperation,
      });

      const skipMarketNotify = this.pendingSkipMarketNotify;
      this.pendingSkipMarketNotify = false;
      const connectionGenerationAlreadyAdvanced =
        this.pendingConnectionGenerationAdvanced;
      this.pendingConnectionGenerationAdvanced = false;
      if (!connectionGenerationAlreadyAdvanced) {
        this.advanceConnectionGeneration();
      }

      // Stage 1: Clean up existing connections and clear caches
      const cleanupStart = performance.now();
      this.cleanupPreloadedSubscriptions();

      // Clear all cached data from StreamManager to reset UI immediately
      const streamManager = getStreamManagerInstance();
      if (!skipMarketNotify) {
        this.setInitializedMarketContextKey(null);
      }

      streamManager.positions.clearCache();
      streamManager.orders.clearCache();
      streamManager.account.clearCache();
      streamManager.fills.clearCache();
      streamManager.marginLimits.clearCache();
      if (!skipMarketNotify) {
        streamManager.prices.clearCache();
        streamManager.marketData.clearCache();
        streamManager.oiCaps.clearCache();
        streamManager.topOfBook.clearCache();
        streamManager.focusedPrice.clearCache();
        streamManager.candles.clearCache();
      }
      setMeasurement(
        PerpsMeasurementName.PerpsReconnectionCleanup,
        performance.now() - cleanupStart,
        'millisecond',
        traceSpan,
      );

      // Reset connection state (but keep isConnecting = true)
      this.isConnected = false;
      this.isInitialized = false;
      this.hasPreloaded = false;
      this.isPreloading = false;
      // Flag intentional teardown so WS state events can be suppressed in the UI
      this.isDisconnecting = true;
      // Clear previous errors when starting reconnection attempt
      this.clearError();

      // Stage 2: Force the controller to reinitialize with new context
      // Disconnect first so the controller resets its isInitialized flag —
      // without this, init() silently skips when the controller thinks it's
      // already initialized (even though the underlying WebSocket is dead).
      const reinitStart = performance.now();
      this.isControllerOpen = false;
      try {
        await Engine.context.PerpsController.disconnect();
      } catch {
        DevLogger.log(
          'PerpsConnectionManager: disconnect before reinit failed (continuing)',
        );
      }
      const stopIfAbandoned = (): boolean => {
        if (this.isAbandoned) {
          this.clearConnectionTimeout();
          clearPendingPerpsCufTraces();
          traceData = { success: false, reason: 'released' };
        }
        return this.isAbandoned;
      };
      if (stopIfAbandoned()) {
        return;
      }
      this.isControllerOpen = true;
      await Engine.context.PerpsController.init();
      setMeasurement(
        PerpsMeasurementName.PerpsControllerReinit,
        performance.now() - reinitStart,
        'millisecond',
        traceSpan,
      );

      // Wait for initialization to complete - platform-specific timing for reliability
      const reconnectionDelay = Device.isAndroid()
        ? PERPS_CONSTANTS.ReconnectionDelayAndroidMs
        : PERPS_CONSTANTS.ReconnectionDelayIosMs;
      await wait(reconnectionDelay);

      // Wait for any concurrent controller reinit (e.g. toggleTestnet) to finish
      // before calling getActiveProvider(), which throws CLIENT_REINITIALIZING while
      // isReinitializing is true.
      {
        const maxWaitMs = 2000;
        const pollIntervalMs = 50;
        let waited = 0;
        while (
          Engine.context.PerpsController.isCurrentlyReinitializing() &&
          waited < maxWaitMs
        ) {
          await wait(pollIntervalMs);
          waited += pollIntervalMs;
        }
        if (waited > 0) {
          DevLogger.log(
            `PerpsConnectionManager: Waited ${waited}ms for concurrent reinit to complete`,
          );
        }
      }

      if (stopIfAbandoned()) {
        return;
      }

      // Validate connection with WebSocket health check ping before marking as connected
      // This ensures the WebSocket connection is actually responsive after reconnection without expensive API calls
      DevLogger.log(
        'PerpsConnectionManager: Validating reconnection with WebSocket health check ping',
      );
      const healthCheckStart = performance.now();
      const provider = Engine.context.PerpsController.getActiveProvider();
      await provider.ping();
      logPerpsConnectionProof('reconnect_health_validated', {
        reconnect_id: traceId,
        connection_generation: this.connectionGeneration,
      });
      setMeasurement(
        PerpsMeasurementName.PerpsReconnectionHealthCheck,
        performance.now() - healthCheckStart,
        'millisecond',
        traceSpan,
      );

      // Check if timeout fired during health check - respect timeout decision
      if (this.error === PERPS_ERROR_CODES.CONNECTION_TIMEOUT) {
        // Timeout already set error state, bail out early without overriding
        traceData = {
          success: false,
          error: 'Connection timeout during reconnection health check',
        };
        return; // Skip to finally block for trace cleanup
      }

      // Clear connection timeout after successful health check
      this.clearConnectionTimeout();

      // Mark as connected - account data will be fetched via WebSocket subscriptions during preload
      // No need to explicitly call getAccountState() - preloadSubscriptions() handles account data
      this.isConnected = true;
      this.isInitialized = true;
      this.isDisconnecting = false;
      this.setInitializedMarketContextKey(this.getSelectedMarketContextKey());
      // Clear errors on successful reconnection
      this.clearError();

      DevLogger.log(
        'PerpsConnectionManager: Successfully reconnected with new context',
      );

      // Screen-driven subscriptions are not part of the global preload.
      // Restore mounted consumers only after the new context is ready.
      streamManager.oiCaps.reconnect();
      streamManager.topOfBook.reconnect();
      streamManager.focusedPrice.reconnect();
      streamManager.marginLimits.reconnect();
      streamManager.candles.reconnect();

      // Stage 4: Pre-load subscriptions again with new account
      const preloadStart = performance.now();
      const preloadedUserContextKey = this.getSelectedUserContextKey();
      if (!this.isAbandoned) {
        await this.preloadSubscriptions();
      }
      if (
        this.isInitialized &&
        preloadedUserContextKey === this.getSelectedUserContextKey()
      ) {
        this.setInitializedUserContextKey(preloadedUserContextKey);
        logPerpsConnectionProof('reconnect_preload_committed', {
          reconnect_id: traceId,
          connection_generation: this.connectionGeneration,
          selected_user_context_ready: this.isSelectedUserContextReady(),
        });
      } else {
        logPerpsConnectionProof('reconnect_preload_rejected', {
          reconnect_id: traceId,
          connection_generation: this.connectionGeneration,
          selected_user_context_ready: false,
        });
      }
      setMeasurement(
        PerpsMeasurementName.PerpsReconnectionPreload,
        performance.now() - preloadStart,
        'millisecond',
        traceSpan,
      );

      // Track account switch reconnection performance including preload
      const reconnectionDuration = performance.now() - reconnectionStartTime;

      // Log account switch reconnection performance measurement
      DevLogger.log(
        `${PERFORMANCE_CONFIG.LoggingMarkers.WebsocketPerformance} PerpsConn: Account switch reconnection completed`,
        {
          metric: PerpsMeasurementName.PerpsWebsocketAccountSwitchReconnection,
          duration: `${reconnectionDuration.toFixed(0)}ms`,
        },
      );

      setMeasurement(
        PerpsMeasurementName.PerpsWebsocketAccountSwitchReconnection,
        reconnectionDuration,
        'millisecond',
        traceSpan,
      );

      traceData = {
        success: true,
      };
    } catch (error) {
      this.isConnected = false;
      this.isInitialized = false;
      this.setInitializedMarketContextKey(null);

      // Clear connection timeout on error
      this.clearConnectionTimeout();

      // Reconnect failed: end its CUF span now as a failure rather than leaving
      // it open for the 30s fallback — otherwise a retry's fresh positions
      // delivery could end both this stale span and the new reconnect span.
      endPerpsCufTrace({
        id: reconnectCufOpId,
        data: {
          [PERPS_CUF_TAG.SUCCESS]: false,
          [PERPS_CUF_TAG.REASON]: PERPS_CUF_END_REASON.EXCEPTION,
        },
      });

      traceData = {
        success: false,
        error: ensureError(error, 'PerpsConnectionManager.reconnect').message,
      };

      // Set error state for UI - this is critical for reliability
      this.setError(ensureError(error, 'PerpsConnectionManager.reconnect'));
      DevLogger.log(
        'PerpsConnectionManager: Reconnection with new context failed',
        error,
      );
      throw error;
    } finally {
      logPerpsConnectionProof('reconnect_finished', {
        reconnect_id: traceId,
        connection_generation: this.connectionGeneration,
        success: traceData?.success === true,
        elapsed_ms: Number(
          Math.max(0, performance.now() - reconnectionStartTime).toFixed(3),
        ),
      });
      endTrace({
        name: TraceName.PerpsAccountSwitchReconnection,
        id: traceId,
        data: traceData,
      });
      // Always clear connecting/disconnecting state when done
      this.isConnecting = false;
      this.isDisconnecting = false;
    }
  }

  /**
   * Force a full reconnect when the caller knows the connection must be reset.
   *
   * Wallet-root lifecycle should prefer `resumeFromForeground()` so healthy
   * sockets survive short app-state transitions. Interactive flows can still
   * use `ensureConnected()` when they need a guaranteed clean reconnect.
   */
  async ensureConnected(options?: ConnectOptions): Promise<void> {
    // Guard against concurrent calls (e.g. rapid foreground transitions)
    if (this.ensureConnectedPromise) {
      return this.ensureConnectedPromise;
    }

    this.ensureConnectedPromise = this.performEnsureConnected(
      options?.source,
      options?.suppressError,
      options?.preserveCaches,
    );
    try {
      await this.ensureConnectedPromise;
    } finally {
      this.ensureConnectedPromise = null;
    }
  }

  private async performEnsureConnected(
    source?: string,
    suppressError?: boolean,
    preserveCaches?: boolean,
  ): Promise<void> {
    // Cancel grace period if still pending — we're taking over
    this.cancelGracePeriod();

    // Force clean state so connect() runs the full init → ping → preload path.
    // Uses force: true to bypass the refCount guard — ensureConnected must
    // always tear down, regardless of how many components hold references.
    if (this.isConnected || this.isInitialized) {
      if (preserveCaches) {
        this.advanceConnectionGeneration();
        this.setInitializedMarketContextKey(null);
      }
      const releaseCount = this.releaseCount;
      await this.performActualDisconnection({ force: true, preserveCaches });
      // Released during the teardown: there is nobody left to reconnect for.
      if (this.connectionRefCount <= 0 && this.releaseCount !== releaseCount) {
        return;
      }
    }

    // Reset refCount so connect() brings it to exactly 1.
    // Without this, repeated background/foreground cycles would drift
    // refCount upward (1→2→3…), eventually preventing grace-period
    // disconnects from firing (they require refCount ≤ 0).
    this.connectionRefCount = 0;

    // Full reconnect: init → ping → preload
    await this.connect({
      source: source ?? 'ensure_connected',
      suppressError,
    });

    // A cache-preserving foreground reconnect intentionally skips stream cache
    // clearing during disconnect. Rebind active channel handles after the
    // controller comes back so subscribers do not keep stale WebSocket
    // unsubscribe references from the pre-reconnect provider.
    if (preserveCaches && this.connectionRefCount > 0) {
      this.resubscribeActiveStreamChannels(false);
    }
  }

  /**
   * Honors a disconnect that arrived while a connect or reconnect was running,
   * when there was nothing to tear down yet.
   */
  private async disconnectIfUnreferenced(): Promise<void> {
    if (this.connectionRefCount > 0) {
      return;
    }
    if (this.isConnected && !this.isAbandoned) {
      if (!this.isInGracePeriod) {
        this.scheduleGracePeriodDisconnection();
      }
      return;
    }
    if (this.providerReads.size > 0) {
      // Closing a provider can cut off a read that it is still answering.
      await Promise.race([
        Promise.allSettled(this.providerReads),
        wait(PERPS_CONSTANTS.ConnectionGracePeriodMs),
      ]);
      // Held again, or a connect that will close by itself is running.
      if (
        this.connectionRefCount > 0 ||
        this.initPromise ||
        this.pendingReconnectPromise
      ) {
        return;
      }
    }
    // Nobody retries a failed connect that was released, so close it here too.
    this.cancelGracePeriod();
    await this.performActualDisconnection();
  }

  /**
   * Releases one reference. The last release disconnects after the grace period.
   *
   * @param options - Release options.
   * @param options.skipGracePeriod - Disconnect at once, for streams no screen
   * has used.
   */
  async disconnect({
    skipGracePeriod = false,
  }: { skipGracePeriod?: boolean } = {}): Promise<void> {
    this.connectionRefCount--;
    this.releaseCount++;
    DevLogger.log(
      `PerpsConnectionManager: Disconnection requested (refCount: ${this.connectionRefCount})`,
    );

    // Only start grace period when all references are gone
    if (this.connectionRefCount <= 0) {
      this.connectionRefCount = 0; // Ensure it doesn't go negative

      if (skipGracePeriod) {
        this.isAbandoned = true;
        const isSettling = this.initPromise ?? this.pendingReconnectPromise;
        // A running connect disconnects by itself when it settles.
        if (!isSettling && (this.isConnected || this.isInitialized)) {
          await this.disconnectIfUnreferenced();
        }
        return;
      }

      // If we're already in grace period, no need to restart it, unless its
      // timer was armed in the iOS background and will not disconnect.
      const canReplaceInertTimer =
        this.isGracePeriodInert && AppState.currentState === 'active';
      if (this.isInGracePeriod && !canReplaceInertTimer) {
        DevLogger.log(
          'PerpsConnectionManager: Already in grace period, keeping existing timer',
        );
        return;
      }

      // Start grace period instead of immediate disconnection
      if (this.isConnected || this.isInitialized) {
        DevLogger.log(
          'PerpsConnectionManager: Starting grace period before disconnection',
        );
        this.scheduleGracePeriodDisconnection();
      }
    }
  }

  // Balance persistence removed - portfolio balances now use live account data directly

  /**
   * Pre-load critical WebSocket subscriptions to populate cache
   * This ensures positions and orders are available immediately when components mount
   * Uses the StreamManager singleton to ensure single WebSocket connections
   * Also sets up balance update subscriptions for portfolio integration
   */
  private async preloadSubscriptions(): Promise<void> {
    // Only pre-load once per session, and guard against concurrent calls
    if (this.hasPreloaded || this.isPreloading) {
      DevLogger.log(
        'PerpsConnectionManager: Already pre-loaded or preloading, skipping',
      );
      return;
    }

    this.isPreloading = true;
    try {
      DevLogger.log(
        'PerpsConnectionManager: Pre-loading WebSocket subscriptions via StreamManager',
      );
      this.hasPreloaded = true;

      // Get the singleton StreamManager instance
      const streamManager = getStreamManagerInstance();

      // Pre-warm all channels, including prices for all markets when allowed
      // This creates persistent subscriptions that keep connections alive
      // Store cleanup functions to call when leaving Perps
      const positionCleanup = streamManager.positions.prewarm();
      const orderCleanup = streamManager.orders.prewarm();
      const accountCleanup = streamManager.account.prewarm();
      if (this.isMarketDataPrewarmEnabled) {
        this.prewarmCleanups.push(streamManager.marketData.prewarm());
      } else {
        // Refills a list that is already on screen, and is a no-op otherwise.
        streamManager.marketData.reconnect();
      }
      const oiCapCleanup = streamManager.oiCaps.prewarm();
      const fillsCleanup = streamManager.fills.prewarm();

      // Portfolio balance updates are now handled by usePerpsPortfolioBalance via usePerpsLiveAccount

      // Position updates are no longer needed for balance persistence since we use live streams
      // Register every cleanup before waiting, so that a teardown in the
      // meantime still runs them.
      this.prewarmCleanups.push(
        positionCleanup,
        orderCleanup,
        accountCleanup,
        oiCapCleanup,
        fillsCleanup,
        () => streamManager.prices.cleanupPrewarm(),
      );
      await this.startPriceStream();

      // Give subscriptions a moment to receive initial data
      await wait(PERPS_CONSTANTS.InitialDataDelayMs);

      DevLogger.log(
        'PerpsConnectionManager: Pre-loading complete with persistent subscriptions',
      );
    } catch (error) {
      Logger.error(
        ensureError(error, 'PerpsConnectionManager.preloadSubscriptions'),
        {
          tags: { feature: PERPS_CONSTANTS.FeatureName },
          context: {
            name: 'PerpsConnectionManager.preloadSubscriptions',
            data: { message: 'Error pre-loading subscriptions' },
          },
        },
      );
      // Non-critical error - components will still work with on-demand subscriptions
    } finally {
      this.isPreloading = false;
    }
  }

  /**
   * Prewarm every market's price, or subscribe only to the symbols that mounted
   * screens ask for when the device or network tier rules the prewarm out.
   * `preloadSubscriptions` registers the cleanup for both.
   */
  private async startPriceStream(): Promise<void> {
    const { prices } = getStreamManagerInstance();
    if (this.isPricePrewarmEnabled) {
      await prices.prewarm();
      return;
    }
    prices.cleanupPrewarm();
    prices.reconnect();
  }

  /**
   * Allow or stop the all-market price prewarm. Applies immediately to a live
   * connection, otherwise to the next one.
   */
  setPricePrewarmEnabled(isEnabled: boolean): void {
    if (this.isPricePrewarmEnabled === isEnabled) {
      return;
    }
    this.isPricePrewarmEnabled = isEnabled;
    if (!this.hasPreloaded) {
      return;
    }
    this.startPriceStream().catch((error) => {
      Logger.error(
        ensureError(error, 'PerpsConnectionManager.setPricePrewarmEnabled'),
        { tags: { feature: PERPS_CONSTANTS.FeatureName } },
      );
    });
  }

  /**
   * Allow or stop fetching the market list, from the next connection on, before
   * a screen subscribes to it.
   */
  setMarketDataPrewarmEnabled(isEnabled: boolean): void {
    this.isMarketDataPrewarmEnabled = isEnabled;
  }

  /**
   * Clean up pre-loaded subscriptions
   * Called when leaving the Perps environment
   */
  private cleanupPreloadedSubscriptions(): void {
    if (this.prewarmCleanups.length === 0) {
      DevLogger.log(
        'PerpsConnectionManager: No pre-warm subscriptions to cleanup',
      );
      return;
    }

    DevLogger.log(
      `PerpsConnectionManager: Cleaning up ${this.prewarmCleanups.length} pre-warm subscriptions`,
    );

    // Call all cleanup functions
    this.prewarmCleanups.forEach((cleanup) => {
      try {
        cleanup();
      } catch (error) {
        DevLogger.log(
          'PerpsConnectionManager: Error during pre-warm cleanup',
          error,
        );
      }
    });

    // Clear the array
    this.prewarmCleanups = [];
    DevLogger.log('PerpsConnectionManager: Pre-warm cleanup complete');
  }

  getConnectionState() {
    return {
      isConnected: this.isConnected,
      isConnecting: this.isConnecting,
      isInitialized: this.isInitialized,
      isDisconnecting: this.isDisconnecting,
      isInGracePeriod: this.isInGracePeriod,
      error: this.error,
    };
  }

  getInitializedMarketContextKey(): string | null {
    return this.initializedMarketContextKey;
  }

  getConnectionGeneration(): number {
    return this.connectionGeneration;
  }

  getInitializedConnectionGeneration(): number | null {
    return this.initializedConnectionGeneration;
  }

  getInitializedUserContextKey(): string | null {
    return this.initializedUserContextKey;
  }

  /** Whether the initialized provider is the selected one, not a previous one. */
  private isSelectedMarketContextReady(): boolean {
    return (
      this.isInitialized &&
      this.initializedMarketContextKey === this.getSelectedMarketContextKey()
    );
  }

  /**
   * Runs a one-off read that the controller answers from its active provider,
   * or from Hyperliquid while none is initialized. Waits while the connection
   * closes or moves to another provider, because the previous provider would
   * still answer, and keeps an unused connection open until the read is done.
   *
   * @param read - The read. Receives whether the selected provider answers.
   * @param selection - The network and provider the caller wants data for. The
   * read fails when they are no longer selected, so that the caller does not
   * store another selection's data under this one.
   * @param selection.network - The Perps network.
   * @param selection.provider - The Perps provider.
   * @returns The result of the read.
   */
  async readFromSelectedProvider<Result>(
    read: (isInitialized: boolean) => Promise<Result>,
    selection: {
      network: ReturnType<typeof selectPerpsNetwork>;
      provider: ReturnType<typeof selectPerpsProvider>;
    },
  ): Promise<Result> {
    let waitedMs = 0;
    while (
      this.isDisconnecting ||
      (this.isConnected && !this.isSelectedMarketContextReady())
    ) {
      if (waitedMs >= PERPS_CONSTANTS.ConnectionAttemptTimeoutMs) {
        throw new Error('Perps provider did not settle');
      }
      await wait(PROVIDER_SETTLE_POLL_MS);
      waitedMs += PROVIDER_SETTLE_POLL_MS;
    }
    const state = store.getState();
    if (
      selectPerpsNetwork(state) !== selection.network ||
      selectPerpsProvider(state) !== selection.provider
    ) {
      throw new Error('Perps selection changed before the read');
    }
    const isInitialized = this.isInitialized;
    const result = read(isInitialized);
    if (!isInitialized) {
      return result;
    }
    this.providerReads.add(result);
    try {
      return await result;
    } finally {
      this.providerReads.delete(result);
    }
  }

  isSelectedUserContextReady(): boolean {
    return (
      this.initializedUserContextKey !== null &&
      this.initializedUserContextKey === this.getSelectedUserContextKey()
    );
  }

  subscribeToInitializedUserContext(listener: () => void): () => void {
    this.initializedUserContextListeners.add(listener);
    return () => this.initializedUserContextListeners.delete(listener);
  }

  subscribeToInitializedMarketContext(listener: () => void): () => void {
    this.initializedMarketContextListeners.add(listener);
    return () => this.initializedMarketContextListeners.delete(listener);
  }

  subscribeToConnectionGeneration(listener: () => void): () => void {
    this.connectionGenerationListeners.add(listener);
    return () => this.connectionGenerationListeners.delete(listener);
  }

  /**
   * Returns a promise that resolves when the current connection attempt completes.
   * If no connection is in progress, resolves immediately.
   * Used by StreamChannel.ensureReady() to await connection instead of blind polling.
   */
  async waitForConnection(): Promise<void> {
    if (this.initPromise) {
      try {
        await this.initPromise;
      } catch {
        // Connection failed — caller will check getConnectionState()
      }
    }
    if (this.pendingReconnectPromise) {
      try {
        await this.pendingReconnectPromise;
      } catch {
        // Reconnection failed — caller will check getConnectionState()
      }
    }
  }

  /**
   * Check if the manager is fully disconnected and ready to connect
   */
  isFullyDisconnected(): boolean {
    return (
      !this.isConnected &&
      !this.isInitialized &&
      !this.isConnecting &&
      !this.isDisconnecting &&
      this.connectionRefCount === 0
    );
  }

  /**
   * Returns the active provider name from the PerpsController state.
   * Used for consistent error/breadcrumb tagging without coupling callers to Engine.
   */
  getActiveProviderName(): string | undefined {
    try {
      return Engine.context.PerpsController.state.activeProvider;
    } catch {
      return undefined;
    }
  }

  /**
   * Clear unified account cache for a specific address
   * Useful for debugging or allowing user to retry after rejecting signature
   * Note: This only clears unified account state, preserving builder fee and referral states
   */
  clearUnifiedAccountCache(
    network: 'mainnet' | 'testnet',
    userAddress: string,
  ): void {
    TradingReadinessCache.clearUnifiedAccount(network, userAddress);
    DevLogger.log('PerpsConnectionManager: Unified Account cache cleared', {
      network,
      userAddress,
    });
  }

  /**
   * Clear all signing operation caches for all users
   * Useful for debugging or app-level cache resets
   * WARNING: This clears ALL signing states (dexAbstraction, builderFee, referral) for ALL users
   */
  clearAllSigningCache(): void {
    TradingReadinessCache.clearAll();
    DevLogger.log('PerpsConnectionManager: All signing cache cleared');
  }

  /**
   * @deprecated Use clearAllSigningCache() instead - this method name is misleading
   * as it clears ALL signing operation states, not just DEX abstraction
   */
  clearAllDexAbstractionCache(): void {
    this.clearAllSigningCache();
  }
}

export const PerpsConnectionManager = PerpsConnectionManagerClass.getInstance();

export default PerpsConnectionManager;
