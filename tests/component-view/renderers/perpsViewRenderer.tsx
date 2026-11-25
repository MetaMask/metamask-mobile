import '../mocks';
import React from 'react';
import Engine from '../../../app/core/Engine';
import { Pressable, Text, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fireEvent } from '@testing-library/react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import renderWithProvider, {
  type DeepPartial,
} from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { selectHip3ConfigVersion } from '../../../app/components/UI/Perps/selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../../../app/components/UI/Perps/selectors/perpsController';
import { PerpsConnectionManager } from '../../../app/components/UI/Perps/services/PerpsConnectionManager';
import { PerpsCacheInvalidator } from '../../../app/components/UI/Perps/services/PerpsCacheInvalidator';
import { buildPerpsMarketContextKey } from '../../../app/components/UI/Perps/utils/perpsMarketContext';
import Routes from '../../../app/constants/navigation/Routes';
import { PerpsTradeSheetSelectorsIDs } from '../../../app/components/UI/Perps/Perps.testIds';
import { ConnectionStatus } from '@metamask/hw-wallet-sdk';
import {
  createComponentViewQueryClient,
  getRouteProbeTestId,
  renderComponentViewScreen,
  renderScreenWithRoutes,
  ToasterBoundary,
} from '../render';
import {
  initialStatePerps,
  initialStatePerpsPro,
} from '../presets/perpsStatePreset';
import {
  PerpsConnectionContext,
  type PerpsConnectionContextValue,
} from '../../../app/components/UI/Perps/providers/PerpsConnectionProvider';
import {
  PerpsStreamProvider,
  type PerpsStreamManager,
} from '../../../app/components/UI/Perps/providers/PerpsStreamManager';
import { AccessRestrictedProvider } from '../../../app/components/UI/Compliance';
import HardwareWalletContext, {
  type HardwareWalletContextValue,
} from '../../../app/core/HardwareWallet/contexts/HardwareWalletContext';
import PerpsMarketDetailsView from '../../../app/components/UI/Perps/Views/PerpsMarketDetailsView/PerpsMarketDetailsView';
import PerpsMarketListView from '../../../app/components/UI/Perps/Views/PerpsMarketListView/PerpsMarketListView';
import PerpsSelectModifyActionView from '../../../app/components/UI/Perps/Views/PerpsSelectModifyActionView/PerpsSelectModifyActionView';
import PerpsPositionsView from '../../../app/components/UI/Perps/Views/PerpsPositionsView/PerpsPositionsView';
import PerpsHomeView from '../../../app/components/UI/Perps/Views/PerpsHomeView/PerpsHomeView';
import PerpsClosePositionView from '../../../app/components/UI/Perps/Views/PerpsClosePositionView/PerpsClosePositionView';
import PerpsClosePositionRouter from '../../../app/components/UI/Perps/Views/PerpsClosePositionRouter/PerpsClosePositionRouter';
import PerpsOrderBookView from '../../../app/components/UI/Perps/Views/PerpsOrderBookView/PerpsOrderBookView';
import PerpsWithdrawView from '../../../app/components/UI/Perps/Views/PerpsWithdrawView/PerpsWithdrawView';
import PerpsTransactionsView from '../../../app/components/UI/Perps/Views/PerpsTransactionsView/PerpsTransactionsView';
import PerpsHeroCardView from '../../../app/components/UI/Perps/Views/PerpsHeroCardView/PerpsHeroCardView';
import PerpsTPSLView from '../../../app/components/UI/Perps/Views/PerpsTPSLView/PerpsTPSLView';
import PerpsOrderDetailsView from '../../../app/components/UI/Perps/Views/PerpsOrderDetailsView/PerpsOrderDetailsView';
import PerpsOrderView from '../../../app/components/UI/Perps/Views/PerpsOrderView/PerpsOrderView';
import PerpsProMarketView from '../../../app/components/UI/Perps/Views/PerpsProMarketView/PerpsProMarketView';
import {
  Toast,
  Text as DesignSystemText,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  subscribeToDesignSystemToast,
  type DesignSystemToastCopy,
} from '../designSystemToastBridge';
import { ToastContext } from '../../../app/component-library/components/Toast/Toast.context';
import type {
  ToastRef,
  ToastOptions,
} from '../../../app/component-library/components/Toast/Toast.types';
import { usePerpsChaseOrders } from '../../../app/components/UI/Perps/hooks/usePerpsChaseOrders';
import PerpsCancelAllOrdersView from '../../../app/components/UI/Perps/Views/PerpsCancelAllOrdersView/PerpsCancelAllOrdersView';
import PerpsCloseAllPositionsView from '../../../app/components/UI/Perps/Views/PerpsCloseAllPositionsView/PerpsCloseAllPositionsView';
import PerpsSelectAdjustMarginActionView from '../../../app/components/UI/Perps/Views/PerpsSelectAdjustMarginActionView/PerpsSelectAdjustMarginActionView';
import PerpsTooltipView from '../../../app/components/UI/Perps/Views/PerpsTooltipView/PerpsTooltipView';
import PerpsCrossMarginWarningBottomSheet from '../../../app/components/UI/Perps/components/PerpsCrossMarginWarningBottomSheet/PerpsCrossMarginWarningBottomSheet';
import {
  handlePerpsCufOrdersDelivered,
  handlePerpsCufPositionsDelivered,
} from '../../../app/components/UI/Perps/utils/perpsCufTrace';
import {
  type AccountAggregateMetadata,
  type AccountState,
  type CandleData,
  CandlePeriod,
  type PerpsMarketData,
  type Position,
  type PriceUpdate,
  type Order,
  type OrderFill,
} from '@metamask/perps-controller';

/** No-op unsubscribe for test stream channels; subscribe() must return () => void */
const noopUnsubscribe = (): void => undefined;

const createPerpsQueryClient = () => {
  const queryClient = createComponentViewQueryClient();
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    mutations: { retry: false },
  });
  return queryClient;
};

/** Connection context value for view tests: "connected" so views render content instead of loading skeleton */
const testConnectionValue: PerpsConnectionContextValue = {
  isConnected: true,
  isConnecting: false,
  isInitialized: true,
  error: null,
  connect: async (): Promise<void> => undefined,
  disconnect: async (): Promise<void> => undefined,
  resetError: (): void => undefined,
  reconnectWithNewContext: async (): Promise<void> => undefined,
};

let restorePerpsConnectionManagerState: (() => void) | undefined;

function setTestMarketContext(
  state: DeepPartial<RootState>,
  isInitialized: boolean,
): void {
  const manager = PerpsConnectionManager as unknown as {
    initializedMarketContextKey: string | null;
    initializedConnectionGeneration: number | null;
    connectionGeneration: number;
  };
  // Snapshot the manager singleton once per test, before the first
  // mutation, so the afterEach below can put it back exactly as it was.
  restorePerpsConnectionManagerState ??= (() => {
    const snapshot = {
      initializedMarketContextKey: manager.initializedMarketContextKey,
      initializedConnectionGeneration: manager.initializedConnectionGeneration,
      connectionGeneration: manager.connectionGeneration,
    };
    return (): void => {
      manager.initializedMarketContextKey =
        snapshot.initializedMarketContextKey;
      manager.initializedConnectionGeneration =
        snapshot.initializedConnectionGeneration;
      manager.connectionGeneration = snapshot.connectionGeneration;
    };
  })();
  const rootState = state as RootState;
  manager.initializedMarketContextKey = isInitialized
    ? buildPerpsMarketContextKey(
        selectPerpsNetwork(rootState),
        selectPerpsProvider(rootState),
        selectHip3ConfigVersion(rootState),
      )
    : null;
  manager.initializedConnectionGeneration = isInitialized
    ? manager.connectionGeneration
    : null;
}

