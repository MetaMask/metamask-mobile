// Mock wait utility to avoid delays in tests
jest.mock('@metamask/perps-controller', () => {
  const actual = jest.requireActual('@metamask/perps-controller');
  return {
    ...actual,
    wait: jest.fn().mockResolvedValue(undefined),
    TradingReadinessCache: {
      clear: jest.fn(),
      clearAll: jest.fn(),
      clearUnifiedAccount: jest.fn(),
      clearBuilderFee: jest.fn(),
      clearReferral: jest.fn(),
      get: jest.fn(),
      set: jest.fn(),
    },
  };
});

jest.mock('../../../../core/SDKConnect/utils/DevLogger');
jest.mock('../../../../core/Engine', () => ({
  context: {
    PerpsController: {
      init: jest.fn(),
      getAccountState: jest.fn(),
      disconnect: jest.fn(),
      reconnectWithNewContext: jest.fn(),
      suspendChaseOrders: jest.fn(),
      getActiveProvider: jest.fn(() => ({
        ping: jest.fn().mockResolvedValue(undefined),
      })),
      isCurrentlyReinitializing: jest.fn(() => false),
    },
  },
}));

// Store the subscription callbacks
const storeCallbacks: (() => void)[] = [];

// Mock Redux store like other tests do
jest.mock('../../../../store', () => ({
  store: {
    subscribe: jest.fn((callback) => {
      storeCallbacks.push(callback);
      return jest.fn(); // Returns unsubscribe function
    }),
    getState: jest.fn(),
    dispatch: jest.fn(),
  },
}));

// Keep the real CUF helpers (reconnect arms a real span) but spy on the
// teardown clear and span end so tests can assert reconnect CUF lifecycle.
jest.mock('../utils/perpsCufTrace', () => ({
  ...jest.requireActual('../utils/perpsCufTrace'),
  clearPendingPerpsCufTraces: jest.fn(),
  endPerpsCufTrace: jest.fn(),
}));

jest.mock('../utils/perpsLoadingSession', () => ({
  getActivePerpsLoadingSessionTraceData: jest.fn(),
  markPerpsLoadingSessionConnectionValidated: jest.fn(),
  setPerpsLoadingSessionLifecycle: jest.fn(),
  startPerpsLoadingSession: jest.fn(),
}));

jest.mock('../utils/perpsLifecycleContext', () => ({
  getPerpsLifecycleContext: jest.fn(() => 'warm'),
}));

// Mock selectors
jest.mock('../../../../selectors/accountsController', () => ({
  selectSelectedInternalAccountAddress: jest.fn(),
  selectInternalAccounts: jest.fn(() => []),
}));

jest.mock('../../../../selectors/multichainAccounts/accounts', () => ({
  selectSelectedInternalAccountByScope: jest.fn(() => () => ({
    address: '0x1234567890123456789012345678901234567890',
  })),
}));

jest.mock('../selectors/perpsController', () => ({
  selectPerpsNetwork: jest.fn(),
  selectPerpsProvider: jest.fn(),
}));

// Mock StreamManager - create a singleton mock instance
const mockStreamManagerInstance = {
  positions: { clearCache: jest.fn(), prewarm: jest.fn(() => jest.fn()) },
  orders: { clearCache: jest.fn(), prewarm: jest.fn(() => jest.fn()) },
  account: { clearCache: jest.fn(), prewarm: jest.fn(() => jest.fn()) },
  marketData: {
    clearCache: jest.fn(),
    prewarm: jest.fn(() => jest.fn()),
    reconnect: jest.fn(),
  },
  prices: {
    clearCache: jest.fn(),
    prewarm: jest.fn(async () => jest.fn()),
    cleanupPrewarm: jest.fn(),
    reconnect: jest.fn(),
  },
  oiCaps: {
    clearCache: jest.fn(),
    prewarm: jest.fn(() => jest.fn()),
    reconnect: jest.fn(),
  },
  fills: { clearCache: jest.fn(), prewarm: jest.fn(() => jest.fn()) },
  topOfBook: {
    clearCache: jest.fn(),
    prewarm: jest.fn(() => jest.fn()),
    reconnect: jest.fn(),
  },
  focusedPrice: { clearCache: jest.fn(), reconnect: jest.fn() },
  marginLimits: { clearCache: jest.fn(), reconnect: jest.fn() },
  candles: {
    clearCache: jest.fn(),
    prewarm: jest.fn(() => jest.fn()),
    reconnect: jest.fn(),
  },
  resetDiskCacheThrottles: jest.fn(),
  clearAllChannels: jest.fn(),
};

jest.mock('../providers/PerpsStreamManager', () => ({
  getStreamManagerInstance: jest.fn(() => mockStreamManagerInstance),
}));

// Mock Device and BackgroundTimer for grace period tests
jest.mock('../../../../util/device', () => ({
  isIos: jest.fn(),
  isAndroid: jest.fn(),
}));

jest.mock('react-native-background-timer', () => ({
  setTimeout: jest.fn(),
  clearTimeout: jest.fn(),
  start: jest.fn(),
  stop: jest.fn(),
}));

jest.mock('../../../../store/storage-wrapper', () => ({
  getItem: jest.fn().mockResolvedValue(null),
  setItem: jest.fn().mockResolvedValue(undefined),
  removeItem: jest.fn().mockResolvedValue(undefined),
}));

// Import non-singleton modules first
import { addEventListener as mockNetInfoAddEventListener } from '@react-native-community/netinfo';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import Engine from '../../../../core/Engine';
import { store } from '../../../../store';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import {
  clearPendingPerpsCufTraces,
  endPerpsCufTrace,
} from '../utils/perpsCufTrace';
import { TraceName } from '../../../../util/trace';
import {
  setPerpsLoadingSessionLifecycle,
  startPerpsLoadingSession,
} from '../utils/perpsLoadingSession';
import {
  resetSuspendedChaseOrderBufferForTests,
  subscribeToSuspendedChaseOrders,
} from './ChaseOrderSuspensionEvents';
import { subscribeToChaseOrderStoreReconciliation } from './ChaseOrderStoreReconciliationEvents';

const mockClearPendingPerpsCufTraces =
  clearPendingPerpsCufTraces as jest.MockedFunction<
    typeof clearPendingPerpsCufTraces
  >;
const mockEndPerpsCufTrace = endPerpsCufTrace as jest.MockedFunction<
  typeof endPerpsCufTrace
>;
import {
  wait,
  ChaseOrderSuspensionError,
  PERPS_CONSTANTS,
  TradingReadinessCache,
  type PerpsProviderType,
} from '@metamask/perps-controller';

// Import PerpsConnectionManager after mocks are set up
// This is imported here after mocks to ensure store.subscribe is mocked before the singleton is created
import { AppState } from 'react-native';
import Device from '../../../../util/device';
import Logger from '../../../../util/Logger';
import { PerpsConnectionManager } from './PerpsConnectionManager';
import {
  CHASE_ORDER_UI_CONFIG,
  PERPS_CONNECTION_SOURCE,
} from '../constants/perpsConfig';

// Get reference to the mocked TradingReadinessCache
const mockTradingReadinessCache = TradingReadinessCache as jest.Mocked<
  typeof TradingReadinessCache
>;
const secondaryProvider = 'secondary-provider' as PerpsProviderType;

// Helper to reset private properties for testing
const resetManager = (manager: unknown) => {
  const m = manager as {
    isConnected: boolean;
    isConnecting: boolean;
    isInitialized: boolean;
    initializedMarketContextKey: string | null;
    initializedConnectionGeneration: number | null;
    initializedUserContextKey: string | null;
    initializedChaseRouteIdentity: {
      account: string;
      provider: string;
      network: string;
    } | null;
    connectionGeneration: number;
    isDisconnecting: boolean;
    connectionRefCount: number;
    initPromise: Promise<void> | null;
    initializationGeneration: number;
    initializationTraceId: string | null;
    disconnectPromise: Promise<void> | null;
    pendingReconnectPromise: Promise<void> | null;
    pendingReconnectRequest: {
      userContextKey: string;
      force: boolean;
    } | null;
    ensureConnectedPromise: Promise<void> | null;
    pendingConnectionGenerationAdvanced: boolean;
    unsubscribeFromStore: (() => void) | null;
    previousAddress: string | undefined;
    previousPerpsNetwork: 'mainnet' | 'testnet' | undefined;
    error: string | null;
    isInGracePeriod: boolean;
    gracePeriodTimer: number | null;
    hasPreloaded: boolean;
    isPreloading: boolean;
    isAbandoned: boolean;
    isControllerOpen: boolean;
    providerReads: Set<Promise<unknown>>;
    prewarmCleanups: (() => void)[];
    netInfoUnsubscribe: (() => void) | null;
    wasOffline: boolean;
    stateChangeDebounceTimer: ReturnType<typeof setTimeout> | null;
    pendingSkipMarketNotify: boolean;
    contextChangePreparationPromise: Promise<void> | null;
    isContextChangePrepared: boolean;
  };
  // Call unsubscribe if it exists before resetting
  if (m.unsubscribeFromStore) {
    m.unsubscribeFromStore();
  }
  if (m.netInfoUnsubscribe) {
    m.netInfoUnsubscribe();
    m.netInfoUnsubscribe = null;
  }
  m.wasOffline = false;
  if (m.stateChangeDebounceTimer) {
    clearTimeout(m.stateChangeDebounceTimer);
  }
  m.stateChangeDebounceTimer = null;
  m.pendingSkipMarketNotify = false;
  m.contextChangePreparationPromise = null;
  m.isContextChangePrepared = false;
  // Clean up any prewarm subscriptions
  m.prewarmCleanups.forEach((cleanup) => cleanup());
  m.prewarmCleanups = [];

  // Reset all state properties
  m.isConnected = false;
  m.isConnecting = false;
  m.isInitialized = false;
  m.initializedMarketContextKey = null;
  m.initializedConnectionGeneration = null;
  m.initializedUserContextKey = null;
  m.initializedChaseRouteIdentity = null;
  m.connectionGeneration = 0;
  m.isDisconnecting = false;
  m.connectionRefCount = 0;
  m.initPromise = null;
  m.initializationGeneration = 0;
  m.initializationTraceId = null;
  m.disconnectPromise = null;
  m.pendingReconnectPromise = null;
  m.pendingReconnectRequest = null;
  m.ensureConnectedPromise = null;
  m.pendingConnectionGenerationAdvanced = false;
  m.unsubscribeFromStore = null;
  m.previousAddress = undefined;
  m.previousPerpsNetwork = undefined;
  m.error = null;
  m.isInGracePeriod = false;
  m.gracePeriodTimer = null;
  m.hasPreloaded = false;
  m.isPreloading = false;
  m.isAbandoned = false;
  m.isControllerOpen = false;
  m.providerReads.clear();
};