/**
 * Restores the Perps singletons the renderer mutates: the
 * `PerpsConnectionManager` market-context bookkeeping (snapshotted before
 * each test's first render) and the `PerpsCacheInvalidator` stream-cache
 * subscribers accumulated across renders.
 *
 * Registered automatically below, including when a test throws. Safe to
 * call again: a second call is a no-op.
 */
export function restorePerpsViewTestState(): void {
  restorePerpsConnectionManagerState?.();
  restorePerpsConnectionManagerState = undefined;
  PerpsCacheInvalidator._clearAllSubscribers();
}

// Jest evaluates this module once per test file. Registering here covers
// every spec that imports the renderer, so a caller cannot forget the
// restore (same pattern as renderers/moneyHome).
afterEach(() => {
  restorePerpsViewTestState();
});

const testHardwareWalletValue: HardwareWalletContextValue = {
  walletType: null,
  deviceId: null,
  connectionState: { status: ConnectionStatus.Disconnected },
  deviceSelection: {
    devices: [],
    selectedDevice: null,
    isScanning: false,
    scanError: null,
  },
  ensureDeviceReady: async (): Promise<boolean> => true,
  setTargetWalletType: (): void => undefined,
  setPendingOperationAddress: (): void => undefined,
  showHardwareWalletError: (): void => undefined,
  cancelConnectionFlow: (): void => undefined,
  showAwaitingConfirmation: (): void => undefined,
  hideAwaitingConfirmation: (): void => undefined,
  qr: {
    pendingScanRequest: undefined,
    isSigningQRObject: false,
    setRequestCompleted: (): void => undefined,
    isRequestCompleted: false,
    cancelQRScanRequestIfPresent: async (): Promise<void> => undefined,
  },
};

const PerpsChaseDiscoveryConsumer = () => {
  usePerpsChaseOrders({ isEnabled: false, enableDiscovery: true });
  return null;
};

function renderDesignSystemToastCopy(
  copy: React.ReactNode,
  key: string,
): React.ReactElement | null {
  if (typeof copy === 'string' || typeof copy === 'number') {
    if (copy === '') {
      return null;
    }
    return <Text key={key}>{copy}</Text>;
  }
  if (React.isValidElement(copy)) {
    return <React.Fragment key={key}>{copy}</React.Fragment>;
  }
  return null;
}

const PerpsTestToastHost = ({ children }: { children: React.ReactNode }) => {
  const [options, setOptions] = React.useState<ToastOptions | null>(null);
  const [designSystemToast, setDesignSystemToast] =
    React.useState<DesignSystemToastCopy | null>(null);
  const api = React.useMemo<ToastRef>(
    () => ({ showToast: setOptions, closeToast: () => setOptions(null) }),
    [],
  );
  const toastRef = React.useRef<ToastRef | null>(api);
  const value = React.useMemo(() => ({ toastRef }), []);
  // Perps toasts go through the design-system `toast()` stub, which does not
  // paint. includeToasts still needs that title, description and action button
  // on screen.
  React.useEffect(() => subscribeToDesignSystemToast(setDesignSystemToast), []);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {options && (
        <Toast onClose={() => setOptions(null)}>
          {options.labelOptions.map((option, index) => (
            <DesignSystemText key={index} variant={TextVariant.BodyMd}>
              {option.label}
            </DesignSystemText>
          ))}
        </Toast>
      )}
      {designSystemToast
        ? renderDesignSystemToastCopy(designSystemToast.title, 'title')
        : null}
      {designSystemToast
        ? renderDesignSystemToastCopy(
            designSystemToast.description,
            'description',
          )
        : null}
      {designSystemToast?.actionButtonLabel ? (
        <Pressable
          accessibilityRole="button"
          onPress={designSystemToast.actionButtonOnPress}
        >
          <Text>{designSystemToast.actionButtonLabel}</Text>
        </Pressable>
      ) : null}
    </ToastContext.Provider>
  );
};

const PerpsTestProviders = ({
  children,
  connectionValue = testConnectionValue,
  queryClient,
  streamManager,
  includeToasts = false,
}: {
  children: React.ReactNode;
  connectionValue?: PerpsConnectionContextValue;
  queryClient: QueryClient;
  streamManager: PerpsStreamManager;
  includeToasts?: boolean;
}) => (
  <QueryClientProvider client={queryClient}>
    <HardwareWalletContext.Provider value={testHardwareWalletValue}>
      <AccessRestrictedProvider>
        <PerpsConnectionContext.Provider value={connectionValue}>
          <PerpsStreamProvider testStreamManager={streamManager}>
            <PerpsChaseDiscoveryConsumer />
            {includeToasts ? (
              <PerpsTestToastHost>{children}</PerpsTestToastHost>
            ) : (
              children
            )}
          </PerpsStreamProvider>
        </PerpsConnectionContext.Provider>
      </AccessRestrictedProvider>
    </HardwareWalletContext.Provider>
  </QueryClientProvider>
);

/** Minimal account so usePerpsLiveAccount sets isInitialLoading=false; non-zero totalBalance so balance UI renders */
const initialAccount: AccountState = {
  spendableBalance: '1',
  withdrawableBalance: '1',
  totalBalance: '1',
  marginUsed: '0',
  unrealizedPnl: '0',
  returnOnEquity: '0',
};

/** One market so usePerpsMarkets (via marketData stream) populates explore section and "See all perps" appears */
const initialMarketData: PerpsMarketData[] = [
  {
    symbol: 'BTC',
    name: 'Bitcoin',
    maxLeverage: '50x',
    price: '$50,000',
    change24h: '$0',
    change24hPercent: '0%',
    volume: '$1M',
    openInterest: '$500K',
  },
];

type StreamCallback<T> = (data: T | null) => void;

interface MutableStreamChannel<T> {
  subscribe: (params: {
    callback: StreamCallback<T>;
    onError?: (error: Error) => void;
  }) => () => void;
  getSnapshot: () => T | null;
  getError: () => Error | null;
  getLastDeliveredAt: () => number | null;
  emit: (data: T | null) => void;
  emitError: (error: Error) => void;
  refresh: () => Promise<void>;
  clearCache: () => void;
  reconnect: () => void;
  getReconnectCount: () => number;
}

export interface PerpsStreamControls {
  emitAccount: (account: AccountState | null) => void;
  emitMarketData: (marketData: PerpsMarketData[] | null) => void;
  emitOrders: (orders: Order[] | null) => void;
  emitOrdersError: (error: Error) => void;
  emitFills: (fills: OrderFill[] | null) => void;
  emitFillsError: (error: Error) => void;
  getOrdersReconnectCount: () => number;
  getFillsReconnectCount: () => number;
  getPositionsReconnectCount: () => number;
  getAccountReconnectCount: () => number;
  emitPositions: (positions: Position[] | null) => void;
  emitPrices: (prices: Record<string, PriceUpdate> | null) => void;
  emitOICaps: (symbols: string[]) => void;
}

/** Channel that calls callback once with initial value so hooks leave loading state. */
function mutableChannelWithInitialValue<T>(
  initialValue: T,
): MutableStreamChannel<T> {
  let snapshot: T | null = initialValue;
  let lastDeliveredAt: number | null = null;
  let reconnectCount = 0;
  let streamError: Error | null = null;
  const subscribers = new Set<StreamCallback<T>>();
  const errorSubscribers = new Set<(error: Error) => void>();

  const emit = (data: T | null) => {
    streamError = null;
    snapshot = data;
    lastDeliveredAt = Date.now();
    subscribers.forEach((callback) => callback(snapshot));
  };

  return {
    subscribe: (params: {
      callback: StreamCallback<T>;
      onError?: (error: Error) => void;
    }): (() => void) => {
      if (params.onError) {
        errorSubscribers.add(params.onError);
      }
      if (params?.callback) {
        subscribers.add(params.callback);
        lastDeliveredAt = Date.now();
        params.callback(snapshot);
      }
      return () => {
        subscribers.delete(params.callback);
        if (params.onError) {
          errorSubscribers.delete(params.onError);
        }
      };
    },
    getSnapshot: () => snapshot,
    getError: () => streamError,
    getLastDeliveredAt: () => lastDeliveredAt,
    emit,
    emitError: (error: Error) => {
      streamError = error;
      errorSubscribers.forEach((callback) => callback(error));
    },
    refresh: async (): Promise<void> => undefined,
    clearCache: (): void => {
      emit(null);
    },
    reconnect: (): void => {
      reconnectCount += 1;
    },
    getReconnectCount: () => reconnectCount,
  };
}

/** No-op channel for streams not needed by view tests */
const noopChannel = () => ({
  subscribe: (): (() => void) => noopUnsubscribe,
  getSnapshot: () => null,
  refresh: async (): Promise<void> => undefined,
  clearCache: (): void => undefined,
});

/** Top-of-book channel: usePerpsTopOfBook calls subscribeToSymbol (e.g. PerpsClosePositionView, PerpsOrderBookView) */
function topOfBookChannel() {
  return {
    subscribe: (): (() => void) => noopUnsubscribe,
    subscribeToSymbol: (params: {
      symbol: string;
      callback: (data: unknown) => void;
    }): (() => void) => {
      if (params?.callback) {
        params.callback(undefined);
      }
      return noopUnsubscribe;
    },
    getSnapshot: () => null,
  };
}

/**
 * Focused-price channel. `cachedFocusedPrice` is only what
 * `getSnapshot()` returns. The live subscription still starts empty so a
 * cached quote is not also the first focused tick.
 */
function focusedPriceChannel(cachedFocusedPrice: PriceUpdate | null = null) {
  return {
    subscribe: (): (() => void) => noopUnsubscribe,
    subscribeToSymbol: (params: {
      symbol: string;
      callback: (update: PriceUpdate | undefined) => void;
    }): (() => void) => {
      if (params?.callback) {
        params.callback(undefined);
      }
      return noopUnsubscribe;
    },
    getSnapshot: () => cachedFocusedPrice,
  };
}

/**
 * Candles channel. The cached series is a synchronous read for the trade
 * sheet header. It is not pushed through the live candle subscription.
 * `liveCandles` is delivered once to a subscriber with the same symbol and
 * interval.
 */
function candlesChannel(
  cachedCandles: CandleData | null,
  chartCacheFresh: boolean,
  liveCandles: CandleData | null,
) {
  return {
    subscribe: (params?: {
      symbol: string;
      interval: CandlePeriod;
      callback: (data: CandleData) => void;
    }): (() => void) => {
      if (
        liveCandles &&
        params?.symbol === liveCandles.symbol &&
        params.interval === liveCandles.interval
      ) {
        params.callback(liveCandles);
      }
      return noopUnsubscribe;
    },
    getSnapshot: () => cachedCandles,
    getCachedData: (
      symbol: string,
      interval: CandlePeriod,
    ): CandleData | null =>
      cachedCandles?.symbol === symbol && cachedCandles.interval === interval
        ? cachedCandles
        : null,
    isChartCacheFresh: (data: CandleData): boolean =>
      chartCacheFresh && data === cachedCandles,
    refresh: async (): Promise<void> => undefined,
    clearCache: (): void => undefined,
  };
}

/**
 * Prices channel. `cachedPrices` is the all-mids map `getSnapshotForSymbol`
 * reads during render. `initialPrices` is what `usePerpsLivePrices` receives.
 * Keeping them separate lets a test show a cached header before any live tick.
 * A later `emit` updates both, matching a price that has now been delivered.
 */
const pricesChannel = (
  initialPrices: Record<string, PriceUpdate> = {},
  cachedPrices: Record<string, PriceUpdate> = {},
) => {
  const channel =
    mutableChannelWithInitialValue<Record<string, PriceUpdate>>(initialPrices);
  const priceCache = new Map<string, PriceUpdate>(Object.entries(cachedPrices));
  for (const [symbol, update] of Object.entries(initialPrices)) {
    if (!priceCache.has(symbol)) {
      priceCache.set(symbol, update);
    }
  }

  const emit = (data: Record<string, PriceUpdate> | null) => {
    if (data) {
      for (const [symbol, update] of Object.entries(data)) {
        priceCache.set(symbol, update);
      }
    }
    channel.emit(data);
  };

  return {
    ...channel,
    emit,
    getSnapshotForSymbol: (symbol: string): PriceUpdate | null =>
      priceCache.get(symbol) ?? null,
    subscribeToSymbols: (params?: {
      callback?: (data: Record<string, PriceUpdate> | null) => void;
    }): (() => void) => {
      if (params?.callback) {
        return channel.subscribe({
          callback: params.callback,
        });
      }
      return noopUnsubscribe;
    },
  };
};

export interface TestStreamManagerBundle {
  streamManager: PerpsStreamManager;
  stream: PerpsStreamControls;
}

const withStreamControls = <T extends object>(
  renderResult: T,
  stream: PerpsStreamControls,
  queryClient: QueryClient,
) => ({
  ...renderResult,
  stream,
  queryClient,
});

const typedPositions = (positions: unknown[]): Position[] =>
  positions as Position[];

const typedOrders = (orders: unknown[]): Order[] => orders as Order[];

const typedMarkets = (markets: unknown[]): PerpsMarketData[] =>
  markets as PerpsMarketData[];

const typedAccount = (account: unknown): AccountState =>
  account as AccountState;

const createPricesChannel = (
  prices?: Record<string, PriceUpdate>,
  cachedPrices?: Record<string, PriceUpdate>,
) => pricesChannel(prices, cachedPrices);

const createAccountChannel = (account: unknown) =>
  mutableChannelWithInitialValue(typedAccount(account));

const createPositionsChannel = (positions: unknown[]) =>
  mutableChannelWithInitialValue(typedPositions(positions));

const createOrdersChannel = (orders: unknown[]) => {
  const channel = mutableChannelWithInitialValue(typedOrders(orders));

  return {
    ...channel,
    /** Optimistic patch used by Pro open-order edit (price/size). */
    updateOrderOptimistic: (orderId: string, patch: Partial<Order>): void => {
      const snapshot = channel.getSnapshot() ?? [];
      channel.emit(
        snapshot.map((order) =>
          order.orderId === orderId ? ({ ...order, ...patch } as Order) : order,
        ),
      );
    },
  };
};