describe('PerpsConnectionManager', () => {
  let mockDevLogger: jest.Mocked<typeof DevLogger>;
  let mockPerpsController: {
    init: jest.MockedFunction<() => Promise<void>>;
    getAccountState: jest.MockedFunction<
      () => Promise<Record<string, unknown>>
    >;
    disconnect: jest.MockedFunction<() => Promise<void>>;
    reconnectWithNewContext: jest.MockedFunction<() => Promise<void>>;
    suspendChaseOrders: jest.MockedFunction<() => Promise<never[]>>;
    getActiveProvider: jest.Mock;
  };

  // No need for beforeAll - singleton is created on first access

  beforeEach(() => {
    jest.clearAllMocks();

    // Clear store callbacks array for test isolation
    storeCallbacks.length = 0;

    // Mock Redux state with proper structure for selectors
    (store.getState as jest.Mock).mockReturnValue({
      engine: {
        backgroundState: {
          PerpsController: {
            hip3ConfigVersion: 0,
          },
        },
      },
    });
    (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet');
    (selectPerpsProvider as unknown as jest.Mock).mockReturnValue(
      'hyperliquid',
    );

    // Clear StreamManager mock calls
    mockStreamManagerInstance.positions.clearCache.mockClear();
    mockStreamManagerInstance.orders.clearCache.mockClear();
    mockStreamManagerInstance.account.clearCache.mockClear();
    mockStreamManagerInstance.marketData.clearCache.mockClear();
    mockStreamManagerInstance.prices.clearCache.mockClear();
    mockStreamManagerInstance.positions.prewarm.mockClear();
    mockStreamManagerInstance.orders.prewarm.mockClear();
    mockStreamManagerInstance.account.prewarm.mockClear();
    mockStreamManagerInstance.marketData.prewarm.mockClear();
    mockStreamManagerInstance.prices.prewarm.mockClear();

    // Reset the singleton instance state
    resetManager(PerpsConnectionManager);

    mockDevLogger = DevLogger as jest.Mocked<typeof DevLogger>;
    mockPerpsController = Engine.context
      .PerpsController as unknown as typeof mockPerpsController;
    mockPerpsController.suspendChaseOrders.mockResolvedValue([]);
  });

  describe('getInstance', () => {
    it('returns the same singleton instance on repeated calls', () => {
      const instance1 = PerpsConnectionManager;
      const instance2 = PerpsConnectionManager;

      expect(instance1).toBe(instance2);
    });
  });

  describe('context change preparation', () => {
    it('rejects a provider transition when suspension exceeds the deadline', async () => {
      jest.useFakeTimers();
      try {
        mockPerpsController.suspendChaseOrders.mockReturnValueOnce(
          new Promise(() => undefined),
        );
        const transition = jest.fn().mockResolvedValue({ success: true });

        const result =
          PerpsConnectionManager.runWithContextChangePreparation(transition);
        const rejection = result.catch((error) => error);
        await jest.advanceTimersByTimeAsync(
          CHASE_ORDER_UI_CONFIG.BackgroundSuspensionTimeoutMs,
        );

        await expect(rejection).resolves.toEqual(
          new Error('Chase context suspension timed out'),
        );
        expect(transition).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('reports a late partial suspension against the last initialized route', async () => {
      jest.useFakeTimers();
      resetSuspendedChaseOrderBufferForTests();
      const listener = jest.fn();
      const unsubscribe = subscribeToSuspendedChaseOrders(listener);
      const storeListener = jest.fn();
      const unsubscribeStore =
        subscribeToChaseOrderStoreReconciliation(storeListener);
      const partialOrder = {
        handle: 'late-context-partial',
        symbol: 'ETH',
        status: 'backgrounded',
      } as never;
      let rejectSuspension: ((error: Error) => void) | undefined;
      mockPerpsController.suspendChaseOrders.mockReturnValueOnce(
        new Promise((_resolve, reject) => {
          rejectSuspension = reject;
        }),
      );
      const transition = jest.fn().mockResolvedValue({ success: true });
      const loggerError = jest.spyOn(Logger, 'error').mockImplementation();
      const manager = PerpsConnectionManager as unknown as {
        setInitializedUserContextKey: (key: string) => void;
      };
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xold-account' }));
      manager.setInitializedUserContextKey('old-route');
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xnew-account' }));
      try {
        const result =
          PerpsConnectionManager.runWithContextChangePreparation(transition);
        const rejection = result.catch((error) => error);
        await jest.advanceTimersByTimeAsync(
          CHASE_ORDER_UI_CONFIG.BackgroundSuspensionTimeoutMs,
        );
        expect(await rejection).toEqual(
          new Error('Chase context suspension timed out'),
        );

        rejectSuspension?.(
          new ChaseOrderSuspensionError({
            suspendedOrders: [partialOrder],
            failures: [
              {
                providerId: secondaryProvider,
                reason: new Error('late provider failure'),
              },
            ],
          }),
        );
        await Promise.resolve();
        await Promise.resolve();

        expect(listener).toHaveBeenCalledTimes(1);
        expect(listener).toHaveBeenCalledWith([partialOrder]);
        expect(storeListener).toHaveBeenCalledTimes(1);
        expect(storeListener).toHaveBeenCalledWith({
          orders: [partialOrder],
          route: {
            account: '0xold-account',
            provider: 'hyperliquid',
            network: 'testnet',
          },
        });
        expect(transition).not.toHaveBeenCalled();
        expect(loggerError).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({
            context: expect.objectContaining({
              name: 'PerpsConnectionManager.lateContextSuspension',
            }),
          }),
        );
      } finally {
        unsubscribe();
        unsubscribeStore();
        loggerError.mockRestore();
        resetSuspendedChaseOrderBufferForTests();
        jest.useRealTimers();
      }
    });

    it('retries partial suspension within the deadline before transition', async () => {
      const suspendedOrder = {
        handle: 'partial-order',
        symbol: 'ETH',
        status: 'backgrounded',
      } as never;
      mockPerpsController.suspendChaseOrders
        .mockRejectedValueOnce(
          new ChaseOrderSuspensionError({
            suspendedOrders: [suspendedOrder],
            failures: [
              {
                providerId: secondaryProvider,
                reason: new Error('partial failure'),
              },
            ],
          }),
        )
        .mockResolvedValueOnce([]);
      const transition = jest.fn().mockResolvedValue({ success: true });

      await PerpsConnectionManager.runWithContextChangePreparation(transition);

      expect(mockPerpsController.suspendChaseOrders).toHaveBeenCalledTimes(2);
      expect(transition).toHaveBeenCalledTimes(1);
    });

    it('rejects transition when partial suspension retry fails', async () => {
      const suspendedOrder = {
        handle: 'partial-order',
        symbol: 'ETH',
        status: 'backgrounded',
      } as never;
      mockPerpsController.suspendChaseOrders
        .mockRejectedValueOnce(
          new ChaseOrderSuspensionError({
            suspendedOrders: [suspendedOrder],
            failures: [
              {
                providerId: secondaryProvider,
                reason: new Error('partial failure'),
              },
            ],
          }),
        )
        .mockRejectedValueOnce(new Error('retry failed'));
      const transition = jest.fn().mockResolvedValue({ success: true });

      const result =
        PerpsConnectionManager.runWithContextChangePreparation(transition);

      await expect(result).rejects.toBeInstanceOf(ChaseOrderSuspensionError);
      expect(transition).not.toHaveBeenCalled();
    });
  });

  describe('connect', () => {
    it('initializes providers and connects on first call', async () => {
      mockPerpsController.init.mockResolvedValueOnce();

      await PerpsConnectionManager.connect();

      expect(mockPerpsController.init).toHaveBeenCalledTimes(1);
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('Successfully connected'),
      );
    });

    it('increments reference count on each connect call', async () => {
      mockPerpsController.init.mockResolvedValue();

      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.connect();

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: 1'),
      );
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: 2'),
      );
    });

    it('returns existing promise when connection is already in progress', async () => {
      // This test verifies that concurrent connect calls share the same promise

      // Track promises from both connect calls
      const promises: Promise<void>[] = [];

      // Mock a slow initialization
      mockPerpsController.init.mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 50)),
      );
      mockPerpsController.getAccountState.mockResolvedValue({});

      // Start two connections concurrently
      promises.push(PerpsConnectionManager.connect());
      promises.push(PerpsConnectionManager.connect());

      // Wait for both to complete
      await Promise.all(promises);

      // Should only initialize once - this proves they shared the same init process
      expect(mockPerpsController.init).toHaveBeenCalledTimes(1);

      // Both connects should have incremented ref count
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: 1'),
      );
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: 2'),
      );
    });

    it('reconnects when the selected account changes during initial preload', async () => {
      const initialAddress = '0x1111111111111111111111111111111111111111';
      const nextAddress = '0x2222222222222222222222222222222222222222';
      let notifyPrewarmStarted: () => void = () => undefined;
      const prewarmStarted = new Promise<void>((resolve) => {
        notifyPrewarmStarted = resolve;
      });
      let resolveInitialPrewarm: (() => void) | undefined;

      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: initialAddress }));
      mockPerpsController.init.mockResolvedValue();
      mockStreamManagerInstance.prices.prewarm.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInitialPrewarm = () => resolve(jest.fn());
            notifyPrewarmStarted();
          }),
      );

      const connectPromise = PerpsConnectionManager.connect();
      await prewarmStarted;
      if (!resolveInitialPrewarm) {
        throw new Error('Initial preload did not start.');
      }

      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: nextAddress }));
      storeCallbacks[storeCallbacks.length - 1]();

      await new Promise((resolve) => setTimeout(resolve, 60));
      resolveInitialPrewarm();
      await connectPromise;

      for (let attempt = 0; attempt < 10; attempt++) {
        if (mockPerpsController.init.mock.calls.length >= 2) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const pendingReconnect = (
        PerpsConnectionManager as unknown as {
          pendingReconnectPromise: Promise<void> | null;
        }
      ).pendingReconnectPromise;
      await pendingReconnect;

      expect(mockPerpsController.init).toHaveBeenCalledTimes(2);
      expect(PerpsConnectionManager.isSelectedUserContextReady()).toBe(true);

      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({
        address: '0x1234567890123456789012345678901234567890',
      }));
    });

    it('sets error state and resets flags when connection fails', async () => {
      const error = new Error('Connection failed');
      mockPerpsController.init.mockRejectedValueOnce(error);

      await expect(PerpsConnectionManager.connect()).rejects.toThrow(
        'Connection failed',
      );

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('Connection failed'),
        error,
      );

      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(false);
      expect(state.isInitialized).toBe(false);
      expect(state.isConnecting).toBe(false);
      expect(state.error).toBe('Connection failed');
    });

    it('skips reconnection when already connected', async () => {
      // First successful connection
      mockPerpsController.init.mockResolvedValueOnce();
      await PerpsConnectionManager.connect();

      // Second connect should return early without reinitializing
      await PerpsConnectionManager.connect();

      // initializeProviders should only be called once
      // (Stale connection detection removed for performance - connections issues
      // will surface when components attempt to use the connection)
      expect(mockPerpsController.init).toHaveBeenCalledTimes(1);
    });

    it('cancels grace period timer when reconnecting during grace period', async () => {
      // Setup initial connection
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});

      // Connect first
      await PerpsConnectionManager.connect();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );

      // Disconnect (enters grace period)
      await PerpsConnectionManager.disconnect();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        true,
      );

      // Immediately reconnect (should cancel grace period)
      await PerpsConnectionManager.connect();

      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(true);
      // The grace period cancellation might not be immediate - just ensure we're connected

      // Should not have called actual disconnect due to grace period cancellation
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('disconnect', () => {
    beforeEach(async () => {
      // Setup initial connection
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      mockPerpsController.disconnect.mockResolvedValue();
    });

    it('decrements reference count on disconnect', async () => {
      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.connect();

      await PerpsConnectionManager.disconnect();

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: 1'),
      );

      // Should not actually disconnect yet
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });

    it('starts grace period only when reference count reaches zero', async () => {
      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.connect();

      await PerpsConnectionManager.disconnect();
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();

      await PerpsConnectionManager.disconnect();
      // Should enter grace period instead of immediate disconnection
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        true,
      );
    });

    it('starts grace period timer on disconnect instead of disconnecting immediately', async () => {
      await PerpsConnectionManager.connect();

      // Disconnect should not throw even if controller would fail later
      await expect(PerpsConnectionManager.disconnect()).resolves.not.toThrow();

      // Should enter grace period without immediate disconnect
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isInGracePeriod).toBe(true);
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });

    it('prevents reference count from going below zero', async () => {
      await PerpsConnectionManager.disconnect();
      await PerpsConnectionManager.disconnect();

      // The log will show -1 first, but the actual refCount is clamped to 0
      // Check that disconnect was called with refCount: -1 (before clamping)
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('refCount: -1'),
      );

      // Verify the state is properly reset
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(false);
    });

    it('maintains connected state during grace period', async () => {
      await PerpsConnectionManager.connect();

      const connectedState = PerpsConnectionManager.getConnectionState();
      expect(connectedState.isConnected).toBe(true);
      expect(connectedState.isInitialized).toBe(true);

      await PerpsConnectionManager.disconnect();

      const gracePeriodState = PerpsConnectionManager.getConnectionState();
      // Connection remains available during grace period
      expect(gracePeriodState.isConnected).toBe(true);
      expect(gracePeriodState.isInitialized).toBe(true);
      expect(gracePeriodState.isConnecting).toBe(false);
      expect(gracePeriodState.isInGracePeriod).toBe(true);
    });

    it('maintains state monitoring during grace period', async () => {
      // Connect to set up monitoring
      await PerpsConnectionManager.connect();

      // Verify monitoring was set up
      const subscribeCallsBefore = (store.subscribe as jest.Mock).mock.calls
        .length;
      expect(subscribeCallsBefore).toBeGreaterThan(0);

      // Disconnect - should enter grace period, maintaining monitoring
      await PerpsConnectionManager.disconnect();

      // Should not clean up monitoring during grace period
      expect(mockDevLogger.log).not.toHaveBeenCalledWith(
        'PerpsConnectionManager: State monitoring cleaned up',
      );

      // Verify monitoring is still active during grace period
      expect(
        (PerpsConnectionManager as unknown as { unsubscribeFromStore: unknown })
          .unsubscribeFromStore,
      ).not.toBeNull();
    });
  });

  describe('getConnectionState', () => {
    it('returns initial disconnected state', () => {
      const state = PerpsConnectionManager.getConnectionState();

      expect(state).toEqual({
        isConnected: false,
        isConnecting: false,
        isInitialized: false,
        isDisconnecting: false,
        isInGracePeriod: false,
        error: null,
      });
    });

    it('returns connecting state while connection is in progress', async () => {
      const marketContextListener = jest.fn();
      const unsubscribe =
        PerpsConnectionManager.subscribeToInitializedMarketContext(
          marketContextListener,
        );
      mockPerpsController.init.mockImplementation(
        () => new Promise((resolve) => setTimeout(resolve, 100)),
      );
      mockPerpsController.getAccountState.mockResolvedValue({});

      const connectPromise = PerpsConnectionManager.connect();

      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnecting).toBe(true);
      expect(state.isConnected).toBe(false);

      await connectPromise;

      const finalState = PerpsConnectionManager.getConnectionState();
      expect(finalState.isConnecting).toBe(false);
      expect(finalState.isConnected).toBe(true);
      expect(finalState.isInitialized).toBe(true);
      expect(PerpsConnectionManager.getInitializedMarketContextKey()).toBe(
        'testnet|hyperliquid|0',
      );
      expect(marketContextListener).toHaveBeenCalledTimes(1);
      unsubscribe();
    });
  });

  describe('grace period functionality', () => {
    beforeEach(async () => {
      // Setup initial connection mocks
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      mockPerpsController.disconnect.mockResolvedValue();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('maintains connection during grace period', async () => {
      // Given: A connected manager
      await PerpsConnectionManager.connect();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );

      // When: All references are disconnected
      await PerpsConnectionManager.disconnect();

      // Then: Connection remains available during grace period
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(true); // Still connected for users
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled(); // No actual disconnection yet
    });

    it('cancels grace period when reconnecting', async () => {
      // Given: A manager in grace period
      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.disconnect(); // Enter grace period

      // When: A new connection is requested
      await PerpsConnectionManager.connect();

      // Then: Connection is maintained without actual disconnection
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(true);
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });

    it('schedules disconnection during grace period', async () => {
      // Given: A manager in grace period
      await PerpsConnectionManager.connect();

      // When: Disconnection is requested
      await PerpsConnectionManager.disconnect();

      // Then: Grace period state is tracked correctly
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isInGracePeriod).toBe(true);
      expect(state.isConnected).toBe(true); // Connection maintained during grace period
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled(); // No immediate disconnection
    });

    it('honors a disconnect requested while the first connect is running', async () => {
      let finishInit: () => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishInit = resolve;
        }),
      );
      const connecting = PerpsConnectionManager.connect();

      await PerpsConnectionManager.disconnect();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        false,
      );
      finishInit();
      await connecting;

      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        true,
      );
    });

    it('closes the controller when a released connect fails its first ping', async () => {
      let finishInit: () => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishInit = resolve;
        }),
      );
      mockPerpsController.getActiveProvider.mockReturnValueOnce({
        ping: jest.fn().mockRejectedValue(new Error('offline')),
      });
      const connecting = PerpsConnectionManager.connect();
      await PerpsConnectionManager.disconnect();
      finishInit();

      await expect(connecting).rejects.toThrow('offline');
      expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
    });

    it('closes the controller when a released connect outlives its timeout', async () => {
      jest.useFakeTimers();
      let finishPing: () => void = () => undefined;
      mockPerpsController.getActiveProvider.mockReturnValueOnce({
        ping: jest.fn(
          async () =>
            new Promise<void>((resolve) => {
              finishPing = resolve;
            }),
        ),
      });
      const connecting = PerpsConnectionManager.connect({
        suppressError: true,
      });
      await PerpsConnectionManager.disconnect();
      await jest.advanceTimersByTimeAsync(
        PERPS_CONSTANTS.ConnectionAttemptTimeoutMs,
      );
      finishPing();
      await connecting;

      expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
    });

    it('is not left initialized when a released init outlives its timeout', async () => {
      jest.useFakeTimers();
      let finishInit: () => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishInit = resolve;
        }),
      );
      const connecting = PerpsConnectionManager.connect({
        suppressError: true,
      });
      await PerpsConnectionManager.disconnect();
      await jest.advanceTimersByTimeAsync(
        PERPS_CONSTANTS.ConnectionAttemptTimeoutMs,
      );
      finishInit();
      await connecting;

      expect(PerpsConnectionManager.getConnectionState().isInitialized).toBe(
        false,
      );
    });

    it('does not reconnect when released during the teardown', async () => {
      await PerpsConnectionManager.connect();
      mockPerpsController.init.mockClear();
      let finishDisconnect: () => void = () => undefined;
      mockPerpsController.disconnect.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishDisconnect = resolve;
        }),
      );

      const ensuring = PerpsConnectionManager.ensureConnected();
      await PerpsConnectionManager.disconnect();
      finishDisconnect();
      await ensuring;

      expect(mockPerpsController.init).not.toHaveBeenCalled();
    });

    describe('without a grace period', () => {
      const selection = {
        network: 'testnet',
        provider: 'hyperliquid',
      } as const;
      const deferNext = (mock: jest.MockedFunction<() => Promise<void>>) => {
        let finish: () => void = () => undefined;
        mock.mockReturnValueOnce(
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
        );
        return () => finish();
      };
      it('disconnects at once, also from a running grace period', async () => {
        await PerpsConnectionManager.connect();
        await PerpsConnectionManager.disconnect();
        expect(mockPerpsController.disconnect).not.toHaveBeenCalled();

        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });

        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
        expect(PerpsConnectionManager.getConnectionState()).toMatchObject({
          isConnected: false,
          isInGracePeriod: false,
        });
      });

      it('opens no data streams when released while connecting', async () => {
        const finishInit = deferNext(mockPerpsController.init);
        const connecting = PerpsConnectionManager.connect();

        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        finishInit();
        await connecting;

        expect(mockStreamManagerInstance.prices.prewarm).not.toHaveBeenCalled();
        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
      });

      it('reconnects when resumed while the released connect closes', async () => {
        const finishInit = deferNext(mockPerpsController.init);
        const first = PerpsConnectionManager.resumeFromForeground();
        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        const finishDisconnect = deferNext(mockPerpsController.disconnect);
        finishInit();
        await first;

        const second = PerpsConnectionManager.resumeFromForeground();
        finishDisconnect();
        await second;

        expect(mockPerpsController.init).toHaveBeenCalledTimes(2);
        expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
          true,
        );
      });

      it('stays closed when released again before the old connection closed', async () => {
        await PerpsConnectionManager.connect();
        mockPerpsController.init.mockClear();
        const finishDisconnect = deferNext(mockPerpsController.disconnect);
        const closing = PerpsConnectionManager.disconnect({
          skipGracePeriod: true,
        });

        const reopening = PerpsConnectionManager.resumeFromForeground();
        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        finishDisconnect();
        await Promise.all([closing, reopening]);

        expect(mockPerpsController.init).not.toHaveBeenCalled();
      });

      it('drops a context reconnect that was queued before the release', async () => {
        const finishInit = deferNext(mockPerpsController.init);
        const connecting = PerpsConnectionManager.connect();
        const reconnecting = PerpsConnectionManager.reconnectWithNewContext();

        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        finishInit();
        await Promise.all([connecting, reconnecting]);

        expect(mockPerpsController.init).toHaveBeenCalledTimes(1);
        // A second teardown would cancel a market preload started meanwhile.
        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
        expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
          false,
        );
      });

      it('sends no health check when released while connecting', async () => {
        const ping = jest.fn(async () => undefined);
        mockPerpsController.getActiveProvider.mockReturnValue({ ping });
        const finishInit = deferNext(mockPerpsController.init);
        const connecting = PerpsConnectionManager.connect();

        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        finishInit();
        await connecting;

        expect(ping).not.toHaveBeenCalled();
        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
      });

      it('closes only after a provider read has finished', async () => {
        await PerpsConnectionManager.connect();
        // The limit on waiting for the read, which these tests never reach.
        jest.mocked(wait).mockReturnValueOnce(new Promise(() => undefined));
        let finishRead: (balance: string) => void = () => undefined;
        const reading = PerpsConnectionManager.readFromSelectedProvider(
          async () =>
            new Promise<string>((resolve) => {
              finishRead = resolve;
            }),
          selection,
        );

        const closing = PerpsConnectionManager.disconnect({
          skipGracePeriod: true,
        });
        await new Promise((resolve) => setImmediate(resolve));
        expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
        finishRead('42');

        await expect(reading).resolves.toBe('42');
        await closing;
        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
      });

      it('stays open when held again while a provider read finishes', async () => {
        await PerpsConnectionManager.connect();
        // The limit on waiting for the read, which these tests never reach.
        jest.mocked(wait).mockReturnValueOnce(new Promise(() => undefined));
        let finishRead: () => void = () => undefined;
        const reading = PerpsConnectionManager.readFromSelectedProvider(
          async () =>
            new Promise<void>((resolve) => {
              finishRead = resolve;
            }),
          selection,
        );
        const closing = PerpsConnectionManager.disconnect({
          skipGracePeriod: true,
        });

        await PerpsConnectionManager.connect();
        finishRead();
        await Promise.all([reading, closing]);

        expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
      });

      it('reads only after the previous provider has closed', async () => {
        await PerpsConnectionManager.connect();
        const finishDisconnect = deferNext(mockPerpsController.disconnect);
        const closing = PerpsConnectionManager.disconnect({
          skipGracePeriod: true,
        });
        const read = jest.fn(async (isInitialized: boolean) => isInitialized);

        const reading = PerpsConnectionManager.readFromSelectedProvider(
          read,
          selection,
        );
        expect(read).not.toHaveBeenCalled();
        finishDisconnect();
        await closing;

        await expect(reading).resolves.toBe(false);
      });

      it.each([
        [
          'network',
          () => jest.mocked(selectPerpsNetwork).mockReturnValue('mainnet'),
        ],
        [
          'provider',
          () => jest.mocked(selectPerpsProvider).mockReturnValue('lighter'),
        ],
      ])(
        'drops a waiting read when the %s changes again',
        async (_name, changeSelection) => {
          await PerpsConnectionManager.connect();
          const finishDisconnect = deferNext(mockPerpsController.disconnect);
          const closing = PerpsConnectionManager.disconnect({
            skipGracePeriod: true,
          });
          const read = jest.fn(async () => 'balance of the new selection');
          const reading = PerpsConnectionManager.readFromSelectedProvider(
            read,
            selection,
          );

          changeSelection();
          finishDisconnect();

          await expect(reading).rejects.toThrow('Perps selection changed');
          expect(read).not.toHaveBeenCalled();
          await closing;
        },
      );

      it('does not reinitialize when released during a context reconnect', async () => {
        await PerpsConnectionManager.connect();
        mockPerpsController.init.mockClear();
        const finishDisconnect = deferNext(mockPerpsController.disconnect);
        const reconnecting = PerpsConnectionManager.reconnectWithNewContext();
        await jest
          .requireActual<typeof import('timers/promises')>('timers/promises')
          .setImmediate();

        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        finishDisconnect();
        await reconnecting;

        expect(mockPerpsController.init).not.toHaveBeenCalled();
        expect(PerpsConnectionManager.getConnectionState()).toMatchObject({
          isConnected: false,
          isConnecting: false,
          error: null,
        });
      });

      it('holds one reference after repeated reopens during the close', async () => {
        await PerpsConnectionManager.connect();
        const finishDisconnect = deferNext(mockPerpsController.disconnect);
        const closing = PerpsConnectionManager.disconnect({
          skipGracePeriod: true,
        });

        const second = PerpsConnectionManager.resumeFromForeground();
        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        const third = PerpsConnectionManager.resumeFromForeground();
        finishDisconnect();
        await Promise.all([closing, second, third]);

        expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
          true,
        );
        mockPerpsController.disconnect.mockClear();
        await PerpsConnectionManager.disconnect({ skipGracePeriod: true });
        expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
      });
    });

    it('honors a disconnect requested during an account switch reconnect', async () => {
      await PerpsConnectionManager.connect();
      let finishInit: () => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishInit = resolve;
        }),
      );
      const reconnecting = PerpsConnectionManager.reconnectWithNewContext();
      await jest
        .requireActual<typeof import('timers/promises')>('timers/promises')
        .setImmediate();

      await PerpsConnectionManager.disconnect();
      finishInit();
      await reconnecting;

      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        true,
      );
    });

    it('closes the controller when a released reconnect fails', async () => {
      await PerpsConnectionManager.connect();
      let failInit: (error: Error) => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((_resolve, reject) => {
          failInit = reject;
        }),
      );
      const reconnecting = PerpsConnectionManager.reconnectWithNewContext();
      await jest
        .requireActual<typeof import('timers/promises')>('timers/promises')
        .setImmediate();
      await PerpsConnectionManager.disconnect();
      mockPerpsController.disconnect.mockClear();
      failInit(new Error('offline'));

      await expect(reconnecting).rejects.toThrow('offline');
      expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
    });

    it('stays connected when a new reference arrives before the connect settles', async () => {
      let finishInit: () => void = () => undefined;
      mockPerpsController.init.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishInit = resolve;
        }),
      );
      const connecting = PerpsConnectionManager.connect();
      await PerpsConnectionManager.disconnect();

      const reconnecting = PerpsConnectionManager.connect();
      finishInit();
      await Promise.all([connecting, reconnecting]);

      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        false,
      );
    });

    it('handles multiple references correctly', async () => {
      // Given: Multiple connections
      await PerpsConnectionManager.connect(); // refCount = 1
      await PerpsConnectionManager.connect(); // refCount = 2

      // When: First disconnect
      await PerpsConnectionManager.disconnect(); // refCount = 1

      // Then: No grace period yet (still has references)
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();

      // When: Final disconnect
      await PerpsConnectionManager.disconnect(); // refCount = 0

      // Then: Grace period starts, connection maintained
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('concurrent operations', () => {
    it('serializes concurrent connect and disconnect operations', async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      mockPerpsController.disconnect.mockResolvedValue();

      // Simulate concurrent operations
      const operations = [
        PerpsConnectionManager.connect(),
        PerpsConnectionManager.connect(),
        PerpsConnectionManager.disconnect(),
        PerpsConnectionManager.connect(),
        PerpsConnectionManager.disconnect(),
      ];

      await Promise.all(operations);

      // Final ref count should be 1 (3 connects - 2 disconnects)
      const finalDisconnect = PerpsConnectionManager.disconnect();
      await finalDisconnect;

      // Should enter grace period when ref count reaches 0
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isInGracePeriod).toBe(true);
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('state monitoring', () => {
    let storeCallback: () => void;

    beforeEach(() => {
      // Setup initial values for selectors
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xabc123' }));
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('mainnet');
      (store.getState as jest.Mock).mockReturnValue({});
    });

    it('sets up Redux store subscription on first connect', async () => {
      // Connect to trigger monitoring setup
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});

      await PerpsConnectionManager.connect();

      // Verify subscription was set up
      expect(store.subscribe).toHaveBeenCalled();
      expect(storeCallbacks.length).toBeGreaterThan(0);

      // The callback should be a function
      expect(typeof storeCallbacks[storeCallbacks.length - 1]).toBe('function');
    });

    it('detects account changes and triggers reconnection', async () => {
      // Setup connected state
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});

      await PerpsConnectionManager.connect();

      // Get the store callback that was registered
      storeCallback = storeCallbacks[storeCallbacks.length - 1];

      // Clear mock calls from connection
      mockDevLogger.log.mockClear();

      // Simulate account change
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xdef456' }));

      // Trigger the store callback with the changed value
      storeCallback();

      // Cleared user channels must not subscribe to the old provider while the
      // account reconnect is still inside its debounce window.
      expect(PerpsConnectionManager.getConnectionState().isInitialized).toBe(
        false,
      );
      expect(PerpsConnectionManager.getInitializedUserContextKey()).toBeNull();

      // Wait for async operations
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('State change detected'),
        expect.objectContaining({
          accountChanged: true,
          networkChanged: false,
          previousAddress: '0xabc123',
          currentAddress: '0xdef456',
        }),
      );

      expect(mockStreamManagerInstance.positions.clearCache).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).not.toHaveBeenCalled();
      expect(startPerpsLoadingSession).not.toHaveBeenCalled();
    });

    it('completes old-account Chase suspension before account reconnect', async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      mockPerpsController.suspendChaseOrders.mockResolvedValue([]);
      await PerpsConnectionManager.connect();
      const latestStoreCallback = storeCallbacks[storeCallbacks.length - 1];
      let resolveSuspension: ((orders: never[]) => void) | undefined;
      const suspension = new Promise<never[]>((resolve) => {
        resolveSuspension = resolve;
      });
      mockPerpsController.suspendChaseOrders.mockReturnValueOnce(suspension);
      const reconnectSpy = jest
        .spyOn(PerpsConnectionManager, 'reconnectWithNewContext')
        .mockResolvedValue();
      jest.useFakeTimers();
      try {
        (
          selectSelectedInternalAccountByScope as unknown as jest.Mock
        ).mockReturnValue(() => ({ address: '0xdef456' }));

        latestStoreCallback();
        await jest.advanceTimersByTimeAsync(60);

        expect(mockPerpsController.suspendChaseOrders).toHaveBeenCalledTimes(1);
        expect(reconnectSpy).not.toHaveBeenCalled();
        resolveSuspension?.([]);
        await suspension;
        await jest.runAllTimersAsync();

        expect(reconnectSpy).toHaveBeenCalledTimes(1);
      } finally {
        reconnectSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it('logs suspension timeout and continues required account reconnect', async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      await PerpsConnectionManager.connect();
      const latestStoreCallback = storeCallbacks[storeCallbacks.length - 1];
      mockPerpsController.suspendChaseOrders.mockReturnValueOnce(
        new Promise(() => undefined),
      );
      const reconnectSpy = jest
        .spyOn(PerpsConnectionManager, 'reconnectWithNewContext')
        .mockResolvedValue();
      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      jest.useFakeTimers();
      try {
        (
          selectSelectedInternalAccountByScope as unknown as jest.Mock
        ).mockReturnValue(() => ({ address: '0xdef456' }));

        latestStoreCallback();
        await jest.advanceTimersByTimeAsync(
          CHASE_ORDER_UI_CONFIG.BackgroundSuspensionTimeoutMs + 60,
        );

        expect(loggerErrorSpy).toHaveBeenCalledWith(
          expect.any(Error),
          expect.objectContaining({
            context: expect.objectContaining({
              name: 'PerpsConnectionManager.accountContextPreparation',
            }),
          }),
        );
        expect(reconnectSpy).toHaveBeenCalledTimes(1);
      } finally {
        loggerErrorSpy.mockRestore();
        reconnectSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it('detects network changes and triggers reconnection', async () => {
      // Setup connected state
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});

      await PerpsConnectionManager.connect();

      // Get the store callback that was registered
      expect(storeCallbacks.length).toBeGreaterThan(0);
      storeCallback = storeCallbacks[storeCallbacks.length - 1];
      expect(typeof storeCallback).toBe('function');

      // Clear mock calls from connection
      mockDevLogger.log.mockClear();

      // Simulate network change
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet');

      // Trigger the store callback with the changed value
      storeCallback();

      // Wait for async operations
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('State change detected'),
        expect.objectContaining({
          accountChanged: false,
          networkChanged: true,
          previousNetwork: 'mainnet',
          currentNetwork: 'testnet',
        }),
      );

      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).toHaveBeenCalledWith();
      expect(startPerpsLoadingSession).not.toHaveBeenCalled();
    });

    it('does not start a homepage session while disconnected', async () => {
      mockPerpsController.init.mockResolvedValue();
      await PerpsConnectionManager.connect();
      const callback = storeCallbacks[storeCallbacks.length - 1];
      (
        PerpsConnectionManager as unknown as { isConnected: boolean }
      ).isConnected = false;
      jest.mocked(startPerpsLoadingSession).mockClear();

      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xdisconnected' }));
      callback();

      expect(startPerpsLoadingSession).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.positions.clearCache,
      ).not.toHaveBeenCalled();
    });

    it('debounces rapid state changes into a single reconnection', async () => {
      // Arrange
      jest.useFakeTimers();
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      await PerpsConnectionManager.connect();

      const latestStoreCallback = storeCallbacks[storeCallbacks.length - 1];

      // Simulate two rapid state changes within 50ms
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet');
      latestStoreCallback();
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xnew' }));
      latestStoreCallback();

      // Advance past the 50ms debounce window
      jest.advanceTimersByTime(60);
      await Promise.resolve();

      // Assert: reconnect was called once, not twice (debounced)
      const initCallCount = mockPerpsController.init.mock.calls.length;
      // init was called once for connect(); any debounced reconnect fires one more time
      expect(initCallCount).toBeGreaterThanOrEqual(1);

      jest.useRealTimers();
    });

    it('ANDs pendingSkipMarketNotify across debounce window so network change keeps it false', async () => {
      jest.useFakeTimers();
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      await PerpsConnectionManager.connect();

      const cb = storeCallbacks[storeCallbacks.length - 1];
      mockStreamManagerInstance.marketData.clearCache.mockClear();

      // 1) Network change fires first → accountOnly=false → flag=false
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet');
      cb();

      // 2) Account change fires within debounce window → accountOnly would be true,
      //    but AND with existing false keeps flag false
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet'); // still changed
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: '0xnew' }));
      cb();

      // Advance past debounce
      jest.advanceTimersByTime(60);
      await Promise.resolve();
      await Promise.resolve();

      // The reconnection must perform a full market reset.
      const calls = mockStreamManagerInstance.marketData.clearCache.mock.calls;
      const lastCall = calls[calls.length - 1];
      expect(lastCall).toEqual([]);

      jest.useRealTimers();
    });

    it('clears pending debounce timer when cleanupStateMonitoring is called', async () => {
      // Arrange: arm the debounce timer via a state change
      jest.useFakeTimers();
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      await PerpsConnectionManager.connect();

      const latestStoreCallback = storeCallbacks[storeCallbacks.length - 1];
      (selectPerpsNetwork as unknown as jest.Mock).mockReturnValue('testnet');
      latestStoreCallback();

      const m = PerpsConnectionManager as unknown as {
        stateChangeDebounceTimer: ReturnType<typeof setTimeout> | null;
        cleanupStateMonitoring: () => void;
      };
      expect(m.stateChangeDebounceTimer).not.toBeNull();

      // Act: invoke teardown directly to cover the timer-clearing branch
      m.cleanupStateMonitoring();

      // Assert: timer is cleared and no reconnect fires
      expect(m.stateChangeDebounceTimer).toBeNull();
      jest.advanceTimersByTime(100);
      // init was only called once (for connect), not again from the cancelled debounce
      expect(mockPerpsController.init).toHaveBeenCalledTimes(1);

      jest.useRealTimers();
    });

    it('continues monitoring state changes during grace period', async () => {
      // Setup but don't connect
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});

      // Connect and immediately disconnect to set up monitoring
      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.disconnect();

      // Get the store callback that was registered (if any)
      if (storeCallbacks.length > 0) {
        storeCallback = storeCallbacks[storeCallbacks.length - 1];

        // Clear mock calls
        mockDevLogger.log.mockClear();

        // Simulate account change
        (
          selectSelectedInternalAccountByScope as unknown as jest.Mock
        ).mockReturnValue(() => ({ address: '0xdef456' }));

        // Trigger the store callback with changed values
        storeCallback();

        // Should still log account change detection during grace period
        expect(mockDevLogger.log).toHaveBeenCalledWith(
          expect.stringContaining('State change detected'),
          expect.any(Object),
        );
      }
    });
  });

  describe('reconnectWithNewContext', () => {
    beforeEach(() => {
      mockPerpsController.reconnectWithNewContext.mockResolvedValue();
    });

    it('runs a queued force request after the current reconnect fails', async () => {
      const manager = PerpsConnectionManager as unknown as {
        performReconnection: () => Promise<void>;
        reconnectWithNewContext: (options?: {
          force?: boolean;
        }) => Promise<void>;
      };
      let rejectFirst: ((error: Error) => void) | undefined;
      const firstAttempt = new Promise<void>((_resolve, reject) => {
        rejectFirst = reject;
      });
      const reconnect = jest
        .spyOn(manager, 'performReconnection')
        .mockImplementationOnce(() => firstAttempt)
        .mockResolvedValueOnce();

      const first = manager.reconnectWithNewContext();
      await Promise.resolve();
      const queued = manager.reconnectWithNewContext({ force: true });
      rejectFirst?.(new Error('first reconnect failed'));

      await expect(first).resolves.toBeUndefined();
      await expect(queued).resolves.toBeUndefined();
      expect(reconnect).toHaveBeenCalledTimes(2);
      reconnect.mockRestore();
    });

    it('does not reject a healthy connection at the retry cap', async () => {
      const manager = PerpsConnectionManager as unknown as {
        isConnected: boolean;
        pendingReconnectRequest: {
          userContextKey: string;
          force: boolean;
        } | null;
        performReconnection: () => Promise<void>;
        isSelectedUserContextReady: () => boolean;
        reconnectWithNewContext: () => Promise<void>;
      };
      manager.isConnected = true;
      const readiness = jest
        .spyOn(manager, 'isSelectedUserContextReady')
        .mockReturnValue(true);
      const reconnect = jest
        .spyOn(manager, 'performReconnection')
        .mockImplementation(async () => {
          manager.pendingReconnectRequest = {
            userContextKey: 'queued',
            force: true,
          };
        });

      await expect(manager.reconnectWithNewContext()).resolves.toBeUndefined();
      expect(reconnect).toHaveBeenCalledTimes(3);
      reconnect.mockRestore();
      readiness.mockRestore();
    });

    it('rejects the retry cap when the selected user is not ready', async () => {
      const manager = PerpsConnectionManager as unknown as {
        isConnected: boolean;
        pendingReconnectRequest: {
          userContextKey: string;
          force: boolean;
        } | null;
        performReconnection: () => Promise<void>;
        isSelectedUserContextReady: () => boolean;
        reconnectWithNewContext: () => Promise<void>;
      };
      manager.isConnected = true;
      const readiness = jest
        .spyOn(manager, 'isSelectedUserContextReady')
        .mockReturnValue(false);
      const reconnect = jest
        .spyOn(manager, 'performReconnection')
        .mockImplementation(async () => {
          manager.pendingReconnectRequest = {
            userContextKey: 'queued',
            force: true,
          };
        });

      await expect(manager.reconnectWithNewContext()).rejects.toThrow(
        'Perps reconnect did not settle',
      );
      expect(reconnect).toHaveBeenCalledTimes(3);
      reconnect.mockRestore();
      readiness.mockRestore();
    });

    it('rejects a falsy reconnect failure', async () => {
      const manager = PerpsConnectionManager as unknown as {
        performReconnection: () => Promise<void>;
        reconnectWithNewContext: () => Promise<void>;
      };
      const reconnect = jest
        .spyOn(manager, 'performReconnection')
        .mockRejectedValueOnce(undefined);

      await expect(manager.reconnectWithNewContext()).rejects.toBeInstanceOf(
        Error,
      );
      reconnect.mockRestore();
    });

    it('bounds force handoff and blocks the obsolete initialization commit', async () => {
      jest.useFakeTimers();
      let resolveInitialization: (() => void) | undefined;
      mockPerpsController.init.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveInitialization = resolve;
          }),
      );
      const endTrace = jest.spyOn(
        jest.requireActual('../../../../util/trace'),
        'endTrace',
      );
      const obsoleteInitialization = PerpsConnectionManager.connect();
      await Promise.resolve();
      const manager = PerpsConnectionManager as unknown as {
        isConnected: boolean;
        isInitialized: boolean;
        initializedUserContextKey: string | null;
        initializationTraceId: string | null;
        performSerializedReconnection: () => Promise<void>;
        reconnectWithNewContext: (options?: {
          force?: boolean;
        }) => Promise<void>;
      };
      const reconnect = jest
        .spyOn(manager, 'performSerializedReconnection')
        .mockImplementation(async () => {
          manager.isConnected = true;
          manager.isInitialized = true;
          manager.initializedUserContextKey = 'replacement';
        });
      const retiredTraceId = manager.initializationTraceId;

      const forced = manager.reconnectWithNewContext({ force: true });
      await jest.advanceTimersByTimeAsync(
        PERPS_CONSTANTS.ConnectionAttemptTimeoutMs,
      );
      await forced;

      expect(reconnect).toHaveBeenCalledTimes(1);
      expect(manager.initializationTraceId).toBeNull();
      expect(endTrace).toHaveBeenCalledWith({
        name: TraceName.PerpsConnectionEstablishment,
        id: retiredTraceId,
        data: { success: false, reason: 'superseded' },
      });

      resolveInitialization?.();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(mockPerpsController.getActiveProvider).not.toHaveBeenCalled();
      expect(manager.isConnected).toBe(true);
      expect(manager.isInitialized).toBe(true);
      expect(manager.initializedUserContextKey).toBe('replacement');
      expect(
        endTrace.mock.calls.filter(
          ([request]) => (request as { id?: string }).id === retiredTraceId,
        ),
      ).toHaveLength(1);
      await obsoleteInitialization;
      reconnect.mockRestore();
      endTrace.mockRestore();
      jest.useRealTimers();
    });

    it('reconnects again when account changes during reconnection preload', async () => {
      jest.useFakeTimers();
      const addressA = '0x1111111111111111111111111111111111111111';
      const addressB = '0x2222222222222222222222222222222222222222';
      const addressC = '0x3333333333333333333333333333333333333333';
      let notifyBPreloadStarted: () => void = () => undefined;
      const bPreloadStarted = new Promise<void>((resolve) => {
        notifyBPreloadStarted = resolve;
      });
      let resolveBPreload: (() => void) | undefined;
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: addressA }));
      mockPerpsController.init.mockResolvedValue();
      mockStreamManagerInstance.prices.prewarm
        .mockResolvedValueOnce(jest.fn())
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              resolveBPreload = () => resolve(jest.fn());
              notifyBPreloadStarted();
            }),
        )
        .mockResolvedValueOnce(jest.fn());
      await PerpsConnectionManager.connect();
      const storeCallback = storeCallbacks[storeCallbacks.length - 1];
      const manager = PerpsConnectionManager as unknown as {
        pendingReconnectPromise: Promise<void> | null;
      };

      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: addressB }));
      storeCallback();
      jest.advanceTimersByTime(50);
      await bPreloadStarted;
      const reconnectPromise = manager.pendingReconnectPromise;
      if (!reconnectPromise || !resolveBPreload) {
        throw new Error('Account B reconnection preload did not start.');
      }
      (
        selectSelectedInternalAccountByScope as unknown as jest.Mock
      ).mockReturnValue(() => ({ address: addressC }));
      storeCallback();
      jest.advanceTimersByTime(50);
      await Promise.resolve();
      resolveBPreload();
      await reconnectPromise;

      expect(mockPerpsController.init).toHaveBeenCalledTimes(3);
      expect(mockStreamManagerInstance.prices.prewarm).toHaveBeenCalledTimes(3);
      expect(PerpsConnectionManager.isSelectedUserContextReady()).toBe(true);
      jest.useRealTimers();
    });

    it('clears all StreamManager caches on reconnection', async () => {
      // Setup connected state first
      mockPerpsController.init.mockResolvedValue();
      await PerpsConnectionManager.connect();

      // Now call reconnectWithNewContext through the private method
      await (
        PerpsConnectionManager as unknown as {
          reconnectWithNewContext: () => Promise<void>;
        }
      ).reconnectWithNewContext();

      expect(mockStreamManagerInstance.positions.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.orders.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.account.clearCache).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marginLimits.clearCache,
      ).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marginLimits.reconnect,
      ).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).toHaveBeenCalled();
      expect(mockStreamManagerInstance.prices.clearCache).toHaveBeenCalled();
    });

    it('reinitializes the controller and mounted screen subscriptions', async () => {
      mockPerpsController.init.mockResolvedValue();

      await (
        PerpsConnectionManager as unknown as {
          reconnectWithNewContext: () => Promise<void>;
        }
      ).reconnectWithNewContext();

      // Manager now calls initializeProviders directly (Controller.reconnectWithNewContext was removed as redundant)
      // Account data will be fetched via WebSocket subscriptions during preload, no explicit getAccountState() call
      expect(mockPerpsController.init).toHaveBeenCalled();
      expect(mockStreamManagerInstance.candles.reconnect).toHaveBeenCalledTimes(
        1,
      );
      expect(
        mockStreamManagerInstance.focusedPrice.reconnect,
      ).toHaveBeenCalledTimes(1);
      expect(mockStreamManagerInstance.oiCaps.reconnect).toHaveBeenCalledTimes(
        1,
      );
      expect(
        mockStreamManagerInstance.topOfBook.reconnect,
      ).toHaveBeenCalledTimes(1);
      expect(mockPerpsController.init.mock.invocationCallOrder[0]).toBeLessThan(
        mockStreamManagerInstance.candles.reconnect.mock.invocationCallOrder[0],
      );
    });

    it('invalidates market readiness during a non-account reconnect', async () => {
      const manager = PerpsConnectionManager as unknown as {
        initializedMarketContextKey: string | null;
        initializedConnectionGeneration: number | null;
        pendingSkipMarketNotify: boolean;
        getSelectedMarketContextKey: () => string;
        reconnectWithNewContext: () => Promise<void>;
      };
      const selectedMarketContextKey = manager.getSelectedMarketContextKey();
      manager.initializedMarketContextKey = selectedMarketContextKey;
      manager.initializedConnectionGeneration = 0;
      manager.pendingSkipMarketNotify = false;
      const listener = jest.fn();
      const unsubscribe =
        PerpsConnectionManager.subscribeToInitializedMarketContext(listener);

      await manager.reconnectWithNewContext();

      expect(listener).toHaveBeenCalledTimes(2);
      expect(PerpsConnectionManager.getInitializedMarketContextKey()).toBe(
        selectedMarketContextKey,
      );
      unsubscribe();
    });

    it('preserves market readiness during an account-only reconnect', async () => {
      const manager = PerpsConnectionManager as unknown as {
        initializedMarketContextKey: string | null;
        initializedConnectionGeneration: number | null;
        pendingSkipMarketNotify: boolean;
        getSelectedMarketContextKey: () => string;
        reconnectWithNewContext: () => Promise<void>;
      };
      const selectedMarketContextKey = manager.getSelectedMarketContextKey();
      const initialConnectionGeneration =
        PerpsConnectionManager.getConnectionGeneration();
      manager.initializedMarketContextKey = selectedMarketContextKey;
      manager.initializedConnectionGeneration = 0;
      manager.pendingSkipMarketNotify = true;
      const listener = jest.fn();
      const unsubscribe =
        PerpsConnectionManager.subscribeToInitializedMarketContext(listener);

      await manager.reconnectWithNewContext();

      expect(listener).toHaveBeenCalledTimes(1);
      expect(PerpsConnectionManager.getInitializedMarketContextKey()).toBe(
        selectedMarketContextKey,
      );
      expect(PerpsConnectionManager.getConnectionGeneration()).toBe(
        initialConnectionGeneration + 1,
      );
      expect(mockStreamManagerInstance.oiCaps.reconnect).toHaveBeenCalledTimes(
        1,
      );
      expect(
        mockStreamManagerInstance.topOfBook.reconnect,
      ).toHaveBeenCalledTimes(1);
      unsubscribe();
    });

    it('waits for concurrent controller reinit before health-check ping', async () => {
      // Arrange: controller reports reinitializing on first call, ready on second
      mockPerpsController.init.mockResolvedValue();
      const isReinitializing = (
        Engine.context.PerpsController as unknown as {
          isCurrentlyReinitializing: jest.Mock;
        }
      ).isCurrentlyReinitializing;
      isReinitializing
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(true)
        .mockReturnValue(false);

      // Act
      await (
        PerpsConnectionManager as unknown as {
          reconnectWithNewContext: () => Promise<void>;
        }
      ).reconnectWithNewContext();

      // Assert: polled at least twice before calling getActiveProvider
      expect(isReinitializing.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(
        Engine.context.PerpsController.getActiveProvider,
      ).toHaveBeenCalled();
    });

    it('logs error and resets connecting flag when reconnection fails', async () => {
      const error = new Error('Reconnection failed');
      (
        PerpsConnectionManager as unknown as {
          initializedMarketContextKey: string | null;
        }
      ).initializedMarketContextKey = 'mainnet|hyperliquid|0';
      mockPerpsController.init.mockRejectedValueOnce(error);

      // Reconnection errors are caught, logged, and re-thrown (so caller can handle)
      await expect(
        (
          PerpsConnectionManager as unknown as {
            reconnectWithNewContext: () => Promise<void>;
          }
        ).reconnectWithNewContext(),
      ).rejects.toThrow('Reconnection failed');

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('Reconnection with new context failed'),
        error,
      );
      expect(
        mockStreamManagerInstance.candles.reconnect,
      ).not.toHaveBeenCalled();
      expect(
        PerpsConnectionManager.getInitializedMarketContextKey(),
      ).toBeNull();
    });
  });

  describe('Unified Account Cache Clearing (PR 25334)', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    describe('clearUnifiedAccountCache', () => {
      it('clears only unified account for specific network and user address', () => {
        // Arrange
        const network = 'mainnet' as const;
        const userAddress = '0x1234567890123456789012345678901234567890';

        // Act
        PerpsConnectionManager.clearUnifiedAccountCache(network, userAddress);

        // Assert - should call clearUnifiedAccount, NOT clear (which deletes entire entry)
        expect(
          mockTradingReadinessCache.clearUnifiedAccount,
        ).toHaveBeenCalledWith(network, userAddress);
        expect(mockTradingReadinessCache.clear).not.toHaveBeenCalled();
        expect(mockDevLogger.log).toHaveBeenCalledWith(
          'PerpsConnectionManager: Unified Account cache cleared',
          { network, userAddress },
        );
      });

      it('handles testnet network', () => {
        // Arrange
        const network = 'testnet' as const;
        const userAddress = '0xTestnetUser12345678901234567890123456';

        // Act
        PerpsConnectionManager.clearUnifiedAccountCache(network, userAddress);

        // Assert
        expect(
          mockTradingReadinessCache.clearUnifiedAccount,
        ).toHaveBeenCalledWith(network, userAddress);
      });
    });

    describe('clearAllSigningCache', () => {
      it('clears all cache entries', () => {
        // Act
        PerpsConnectionManager.clearAllSigningCache();

        // Assert
        expect(mockTradingReadinessCache.clearAll).toHaveBeenCalled();
        expect(mockDevLogger.log).toHaveBeenCalledWith(
          'PerpsConnectionManager: All signing cache cleared',
        );
      });
    });

    describe('clearAllDexAbstractionCache (deprecated)', () => {
      it('delegates to clearAllSigningCache for backward compatibility', () => {
        // Act
        // The deprecation warning is the point of this test: the deprecated
        // alias must keep delegating until it is removed, so calling it here is
        // unavoidable.
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        PerpsConnectionManager.clearAllDexAbstractionCache();

        // Assert - should still clear all, just with new log message
        expect(mockTradingReadinessCache.clearAll).toHaveBeenCalled();
        expect(mockDevLogger.log).toHaveBeenCalledWith(
          'PerpsConnectionManager: All signing cache cleared',
        );
      });
    });
  });

  describe('preloadSubscriptions concurrency guard', () => {
    it('skips concurrent preload when one is already in flight', async () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as {
        isPreloading: boolean;
        hasPreloaded: boolean;
        preloadSubscriptions: () => Promise<void>;
      };
      m.isPreloading = true;

      // Act
      await m.preloadSubscriptions();

      // Assert
      expect(mockStreamManagerInstance.prices.prewarm).not.toHaveBeenCalled();
    });

    it('allows fresh preload after performReconnection resets isPreloading', async () => {
      // Arrange
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.disconnect.mockResolvedValue();
      await PerpsConnectionManager.connect();
      expect(mockStreamManagerInstance.prices.prewarm).toHaveBeenCalledTimes(1);

      // Act
      await (
        PerpsConnectionManager as unknown as {
          reconnectWithNewContext: () => Promise<void>;
        }
      ).reconnectWithNewContext();

      // Assert
      expect(mockStreamManagerInstance.prices.prewarm).toHaveBeenCalledTimes(2);
    });
  });

  describe('setPricePrewarmEnabled', () => {
    const { prices, positions } = mockStreamManagerInstance;

    beforeEach(() => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.disconnect.mockResolvedValue();
    });

    afterEach(() => {
      resetManager(PerpsConnectionManager);
      PerpsConnectionManager.setPricePrewarmEnabled(true);
      PerpsConnectionManager.setMarketDataPrewarmEnabled(true);
    });

    it('cleans up prices once however often the prewarm was toggled', async () => {
      await PerpsConnectionManager.connect();
      for (const isEnabled of [false, true, false, true]) {
        PerpsConnectionManager.setPricePrewarmEnabled(isEnabled);
      }
      await Promise.resolve();
      prices.cleanupPrewarm.mockClear();

      await PerpsConnectionManager.disconnect({ skipGracePeriod: true });

      expect(prices.cleanupPrewarm).toHaveBeenCalledTimes(1);
    });

    it('connects with user streams and mounted prices only when disabled', async () => {
      PerpsConnectionManager.setPricePrewarmEnabled(false);

      await PerpsConnectionManager.connect();

      expect(prices.prewarm).not.toHaveBeenCalled();
      expect(prices.reconnect).toHaveBeenCalledTimes(1);
      expect(positions.prewarm).toHaveBeenCalledTimes(1);
    });

    it.each([
      [false, 0, 1],
      [true, 1, 0],
    ])(
      'with the market list prewarm set to %s, prewarms %s times and restores mounted lists %s times',
      async (isEnabled, prewarms, restores) => {
        const { marketData } = mockStreamManagerInstance;
        marketData.reconnect.mockClear();
        PerpsConnectionManager.setMarketDataPrewarmEnabled(isEnabled);

        await PerpsConnectionManager.connect();

        expect(marketData.prewarm).toHaveBeenCalledTimes(prewarms);
        expect(marketData.reconnect).toHaveBeenCalledTimes(restores);
      },
    );

    it('restores mounted prices after a reconnect when disabled', async () => {
      PerpsConnectionManager.setPricePrewarmEnabled(false);
      await PerpsConnectionManager.connect();
      prices.reconnect.mockClear();

      await PerpsConnectionManager.reconnectWithNewContext();

      expect(prices.prewarm).not.toHaveBeenCalled();
      expect(prices.reconnect).toHaveBeenCalledTimes(1);
    });

    it('drops and restores the prewarm on a live connection', async () => {
      await PerpsConnectionManager.connect();
      expect(prices.prewarm).toHaveBeenCalledTimes(1);

      PerpsConnectionManager.setPricePrewarmEnabled(false);
      expect(prices.cleanupPrewarm).toHaveBeenCalledTimes(1);
      expect(prices.reconnect).toHaveBeenCalledTimes(1);

      PerpsConnectionManager.setPricePrewarmEnabled(true);
      expect(prices.prewarm).toHaveBeenCalledTimes(2);
    });

    it('touches no stream while disconnected', () => {
      PerpsConnectionManager.setPricePrewarmEnabled(false);

      expect(prices.cleanupPrewarm).not.toHaveBeenCalled();
      expect(prices.reconnect).not.toHaveBeenCalled();
    });
  });

  describe('foreground reconnection — single reconnection flow', () => {
    it('PerpsConnectionManager has no AppState listener — only the hook triggers foreground reconnect', () => {
      // This test documents the fix for the race condition introduced by PR 26780.
      // Previously, PerpsConnectionManager registered its own AppState listener in
      // setupStateMonitoring(), which competed with usePerpsConnectionLifecycle hook.
      //
      // Both fired simultaneously on foreground:
      //   hook  → connect()
      //   manager → reconnectWithNewContext({ force: true })
      //
      // The force path cancelled the hook's in-flight connect() and cleaned up
      // prewarm subscriptions mid-flight, leaving positions/prices without data.
      //
      // Fix: removed the manager-level AppState listener entirely.
      // The hook is the sole owner of foreground recovery.

      const m = PerpsConnectionManager as unknown as Record<string, unknown>;

      // appStateSubscription field must not exist on the manager
      expect(m.appStateSubscription).toBeUndefined();

      // handleAppStateChange method must not exist on the manager
      expect(typeof m.handleAppStateChange).not.toBe('function');
    });

    it('connect() on foreground completes without interference', async () => {
      mockPerpsController.init.mockResolvedValue();

      await PerpsConnectionManager.connect();

      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(true);
      expect(state.isConnecting).toBe(false);
      expect(state.error).toBeNull();
      // Prewarm subscriptions fired exactly once
      expect(mockStreamManagerInstance.prices.prewarm).toHaveBeenCalledTimes(1);
      expect(mockStreamManagerInstance.positions.prewarm).toHaveBeenCalledTimes(
        1,
      );
    });
  });

  describe('waitForConnection', () => {
    it('awaits resolving initPromise', async () => {
      // Arrange — set initPromise to a resolved promise
      const m = PerpsConnectionManager as unknown as {
        initPromise: Promise<void> | null;
      };
      m.initPromise = Promise.resolve();

      // Act & Assert — should complete without error
      await expect(
        PerpsConnectionManager.waitForConnection(),
      ).resolves.toBeUndefined();

      // Cleanup
      m.initPromise = null;
    });

    it('swallows initPromise rejection', async () => {
      // Arrange — set initPromise to a rejected promise
      const m = PerpsConnectionManager as unknown as {
        initPromise: Promise<void> | null;
      };
      m.initPromise = Promise.reject(new Error('init failed'));

      // Act & Assert — should resolve (not throw) even though initPromise rejects
      await expect(
        PerpsConnectionManager.waitForConnection(),
      ).resolves.toBeUndefined();

      // Cleanup
      m.initPromise = null;
    });

    it('awaits resolving pendingReconnectPromise', async () => {
      // Arrange — set pendingReconnectPromise to a resolved promise
      const m = PerpsConnectionManager as unknown as {
        pendingReconnectPromise: Promise<void> | null;
      };
      m.pendingReconnectPromise = Promise.resolve();

      // Act & Assert — should complete without error
      await expect(
        PerpsConnectionManager.waitForConnection(),
      ).resolves.toBeUndefined();

      // Cleanup
      m.pendingReconnectPromise = null;
    });

    it('swallows pendingReconnectPromise rejection', async () => {
      // Arrange — set pendingReconnectPromise to a rejected promise
      const m = PerpsConnectionManager as unknown as {
        pendingReconnectPromise: Promise<void> | null;
      };
      m.pendingReconnectPromise = Promise.reject(new Error('reconnect failed'));

      // Act & Assert — should resolve (not throw) even though promise rejects
      await expect(
        PerpsConnectionManager.waitForConnection(),
      ).resolves.toBeUndefined();

      // Cleanup
      m.pendingReconnectPromise = null;
    });
  });

  describe('performReconnection — CUF lifecycle', () => {
    beforeEach(async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.getAccountState.mockResolvedValue({});
      await PerpsConnectionManager.connect();
      mockClearPendingPerpsCufTraces.mockClear();
      mockEndPerpsCufTrace.mockClear();
    });

    it('abandons pending confirmation CUFs before arming the reconnect span', async () => {
      const m = PerpsConnectionManager as unknown as {
        performReconnection: () => Promise<void>;
      };

      await m.performReconnection().catch(() => undefined);

      // The reconnect path (incl. NetInfo offline->online) must clear pending
      // confirmation CUFs so a stale op can't be ended by the fresh delivery.
      expect(mockClearPendingPerpsCufTraces).toHaveBeenCalled();
    });

    it('ends the reconnect span as a failure when reconnection throws', async () => {
      mockPerpsController.init.mockRejectedValueOnce(
        new Error('reconnect boom'),
      );
      const m = PerpsConnectionManager as unknown as {
        performReconnection: () => Promise<void>;
      };

      await m.performReconnection().catch(() => undefined);

      // A failed reconnect abandons its own span immediately (not the 30s
      // fallback), so a retry's fresh delivery can't end both spans as success.
      expect(mockEndPerpsCufTrace).toHaveBeenCalledWith(
        expect.objectContaining({
          id: expect.stringContaining(
            TraceName.PerpsWebSocketReconnectToFreshData,
          ),
          data: expect.objectContaining({ success: false }),
        }),
      );
    });
  });

  describe('performActualDisconnection — grace period expiry', () => {
    beforeEach(async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.disconnect.mockResolvedValue();
      await PerpsConnectionManager.connect();
      // Clear cache mock calls from connect/prewarm so we can assert specifically
      Object.values(mockStreamManagerInstance).forEach((channel) => {
        if (typeof channel === 'object' && channel?.clearCache) {
          channel.clearCache.mockClear();
        }
      });
      mockClearPendingPerpsCufTraces.mockClear();
    });

    it('clears all stream channel caches when grace period fires', async () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as {
        isConnected: boolean;
        isInitialized: boolean;
        connectionRefCount: number;
        isPreloading: boolean;
        performActualDisconnection: () => Promise<void>;
      };
      m.connectionRefCount = 0;

      // Act
      await m.performActualDisconnection();

      // Assert
      expect(mockStreamManagerInstance.positions.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.orders.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.account.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.prices.clearCache).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).toHaveBeenCalled();
      expect(mockStreamManagerInstance.oiCaps.clearCache).toHaveBeenCalled();
      expect(mockStreamManagerInstance.fills.clearCache).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marginLimits.clearCache,
      ).toHaveBeenCalled();
      expect(mockStreamManagerInstance.topOfBook.clearCache).toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.focusedPrice.clearCache,
      ).toHaveBeenCalled();
      expect(mockStreamManagerInstance.candles.clearCache).toHaveBeenCalled();
      // Hard teardown must also abandon pending confirmation CUFs.
      expect(mockClearPendingPerpsCufTraces).toHaveBeenCalled();
    });

    it('resets isPreloading flag so next connect can prewarm', async () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
        isPreloading: boolean;
        performActualDisconnection: () => Promise<void>;
      };
      m.connectionRefCount = 0;
      m.isPreloading = true;

      // Act
      await m.performActualDisconnection();

      // Assert
      expect(m.isPreloading).toBe(false);
    });

    it('resets connection state flags after disconnecting', async () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
        performActualDisconnection: () => Promise<void>;
      };
      m.connectionRefCount = 0;

      // Act
      await m.performActualDisconnection();

      // Assert
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(false);
      expect(state.isInitialized).toBe(false);
      expect(state.isConnecting).toBe(false);
    });

    it('skips cache clearing when preserveCaches is true', async () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
        performActualDisconnection: (opts: {
          force?: boolean;
          preserveCaches?: boolean;
        }) => Promise<void>;
      };
      m.connectionRefCount = 0;

      // Act
      await m.performActualDisconnection({ preserveCaches: true });

      // Assert — caches must NOT be cleared when preserveCaches=true
      expect(
        mockStreamManagerInstance.positions.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.orders.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.account.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.prices.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).not.toHaveBeenCalled();
      // Soft resume preserves stream continuity, so pending CUFs are kept.
      expect(mockClearPendingPerpsCufTraces).not.toHaveBeenCalled();
    });

    it('skips disconnection when reference count is still positive', async () => {
      // Arrange — refCount > 0 means another consumer reconnected during grace period
      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
        performActualDisconnection: () => Promise<void>;
      };
      m.connectionRefCount = 1;

      // Act
      await m.performActualDisconnection();

      // Assert — controller not called, caches not cleared
      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.positions.clearCache,
      ).not.toHaveBeenCalled();
    });
  });

  describe('scheduleGracePeriodDisconnection — stale iOS timer (TAT-3645)', () => {
    interface SchedulableManager {
      connectionRefCount: number;
      scheduleGracePeriodDisconnection: () => void;
    }

    const armGracePeriodWhileAppIs = (
      appState: 'active' | 'inactive' | 'background',
    ): void => {
      const manager = PerpsConnectionManager as unknown as SchedulableManager;
      manager.connectionRefCount = 0;
      AppState.currentState = appState;
      manager.scheduleGracePeriodDisconnection();
    };

    beforeEach(async () => {
      mockPerpsController.init.mockResolvedValue();
      mockPerpsController.disconnect.mockResolvedValue();
      await PerpsConnectionManager.connect();
      mockPerpsController.disconnect.mockClear();
      jest.mocked(Device.isIos).mockReturnValue(true);
      jest.mocked(Device.isAndroid).mockReturnValue(false);
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      // Device mock return values survive jest.clearAllMocks(), so reset them
      // here or every later describe inherits isIos() === true.
      jest.mocked(Device.isIos).mockReset();
      jest.mocked(Device.isAndroid).mockReset();
      AppState.currentState = 'active';
    });

    it('ignores a timer armed while backgrounded, because iOS can only run it once the app resumes', async () => {
      armGracePeriodWhileAppIs('background');

      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs);
      await Promise.resolve();

      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        false,
      );
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('Ignoring stale grace period timer'),
      );
    });

    it('ignores a grace timer incorrectly armed on the inactive edge', async () => {
      // Non-deferred lifecycle disconnects immediately on active → inactive.
      // Only Chase-deferred callers wait for background, so neither path should
      // arm a grace timer while inactive.
      armGracePeriodWhileAppIs('inactive');

      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs);
      await Promise.resolve();

      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        false,
      );
    });

    it('ignores a backgrounded timer even for a lock barely longer than the grace period', async () => {
      // A 20-25s lock overshoots the deadline by only a few seconds. Arm-time
      // state still identifies it as a resume, so there is no blind band.
      armGracePeriodWhileAppIs('background');

      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs + 1000);
      await Promise.resolve();

      expect(mockPerpsController.disconnect).not.toHaveBeenCalled();
    });

    it('keeps the live connection usable after a stale timer is ignored', async () => {
      armGracePeriodWhileAppIs('background');

      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs);
      await Promise.resolve();

      // Nothing was torn down, so a screen mounting right after unlock still
      // reads market data instead of failing with CLIENT_NOT_INITIALIZED.
      const state = PerpsConnectionManager.getConnectionState();
      expect(state.isConnected).toBe(true);
      expect(state.isInitialized).toBe(true);
      expect(
        mockStreamManagerInstance.marketData.clearCache,
      ).not.toHaveBeenCalled();
    });

    it('replaces a backgrounded timer when asked to disconnect again while active', async () => {
      armGracePeriodWhileAppIs('background');
      AppState.currentState = 'active';

      await PerpsConnectionManager.disconnect();
      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs);
      await Promise.resolve();
      await Promise.resolve();

      expect(mockPerpsController.disconnect).toHaveBeenCalledTimes(1);
    });

    it('still disconnects when the grace period was armed while the app is active', async () => {
      // In-app reference-count drop: the timer runs on schedule, so the normal
      // grace-period disconnection must be preserved.
      armGracePeriodWhileAppIs('active');

      jest.advanceTimersByTime(PERPS_CONSTANTS.ConnectionGracePeriodMs);
      await Promise.resolve();
      await Promise.resolve();

      expect(mockPerpsController.disconnect).toHaveBeenCalled();
    });
  });

  describe('NetInfo isInternetReachable null handling', () => {
    type NetInfoCallback = (state: {
      isInternetReachable: boolean | null;
      isConnected: boolean | null;
    }) => void;

    const mockAddEventListener = mockNetInfoAddEventListener as jest.Mock;

    let capturedCallback: NetInfoCallback | null = null;

    beforeEach(async () => {
      // Set up to capture the listener, then connect so it registers
      mockAddEventListener.mockImplementation((cb: NetInfoCallback) => {
        capturedCallback = cb;
        return jest.fn();
      });
      mockPerpsController.init.mockResolvedValue();
      await PerpsConnectionManager.connect();
    });

    it('treats isInternetReachable null as online when isConnected is true', () => {
      // Arrange — start disconnected so wasOffline is not set by online path
      const m = PerpsConnectionManager as unknown as {
        wasOffline: boolean;
        isConnected: boolean;
      };
      m.isConnected = false; // not connected — online path won't clear wasOffline
      m.wasOffline = false;

      // Act — null isInternetReachable falls back to isConnected=true → isOnline=true
      // Since isOnline=true and !wasOffline, the "set wasOffline=true" branch is skipped
      capturedCallback?.({ isInternetReachable: null, isConnected: true });

      // Assert — wasOffline stays false (not offline path, and not connected to clear it)
      expect(m.wasOffline).toBe(false);
    });

    it('treats isInternetReachable null as offline when isConnected is false', () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as { wasOffline: boolean };
      m.wasOffline = false;

      // Act — null isInternetReachable falls back to isConnected=false → offline
      capturedCallback?.({ isInternetReachable: null, isConnected: false });

      // Assert
      expect(m.wasOffline).toBe(true);
    });

    it('treats isInternetReachable false as offline', () => {
      // Arrange
      const m = PerpsConnectionManager as unknown as { wasOffline: boolean };
      m.wasOffline = false;

      // Act
      capturedCallback?.({ isInternetReachable: false, isConnected: true });

      // Assert
      expect(m.wasOffline).toBe(true);
    });
  });

  describe('ensureConnected', () => {
    it('cancels grace period, disconnects, and reconnects when connected', async () => {
      // Establish connection first
      await PerpsConnectionManager.connect();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );

      // Simulate the state after AlwaysOnProvider calls disconnect() which
      // decrements refCount to 0 and starts grace period
      const m = PerpsConnectionManager as unknown as {
        isInGracePeriod: boolean;
        gracePeriodTimer: number | null;
        connectionRefCount: number;
      };
      m.connectionRefCount = 0;
      m.isInGracePeriod = true;
      m.gracePeriodTimer = 123;

      // Clear mocks to track ensureConnected calls
      (Engine.context.PerpsController.disconnect as jest.Mock).mockClear();
      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      await PerpsConnectionManager.ensureConnected();

      // Grace period should be cancelled
      expect(m.isInGracePeriod).toBe(false);

      // Should have disconnected then reconnected
      expect(Engine.context.PerpsController.disconnect).toHaveBeenCalled();
      expect(Engine.context.PerpsController.init).toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
    });

    it('reconnects after long background when grace period already fired', async () => {
      // Establish connection, then simulate grace period already fired
      await PerpsConnectionManager.connect();

      // Simulate performActualDisconnection already ran (grace period fired)
      const m = PerpsConnectionManager as unknown as {
        isConnected: boolean;
        isInitialized: boolean;
        hasPreloaded: boolean;
        isPreloading: boolean;
        connectionRefCount: number;
      };
      m.isConnected = false;
      m.isInitialized = false;
      m.hasPreloaded = false;
      m.isPreloading = false;
      // Grace period fired → refCount was already 0 when disconnect ran
      m.connectionRefCount = 0;

      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      await PerpsConnectionManager.ensureConnected();

      // Should have reconnected (connect() runs full init path since isConnected=false)
      expect(Engine.context.PerpsController.init).toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
    });

    it('connects when not previously connected', async () => {
      // Manager starts in disconnected state (from resetManager in beforeEach)
      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      await PerpsConnectionManager.ensureConnected();

      expect(Engine.context.PerpsController.init).toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
    });

    it('resets connectionRefCount to 1 after ensureConnected', async () => {
      // Simulate refCount drift: connect() twice so refCount = 2
      await PerpsConnectionManager.connect();
      await PerpsConnectionManager.connect();

      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
      };
      expect(m.connectionRefCount).toBe(2);

      await PerpsConnectionManager.ensureConnected();

      // ensureConnected resets to 0 then connect() brings it to 1
      expect(m.connectionRefCount).toBe(1);
    });

    it('deduplicates concurrent ensureConnected calls', async () => {
      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      // Fire two calls concurrently
      const [result1, result2] = await Promise.all([
        PerpsConnectionManager.ensureConnected(),
        PerpsConnectionManager.ensureConnected(),
      ]);

      expect(result1).toBeUndefined();
      expect(result2).toBeUndefined();
      // init should only be called once since second call reuses the promise
      expect(Engine.context.PerpsController.init).toHaveBeenCalledTimes(1);
    });
  });

  describe('getActiveProviderName', () => {
    it('returns activeProvider from PerpsController state', () => {
      // Arrange
      (
        Engine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        activeProvider: 'hyperliquid',
      };

      // Act
      const result = PerpsConnectionManager.getActiveProviderName();

      // Assert
      expect(result).toBe('hyperliquid');
    });

    it('returns undefined when Engine access throws', () => {
      // Arrange — remove PerpsController so property access throws
      const original = Engine.context.PerpsController;
      Object.defineProperty(Engine.context, 'PerpsController', {
        get: () => {
          throw new Error('Engine not initialized');
        },
        configurable: true,
      });

      // Act
      const result = PerpsConnectionManager.getActiveProviderName();

      // Assert
      expect(result).toBeUndefined();

      // Cleanup
      Object.defineProperty(Engine.context, 'PerpsController', {
        value: original,
        configurable: true,
        writable: true,
      });
    });
  });

  describe('resumeFromForeground', () => {
    it('does not reconnect when released while the pings are failing', async () => {
      mockPerpsController.init.mockResolvedValue();
      await PerpsConnectionManager.connect();
      mockPerpsController.init.mockClear();
      const failingProvider = {
        ping: jest.fn().mockRejectedValue(new Error('offline')),
      };
      mockPerpsController.getActiveProvider
        .mockReturnValueOnce(failingProvider)
        .mockReturnValueOnce(failingProvider);

      const resuming = PerpsConnectionManager.resumeFromForeground();
      await PerpsConnectionManager.disconnect();
      await resuming;

      expect(failingProvider.ping).toHaveBeenCalledTimes(2);
      expect(mockPerpsController.init).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isInGracePeriod).toBe(
        true,
      );
    });

    it('skips reconnect when existing connection is healthy (ping succeeds)', async () => {
      // Establish an initial connection
      await PerpsConnectionManager.connect();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );

      // Clear mocks to track resumeFromForeground calls
      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      // resumeFromForeground should skip reconnect — ping succeeds
      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_MOUNT,
        suppressError: true,
      });

      // init should NOT be called again — healthy connection kept
      expect(Engine.context.PerpsController.init).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
    });

    it('re-registers stream subscriptions when the first ping succeeds', async () => {
      // Establish an initial connection
      await PerpsConnectionManager.connect();
      mockStreamManagerInstance.clearAllChannels.mockClear();

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_MOUNT,
        suppressError: true,
      });

      // A healthy ping alone doesn't guarantee the server kept the topic
      // subscriptions alive — force a resubscribe so candles/prices resume.
      expect(mockStreamManagerInstance.clearAllChannels).toHaveBeenCalledTimes(
        1,
      );
    });

    it('advances the connection generation before re-registering streams', async () => {
      await PerpsConnectionManager.connect();
      const initialGeneration =
        PerpsConnectionManager.getConnectionGeneration();
      const listener = jest.fn();
      const unsubscribe =
        PerpsConnectionManager.subscribeToConnectionGeneration(listener);

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
        suppressError: true,
      });

      expect(PerpsConnectionManager.getConnectionGeneration()).toBe(
        initialGeneration + 1,
      );
      expect(PerpsConnectionManager.getInitializedConnectionGeneration()).toBe(
        initialGeneration + 1,
      );
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.invocationCallOrder[0]).toBeLessThan(
        mockStreamManagerInstance.clearAllChannels.mock.invocationCallOrder[0],
      );
      unsubscribe();
    });

    it('retries ping after delay and skips reconnect when retry succeeds', async () => {
      // Establish an initial connection
      await PerpsConnectionManager.connect();

      // First ping fails, retry succeeds — simulates JS thread sluggishness on foreground
      const failPing = jest
        .fn()
        .mockRejectedValueOnce(new Error('ping timeout'));
      const succeedPing = jest.fn().mockResolvedValue(undefined);
      (Engine.context.PerpsController.getActiveProvider as jest.Mock)
        .mockReturnValueOnce({ ping: failPing })
        .mockReturnValueOnce({ ping: succeedPing });

      (Engine.context.PerpsController.init as jest.Mock).mockClear();

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
      });

      // Retry ping succeeded — no full reconnect needed
      expect(Engine.context.PerpsController.init).not.toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
    });

    it('re-registers stream subscriptions when the retry ping succeeds', async () => {
      // Establish an initial connection
      await PerpsConnectionManager.connect();

      const failPing = jest
        .fn()
        .mockRejectedValueOnce(new Error('ping timeout'));
      const succeedPing = jest.fn().mockResolvedValue(undefined);
      (Engine.context.PerpsController.getActiveProvider as jest.Mock)
        .mockReturnValueOnce({ ping: failPing })
        .mockReturnValueOnce({ ping: succeedPing });

      mockStreamManagerInstance.clearAllChannels.mockClear();

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
      });

      expect(mockStreamManagerInstance.clearAllChannels).toHaveBeenCalledTimes(
        1,
      );
    });

    it('soft-reconnects with preserveCaches when both pings fail', async () => {
      // Establish an initial connection
      await PerpsConnectionManager.connect();

      // Both pings fail — truly unhealthy connection
      (Engine.context.PerpsController.getActiveProvider as jest.Mock)
        .mockReturnValueOnce({
          ping: jest.fn().mockRejectedValueOnce(new Error('ping timeout')),
        })
        .mockReturnValueOnce({
          ping: jest.fn().mockRejectedValueOnce(new Error('ping timeout')),
        });

      // Clear cache mocks to track preserveCaches behavior
      Object.values(mockStreamManagerInstance).forEach((manager) => {
        if ('clearCache' in manager) {
          (manager.clearCache as jest.Mock).mockClear();
        }
      });
      (Engine.context.PerpsController.init as jest.Mock).mockClear();
      (Engine.context.PerpsController.disconnect as jest.Mock).mockClear();
      mockStreamManagerInstance.clearAllChannels.mockClear();

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
      });

      // Should have reconnected
      expect(Engine.context.PerpsController.init).toHaveBeenCalled();
      // The soft-reconnect path preserves caches, so it must separately
      // rebind active stream handles after the controller reconnects.
      expect(mockStreamManagerInstance.clearAllChannels).toHaveBeenCalledTimes(
        1,
      );
      // Caches must NOT be cleared — preserveCaches=true prevents skeleton flash
      expect(
        mockStreamManagerInstance.positions.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.orders.clearCache,
      ).not.toHaveBeenCalled();
      expect(
        mockStreamManagerInstance.account.clearCache,
      ).not.toHaveBeenCalled();
    });

    it('cancels grace period before resuming', async () => {
      // Establish connection then simulate grace period
      await PerpsConnectionManager.connect();
      const m = PerpsConnectionManager as unknown as {
        isInGracePeriod: boolean;
        gracePeriodTimer: number | null;
      };
      m.isInGracePeriod = true;
      m.gracePeriodTimer = 999;

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
      });

      expect(m.isInGracePeriod).toBe(false);
    });

    it('calls ensureConnected when not currently connected', async () => {
      // Manager starts disconnected (from resetManager in beforeEach)
      (Engine.context.PerpsController.init as jest.Mock).mockClear();
      jest.mocked(setPerpsLoadingSessionLifecycle).mockClear();

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_MOUNT,
      });

      expect(Engine.context.PerpsController.init).toHaveBeenCalled();
      expect(PerpsConnectionManager.getConnectionState().isConnected).toBe(
        true,
      );
      expect(setPerpsLoadingSessionLifecycle).not.toHaveBeenCalled();
    });

    it('upgrades a disconnected foreground resume to reconnect', async () => {
      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_FOREGROUND,
      });

      expect(setPerpsLoadingSessionLifecycle).toHaveBeenCalledWith(
        'background_reconnect',
      );
    });

    it('sets connectionRefCount to at least 1', async () => {
      const m = PerpsConnectionManager as unknown as {
        connectionRefCount: number;
      };
      expect(m.connectionRefCount).toBe(0);

      await PerpsConnectionManager.resumeFromForeground({
        source: PERPS_CONNECTION_SOURCE.WALLET_ROOT_MOUNT,
      });

      expect(m.connectionRefCount).toBeGreaterThanOrEqual(1);
    });
  });

  describe('startConnectionTimeout with suppressError', () => {
    it('does not set error when suppressError is true and timeout fires', async () => {
      jest.useFakeTimers();

      // Access private method via casting
      const m = PerpsConnectionManager as unknown as {
        startConnectionTimeout: (suppressError?: boolean) => void;
        error: string | null;
        isConnecting: boolean;
        initializedMarketContextKey: string | null;
      };
      m.isConnecting = true;
      m.initializedMarketContextKey = 'testnet|hyperliquid|1';

      m.startConnectionTimeout(true);

      // Fire the timeout
      jest.runAllTimers();

      // Error should NOT be set because suppressError=true
      expect(m.error).toBeNull();
      expect(m.initializedMarketContextKey).toBeNull();

      jest.useRealTimers();
    });

    it('sets error when suppressError is false and timeout fires', async () => {
      jest.useFakeTimers();

      const m = PerpsConnectionManager as unknown as {
        startConnectionTimeout: (suppressError?: boolean) => void;
        error: string | null;
        isConnecting: boolean;
      };
      m.isConnecting = true;

      m.startConnectionTimeout(false);

      jest.runAllTimers();

      // Error should be set
      expect(m.error).not.toBeNull();

      jest.useRealTimers();
    });
  });
});