const createMarketDataChannel = (marketData: unknown[]) =>
  mutableChannelWithInitialValue(typedMarkets(marketData));

/** Optional stream data overrides for view tests (e.g. initial positions for Market Details Close/Modify). */
export interface PerpsStreamOverrides {
  /** When set, usePerpsLiveAccount() receives this account state. */
  account?: unknown;
  /**
   * Completeness metadata for the account stream (TAT-4407). `partial` models
   * an aggregated total where a venue has not reported. Defaults to null
   * (single-venue state).
   */
  aggregate?: AccountAggregateMetadata | null;
  /**
   * When set, usePerpsLivePositions() receives this array (e.g. to show Close/Modify on Market Details).
   * `null` leaves the channel empty until `emitPositions`, so the order view stays on its loading label.
   */
  positions?: unknown[] | null;
  /**
   * When set, usePerpsMarkets() receives this array (e.g. to test category
   * badges in Market List: crypto + commodity). `null` leaves the channel
   * empty until `emitMarketData`, so home stays on its loading skeleton.
   */
  marketData?: unknown[] | null;
  /** When set, usePerpsLiveOrders() receives this array (e.g. to test CancelAllOrders with/without orders). */
  orders?: unknown[];
  /** When set, usePerpsLivePrices() receives these prices on first subscription. */
  prices?: Record<string, PriceUpdate>;
  /**
   * All-mids entries for `prices.getSnapshotForSymbol`. Not delivered to
   * `usePerpsLivePrices` until `emitPrices`.
   */
  cachedPrices?: Record<string, PriceUpdate>;
  /** Candle series for `candles.getCachedData`. Not a live candle subscription. */
  cachedCandles?: CandleData | null;
  /**
   * `candles.isChartCacheFresh` for `cachedCandles`. Defaults to true when a
   * series is seeded, otherwise false.
   */
  chartCacheFresh?: boolean;
  /** Candle series delivered to `candles.subscribe` for a matching symbol and interval. */
  liveCandles?: CandleData | null;
  /** `focusedPrice.getSnapshot()` only. The live focused subscription stays empty. */
  cachedFocusedPrice?: PriceUpdate | null;
  /**
   * Long and short USD strings delivered by `subscribeToAvailableToTrade`.
   * Defaults to the account `spendableBalance` on both sides. `null` leaves
   * the figure unknown.
   */
  availableToTrade?: { long: string; short: string } | null;
  /**
   * Symbols at their open-interest cap. Delivered on subscribe and through
   * `emitOICaps`.
   */
  oiCaps?: string[];
}

/** Creates a minimal stream manager double so views using usePerpsStream() render without WebSocket. */
/** Fixed order timestamps, distinct per builder so any time-ordered view
 * stays deterministic (Perps views render these opaquely; none compare
 * order timestamps to the wall clock). */
const FIXED_ORDER_TIMESTAMP_MS = 1_735_689_600_000;
const FIXED_ORDER_TIMESTAMP_MS_2 = 1_735_689_600_001;

export function createTestStreamManager(
  streamOverrides?: PerpsStreamOverrides,
): TestStreamManagerBundle {
  const positions =
    streamOverrides?.positions === null
      ? mutableChannelWithInitialValue<Position[] | null>(null)
      : createPositionsChannel(streamOverrides?.positions ?? []);
  const orders = createOrdersChannel(streamOverrides?.orders ?? []);
  const fills = mutableChannelWithInitialValue<OrderFill[]>([]);
  const marketData =
    streamOverrides?.marketData === null
      ? mutableChannelWithInitialValue<PerpsMarketData[] | null>(null)
      : createMarketDataChannel(
          streamOverrides?.marketData ?? initialMarketData,
        );
  const account = {
    ...createAccountChannel(streamOverrides?.account ?? initialAccount),
    // Aggregated-stream API (TAT-4407): view tests render single-venue state
    // unless a test supplies completeness metadata. No per-venue breakdown.
    getAggregateMetadata: (): AccountAggregateMetadata | null =>
      streamOverrides?.aggregate ?? null,
    getVenueAccountStates: (): unknown[] => [],
  };
  const prices = createPricesChannel(
    streamOverrides?.prices,
    streamOverrides?.cachedPrices,
  );
  const oiCapsInner = mutableChannelWithInitialValue<string[]>(
    streamOverrides?.oiCaps ?? [],
  );
  const oiCaps = {
    ...oiCapsInner,
    // Venue-scoped API (TAT-4407): deliver the same caps to symbol subscribers.
    subscribeToSymbol: (params: {
      symbol: string;
      providerId?: string;
      callback: (caps: string[]) => void;
    }): (() => void) => {
      if (params?.callback) {
        return oiCapsInner.subscribe({
          callback: (caps) => params.callback(caps ?? []),
        });
      }
      return noopUnsubscribe;
    },
  };
  const cachedCandles = streamOverrides?.cachedCandles ?? null;
  const chartCacheFresh =
    streamOverrides?.chartCacheFresh ?? cachedCandles != null;

  const streamManager = {
    prices,
    orders,
    positions,
    fills,
    account,
    marketData,
    oiCaps,
    topOfBook: topOfBookChannel(),
    focusedPrice: focusedPriceChannel(
      streamOverrides?.cachedFocusedPrice ?? null,
    ),
    candles: candlesChannel(
      cachedCandles,
      chartCacheFresh,
      streamOverrides?.liveCandles ?? null,
    ),
    retryOrderStreams: (): void => {
      orders.clearCache();
      fills.clearCache();
      orders.reconnect();
      fills.reconnect();
    },
    clearAllChannels: (): void => undefined,
  } as unknown as PerpsStreamManager;

  return {
    streamManager,
    stream: {
      emitAccount: account.emit,
      emitMarketData: marketData.emit,
      emitOrdersError: orders.emitError,
      emitFills: fills.emit,
      emitFillsError: fills.emitError,
      getOrdersReconnectCount: orders.getReconnectCount,
      getFillsReconnectCount: fills.getReconnectCount,
      getPositionsReconnectCount: positions.getReconnectCount,
      getAccountReconnectCount: account.getReconnectCount,
      // Mirror production stream channels: notify CUF matchers when test
      // doubles deliver positions/orders so place/cancel waits resolve.
      emitOrders: (nextOrders) => {
        orders.emit(nextOrders);
        handlePerpsCufOrdersDelivered(nextOrders ?? []);
      },
      emitPositions: (nextPositions) => {
        positions.emit(nextPositions);
        handlePerpsCufPositionsDelivered(nextPositions ?? []);
      },
      emitPrices: prices.emit,
      emitOICaps: oiCaps.emit,
    },
  };
}

/** Extra route for navigation assertions (e.g. MARKET_LIST so "See all perps" can be verified). */
export interface PerpsExtraRoute {
  name: string;
  Component?: React.ComponentType<unknown>;
  /** 'perps-root' registers under Routes.PERPS.ROOT nested navigator; default is root stack. */
  mount?: 'root' | 'perps-root';
}

interface RenderPerpsViewOptions {
  /** Mount the real toast component for rendered receipt and error assertions. */
  includeToasts?: boolean;
  overrides?: DeepPartial<RootState>;
  initialParams?: Record<string, unknown>;
  /** Optional stream overrides (e.g. positions for PerpsMarketDetailsView geo-restriction test). */
  streamOverrides?: PerpsStreamOverrides;
  /** Optional extra routes so navigation can be asserted (e.g. [{ name: Routes.PERPS.MARKET_LIST }]). */
  extraRoutes?: PerpsExtraRoute[];
  /**
   * Nest the main Component one level deeper than 'perps-root' extraRoutes —
   * inside its own nested "modal" navigator within Routes.PERPS.ROOT — instead
   * of mounting it at the outer stack. Use for modal screens whose production
   * navigation calls `navigation.getParent()?.reset(...)` against the
   * Perps-root stack (e.g. PerpsModeSelectionView, nested under a Modals
   * stack within PERPS.ROOT): this makes getParent() resolve to the same
   * PERPS.ROOT navigator that owns the sibling 'perps-root' extraRoutes being
   * reset onto.
   *
   * Applied only when `extraRoutes` is non-empty. A caller that sets this
   * without extra routes still gets the single-screen mount.
   */
  mainMount?: 'perps-modal';
  /**
   * Mounts a probe route underneath the view and pushes the view on top, so
   * `goBack` removes the view and the probe (`route-<name>`) becomes visible.
   */
  presentingRoute?: string;
  /**
   * Mounts the view as a tab beside a probe tab. Pressing `tab-<name>` switches
   * away while the view stays mounted, like a real tab switch.
   */
  siblingTab?: string;
  /** Selects the matching Perps state preset. */
  mode?: 'lite' | 'pro';
  crossMarginEnabled?: boolean;
  socialEnabled?: boolean;
  /** Override the PerpsConnectionContext value. Useful for views that behave differently when disconnected or connecting. */
  connectionValue?: PerpsConnectionContextValue;
}

const DefaultRouteProbe =
  (routeName: string): React.ComponentType<unknown> =>
  () => <Text testID={getRouteProbeTestId(routeName)}>{routeName}</Text>;

/** Test ID of the tab button `renderPerpsView({ siblingTab })` renders per tab. */
export const getTabProbeTestId = (routeName: string) => `tab-${routeName}`;

/**
 * Renders a Perps view with preset state. State is driven by Redux; use overrides
 * to set e.g. PerpsController.isEligible for geo-restriction tests.
 * Wraps with PerpsConnectionProvider and PerpsStreamProvider so views that use
 * usePerpsStream() (e.g. PerpsMarketListView) render without errors.
 * When extraRoutes is provided, those routes are registered so navigation can be asserted.
 */
const installAvailableToTradeMock = (
  streamOverrides?: PerpsStreamOverrides,
): void => {
  const account = (streamOverrides?.account ?? initialAccount) as {
    spendableBalance?: string;
  };
  const explicit = streamOverrides?.availableToTrade;
  const subscribe = jest.spyOn(
    Engine.context.PerpsController,
    'subscribeToAvailableToTrade',
  );
  if (explicit === null) {
    subscribe.mockImplementation(() => () => undefined);
    return;
  }
  const long = explicit?.long ?? String(account.spendableBalance ?? '1');
  const short = explicit?.short ?? long;
  subscribe.mockImplementation((params) => {
    params.callback({
      providerId: 'hyperliquid',
      symbol: params.symbol,
      long,
      short,
    });
    return () => undefined;
  });
};

export function renderPerpsView(
  Component: React.ComponentType,
  routeName: string,
  options: RenderPerpsViewOptions = {},
) {
  installAvailableToTradeMock(options.streamOverrides);
  const {
    overrides,
    initialParams,
    streamOverrides,
    extraRoutes,
    mainMount,
    presentingRoute,
    siblingTab,
    mode,
    connectionValue,
    includeToasts,
    crossMarginEnabled,
    socialEnabled,
  } = options;
  const builder =
    mode === 'pro'
      ? initialStatePerpsPro({ crossMarginEnabled, socialEnabled })
      : initialStatePerps({ crossMarginEnabled, socialEnabled });
  if (overrides) {
    builder.withOverrides(overrides);
  }
  const state = builder.build();
  setTestMarketContext(state, true);
  const { streamManager: testStreamManager, stream } =
    createTestStreamManager(streamOverrides);
  const queryClient = createPerpsQueryClient();

  const WrappedComponent = (props: Record<string, unknown>) => (
    <PerpsTestProviders
      queryClient={queryClient}
      streamManager={testStreamManager}
      connectionValue={connectionValue}
      includeToasts={
        includeToasts && !extraRoutes?.length && !presentingRoute && !siblingTab
      }
    >
      <Component {...props} />
    </PerpsTestProviders>
  );

  const wrapRouteWithPerpsProviders = (
    RouteComponent: React.ComponentType<unknown>,
  ) => {
    const WrappedRoute = (props: Record<string, unknown>) => (
      <PerpsTestProviders
        queryClient={queryClient}
        streamManager={testStreamManager}
      >
        <RouteComponent {...props} />
      </PerpsTestProviders>
    );
    return WrappedRoute as unknown as React.ComponentType;
  };

  if (siblingTab) {
    const Tab = createBottomTabNavigator();
    const tabTree = (
      <Tab.Navigator
        screenOptions={{ headerShown: false }}
        tabBar={({ state: tabState, navigation }) => (
          <View>
            {tabState.routes.map(({ key, name }) => (
              <Pressable
                key={key}
                testID={getTabProbeTestId(name)}
                onPress={() => navigation.navigate(name)}
              />
            ))}
          </View>
        )}
      >
        <Tab.Screen
          name={routeName}
          component={WrappedComponent as unknown as React.ComponentType}
          initialParams={initialParams}
        />
        <Tab.Screen
          name={siblingTab}
          component={DefaultRouteProbe(siblingTab)}
        />
      </Tab.Navigator>
    );
    return withStreamControls(
      renderWithProvider(tabTree, { state }),
      stream,
      queryClient,
    );
  }

  if (extraRoutes?.length || presentingRoute) {
    const Stack = createNativeStackNavigator();
    const InnerStack = createNativeStackNavigator();
    const nestedPerpsRoutes = (extraRoutes ?? []).filter(
      ({ mount }) => mount === 'perps-root',
    );
    const rootRoutes = (extraRoutes ?? []).filter(
      ({ mount }) => mount !== 'perps-root',
    );
    // Some Perps views navigate via navigation.navigate(PERPS.ROOT, { screen: MARKET_LIST }).
    // So we register PERPS.ROOT as a nested stack containing the extra routes; then
    // navigating to ROOT with screen: MARKET_LIST shows the route probe.
    const nestMain = mainMount === 'perps-modal';
    // Modal navigator nested one level inside PERPS.ROOT, alongside the
    // 'perps-root' extraRoutes. Mirrors production's Modals stack, so
    // navigation.getParent() from inside Component resolves to the SAME
    // PERPS.ROOT navigator the extraRoutes are reset onto, not the outer stack.
    const ModalStack = createNativeStackNavigator();
    const NestedModalStack = () => (
      <ModalStack.Navigator screenOptions={{ presentation: 'modal' }}>
        <ModalStack.Screen
          name={routeName}
          component={WrappedComponent as unknown as React.ComponentType}
          initialParams={initialParams}
        />
      </ModalStack.Navigator>
    );
    const nestedScreens = (
      <>
        {nestMain && (
          <InnerStack.Screen
            name={Routes.PERPS.MODALS.ROOT}
            component={NestedModalStack as unknown as React.ComponentType}
          />
        )}
        {nestedPerpsRoutes.map(({ name, Component: Extra }) => (
          // Extra routes can render real views (not only probes), so keep provider parity.
          <InnerStack.Screen
            key={name}
            name={name}
            component={wrapRouteWithPerpsProviders(
              Extra ?? DefaultRouteProbe(name),
            )}
          />
        ))}
      </>
    );
    const NestedPerpsStack = () => (
      <InnerStack.Navigator
        initialRouteName={nestMain ? Routes.PERPS.MODALS.ROOT : undefined}
      >
        {nestedScreens}
      </InnerStack.Navigator>
    );
    const PresentingRouteProbe = ({
      navigation,
    }: {
      navigation: { navigate: (name: string, params?: object) => void };
    }) => {
      React.useEffect(() => {
        navigation.navigate(routeName, initialParams);
      }, [navigation]);
      return (
        <Text testID={getRouteProbeTestId(presentingRoute ?? '')}>
          {presentingRoute}
        </Text>
      );
    };
    const stackTree = (
      <Stack.Navigator
        initialRouteName={
          presentingRoute ?? (nestMain ? Routes.PERPS.ROOT : undefined)
        }
      >
        {presentingRoute ? (
          <Stack.Screen
            name={presentingRoute}
            component={PresentingRouteProbe as unknown as React.ComponentType}
          />
        ) : null}
        {!nestMain && (
          <Stack.Screen
            name={routeName}
            component={WrappedComponent as unknown as React.ComponentType}
            initialParams={initialParams}
          />
        )}
        {rootRoutes.map(({ name, Component: Extra }) => (
          <Stack.Screen
            key={`root-${name}`}
            name={name}
            component={wrapRouteWithPerpsProviders(
              Extra ?? DefaultRouteProbe(name),
            )}
          />
        ))}
        {nestedPerpsRoutes.length || nestMain ? (
          <Stack.Screen
            name={Routes.PERPS.ROOT}
            component={NestedPerpsStack as unknown as React.ComponentType}
          />
        ) : null}
      </Stack.Navigator>
    );
    // App toasts outlive the submitting route and remain visible after navigation.
    // Perps still uses the legacy toast host; the design-system Toaster covers
    // social and other migrated toasts rendered from the same tree.
    const legacyTree = includeToasts ? (
      <PerpsTestToastHost>{stackTree}</PerpsTestToastHost>
    ) : (
      stackTree
    );
    const navigationTree = <ToasterBoundary>{legacyTree}</ToasterBoundary>;
    return withStreamControls(
      renderWithProvider(navigationTree, { state }),
      stream,
      queryClient,
    );
  }

  return withStreamControls(
    renderComponentViewScreen(
      WrappedComponent as unknown as React.ComponentType,
      { name: routeName },
      { state },
      initialParams,
    ),
    stream,
    queryClient,
  );
}

/** Default position for PerpsSelectModifyActionView view tests. */
const defaultSelectModifyActionPosition: Position = {
  symbol: 'ETH',
  size: '2.5',
  marginUsed: '500',
  entryPrice: '2000',
  liquidationPrice: '1900',
  unrealizedPnl: '100',
  returnOnEquity: '0.20',
  leverage: { value: 10, type: 'isolated' },
  cumulativeFunding: { sinceOpen: '5', allTime: '10', sinceChange: '2' },
  positionValue: '5000',
  maxLeverage: 50,
  takeProfitCount: 0,
  stopLossCount: 0,
};

export const ROUTE_ORDER_CONFIRMATION_TEST_ID = 'route-order-confirmation';

const selectModifyActionExtraRoutes = [
  { name: Routes.PERPS.CLOSE_POSITION },
  { name: Routes.PERPS.ADJUST_MARGIN },
  { name: Routes.PERPS.TUTORIAL },
  {
    name: Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS,
    Component: () => (
      <Text testID={ROUTE_ORDER_CONFIRMATION_TEST_ID}>Order</Text>
    ),
  },
];

/**
 * Renders PerpsSelectModifyActionView with Redux state and extra routes for navigation assertions.
 * Use in PerpsSelectModifyActionView.view.test.tsx.
 */
export function renderPerpsSelectModifyActionView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
  } = {},
) {
  const { overrides, initialParams } = options;
  const builder = initialStatePerps();
  if (overrides) {
    builder.withOverrides(overrides);
  }
  const state = builder.build();
  return renderScreenWithRoutes(
    PerpsSelectModifyActionView as unknown as React.ComponentType,
    { name: Routes.PERPS.SELECT_MODIFY_ACTION },
    selectModifyActionExtraRoutes,
    { state },
    initialParams ?? { position: defaultSelectModifyActionPosition },
  );
}

/** Default market for PerpsMarketDetailsView view tests (geo-restriction, etc.). */
const defaultMarketDetailsMarket = {
  symbol: 'ETH',
  name: 'Ethereum',
  price: '$2,000.00',
  change24h: '+$50.00',
  change24hPercent: '+2.5%',
  volume: '$1.5B',
  openInterest: '$500M',
  maxLeverage: '50x',
  marketType: 'crypto',
};

/** Default Redux overrides for geo-restriction tests (PerpsController.isEligible: false). */
const defaultGeoRestrictionOverrides: DeepPartial<RootState> = {
  engine: {
    backgroundState: {
      PerpsController: { isEligible: false },
    },
  },
};

/**
 * Renders PerpsMarketDetailsView with default geo-restriction state and market/position.
 * Use in PerpsMarketDetailsView.view.test.tsx.
 */
export function renderPerpsMarketDetailsView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
    extraRoutes?: PerpsExtraRoute[];
    socialEnabled?: boolean;
    includeToasts?: boolean;
    crossMarginEnabled?: boolean;
  } = {},
) {
  const {
    overrides = defaultGeoRestrictionOverrides,
    initialParams = { market: defaultMarketDetailsMarket },
    streamOverrides = { positions: [defaultSelectModifyActionPosition] },
    extraRoutes,
    socialEnabled,
    includeToasts,
    crossMarginEnabled,
  } = options;
  return renderPerpsView(
    PerpsMarketDetailsView as unknown as React.ComponentType,
    'PerpsMarketDetails',
    {
      overrides,
      initialParams,
      streamOverrides,
      extraRoutes,
      socialEnabled,
      includeToasts,
      crossMarginEnabled,
    },
  );
}

const defaultProMarket = {
  ...defaultMarketDetailsMarket,
  providerId: 'hyperliquid' as const,
  szDecimals: 2,
};

const defaultProPrices: Record<string, PriceUpdate> = {
  ETH: {
    symbol: 'ETH',
    price: '2500',
    markPrice: '2500',
    percentChange24h: '2',
    timestamp: 1,
    isTradable: true,
  },
};

/**
 * Renders PerpsProMarketView with Pro state and live price fixtures.
 */
export function renderPerpsProMarketView(options: RenderPerpsViewOptions = {}) {
  return renderPerpsView(
    PerpsProMarketView as unknown as React.ComponentType,
    Routes.PERPS.MARKET_DETAILS,
    {
      ...options,
      mode: 'pro',
      initialParams: {
        market: defaultProMarket,
        ...options.initialParams,
      },
      streamOverrides: {
        marketData: [defaultProMarket],
        prices: defaultProPrices,
        ...options.streamOverrides,
      },
    },
  );
}

/** Renders the real Pro panel and its sheets with the Cross rollout enabled. */
export function renderPerpsCrossMarginOrderFormPanel(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsProMarketView({ crossMarginEnabled: true, ...options });
}

/**
 * Renders PerpsMarketListView. Use in PerpsMarketListView.view.test.tsx.
 */
export function renderPerpsMarketListView(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsView(
    PerpsMarketListView as unknown as React.ComponentType,
    'PerpsMarketListView',
    options,
  );
}

/** Default position for view tests that need a single position (Close, OrderBook, HeroCard, TPSL). */
export const defaultPositionForViews: Position = {
  symbol: 'ETH',
  size: '2.5',
  marginUsed: '500',
  entryPrice: '2000',
  liquidationPrice: '1900',
  unrealizedPnl: '100',
  returnOnEquity: '0.20',
  leverage: { value: 10, type: 'isolated' },
  cumulativeFunding: { sinceOpen: '5', allTime: '10', sinceChange: '2' },
  positionValue: '5000',
  maxLeverage: 50,
  takeProfitCount: 0,
  stopLossCount: 0,
};

/**
 * Renders PerpsPositionsView. Use in PerpsPositionsView.view.test.tsx.
 */
export function renderPerpsPositionsView(options: RenderPerpsViewOptions = {}) {
  return renderPerpsView(
    PerpsPositionsView as unknown as React.ComponentType,
    Routes.PERPS.POSITIONS,
    options,
  );
}

/**
 * Renders PerpsHomeView. Use in PerpsHomeView.view.test.tsx.
 */
export function renderPerpsHomeView(options: RenderPerpsViewOptions = {}) {
  return renderPerpsView(
    PerpsHomeView as unknown as React.ComponentType,
    Routes.PERPS.PERPS_HOME,
    options,
  );
}

/**
 * Renders PerpsClosePositionView. Use in PerpsClosePositionView.view.test.tsx.
 */
export function renderPerpsClosePositionView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
    includeToasts?: boolean;
    crossMarginEnabled?: boolean;
  } = {},
) {
  const position = options.initialParams?.position ?? defaultPositionForViews;
  return renderPerpsView(
    PerpsClosePositionView as unknown as React.ComponentType,
    Routes.PERPS.CLOSE_POSITION,
    {
      ...options,
      initialParams: { ...options.initialParams, position },
      streamOverrides: {
        positions: [position],
        ...options.streamOverrides,
      },
    },
  );
}

/**
 * Renders PerpsClosePositionRouter. Use in PerpsClosePositionRouter.view.test.tsx.
 */
export function renderPerpsClosePositionRouter(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
    crossMarginEnabled?: boolean;
  } = {},
) {
  const position = options.initialParams?.position ?? defaultPositionForViews;
  return renderPerpsView(
    PerpsClosePositionRouter as unknown as React.ComponentType,
    Routes.PERPS.CLOSE_POSITION,
    {
      ...options,
      initialParams: { ...options.initialParams, position },
      streamOverrides: {
        positions: [position],
        ...options.streamOverrides,
      },
    },
  );
}

/** Default market for PerpsOrderBookView. */
const defaultOrderBookMarket = {
  symbol: 'ETH',
  name: 'Ethereum',
  price: '$2,000.00',
  change24h: '+$50.00',
  change24hPercent: '+2.5%',
  volume: '$1.5B',
  openInterest: '$500M',
  maxLeverage: '50x',
  marketType: 'crypto' as const,
};

/**
 * Renders PerpsOrderBookView. Use in PerpsOrderBookView.view.test.tsx.
 */
export function renderPerpsOrderBookView(options: RenderPerpsViewOptions = {}) {
  const initialParams = {
    symbol: defaultOrderBookMarket.symbol,
    marketData: defaultOrderBookMarket,
    ...options.initialParams,
  };
  return renderPerpsView(
    PerpsOrderBookView as unknown as React.ComponentType,
    Routes.PERPS.ORDER_BOOK,
    { ...options, initialParams },
  );
}

/**
 * Renders PerpsWithdrawView. Use in PerpsWithdrawView.view.test.tsx.
 */
export function renderPerpsWithdrawView(options: RenderPerpsViewOptions = {}) {
  return renderPerpsView(
    PerpsWithdrawView as unknown as React.ComponentType,
    Routes.PERPS.WITHDRAW,
    options,
  );
}

/**
 * Renders PerpsTransactionsView. Use in PerpsTransactionsView.view.test.tsx.
 */
export function renderPerpsTransactionsView(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsView(
    PerpsTransactionsView as unknown as React.ComponentType,
    Routes.PERPS.ACTIVITY,
    options,
  );
}

/**
 * Renders PerpsHeroCardView. Use in PerpsHeroCardView.view.test.tsx.
 */
export function renderPerpsHeroCardView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
  } = {},
) {
  const initialParams = {
    position: defaultPositionForViews,
    ...options.initialParams,
  };
  return renderPerpsView(
    PerpsHeroCardView as unknown as React.ComponentType,
    Routes.PERPS.PNL_HERO_CARD,
    { ...options, initialParams, streamOverrides: options.streamOverrides },
  );
}

/** Minimal TPSL route params for PerpsTPSLView. */
const defaultTPSLParams = {
  asset: 'ETH',
  currentPrice: '2000',
  direction: 'long' as const,
  position: defaultPositionForViews,
  initialTakeProfitPrice: '',
  initialStopLossPrice: '',
  leverage: 10,
  orderType: 'market' as const,
  limitPrice: '',
  amount: '1',
  szDecimals: 2,
  onConfirm: (): void => undefined,
};

/**
 * Hoisted so the sheet arm keeps a stable component identity across renders
 * rather than remounting on every call.
 */
const PerpsTPSLSheetView = () => <PerpsTPSLView variant="sheet" />;

/**
 * Renders PerpsTPSLView. Use in PerpsTPSLView.view.test.tsx.
 *
 * `variant` selects the A/B arm: omit it for the full-screen control, or pass
 * `sheet` for the bottom-sheet treatment.
 */
export function renderPerpsTPSLView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
    variant?: 'screen' | 'sheet';
  } = {},
) {
  const initialParams = {
    ...defaultTPSLParams,
    ...options.initialParams,
  };
  const Component =
    options.variant === 'sheet' ? PerpsTPSLSheetView : PerpsTPSLView;
  return renderPerpsView(
    Component as unknown as React.ComponentType,
    Routes.PERPS.TPSL,
    { ...options, initialParams, streamOverrides: options.streamOverrides },
  );
}

/** Minimal order for PerpsOrderDetailsView. */
export const defaultOrderDetailsOrder = {
  orderId: 'order_1',
  symbol: 'ETH',
  side: 'buy' as const,
  orderType: 'market' as const,
  size: '1',
  originalSize: '1',
  price: '2000',
  reduceOnly: false,
  triggerPrice: undefined,
  triggerDirection: undefined,
  timeInForce: 'Gtc' as const,
  status: 'open' as const,
  timestamp: FIXED_ORDER_TIMESTAMP_MS,
  createdAt: FIXED_ORDER_TIMESTAMP_MS,
  updatedAt: FIXED_ORDER_TIMESTAMP_MS,
  fee: '0',
  averageFillPrice: undefined,
  filledSize: '0',
};

/**
 * Renders PerpsOrderDetailsView. Use in PerpsOrderDetailsView.view.test.tsx.
 */
export function renderPerpsOrderDetailsView(
  options: {
    overrides?: DeepPartial<RootState>;
    initialParams?: Record<string, unknown>;
    streamOverrides?: PerpsStreamOverrides;
  } = {},
) {
  const initialParams = {
    order: defaultOrderDetailsOrder,
    ...options.initialParams,
  };
  return renderPerpsView(
    PerpsOrderDetailsView as unknown as React.ComponentType,
    Routes.PERPS.ORDER_DETAILS,
    { ...options, initialParams, streamOverrides: options.streamOverrides },
  );
}

/**
 * Renders PerpsOrderView. Use in PerpsOrderView.view.test.tsx and flow tests.
 */
export function renderPerpsOrderView(options: RenderPerpsViewOptions = {}) {
  const initialParams = {
    direction: 'long',
    asset: 'ETH',
    amount: '100',
    leverage: 3,
    defaultSzDecimals: 2,
    defaultMaxLeverage: 50,
    ...options.initialParams,
  };
  const result = renderPerpsView(
    PerpsOrderView as unknown as React.ComponentType,
    'PerpsOrderView',
    { ...options, initialParams },
  );
  // React Test Renderer does not emit the native layout event that mounts the sheet form.
  const placeholder = result.queryByTestId(
    PerpsTradeSheetSelectorsIDs.PLACEHOLDER,
  );
  if (placeholder) {
    fireEvent(placeholder, 'layout');
  }
  return result;
}

/**
 * Renders PerpsCancelAllOrdersView (as full screen for view test). Use in PerpsCancelAllOrdersView.view.test.tsx.
 */
export function renderPerpsCancelAllOrdersView(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsView(
    PerpsCancelAllOrdersView as unknown as React.ComponentType,
    Routes.PERPS.MODALS.CANCEL_ALL_ORDERS,
    options,
  );
}

/**
 * Renders PerpsCloseAllPositionsView (as full screen for view test). Use in PerpsCloseAllPositionsView.view.test.tsx.
 */
export function renderPerpsCloseAllPositionsView(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsView(
    PerpsCloseAllPositionsView as unknown as React.ComponentType,
    Routes.PERPS.MODALS.CLOSE_ALL_POSITIONS,
    options,
  );
}

/**
 * Renders PerpsSelectAdjustMarginActionView. Use in PerpsSelectAdjustMarginActionView.view.test.tsx.
 */
export function renderPerpsSelectAdjustMarginActionView(
  options: RenderPerpsViewOptions = {},
) {
  const initialParams = {
    position: defaultPositionForViews,
    ...options.initialParams,
  };
  return renderPerpsView(
    PerpsSelectAdjustMarginActionView as unknown as React.ComponentType,
    Routes.PERPS.SELECT_ADJUST_MARGIN_ACTION,
    { ...options, initialParams },
  );
}

/**
 * Renders PerpsTooltipView with a given contentKey. Use in PerpsTooltipView.view.test.tsx.
 */
export function renderPerpsTooltipView(
  options: RenderPerpsViewOptions & {
    contentKey?: string;
    tooltipData?: Record<string, unknown>;
  } = {},
) {
  const initialParams = {
    contentKey: options.contentKey ?? 'leverage',
    data: options.tooltipData,
    ...options.initialParams,
  };
  return renderPerpsView(
    PerpsTooltipView as unknown as React.ComponentType,
    Routes.PERPS.MODALS.TOOLTIP,
    { ...options, initialParams },
  );
}

/**
 * Renders PerpsCrossMarginWarningBottomSheet. Use in view tests for cross-margin warning.
 */
export function renderPerpsCrossMarginWarningView(
  options: RenderPerpsViewOptions = {},
) {
  return renderPerpsView(
    PerpsCrossMarginWarningBottomSheet as unknown as React.ComponentType,
    Routes.PERPS.MODALS.CROSS_MARGIN_WARNING,
    options,
  );
}

/**
 * Renders a standalone Perps component (not a View) wrapped with Redux, connection, and stream providers.
 * Use for components like PerpsBadge, PerpsFillTag, etc. that are not routed views.
 */
export function renderPerpsComponent(
  Component: React.ComponentType<Record<string, unknown>>,
  props: Record<string, unknown> = {},
  options: RenderPerpsViewOptions = {},
) {
  const { overrides, streamOverrides } = options;
  const builder = initialStatePerps();
  if (overrides) {
    builder.withOverrides(overrides);
  }
  const state = builder.build();
  setTestMarketContext(state, true);
  const { streamManager: testStreamManager, stream } =
    createTestStreamManager(streamOverrides);
  const queryClient = createPerpsQueryClient();

  const WrappedComponent = () => (
    <PerpsTestProviders
      queryClient={queryClient}
      streamManager={testStreamManager}
    >
      <Component {...props} />
    </PerpsTestProviders>
  );

  return withStreamControls(
    renderComponentViewScreen(
      WrappedComponent as unknown as React.ComponentType,
      { name: 'PerpsComponentTestRoute' },
      { state },
    ),
    stream,
    queryClient,
  );
}

/**
 * Same as renderPerpsComponent but with a disconnected connection context for error state tests.
 */
export function renderPerpsComponentDisconnected(
  Component: React.ComponentType<Record<string, unknown>>,
  props: Record<string, unknown> = {},
  options: RenderPerpsViewOptions = {},
) {
  const { overrides, streamOverrides } = options;
  const builder = initialStatePerps();
  if (overrides) {
    builder.withOverrides(overrides);
  }
  const state = builder.build();
  setTestMarketContext(state, false);
  const { streamManager: testStreamManager, stream } =
    createTestStreamManager(streamOverrides);
  const queryClient = createPerpsQueryClient();

  const disconnectedValue: PerpsConnectionContextValue = {
    ...testConnectionValue,
    isConnected: false,
    isConnecting: false,
    isInitialized: false,
    error: 'Simulated connection error',
  };

  const WrappedComponent = () => (
    <PerpsTestProviders
      connectionValue={disconnectedValue}
      queryClient={queryClient}
      streamManager={testStreamManager}
    >
      <Component {...props} />
    </PerpsTestProviders>
  );

  return withStreamControls(
    renderComponentViewScreen(
      WrappedComponent as unknown as React.ComponentType,
      { name: 'PerpsComponentDisconnectedTestRoute' },
      { state },
    ),
    stream,
    queryClient,
  );
}

/** Default order for tests that need stream orders. */
export const defaultOrderForViews: Order = {
  orderId: 'order_view_1',
  symbol: 'ETH',
  side: 'buy' as const,
  orderType: 'limit' as const,
  size: '1.5',
  originalSize: '1.5',
  price: '2500',
  reduceOnly: false,
  triggerPrice: undefined,
  triggerDirection: undefined,
  timeInForce: 'Gtc' as const,
  status: 'open' as const,
  timestamp: FIXED_ORDER_TIMESTAMP_MS_2,
  createdAt: FIXED_ORDER_TIMESTAMP_MS_2,
  updatedAt: FIXED_ORDER_TIMESTAMP_MS_2,
  fee: '0',
  averageFillPrice: undefined,
  filledSize: '0',
  remainingSize: '1.5',
} as Order;
