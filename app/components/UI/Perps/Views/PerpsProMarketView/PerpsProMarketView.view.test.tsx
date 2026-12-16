import { getPerpsCvFeeRatesSubscriptions } from '../../../../../../tests/component-view/mocks';

import {
  act,
  cleanup,
  fireEvent,
  screen,
  within,
  waitFor,
} from '@testing-library/react-native';
import {
  HYPERLIQUID_TWAP_LIMITS,
  AggregatedOrderBookConnection,
  CHASE_ORDER_STATUS,
  type ChaseOrder,
  type OrderBookData,
  type OrderBookLevel,
  type Order,
  type PriceUpdate,
  type TriggerOrderType,
  type PerpsOrderCapabilities,
  type PerpsProviderType,
  type TwapOrder,
  type TwapOrderFill,
  PERPS_EVENT_PROPERTY,
} from '@metamask/perps-controller';
import { Platform } from 'react-native';
import type { ComponentType } from 'react';
import { renderPerpsProMarketView } from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  wirePerpsControllerForStore,
  withLighterBuildEnabled,
} from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import { withWatchOnlyKeyring } from '../../../../../util/test/watchOnlyKeyring';
import { withWatchOnlyBuildEnabled } from '../../../../../util/test/watchOnlyBuildEnv';
import {
  describeForPlatforms,
  itEach,
  itForPlatforms,
} from '../../../../../../tests/component-view/platform';
import {
  createBtcMarketForViews,
  createCrossMarginAccountForViews,
  createFundedAccountForViews,
  createEthMarketForViews,
  createLongPositionForViews,
  createShortPositionForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import Routes from '../../../../../constants/navigation/Routes';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import Logger from '../../../../../util/Logger';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { PerpsConnectionManager } from '../../services/PerpsConnectionManager';
import { getStreamManagerInstance } from '../../providers/PerpsStreamManager';
import { PerpsCacheInvalidator } from '../../services/PerpsCacheInvalidator';
import { FEE_DISPLAY_AB_TEST_KEY } from '../../abTestConfig';
import { PERPS_TWAP_UI_CONFIG } from '../../constants/perpsConfig';
import { resetPerpsChaseOrdersStoreForTests } from '../../hooks/usePerpsChaseOrders';
import {
  isChaseOrderHandleVisible,
  resetChaseOrderVisibilityForTests,
} from '../../services/ChaseOrderVisibility';
import {
  PerpsBalanceBottomSheetSelectorsIDs,
  PerpsModeToggleSelectorsIDs,
  PerpsOrderTypeBottomSheetSelectorsIDs,
  PerpsProOrderFormSelectorsIDs,
  PerpsProMarketViewSelectorsIDs,
  getPerpsProPositionRowSelector,
  PerpsTPSLViewSelectorsIDs,
  getPerpsProChaseDistanceSelector,
  getPerpsProChaseHandleSelector,
  getPerpsProChaseRepriceSelector,
  getPerpsProChaseRowSelector,
  getPerpsProChaseSideFilterOptionSelector,
  getPerpsProActivityViewSelector,
  getPerpsProChaseStatusSelector,
  getPerpsProChaseTerminateSelector,
  getPerpsProTwapFillValueSelector,
  getPerpsProTwapSideFilterOptionSelector,
  getPerpsProTwapTerminateSelector,
  getPerpsProTwapValueSelector,
} from '../../Perps.testIds';
import {
  formatPerpsInput,
  formatProOrderCardTimestamp,
  normalizePerpsNumericInput,
} from '../../utils/formatUtils';
import { getTwapOrderProviderId } from '../../utils/twapOrderUtils';
import { readPerpsUiObservations } from '../../utils/perpsUiObservations';
import PerpsTPSLView from '../PerpsTPSLView/PerpsTPSLView';

const ids = PerpsProOrderFormSelectorsIDs;
const orderBookValueHeaderId = `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-column-header-value`;
const activeChase: ChaseOrder = {
  handle: 'chase-view-1',
  symbol: 'ETH',
  side: 'buy',
  originalSize: '1',
  remainingSize: '1',
  arrivalPrice: '2500',
  restingPrice: '2500.1',
  restingOrderId: '55',
  distanceChasedBps: 1,
  maxDistanceBps: 5,
  repricings: 0,
  startedAt: 1,
  status: 'active',
};
const activeTwap: TwapOrder = {
  orderId: 'twap-view-1',
  symbol: 'ETH',
  side: 'buy',
  size: '10',
  executedSize: '4',
  remainingSize: '6',
  executedNotional: '10000',
  averagePrice: '2500',
  fillProgressBps: 4000,
  timeProgressBps: 5000,
  elapsedTimeMilliseconds: 60_000,
  durationMinutes: 30,
  randomize: false,
  reduceOnly: false,
  status: 'active',
  startedAt: 1_000,
  lastUpdated: 2_000,
  fills: [],
  providerId: 'hyperliquid',
};
const completeTwapFill: TwapOrderFill = {
  fillId: 'fill-view-1',
  orderId: activeTwap.orderId,
  side: 'buy',
  price: '2500',
  size: '1.5',
  fee: '0.5',
  feeToken: 'USDC',
  timestamp: 1_700_000_100_000,
  transactionHash: '0xabc',
};
const completeTwap: TwapOrder = {
  ...activeTwap,
  providerId: 'lighter',
  randomize: true,
  reduceOnly: true,
  startedAt: 1_700_000_000_000,
  fills: [completeTwapFill],
};
const triggeredOrderTypeIDs = [
  PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
  PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
  PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_LIMIT_OPTION,
  PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_MARKET_OPTION,
] as const;

let connectionReadySpy: jest.SpyInstance;
let connectionSubscriptionSpy: jest.SpyInstance;
let dateNowSpy: jest.SpyInstance | undefined;
const issuedTwapReadPromises = new Set<Promise<TwapOrder[]>>();
const activeTwapSubscriptions = new Set<symbol>();
const settledChaseReadPromises = new Set<Promise<ChaseOrder[]>>();
type TwapSubscriptionCallback = Parameters<
  typeof Engine.context.PerpsController.subscribeToTwapOrders
>[0]['callback'];

const trackTwapRead = (promise: Promise<TwapOrder[]>): Promise<TwapOrder[]> => {
  issuedTwapReadPromises.add(promise);
  return promise;
};

const mockTwapOrders = (orders: TwapOrder[]) => {
  jest
    .mocked(Engine.context.PerpsController.getTwapOrders)
    .mockImplementation(() => trackTwapRead(Promise.resolve(orders)));
};

const mockNextTwapOrdersFailure = (error: Error) => {
  jest
    .mocked(Engine.context.PerpsController.getTwapOrders)
    .mockImplementationOnce(() => trackTwapRead(Promise.reject(error)));
};

const mockTwapOrderSubscription = (
  onSubscribe?: (callback: TwapSubscriptionCallback) => void,
) => {
  jest
    .mocked(Engine.context.PerpsController.subscribeToTwapOrders)
    .mockImplementation(({ callback }) => {
      const subscription = Symbol('twap-subscription');
      activeTwapSubscriptions.add(subscription);
      onSubscribe?.(callback);

      return () => {
        activeTwapSubscriptions.delete(subscription);
      };
    });
};

const settleIssuedTwapReads = async () => {
  while (issuedTwapReadPromises.size > 0) {
    const issuedReads = [...issuedTwapReadPromises];
    issuedReads.forEach((promise) => issuedTwapReadPromises.delete(promise));
    await act(async () => {
      await Promise.allSettled(issuedReads);
    });
  }
};

const settleIssuedChaseReads = async () => {
  while (true) {
    const issuedReads = jest
      .mocked(Engine.context.PerpsController.getChaseOrders)
      .mock.results.map((result) => result.value as Promise<ChaseOrder[]>)
      .filter(
        (promise): promise is Promise<ChaseOrder[]> =>
          Boolean(promise?.then) && !settledChaseReadPromises.has(promise),
      );
    if (issuedReads.length === 0) {
      return;
    }
    issuedReads.forEach((promise) => settledChaseReadPromises.add(promise));
    await act(async () => {
      await Promise.allSettled(issuedReads);
    });
  }
};

const openChaseManagementTab = async () => {
  await screen.findByTestId(
    PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_CHASE,
  );
  // Rollout-off discovery updates the shared Chase store and replaces the tab
  // node. Drain that read and reacquire the live node before pressing it.
  await settleIssuedChaseReads();
  fireEvent.press(
    screen.getByTestId(
      PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_CHASE,
    ),
  );
  await screen.findByTestId(
    PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE,
  );
  await settleIssuedChaseReads();
};

const openTwapManagementTab = async () => {
  await screen.findByTestId(
    PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_TWAP,
  );
  // Drain the issued read and reacquire the current tab node so the press
  // cannot target an instance replaced by a re-render.
  await settleIssuedTwapReads();
  fireEvent.press(
    screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_TWAP),
  );
  await screen.findByTestId(
    PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE,
  );
  await settleIssuedTwapReads();
};

const resetPerpsControllerMocks = () => {
  jest
    .mocked(Engine.context.PerpsController.getScalePriceLadder)
    .mockReset()
    .mockResolvedValue({ status: 'unavailable', reason: 'not_implemented' });
  jest
    .mocked(Engine.context.PerpsController.getOrderCapabilities)
    .mockReset()
    .mockResolvedValue({
      status: 'unavailable',
      providerId: 'hyperliquid',
      reason: 'strategy_market_unsupported',
    });
  jest
    .mocked(Engine.context.PerpsController.getChaseOrders)
    .mockReset()
    .mockResolvedValue([]);
  jest.mocked(Engine.context.PerpsController.getTwapOrders).mockReset();
  mockTwapOrders([]);
  jest.mocked(Engine.context.PerpsController.subscribeToTwapOrders).mockReset();
  mockTwapOrderSubscription();
  jest
    .mocked(Engine.context.PerpsController.cancelOrder)
    .mockReset()
    .mockResolvedValue({ success: true });
  jest
    .mocked(Engine.context.PerpsController.getOrders)
    .mockReset()
    .mockResolvedValue([]);
  jest
    .mocked(Engine.context.PerpsController.placeOrder)
    .mockReset()
    .mockResolvedValue({
      success: true,
      orderId: 'component-view-order',
    });
  jest
    .mocked(Engine.context.PerpsController.calculateFees)
    .mockReset()
    .mockResolvedValue({
      feeRate: 0.0005,
      feeAmount: 0,
      protocolFeeRate: 0.00045,
      metamaskFeeRate: 0.00005,
    });
  jest
    .mocked(Engine.context.PerpsController.validateOrder)
    .mockReset()
    .mockResolvedValue({ isValid: true });
};

const engineWithState = Engine as unknown as {
  state?: Record<string, unknown>;
};
let engineStateBeforeTest: Record<string, unknown> | undefined;

beforeEach(() => {
  // Identity journeys publish controller updates through Engine.state. Snapshot
  // it so a later preference write cannot reuse that copy and collapse the book.
  engineStateBeforeTest = engineWithState.state;
  issuedTwapReadPromises.clear();
  activeTwapSubscriptions.clear();
  settledChaseReadPromises.clear();
  resetPerpsChaseOrdersStoreForTests();
  resetChaseOrderVisibilityForTests();
  PerpsCacheInvalidator._clearAllSubscribers();
  resetPerpsControllerMocks();
  jest.mocked(Engine.context.PerpsController.subscribeToOrderBook).mockReset();
  jest
    .mocked(Engine.context.PerpsController.subscribeToOrderBook)
    .mockImplementation(() => () => undefined);
  connectionReadySpy = jest
    .spyOn(PerpsConnectionManager, 'isSelectedUserContextReady')
    .mockReturnValue(true);
  connectionSubscriptionSpy = jest
    .spyOn(PerpsConnectionManager, 'subscribeToInitializedUserContext')
    .mockImplementation(() => () => undefined);
});

afterEach(async () => {
  try {
    // This is deliberately universal rather than scoped to the platform
    // describe: every render mounts TWAP discovery, including header-only
    // journeys. Unmount first to clear real intervals and subscriptions, then
    // drain every controller read (including reads issued by a prior read's
    // React continuation).
    cleanup();
    // React Native Testing Library cannot safely overlap async act scopes.
    // Settle the independent discovery pipelines serially so teardown cannot
    // unmount the next test's renderer through a corrupted shared act stack.
    await settleIssuedTwapReads();
    await settleIssuedChaseReads();

    // Failure-sensitive isolation guards: a leaking discovery read or
    // subscription is attributed to the journey that created it instead of
    // timing out an unrelated test later in the file.
    expect(issuedTwapReadPromises.size).toBe(0);
    expect(activeTwapSubscriptions.size).toBe(0);
    expect(
      jest
        .mocked(Engine.context.PerpsController.getChaseOrders)
        .mock.results.filter(
          (result) =>
            Boolean((result.value as Promise<ChaseOrder[]>)?.then) &&
            !settledChaseReadPromises.has(
              result.value as Promise<ChaseOrder[]>,
            ),
        ),
    ).toHaveLength(0);
    expect(PerpsCacheInvalidator.getSubscriberCount('positions')).toBe(0);
    expect(PerpsCacheInvalidator.getSubscriberCount('accountState')).toBe(0);
    expect(PerpsCacheInvalidator.getSubscriberCount('markets')).toBe(0);
  } finally {
    issuedTwapReadPromises.clear();
    activeTwapSubscriptions.clear();
    settledChaseReadPromises.clear();
    PerpsCacheInvalidator._clearAllSubscribers();
    connectionReadySpy.mockRestore();
    connectionSubscriptionSpy.mockRestore();
    resetPerpsChaseOrdersStoreForTests();
    resetChaseOrderVisibilityForTests();
    // The TWAP elapsed journey pins Date.now; restore it here so a failed
    // assertion cannot leak a frozen clock into the next test.
    dateNowSpy?.mockRestore();
    dateNowSpy = undefined;
    engineWithState.state = engineStateBeforeTest;
  }
});

const renderFundedProMarket = () =>
  renderPerpsProMarketView({
    streamOverrides: {
      account: createFundedAccountForViews('1000'),
    },
  });

const renderProMarketWithTriggeredOrdersFlag = (
  enabled: boolean,
  providerId: 'hyperliquid' | 'lighter' = 'hyperliquid',
  capabilities?: PerpsOrderCapabilities | Promise<PerpsOrderCapabilities>,
  restoredOrderType?: TriggerOrderType,
) => {
  jest
    .mocked(Engine.context.PerpsController.getOrderCapabilities)
    .mockResolvedValue(
      capabilities ??
        (providerId === 'hyperliquid'
          ? {
              status: 'ready',
              providerId,
              supportedStrategies: [],
              supportedTriggerOrderTypes: [
                'stop_market',
                'stop_limit',
                'take_profit_market',
                'take_profit_limit',
              ],
            }
          : { status: 'unavailable', providerId, reason: 'not_implemented' }),
    );

  return renderPerpsProMarketView({
    initialParams: { market: { symbol: 'ETH', providerId } },
    streamOverrides: {
      account: createFundedAccountForViews('1000'),
    },
    overrides: {
      engine: {
        backgroundState: {
          PerpsController: {
            activeProvider: providerId,
            ...(restoredOrderType && { selectedOrderType: restoredOrderType }),
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsProModeEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              perpsProTriggeredOrdersEnabled: {
                enabled,
                minimumVersion: '0.0.0',
              },
              perpsMobileTwap: {
                enabled: false,
                minimumVersion: '0.0.0',
              },
              perpsMobileChase: {
                enabled: false,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    },
  });
};

const hyperliquidTwapRules = {
  minDurationMinutes: HYPERLIQUID_TWAP_LIMITS.MinDurationMinutes,
  maxDurationMinutes: HYPERLIQUID_TWAP_LIMITS.MaxDurationMinutes,
  minNotionalUsd: HYPERLIQUID_TWAP_LIMITS.MinNotionalUsd,
  sliceIntervalSeconds: HYPERLIQUID_TWAP_LIMITS.SliceIntervalSeconds,
};

const renderProMarketWithTwapFlag = (
  enabled: boolean,
  activeProvider: 'hyperliquid' | 'lighter' = 'hyperliquid',
  includeToasts = false,
) => {
  jest
    .mocked(Engine.context.PerpsController.getOrderCapabilities)
    .mockResolvedValue(
      activeProvider === 'hyperliquid'
        ? {
            status: 'ready',
            providerId: 'hyperliquid',
            supportedStrategies: ['twap'],
            strategyRules: { twap: hyperliquidTwapRules },
          }
        : {
            status: 'unavailable',
            providerId: 'lighter',
            reason: 'strategy_market_unsupported',
          },
    );

  return renderPerpsProMarketView({
    includeToasts,
    streamOverrides: {
      account: createFundedAccountForViews('1000'),
    },
    overrides: {
      engine: {
        backgroundState: {
          PerpsController: {
            activeProvider,
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsProModeEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              perpsMobileTwap: {
                enabled,
                minimumVersion: '0.0.0',
              },
              perpsProTriggeredOrdersEnabled: {
                enabled: false,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    },
  });
};

const renderProMarketWithScaleFlag = (
  enabled: boolean,
  providerId: PerpsProviderType = 'hyperliquid',
) => {
  const market =
    providerId === 'lighter'
      ? createEthMarketForViews({ providerId })
      : undefined;
  jest
    .mocked(Engine.context.PerpsController.getOrderCapabilities)
    .mockResolvedValue({
      status: 'ready',
      providerId,
      supportedStrategies: enabled ? ['scale'] : [],
      supportedTriggerOrderTypes: [
        'stop_market',
        'stop_limit',
        'take_profit_market',
        'take_profit_limit',
      ],
    });

  return renderPerpsProMarketView({
    initialParams: market ? { market } : undefined,
    streamOverrides: {
      ...(market ? { marketData: [market] } : {}),
      account: createFundedAccountForViews('1000'),
    },
    overrides: {
      engine: {
        backgroundState: {
          PerpsController: {
            activeProvider: providerId,
          },
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsProModeEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              perpsProTriggeredOrdersEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              perpsMobileScale: {
                enabled,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    },
  });
};

const findSizeInput = () => screen.findByTestId(ids.SIZE_INPUT);

const waitForFeeQuoteToSettle = async (): Promise<void> => {
  await waitFor(() =>
    expect(Engine.context.PerpsController.calculateFees).toHaveBeenCalled(),
  );
  const feeQuotes: Promise<unknown>[] = [];
  for (const result of jest.mocked(Engine.context.PerpsController.calculateFees)
    .mock.results) {
    if (result.type === 'return') {
      feeQuotes.push(Promise.resolve(result.value));
    }
  }
  await act(async () => {
    await Promise.allSettled(feeQuotes);
  });
};

const findPriceInput = (testID: string) =>
  screen.findByTestId(testID, { includeHiddenElements: true });

const openTwapOrderForm = async () => {
  const sizeInput = await findSizeInput();
  fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
  await screen.findByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB);
  fireEvent.press(
    screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
  );
  await screen.findByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION);
  fireEvent.press(
    screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
  );

  return {
    sizeInput,
    section: await screen.findByTestId(ids.TWAP_DURATION_SECTION),
    durationButton: screen.getByTestId(ids.TWAP_DURATION_BUTTON),
    durationValue: screen.getByTestId(ids.TWAP_DURATION_VALUE),
    randomize: screen.getByTestId(ids.TWAP_RANDOMIZE),
  };
};

const openScaleOrderForm = async () => {
  const sizeInput = await findSizeInput();
  fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
  const advancedTab = await screen.findByTestId(
    PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
  );
  fireEvent.press(advancedTab);
  const scaleOption = await screen.findByTestId(
    PerpsOrderTypeBottomSheetSelectorsIDs.SCALE_OPTION,
  );
  fireEvent.press(scaleOption);

  return sizeInput;
};

const openTwapDurationSheet = async () => {
  fireEvent.press(screen.getByTestId(ids.TWAP_DURATION_BUTTON));
  await screen.findByTestId(ids.TWAP_DURATION_SHEET);

  return screen.getByTestId(ids.TWAP_DURATION_PICKER);
};

const createTwapPickerDate = (hours: number, minutes: number) => {
  if (Platform.OS === 'ios') {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + 1);
    date.setMinutes(hours * 60 + minutes);
    return date;
  }
  const date = new Date(0);
  date.setUTCHours(hours, minutes);
  return date;
};

const deliverProOrderBook = (bidPrice: string) => {
  const level = (price: string): OrderBookLevel => ({
    price,
    size: '1.5',
    total: '1.5',
    notional: '3750',
    totalNotional: '3750',
  });
  const book: OrderBookData = {
    bids: [level(bidPrice)],
    asks: [],
    spread: '10',
    spreadPercentage: '0.4',
    midPrice: '2500',
    lastUpdated: 1_700_000_000_000,
    maxTotal: '1.5',
  };
  jest
    .mocked(Engine.context.PerpsController.subscribeToOrderBook)
    .mockImplementation(({ callback }) => {
      callback(book);
      return () => undefined;
    });
  return jest
    .spyOn(AggregatedOrderBookConnection.prototype, 'subscribe')
    .mockImplementation((params) => {
      params.callback(book);
      return () => undefined;
    });
};

const pressTopBid = () =>
  screen.findByTestId(
    `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-bid-row-0`,
  );

const renderChaseProMarket = () => {
  jest
    .mocked(Engine.context.PerpsController.getOrderCapabilities)
    .mockResolvedValue({
      status: 'ready',
      providerId: 'hyperliquid',
      supportedStrategies: ['chase'],
      supportedTriggerOrderTypes: [
        'stop_market',
        'stop_limit',
        'take_profit_market',
        'take_profit_limit',
      ],
    });
  return renderPerpsProMarketView({
    streamOverrides: { account: createFundedAccountForViews('1000') },
    overrides: {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              perpsProModeEnabled: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
              perpsMobileChase: {
                enabled: true,
                minimumVersion: '0.0.0',
              },
            },
          },
        },
      },
    },
  });
};

const openChaseOrderForm = async () => {
  await findSizeInput();
  fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
  fireEvent.press(
    await screen.findByTestId(
      PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
    ),
  );
  fireEvent.press(
    await screen.findByTestId(
      PerpsOrderTypeBottomSheetSelectorsIDs.CHASE_OPTION,
    ),
  );
  await screen.findByTestId(ids.CHASE_FORM);
};

const selectTriggeredOrderType = async (
  optionTestID: (typeof triggeredOrderTypeIDs)[number],
) => {
  fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
  fireEvent.press(
    await screen.findByTestId(
      PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
    ),
  );
  fireEvent.press(await screen.findByTestId(optionTestID));
};

const emitEthPrice = (
  stream: { emitPrices: (prices: Record<string, PriceUpdate>) => void },
  price = '2501',
) => {
  act(() => {
    stream.emitPrices({
      ETH: {
        symbol: 'ETH',
        price,
        markPrice: price,
        percentChange24h: '2',
        timestamp: Date.now(),
        isTradable: true,
      },
    });
  });
};

const syncEngineControllerState = (
  store: ReturnType<typeof renderPerpsProMarketView>['store'],
  key:
    | 'AccountsController'
    | 'AccountTreeController'
    | 'PerpsController'
    | 'RemoteFeatureFlagController',
  nextState: Record<string, unknown>,
) => {
  engineWithState.state = {
    ...(engineWithState.state ?? {}),
    [key]: nextState,
  };
  store.dispatch(updateBgState({ key }));
};

const showOrderBook = (
  store: ReturnType<typeof renderPerpsProMarketView>['store'],
) => {
  const current = store.getState().engine.backgroundState.PerpsController;
  act(() => {
    syncEngineControllerState(store, 'PerpsController', {
      ...current,
      proLayoutPreferences: {
        ...current?.proLayoutPreferences,
        orderBookExpanded: true,
      },
    });
  });
};

describeForPlatforms('PerpsProMarketView input journeys', () => {
  itForPlatforms(
    'keeps the tabbed Chase flow available when the TWAP flag is absent',
    async () => {
      const getOrderCapabilities = jest.mocked(
        Engine.context.PerpsController.getOrderCapabilities,
      );
      getOrderCapabilities.mockResolvedValue({
        status: 'ready',
        providerId: 'hyperliquid',
        supportedStrategies: ['chase'],
        supportedTriggerOrderTypes: [
          'stop_market',
          'stop_limit',
          'take_profit_market',
          'take_profit_limit',
        ],
      });
      getOrderCapabilities.mockClear();
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
        },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileChase: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsProTriggeredOrdersEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });
      await findSizeInput();
      await waitFor(() =>
        expect(getOrderCapabilities).toHaveBeenCalledWith({
          symbol: 'ETH',
          providerId: 'hyperliquid',
        }),
      );
      await act(async () => {
        await getOrderCapabilities.mock.results.at(-1)?.value;
      });

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      expect(
        await screen.findByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TABS),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.BASIC_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
      ).toBeOnTheScreen();
      fireEvent.press(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
      );
      expect(
        screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
      ).not.toBeOnTheScreen();
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.CHASE_OPTION,
        ),
      );

      expect(await screen.findByTestId(ids.CHASE_FORM)).toBeOnTheScreen();
      expect(screen.getByTestId(ids.REDUCE_ONLY)).toBeOnTheScreen();
      expect(screen.queryByTestId(ids.LIMIT_PRICE_INPUT)).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(ids.TRIGGER_PRICE_INPUT),
      ).not.toBeOnTheScreen();
      expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'renders complete TWAP data and switches a same-symbol provider row',
    async () => {
      // Arrange: the elapsed row derives from the wall clock, so pin it to the
      // one minute past `startedAt` this fixture's elapsedTimeMilliseconds
      // describes. Without this the schedule reads as decades old and clamps
      // to its full duration. A Date.now spy keeps timers real, which the
      // async findBy* assertions below depend on.
      dateNowSpy = jest
        .spyOn(Date, 'now')
        .mockReturnValue(completeTwap.startedAt + 60_000);
      mockTwapOrders([completeTwap]);
      renderProMarketWithTwapFlag(true);

      // Act
      await openTwapManagementTab();
      const cardValueTestID = (baseTestID: string) =>
        getPerpsProTwapValueSelector(
          baseTestID,
          getTwapOrderProviderId(completeTwap),
          completeTwap.orderId,
        );

      // Assert: every significant card value crossed the real selector, hook,
      // panel, and formatting path from the async Engine result.
      expect(
        await screen.findByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_MARKET),
        ),
      ).toHaveTextContent('ETH');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_DIRECTION_TAG),
        ),
      ).toHaveTextContent(strings('perps.market.close_short'));
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_REDUCE_ONLY_TAG),
        ),
      ).toHaveTextContent(
        strings('perps.pro_positions_panel.twap_card.reduce_only'),
      );
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_CREATED_AT),
        ),
      ).toHaveTextContent(formatProOrderCardTimestamp(completeTwap.startedAt));
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_STATUS_TAG),
        ),
      ).toHaveTextContent(
        strings('perps.pro_positions_panel.twap_card.status_active'),
      );
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_SIZE),
        ),
      ).toHaveTextContent('10 ETH');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILLED_SIZE),
        ),
      ).toHaveTextContent('4 ETH');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_AVERAGE_PRICE),
        ),
      ).toHaveTextContent('$2,500');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_PROGRESS),
        ),
      ).toHaveTextContent('40%');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_ELAPSED),
        ),
      ).toHaveTextContent('00:01:00 / 00:30:00');
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_RANDOMIZE),
        ),
      ).toHaveTextContent(strings('perps.order_details.yes'));
      expect(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_MARKET_BUTTON),
        ),
      ).toHaveProp(
        'accessibilityLabel',
        expect.stringContaining(strings('perps.market.close_short')),
      );

      // Act / Assert: the route starts on Hyperliquid ETH. A Lighter ETH TWAP
      // must still switch venue, carrying its provider into the remounted form.
      fireEvent.press(
        screen.getByTestId(
          cardValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_MARKET_BUTTON),
        ),
      );
      await waitFor(() =>
        expect(
          Engine.context.PerpsController.getOrderCapabilities,
        ).toHaveBeenCalledWith(
          expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
        ),
      );

      // Act / Assert: TWAP owns a complete side-filter selector family through
      // the real panel and shared sheet.
      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_BUTTON,
        ),
      );
      expect(
        await screen.findByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_SHEET,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_SHEET_CLOSE,
        ),
      ).toBeOnTheScreen();
      fireEvent.press(
        screen.getByTestId(getPerpsProTwapSideFilterOptionSelector('all')),
      );

      // Act: the activity filter reaches Fill history in one step.
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('fill_history')}`,
        ),
      );
      const fillValueTestID = (baseTestID: string) =>
        getPerpsProTwapFillValueSelector(
          baseTestID,
          getTwapOrderProviderId(completeTwap),
          completeTwap.orderId,
          completeTwapFill.fillId,
        );

      // Assert: actual value elements, not row wrappers, expose all fill data.
      expect(
        screen.getByTestId(
          fillValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILL_MARKET),
        ),
      ).toHaveTextContent('ETH');
      expect(
        screen.getByTestId(
          fillValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILL_DIRECTION),
        ),
      ).toHaveTextContent(strings('perps.market.close_short'));
      expect(
        screen.getByTestId(
          fillValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILL_PRICE),
        ),
      ).toHaveTextContent('$2,500');
      expect(
        screen.getByTestId(
          fillValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILL_TIME),
        ),
      ).toHaveTextContent(
        formatProOrderCardTimestamp(completeTwapFill.timestamp),
      );
      expect(
        screen.getByTestId(
          fillValueTestID(PerpsProMarketViewSelectorsIDs.TWAP_FILL_SIZE),
        ),
      ).toHaveTextContent('1.5 ETH');
    },
  );

  itForPlatforms(
    'withdraws the TWAP tab when rollout turns off mid-session',
    async () => {
      mockTwapOrders([activeTwap]);
      const { store } = renderProMarketWithTwapFlag(true);
      await openTwapManagementTab();
      const terminateTestID = getPerpsProTwapTerminateSelector(
        getTwapOrderProviderId(activeTwap),
        activeTwap.orderId,
      );
      expect(await screen.findByTestId(terminateTestID)).toBeOnTheScreen();
      const remoteFeatureFlagController = store.getState().engine
        .backgroundState.RemoteFeatureFlagController as unknown as {
        remoteFeatureFlags: Record<string, unknown>;
      };

      act(() => {
        syncEngineControllerState(store, 'RemoteFeatureFlagController', {
          ...remoteFeatureFlagController,
          remoteFeatureFlags: {
            ...remoteFeatureFlagController.remoteFeatureFlags,
            perpsMobileTwap: {
              enabled: false,
              minimumVersion: '0.0.0',
            },
          },
        });
      });

      expect(
        screen.queryByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_TWAP,
        ),
      ).not.toBeOnTheScreen();
      expect(screen.queryByTestId(terminateTestID)).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps an accepted TWAP termination disabled after refresh failure until stream confirmation',
    async () => {
      // Arrange
      const getTwapOrders = jest.mocked(
        Engine.context.PerpsController.getTwapOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      let emitTwapOrders:
        | ((orders: TwapOrder[], isSnapshot?: boolean) => void)
        | undefined;
      mockTwapOrders([activeTwap]);
      mockTwapOrderSubscription((callback) => {
        emitTwapOrders = callback;
      });
      cancelOrder.mockClear();
      cancelOrder.mockResolvedValueOnce({ success: true });
      renderProMarketWithTwapFlag(true);
      await openTwapManagementTab();
      const terminateTestID = getPerpsProTwapTerminateSelector(
        getTwapOrderProviderId(activeTwap),
        activeTwap.orderId,
      );
      const terminateButton = await screen.findByTestId(terminateTestID);
      fireEvent.press(terminateButton);
      expect(
        await screen.findByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_SHEET,
        ),
      ).toBeOnTheScreen();
      // Opening the sheet pauses live REST work. Configure the next explicit
      // post-cancel reconciliation only after that user-visible settled state.
      mockNextTwapOrdersFailure(new Error('refresh failed'));
      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_CONFIRM,
        ),
      );

      // Act: the venue accepts cancellation, but reconciliation fails.
      await waitFor(() => expect(cancelOrder).toHaveBeenCalledTimes(1));
      expect(
        await screen.findByTestId(PerpsProMarketViewSelectorsIDs.TWAP_ERROR),
      ).toBeOnTheScreen();

      // Assert: the stale active row cannot submit a second cancellation.
      expect(screen.getByTestId(terminateTestID)).toBeDisabled();
      fireEvent.press(screen.getByTestId(terminateTestID));
      expect(cancelOrder).toHaveBeenCalledTimes(1);

      // Act: the authoritative stream confirms terminal state.
      act(() => {
        emitTwapOrders?.([{ ...activeTwap, status: 'canceled' }], false);
      });

      // Assert
      await waitFor(() =>
        expect(screen.queryByTestId(terminateTestID)).not.toBeOnTheScreen(),
      );
    },
  );

  itForPlatforms(
    'pauses live REST reconciliation while termination confirmation is open and resumes on close',
    async () => {
      // Arrange
      const getTwapOrders = jest.mocked(
        Engine.context.PerpsController.getTwapOrders,
      );
      mockTwapOrders([activeTwap]);
      renderProMarketWithTwapFlag(true);
      await openTwapManagementTab();
      const terminateButton = await screen.findByTestId(
        getPerpsProTwapTerminateSelector(
          getTwapOrderProviderId(activeTwap),
          activeTwap.orderId,
        ),
      );
      const settledReadCount = getTwapOrders.mock.calls.length;

      // Act
      fireEvent.press(terminateButton);

      // Assert: opening confirmation does not trigger another REST read. The
      // interval-level pause is covered in the hook's timer contract test.
      expect(
        await screen.findByTestId(
          PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_SHEET,
        ),
      ).toBeOnTheScreen();
      expect(getTwapOrders).toHaveBeenCalledTimes(settledReadCount);

      // Act
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_CLOSE),
      );

      // Assert: close settles visibly before the resumed reconciliation lands.
      await waitFor(() =>
        expect(
          screen.queryByTestId(
            PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_SHEET,
          ),
        ).not.toBeOnTheScreen(),
      );
      await waitFor(() =>
        expect(getTwapOrders.mock.calls.length).toBeGreaterThan(
          settledReadCount,
        ),
      );
    },
  );

  for (const identityChange of ['account', 'provider', 'network'] as const) {
    itForPlatforms(
      `closes TWAP termination when the ${identityChange} identity changes`,
      async () => {
        mockTwapOrders([activeTwap]);
        const { store } = renderProMarketWithTwapFlag(true);
        await openTwapManagementTab();
        fireEvent.press(
          await screen.findByTestId(
            getPerpsProTwapTerminateSelector(
              getTwapOrderProviderId(activeTwap),
              activeTwap.orderId,
            ),
          ),
        );
        expect(
          await screen.findByTestId(
            PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_SHEET,
          ),
        ).toBeOnTheScreen();

        act(() => {
          if (identityChange === 'account') {
            const accountsController = store.getState().engine.backgroundState
              .AccountsController as unknown as {
              internalAccounts: {
                accounts: Record<string, Record<string, unknown>>;
                selectedAccount: string;
              };
            };
            const selectedAccountId =
              accountsController.internalAccounts.selectedAccount;
            const selectedAccount =
              accountsController.internalAccounts.accounts[selectedAccountId];
            const nextAccountId = 'acc-2';
            syncEngineControllerState(store, 'AccountsController', {
              ...accountsController,
              internalAccounts: {
                ...accountsController.internalAccounts,
                selectedAccount: nextAccountId,
                accounts: {
                  ...accountsController.internalAccounts.accounts,
                  [nextAccountId]: {
                    ...selectedAccount,
                    id: nextAccountId,
                    address: '0x0000000000000000000000000000000000000002',
                  },
                },
              },
            });
            const accountTreeController = store.getState().engine
              .backgroundState.AccountTreeController as unknown as {
              accountTree: {
                wallets: Record<
                  string,
                  {
                    groups: Record<string, Record<string, unknown>>;
                  }
                >;
              };
              selectedAccountGroup: string;
            };
            const selectedGroupId = accountTreeController.selectedAccountGroup;
            const [selectedWalletId] = selectedGroupId.split('/');
            const selectedWallet =
              accountTreeController.accountTree.wallets[selectedWalletId];
            const selectedGroup = selectedWallet.groups[selectedGroupId];
            syncEngineControllerState(store, 'AccountTreeController', {
              ...accountTreeController,
              accountTree: {
                ...accountTreeController.accountTree,
                wallets: {
                  ...accountTreeController.accountTree.wallets,
                  [selectedWalletId]: {
                    ...selectedWallet,
                    groups: {
                      ...selectedWallet.groups,
                      [selectedGroupId]: {
                        ...selectedGroup,
                        accounts: [nextAccountId],
                      },
                    },
                  },
                },
              },
            });
            return;
          }

          const perpsController = store.getState().engine.backgroundState
            .PerpsController as unknown as Record<string, unknown>;
          syncEngineControllerState(store, 'PerpsController', {
            ...perpsController,
            ...(identityChange === 'provider'
              ? { activeProvider: 'lighter' }
              : { isTestnet: true }),
          });
        });

        await waitFor(() =>
          expect(
            screen.queryByTestId(
              PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_SHEET,
            ),
          ).not.toBeOnTheScreen(),
        );
      },
    );
  }

  itForPlatforms(
    'records the hook cancellation result after pressing the Chase terminate control',
    async () => {
      const savedDev = __DEV__;
      (globalThis as { __DEV__?: boolean }).__DEV__ = true;
      try {
        const cursor = readPerpsUiObservations().cancellationSequence;
        const outcome = { success: true, orderId: activeChase.handle };
        const cancelOrder = jest.mocked(
          Engine.context.PerpsController.cancelOrder,
        );
        cancelOrder.mockResolvedValue(outcome);
        jest
          .mocked(Engine.context.PerpsController.getChaseOrders)
          .mockResolvedValueOnce([activeChase])
          .mockResolvedValue([]);
        renderFundedProMarket();
        await openChaseManagementTab();

        fireEvent.press(
          await screen.findByTestId(
            getPerpsProChaseTerminateSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        );

        await waitFor(() => {
          expect(cancelOrder).toHaveBeenCalledTimes(1);
          expect(cancelOrder).toHaveBeenCalledWith({
            orderId: activeChase.handle,
            symbol: 'ETH',
            orderType: 'chase',
          });
          expect(
            readPerpsUiObservations().cancellations.filter(
              (item) => item.sequence > cursor,
            ),
          ).toEqual([
            expect.objectContaining({
              request: {
                orderId: activeChase.handle,
                symbol: 'ETH',
                orderType: 'chase',
              },
              state: 'settled',
              result: outcome,
            }),
          ]);
        });
      } finally {
        (globalThis as { __DEV__?: boolean }).__DEV__ = savedDev;
      }
    },
  );

  itForPlatforms(
    'retains canceled History when the controller omits the terminated session',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      jest
        .mocked(Engine.context.PerpsController.getOrders)
        .mockResolvedValueOnce([]);
      getChaseOrders.mockResolvedValueOnce([activeChase]).mockResolvedValue([]);
      cancelOrder.mockClear();
      renderFundedProMarket();

      await openChaseManagementTab();
      const rowSelector = getPerpsProChaseRowSelector(
        'ETH',
        activeChase.handle,
        true,
      );
      expect(await screen.findByTestId(rowSelector)).toBeOnTheScreen();
      fireEvent.press(
        screen.getByTestId(
          getPerpsProChaseTerminateSelector(
            'active',
            'ETH',
            activeChase.handle,
            true,
          ),
        ),
      );

      await waitFor(() => {
        expect(cancelOrder).toHaveBeenCalledWith({
          orderId: activeChase.handle,
          symbol: 'ETH',
          orderType: 'chase',
        });
      });
      await waitFor(() => {
        expect(screen.queryByTestId(rowSelector)).not.toBeOnTheScreen();
      });
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );
      const canceledStatusSelector = getPerpsProChaseStatusSelector(
        'canceled',
        'ETH',
        activeChase.handle,
        true,
      );
      expect(
        await screen.findByTestId(canceledStatusSelector),
      ).toHaveTextContent(strings('perps.order.chase.status.canceled'));

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY),
      );
      await waitFor(() =>
        expect(
          screen.queryByTestId(canceledStatusSelector),
        ).not.toBeOnTheScreen(),
      );
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY),
      );
      expect(
        await screen.findByTestId(canceledStatusSelector),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_POSITIONS,
        ),
      );
      await openChaseManagementTab();

      expect(
        await screen.findByTestId(canceledStatusSelector),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'shows canceled History when the controller returns canceled after termination',
    async () => {
      const canceledChase: ChaseOrder = {
        ...activeChase,
        status: 'canceled',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      getChaseOrders
        .mockResolvedValueOnce([activeChase])
        .mockResolvedValueOnce([canceledChase]);
      cancelOrder.mockClear();
      renderFundedProMarket();

      await openChaseManagementTab();
      fireEvent.press(
        screen.getByTestId(
          getPerpsProChaseTerminateSelector(
            'active',
            'ETH',
            activeChase.handle,
            true,
          ),
        ),
      );
      await waitFor(() => expect(cancelOrder).toHaveBeenCalledTimes(1));
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );

      expect(
        await screen.findByTestId(
          getPerpsProChaseStatusSelector(
            'canceled',
            'ETH',
            canceledChase.handle,
            true,
          ),
        ),
      ).toHaveTextContent(strings('perps.order.chase.status.canceled'));
    },
  );

  itForPlatforms(
    'tracks Chase termination only after acceptance with the asset payload',
    async () => {
      let resolveCancellation:
        | ((result: { success: boolean }) => void)
        | undefined;
      const partiallyFilledChase = {
        ...activeChase,
        remainingSize: '0.25',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      getChaseOrders
        .mockResolvedValueOnce([partiallyFilledChase])
        .mockResolvedValue([]);
      cancelOrder.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveCancellation = resolve;
          }),
      );
      try {
        renderFundedProMarket();
        await openChaseManagementTab();
        cancelOrder.mockClear();
        trackEventSpy.mockClear();

        fireEvent.press(
          screen.getByTestId(
            getPerpsProChaseTerminateSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        );

        expect(trackEventSpy).not.toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Perp UI Interaction',
            properties: expect.objectContaining({
              interaction_type: 'chase_terminated',
            }),
          }),
        );
        await act(async () => resolveCancellation?.({ success: true }));
        await waitFor(() =>
          expect(trackEventSpy).toHaveBeenCalledWith(
            expect.objectContaining({
              name: 'Perp UI Interaction',
              properties: expect.objectContaining({
                interaction_type: 'chase_terminated',
                asset: 'ETH',
                fill_pct_at_terminate: 75,
              }),
            }),
          ),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    },
  );

  itForPlatforms(
    'omits Chase termination analytics when cancellation is rejected',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      const trackEventSpy = jest.spyOn(analytics, 'trackEvent');
      getChaseOrders.mockResolvedValue([activeChase]);
      cancelOrder.mockResolvedValueOnce({ success: false, error: 'rejected' });
      try {
        renderFundedProMarket();
        await openChaseManagementTab();
        cancelOrder.mockClear();
        trackEventSpy.mockClear();

        fireEvent.press(
          screen.getByTestId(
            getPerpsProChaseTerminateSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        );
        await waitFor(() => expect(cancelOrder).toHaveBeenCalledTimes(1));

        expect(trackEventSpy).not.toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'Perp UI Interaction',
            properties: expect.objectContaining({
              interaction_type: 'chase_terminated',
            }),
          }),
        );
      } finally {
        trackEventSpy.mockRestore();
      }
    },
  );

  itForPlatforms(
    'retries termination while Chase termination is pending',
    async () => {
      const pendingChase: ChaseOrder = {
        ...activeChase,
        status: 'termination_pending',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      getChaseOrders.mockResolvedValue([pendingChase]);
      cancelOrder.mockClear();
      renderFundedProMarket();

      await openChaseManagementTab();
      expect(
        await screen.findByTestId(
          getPerpsProChaseStatusSelector(
            'termination_pending',
            'ETH',
            pendingChase.handle,
            true,
          ),
        ),
      ).toHaveTextContent(
        strings('perps.order.chase.status.termination_pending'),
      );
      fireEvent.press(
        screen.getByTestId(
          getPerpsProChaseTerminateSelector(
            'termination_pending',
            'ETH',
            pendingChase.handle,
            true,
          ),
        ),
      );

      await waitFor(() =>
        expect(cancelOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            orderId: pendingChase.handle,
            orderType: 'chase',
          }),
        ),
      );
    },
  );

  itForPlatforms(
    'registers only handles visible on the active Pro Chase tab',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([activeChase]);
      renderFundedProMarket();

      expect(isChaseOrderHandleVisible(activeChase.handle)).toBe(false);
      await openChaseManagementTab();

      await waitFor(() =>
        expect(isChaseOrderHandleVisible(activeChase.handle)).toBe(true),
      );
      expect(isChaseOrderHandleVisible('other-chase')).toBe(false);

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );
      await waitFor(() =>
        expect(isChaseOrderHandleVisible(activeChase.handle)).toBe(false),
      );

      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_ORDERS,
        ),
      );
      expect(isChaseOrderHandleVisible(activeChase.handle)).toBe(false);
    },
  );

  itForPlatforms(
    'binds the compatible primary terminate control to its exact Chase handle',
    async () => {
      const unrelated: ChaseOrder = {
        ...activeChase,
        handle: 'unrelated-chase',
      };
      jest
        .mocked(Engine.context.PerpsController.getChaseOrders)
        .mockResolvedValue([activeChase, unrelated]);
      renderFundedProMarket();

      await openChaseManagementTab();
      const primary = await screen.findByTestId(
        getPerpsProChaseHandleSelector('ETH', activeChase.handle),
      );
      const other = screen.getByTestId(
        getPerpsProChaseHandleSelector('ETH', unrelated.handle),
      );
      const compatible = getPerpsProChaseTerminateSelector(
        'active',
        'ETH',
        activeChase.handle,
        true,
      );

      expect(within(primary).getByTestId(compatible)).toBeOnTheScreen();
      expect(within(other).queryByTestId(compatible)).toBeNull();
      expect(
        within(other).getByTestId(
          getPerpsProChaseTerminateSelector(
            'active',
            'ETH',
            unrelated.handle,
            false,
          ),
        ),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps the existing handler bound to its handle when a different primary Chase row leaves',
    async () => {
      const unrelated = { ...activeChase, handle: 'unrelated-primary' };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      getChaseOrders
        .mockResolvedValueOnce([unrelated, activeChase])
        .mockResolvedValue([activeChase]);
      cancelOrder.mockClear();
      renderFundedProMarket();
      await openChaseManagementTab();
      const ownedSelector = getPerpsProChaseHandleSelector(
        'ETH',
        activeChase.handle,
      );
      const primarySelector = getPerpsProChaseTerminateSelector(
        'active',
        'ETH',
        unrelated.handle,
        true,
      );
      expect(
        within(await screen.findByTestId(ownedSelector)).getByTestId(
          getPerpsProChaseTerminateSelector(
            'active',
            'ETH',
            activeChase.handle,
            false,
          ),
        ),
      ).toBeOnTheScreen();
      fireEvent.press(
        within(
          screen.getByTestId(
            getPerpsProChaseHandleSelector('ETH', unrelated.handle),
          ),
        ).getByTestId(primarySelector),
      );
      await waitFor(() =>
        expect(
          within(screen.getByTestId(ownedSelector)).getByTestId(
            primarySelector,
          ),
        ).toBeOnTheScreen(),
      );
      cancelOrder.mockClear();
      fireEvent.press(
        within(screen.getByTestId(ownedSelector)).getByTestId(primarySelector),
      );
      await waitFor(() =>
        expect(cancelOrder).toHaveBeenCalledWith({
          orderId: activeChase.handle,
          symbol: 'ETH',
          orderType: 'chase',
        }),
      );
      expect(cancelOrder).toHaveBeenCalledTimes(1);
    },
  );

  itForPlatforms(
    'shows every loaded field for an active Chase row',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([activeChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      const row = await screen.findByTestId(
        getPerpsProChaseRowSelector('ETH', activeChase.handle, true),
      );

      const rowContent = within(row);
      expect(rowContent.getByText('ETH')).toBeOnTheScreen();
      expect(
        rowContent.getByText(strings('perps.market.long')),
      ).toBeOnTheScreen();
      expect(
        rowContent.getByText(strings('perps.order.chase.card.size')),
      ).toBeOnTheScreen();
      expect(rowContent.getByText('1 ETH')).toBeOnTheScreen();
      expect(
        rowContent.getByText(strings('perps.order.chase.card.filled_size')),
      ).toBeOnTheScreen();
      expect(rowContent.getByText('0 ETH')).toBeOnTheScreen();
      expect(
        rowContent.getByText(strings('perps.order.limit_price')),
      ).toBeOnTheScreen();
      expect(rowContent.getByText(/\$2,500\.1/u)).toBeOnTheScreen();
      expect(
        rowContent.queryByText(strings('perps.order.reduce_only')),
      ).not.toBeOnTheScreen();
      expect(
        rowContent.getByText(strings('perps.order.chase.card.distance_chased')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsProChaseDistanceSelector('ETH', activeChase.handle, true),
        ),
      ).toHaveTextContent('0.01% / 0.05% max');
      expect(rowContent.getByText('Running · 20%')).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsProChaseStatusSelector(
            'active',
            'ETH',
            activeChase.handle,
            true,
          ),
        ),
      ).toHaveProp('accessibilityLabel', 'Running · 20%');
      expect(
        screen.getByTestId(
          getPerpsProChaseTerminateSelector(
            'active',
            'ETH',
            activeChase.handle,
            true,
          ),
        ),
      ).toBeEnabled();
    },
  );

  itForPlatforms(
    'distinguishes a measured zero from an unavailable Chase distance',
    async () => {
      const zeroDistanceChase: ChaseOrder = {
        ...activeChase,
        distanceChasedBps: 0,
      };
      const unmeasuredChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-view-unmeasured',
        restingOrderId: '56',
        distanceChasedBps: undefined,
      };
      jest
        .mocked(Engine.context.PerpsController.getChaseOrders)
        .mockResolvedValue([zeroDistanceChase, unmeasuredChase]);
      renderFundedProMarket();

      await openChaseManagementTab();

      await waitFor(() => {
        expect(
          within(
            screen.getByTestId(
              getPerpsProChaseHandleSelector('ETH', zeroDistanceChase.handle),
            ),
          ).getByText(
            strings('perps.order.chase.card.distance_chased_with_max', {
              distance: '0%',
              max: '0.05%',
            }),
          ),
        ).toBeOnTheScreen();
        expect(
          within(
            screen.getByTestId(
              getPerpsProChaseHandleSelector('ETH', unmeasuredChase.handle),
            ),
          ).getByText(
            strings('perps.order.chase.card.distance_chased_with_max', {
              distance: '--%',
              max: '0.05%',
            }),
          ),
        ).toBeOnTheScreen();
      });
    },
  );

  itForPlatforms(
    'exposes the repriced limit value on the Chase key-value item',
    async () => {
      const repricedChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-view-repriced',
        repricings: 1,
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([repricedChase]);
      renderFundedProMarket();

      await openChaseManagementTab();

      expect(
        await screen.findByTestId(
          getPerpsProChaseRepriceSelector('ETH', repricedChase.handle, true),
        ),
      ).toHaveTextContent(/\$2,500\.1/u);
    },
  );

  itForPlatforms(
    'shows actual chased distance for an active Chase without a max distance',
    async () => {
      const unlimitedChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-view-unlimited',
        distanceChasedBps: 25,
        maxDistanceBps: undefined,
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([unlimitedChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      const row = await screen.findByTestId(
        getPerpsProChaseRowSelector('ETH', unlimitedChase.handle, true),
      );

      const rowContent = within(row);
      expect(
        rowContent.getByText(strings('perps.order.chase.card.distance_chased')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          getPerpsProChaseDistanceSelector('ETH', unlimitedChase.handle, true),
        ),
      ).toHaveTextContent('0.25%');
      expect(
        rowContent.getByText(strings('perps.order.chase.running')),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'hides Chase selection when rollout is off and no session is retained',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([]);
      jest
        .mocked(Engine.context.PerpsController.getOrderCapabilities)
        .mockResolvedValue({
          status: 'ready',
          providerId: 'hyperliquid',
          supportedStrategies: ['scale'],
        });
      renderPerpsProMarketView({
        streamOverrides: { account: createFundedAccountForViews('1000') },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileScale: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileChase: {
                    enabled: false,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
        ),
      );

      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.CHASE_OPTION,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.SCALE_OPTION),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps retained Chase lifecycle visible after rollout turns off',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([activeChase]);
      renderPerpsProMarketView({
        streamOverrides: { account: createFundedAccountForViews('1000') },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileChase: {
                    enabled: false,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });

      await openChaseManagementTab();

      expect(
        await screen.findByTestId(
          getPerpsProChaseRowSelector('ETH', activeChase.handle, true),
        ),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'shows why a Chase stopped without a resting order or a terminate action',
    async () => {
      const canceledChase: ChaseOrder = {
        ...activeChase,
        status: 'canceled',
        stopReason: 'duration_reached',
        restingOrderId: null,
        restingPrice: undefined,
        distanceChasedBps: undefined,
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([canceledChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );

      expect(
        await screen.findByTestId(
          getPerpsProChaseStatusSelector(
            'canceled',
            'ETH',
            canceledChase.handle,
            true,
          ),
        ),
      ).toHaveTextContent(
        strings('perps.order.chase.status.canceled_duration_reached'),
      );
      expect(
        screen.queryByTestId(
          getPerpsProChaseTerminateSelector(
            'canceled',
            'ETH',
            canceledChase.handle,
            true,
          ),
        ),
      ).not.toBeOnTheScreen();
    },
  );

  itEach([
    {
      stopReason: CHASE_ORDER_STATUS.Backgrounded,
      expectedKey: 'perps.order.chase.status.canceled_backgrounded',
    },
    {
      stopReason: CHASE_ORDER_STATUS.DurationReached,
      expectedKey: 'perps.order.chase.status.canceled_duration_reached',
    },
    {
      stopReason: CHASE_ORDER_STATUS.MaxDistanceReached,
      expectedKey: 'perps.order.chase.status.canceled_max_distance_reached',
    },
    {
      stopReason: CHASE_ORDER_STATUS.RepricingLimitReached,
      expectedKey: 'perps.order.chase.status.canceled',
    },
  ] as const)(
    'shows label for canceled Chase with stopReason $stopReason',
    async ({ stopReason, expectedKey }) => {
      const canceledChase: ChaseOrder = {
        ...activeChase,
        status: 'canceled',
        stopReason,
        restingOrderId: null,
        restingPrice: undefined,
        distanceChasedBps: undefined,
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([canceledChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );

      expect(
        await screen.findByTestId(
          getPerpsProChaseStatusSelector(
            'canceled',
            'ETH',
            canceledChase.handle,
            true,
          ),
        ),
      ).toHaveTextContent(strings(expectedKey));
    },
  );

  itForPlatforms(
    'shows backgrounded Chase in History without a terminate action',
    async () => {
      const backgroundedChase: ChaseOrder = {
        ...activeChase,
        status: 'backgrounded',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([backgroundedChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      expect(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_EMPTY_STATE),
      ).toHaveTextContent(strings('perps.order.chase.empty'));
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );

      expect(
        await screen.findByTestId(
          getPerpsProChaseStatusSelector(
            'backgrounded',
            'ETH',
            backgroundedChase.handle,
            true,
          ),
        ),
      ).toHaveTextContent(strings('perps.order.chase.status.backgrounded'));
      const row = screen.getByTestId(
        getPerpsProChaseRowSelector('ETH', backgroundedChase.handle, true),
      );
      expect(
        within(row).getByText(strings('perps.order.chase.card.max_distance')),
      ).toBeOnTheScreen();
      expect(within(row).getByText('0.05%')).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          getPerpsProChaseTerminateSelector(
            'backgrounded',
            'ETH',
            backgroundedChase.handle,
            true,
          ),
        ),
      ).not.toBeOnTheScreen();
    },
  );

  for (const status of [
    'duration_reached',
    'max_distance_reached',
    'repricing_limit_reached',
  ] as const) {
    itForPlatforms(
      `demotes ${status} Chase to History without a terminate action`,
      async () => {
        const terminalChase: ChaseOrder = {
          ...activeChase,
          status,
        };
        const getChaseOrders = jest.mocked(
          Engine.context.PerpsController.getChaseOrders,
        );
        getChaseOrders.mockResolvedValue([terminalChase]);
        renderFundedProMarket();

        await openChaseManagementTab();
        fireEvent.press(
          screen.getByTestId(
            PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE,
          ),
        );
        fireEvent.press(
          screen.getByTestId(
            `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
          ),
        );

        expect(
          await screen.findByTestId(
            getPerpsProChaseStatusSelector(
              status,
              'ETH',
              terminalChase.handle,
              true,
            ),
          ),
        ).toHaveTextContent(strings(`perps.order.chase.status.${status}`));
        expect(
          screen.queryByTestId(
            getPerpsProChaseTerminateSelector(
              status,
              'ETH',
              terminalChase.handle,
              true,
            ),
          ),
        ).not.toBeOnTheScreen();
      },
    );
  }

  itForPlatforms(
    'switches Chase between empty Active and filtered History states',
    async () => {
      const canceledChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-history-canceled',
        status: 'canceled',
      };
      const filledChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-history-filled',
        status: 'filled',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([canceledChase, filledChase]);
      renderFundedProMarket();

      await openChaseManagementTab();
      expect(
        screen.getByTestId(getPerpsProActivityViewSelector('active')),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_EMPTY_STATE),
      ).toHaveTextContent(strings('perps.order.chase.empty'));

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );
      expect(
        await screen.findByText(strings('perps.order.chase.status.canceled')),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(strings('perps.order.chase.status.filled')),
      ).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY),
      );
      await waitFor(() => {
        expect(
          screen.queryByText(strings('perps.order.chase.status.canceled')),
        ).not.toBeOnTheScreen();
      });
      expect(
        screen.getByText(strings('perps.order.chase.status.filled')),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'renders an immediately filled Chase in History after placement and tab remount',
    async () => {
      const filledChase: ChaseOrder = {
        handle: 'chase-75dc4054-7c01-4bff-b31f-2a046c35ffdb',
        symbol: 'ETH',
        side: 'buy',
        originalSize: '0.3',
        remainingSize: '0',
        arrivalPrice: '2500',
        restingPrice: '2500',
        restingOrderId: null,
        distanceChasedBps: 0,
        maxDistanceBps: 122.05839273508447,
        repricings: 0,
        startedAt: 1_788_274_359_115,
        status: 'filled',
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      jest
        .mocked(Engine.context.PerpsController.getOrderCapabilities)
        .mockResolvedValue({
          status: 'ready',
          providerId: 'hyperliquid',
          supportedStrategies: ['chase'],
          supportedTriggerOrderTypes: [
            'stop_market',
            'stop_limit',
            'take_profit_market',
            'take_profit_limit',
          ],
        });
      getChaseOrders
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValue([filledChase]);
      placeOrder.mockResolvedValueOnce({
        success: true,
        orderId: filledChase.handle,
        childOrderIds: ['59067112481'],
        submittedSize: '0.3',
      });
      renderPerpsProMarketView({
        streamOverrides: { account: createFundedAccountForViews('1000') },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileChase: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });
      const sizeInput = await findSizeInput();
      await waitFor(() =>
        expect(
          Engine.context.PerpsController.getOrderCapabilities,
        ).toHaveBeenCalled(),
      );
      await act(async () => Promise.resolve());
      fireEvent.changeText(sizeInput, '30');
      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
        ),
      );
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.CHASE_OPTION,
        ),
      );
      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      await waitFor(() => expect(placeOrderButton).toBeEnabled());

      fireEvent.press(placeOrderButton);

      await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(getChaseOrders).toHaveBeenCalledTimes(3));
      await openChaseManagementTab();
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );
      const rowSelector = getPerpsProChaseRowSelector(
        'ETH',
        filledChase.handle,
        true,
      );
      expect(await screen.findByTestId(rowSelector)).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY),
      );
      expect(await screen.findByTestId(rowSelector)).toBeOnTheScreen();
      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_POSITIONS,
        ),
      );
      await openChaseManagementTab();

      expect(await screen.findByTestId(rowSelector)).toBeOnTheScreen();
      expect(
        screen.getByText(strings('perps.order.chase.status.filled')),
      ).toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'moves an omitted Active Chase to Filled History from child fill evidence',
    async () => {
      const runtimeActiveChase: ChaseOrder = {
        ...activeChase,
        handle: 'chase-4dbd96d9-1b85-4067-8b04-da01423b8e7a',
        originalSize: '0.31',
        remainingSize: '0.31',
        restingOrderId: '59081412404',
        startedAt: 1_788_278_727_454,
      };
      const runtimeChildOrder: Order = {
        orderId: '59081412404',
        symbol: 'ETH',
        side: 'buy',
        orderType: 'limit',
        size: '0.31',
        originalSize: '0.31',
        price: '2500',
        filledSize: '0.31',
        remainingSize: '0',
        status: 'filled',
        timestamp: 1_788_278_742_740,
        lastUpdated: 1_788_278_742_740,
      };
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const getOrders = jest.mocked(Engine.context.PerpsController.getOrders);
      getChaseOrders
        .mockResolvedValueOnce([runtimeActiveChase])
        .mockResolvedValue([]);
      getOrders.mockResolvedValue([runtimeChildOrder]);
      renderFundedProMarket();

      await openChaseManagementTab();
      const activeRowSelector = getPerpsProChaseRowSelector(
        'ETH',
        runtimeActiveChase.handle,
        true,
      );
      expect(await screen.findByTestId(activeRowSelector)).toBeOnTheScreen();
      act(() => PerpsCacheInvalidator.invalidate('accountState'));
      await waitFor(() => {
        expect(getChaseOrders).toHaveBeenCalledTimes(2);
        expect(screen.queryByTestId(activeRowSelector)).not.toBeOnTheScreen();
      });
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.ACTIVITY_VIEW_TOGGLE),
      );
      fireEvent.press(
        screen.getByTestId(
          `${PerpsProMarketViewSelectorsIDs.ACTIVITY_FILTER_SHEET}-option-${getPerpsProActivityViewSelector('history')}`,
        ),
      );
      const filledStatusSelector = getPerpsProChaseStatusSelector(
        'filled',
        'ETH',
        runtimeActiveChase.handle,
        true,
      );
      expect(await screen.findByTestId(filledStatusSelector)).toHaveTextContent(
        strings('perps.order.chase.status.filled'),
      );
      fireEvent.press(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_FILLED_ONLY),
      );
      expect(await screen.findByTestId(filledStatusSelector)).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_POSITIONS,
        ),
      );
      await openChaseManagementTab();

      expect(await screen.findByTestId(filledStatusSelector)).toBeOnTheScreen();
    },
  );

  itForPlatforms('shows loading while a Chase cancel is pending', async () => {
    let resolveCancel:
      | ((value: { success: boolean; orderId: string }) => void)
      | undefined;
    const getChaseOrders = jest.mocked(
      Engine.context.PerpsController.getChaseOrders,
    );
    const cancelOrder = jest.mocked(Engine.context.PerpsController.cancelOrder);
    getChaseOrders.mockResolvedValue([activeChase]);
    cancelOrder.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCancel = resolve;
        }),
    );
    renderFundedProMarket();

    await openChaseManagementTab();
    const cancelButton = await screen.findByTestId(
      getPerpsProChaseTerminateSelector(
        'active',
        'ETH',
        activeChase.handle,
        true,
      ),
    );
    fireEvent.press(cancelButton);

    await waitFor(() => expect(cancelButton).toBeDisabled());
    await act(async () => {
      resolveCancel?.({ success: true, orderId: activeChase.handle });
      await Promise.resolve();
    });
  });

  itForPlatforms(
    'does not show failure after accepted Chase cancellation when refresh fails',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      const loggerError = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      getChaseOrders
        .mockResolvedValueOnce([activeChase])
        .mockRejectedValueOnce(new Error('refresh unavailable'));
      cancelOrder.mockClear();

      try {
        renderFundedProMarket();
        await openChaseManagementTab();
        fireEvent.press(
          screen.getByTestId(
            getPerpsProChaseTerminateSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        );

        await waitFor(() => {
          expect(cancelOrder).toHaveBeenCalledTimes(1);
          expect(loggerError).toHaveBeenCalled();
        });
        expect(
          screen.getByTestId(
            getPerpsProChaseStatusSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        ).toBeOnTheScreen();
        expect(
          screen.queryByText(strings('perps.order.failed_to_cancel_order')),
        ).not.toBeOnTheScreen();
      } finally {
        loggerError.mockRestore();
      }
    },
  );

  itForPlatforms(
    'reports an unexpected controller refresh failure after Chase cancellation',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      const cancelOrder = jest.mocked(
        Engine.context.PerpsController.cancelOrder,
      );
      const loggerError = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      getChaseOrders
        .mockResolvedValueOnce([activeChase])
        .mockRejectedValueOnce(new Error('refresh failed'));
      cancelOrder.mockClear();

      try {
        renderFundedProMarket();
        await openChaseManagementTab();
        loggerError.mockClear();
        fireEvent.press(
          screen.getByTestId(
            getPerpsProChaseTerminateSelector(
              'active',
              'ETH',
              activeChase.handle,
              true,
            ),
          ),
        );

        await waitFor(() => {
          expect(cancelOrder).toHaveBeenCalledTimes(1);
          expect(loggerError).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
              context: expect.objectContaining({
                name: 'PerpsProPositionsPanel.refreshAfterTerminateChase',
              }),
            }),
          );
        });
      } finally {
        loggerError.mockRestore();
      }
    },
  );

  itForPlatforms('keeps the Chase side filter local to the panel', async () => {
    const getChaseOrders = jest.mocked(
      Engine.context.PerpsController.getChaseOrders,
    );
    const shortChase = {
      ...activeChase,
      handle: 'chase-view-short',
      symbol: 'BTC',
      side: 'sell' as const,
    };
    getChaseOrders.mockResolvedValue([activeChase, shortChase]);
    renderFundedProMarket();

    await openChaseManagementTab();
    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.CHASE_SIDE_FILTER_BUTTON,
      ),
    );
    fireEvent.press(
      await screen.findByTestId(
        getPerpsProChaseSideFilterOptionSelector('short'),
      ),
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId(
          getPerpsProChaseRowSelector('ETH', activeChase.handle, true),
        ),
      ).not.toBeOnTheScreen();
    });
    expect(
      screen.getByTestId(
        getPerpsProChaseRowSelector('BTC', shortChase.handle, true),
      ),
    ).toBeOnTheScreen();
    fireEvent.press(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_ORDERS,
      ),
    );

    expect(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.POSITIONS_SIDE_FILTER_BUTTON,
      ),
    ).toHaveTextContent(
      strings('perps.pro_positions_panel.side_filter.all_sides'),
    );
  });

  itForPlatforms(
    'shows Chase side-filter copy when no rows match',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([activeChase]);
      renderFundedProMarket();
      await openChaseManagementTab();

      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.CHASE_SIDE_FILTER_BUTTON,
        ),
      );
      fireEvent.press(
        await screen.findByTestId(
          getPerpsProChaseSideFilterOptionSelector('short'),
        ),
      );

      expect(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_EMPTY_STATE),
      ).toHaveTextContent(strings('perps.order.chase.empty_short'));
    },
  );

  itForPlatforms(
    'shows Chase ticker-filter copy when no rows match',
    async () => {
      const getChaseOrders = jest.mocked(
        Engine.context.PerpsController.getChaseOrders,
      );
      getChaseOrders.mockResolvedValue([
        { ...activeChase, handle: 'chase-btc', symbol: 'BTC' },
      ]);
      renderFundedProMarket();

      await openChaseManagementTab();
      fireEvent.press(
        screen.getByTestId(
          PerpsProMarketViewSelectorsIDs.POSITIONS_TICKER_ONLY,
        ),
      );

      expect(
        screen.getByTestId(PerpsProMarketViewSelectorsIDs.CHASE_EMPTY_STATE),
      ).toHaveTextContent(
        strings('perps.order.chase.empty_filtered', { ticker: 'ETH' }),
      );
      const chaseTab = screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.POSITIONS_PANEL_TAB_CHASE,
      );
      const chaseTabLabels = within(chaseTab).getAllByText(
        strings('perps.order.chase.tab'),
      );
      chaseTabLabels.forEach((label) => expect(label).toBeOnTheScreen());
    },
  );

  itForPlatforms(
    'supports size backspace and retype, then removes limit-price leading zeros',
    async () => {
      renderFundedProMarket();
      const sizeInput = await findSizeInput();

      fireEvent(sizeInput, 'focus');
      fireEvent.changeText(sizeInput, '1');
      await waitFor(() => expect(sizeInput).toHaveProp('value', '1'));
      fireEvent.changeText(sizeInput, '');
      await waitFor(() => expect(sizeInput).toHaveProp('value', ''));
      fireEvent.changeText(sizeInput, '2');

      await waitFor(() => expect(sizeInput).toHaveProp('value', '2'));
      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION,
        ),
      );
      const limitPriceInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(limitPriceInput, '00025');

      await waitFor(() => expect(limitPriceInput).toHaveProp('value', '25'));
    },
  );

  itForPlatforms(
    'shows triggered order types when the remote flag is enabled',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));

      expect(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.BASIC_TAB),
      ).toBeOnTheScreen();
      fireEvent.press(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB),
      );
      for (const testID of triggeredOrderTypeIDs) {
        expect(screen.getByTestId(testID)).toBeOnTheScreen();
      }
    },
  );

  itForPlatforms(
    'keeps Basic orders selectable when Lighter cannot execute enabled triggers',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true, 'lighter');
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
      );

      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).not.toBeOnTheScreen();
      for (const testID of triggeredOrderTypeIDs) {
        expect(screen.queryByTestId(testID)).not.toBeOnTheScreen();
      }
      fireEvent.press(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION),
      );
      expect(await findPriceInput(ids.LIMIT_PRICE_INPUT)).toBeOnTheScreen();
      expect(Engine.context.PerpsController.placeOrder).not.toHaveBeenCalled();
    },
  );

  itForPlatforms(
    'shows only the trigger subset declared by a provider',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true, 'lighter', {
        status: 'ready',
        providerId: 'lighter',
        supportedStrategies: [],
        supportedTriggerOrderTypes: ['stop_market', 'take_profit_limit'],
      });
      await findSizeInput();
      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      const tab = await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
      );
      fireEvent.press(tab);

      expect(
        screen.getByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_LIMIT_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_MARKET_OPTION,
        ),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'shows all four native Lighter trigger types when the provider declares support',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true, 'lighter', {
        status: 'ready',
        providerId: 'lighter',
        supportedStrategies: [],
        supportedTriggerOrderTypes: [
          'stop_market',
          'stop_limit',
          'take_profit_market',
          'take_profit_limit',
        ],
      });
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      );

      for (const testID of triggeredOrderTypeIDs) {
        expect(screen.getByTestId(testID)).toBeOnTheScreen();
      }
      expect(
        Engine.context.PerpsController.getOrderCapabilities,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
      );
      expect(Engine.context.PerpsController.placeOrder).not.toHaveBeenCalled();
    },
  );

  itForPlatforms(
    'keeps Basic orders available while trigger capabilities are pending',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(
        true,
        'hyperliquid',
        new Promise<PerpsOrderCapabilities>(() => undefined),
      );
      await findSizeInput();
      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      expect(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'waits for capabilities before declaring a restored trigger draft unavailable',
    async () => {
      let resolveCapabilities = (_capabilities: PerpsOrderCapabilities): void =>
        undefined;
      const capabilities = new Promise<PerpsOrderCapabilities>((resolve) => {
        resolveCapabilities = resolve;
      });
      renderProMarketWithTriggeredOrdersFlag(
        true,
        'hyperliquid',
        capabilities,
        'stop_market',
      );
      await findSizeInput();
      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);

      fireEvent.changeText(triggerInput, '2600');

      expect(screen.getByTestId(ids.ORDER_TYPE_BUTTON)).toHaveTextContent(
        strings('perps.order.type.stop_market.title'),
      );
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
      expect(
        screen.queryByTestId(`${ids.NOTICE}-trigger-orders-unavailable`),
      ).not.toBeOnTheScreen();
      expect(Engine.context.PerpsController.placeOrder).not.toHaveBeenCalled();

      await act(async () => {
        resolveCapabilities({
          status: 'unavailable',
          providerId: 'hyperliquid',
          reason: 'not_implemented',
        });
        await capabilities;
      });

      expect(
        await screen.findByTestId(`${ids.NOTICE}-trigger-orders-unavailable`),
      ).toHaveTextContent(
        strings('perps.order.validation.trigger_orders_unavailable'),
      );
      expect(triggerInput).toHaveProp('value', formatPerpsInput('2600'));
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
      expect(Engine.context.PerpsController.placeOrder).not.toHaveBeenCalled();
    },
  );

  itForPlatforms(
    'preserves the trigger draft after its rollout is disabled',
    async () => {
      const { store } = renderProMarketWithTriggeredOrdersFlag(true);
      await findSizeInput();
      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
      );
      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '3000');
      const remote =
        store.getState().engine.backgroundState.RemoteFeatureFlagController;
      act(() =>
        syncEngineControllerState(store, 'RemoteFeatureFlagController', {
          ...remote,
          remoteFeatureFlags: {
            ...remote.remoteFeatureFlags,
            perpsProTriggeredOrdersEnabled: {
              enabled: false,
              minimumVersion: '0.0.0',
            },
          },
        }),
      );

      expect(triggerInput).toHaveProp('value', formatPerpsInput('3000'));
      expect(screen.getByTestId(ids.ORDER_TYPE_BUTTON)).toHaveTextContent(
        strings('perps.order.type.stop_market.title'),
      );
      expect(Engine.context.PerpsController.placeOrder).not.toHaveBeenCalled();
      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      expect(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'hides triggered order types when the remote flag is disabled',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(false);
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
      );

      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TABS),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION),
      ).toBeOnTheScreen();
      for (const testID of triggeredOrderTypeIDs) {
        expect(screen.queryByTestId(testID)).not.toBeOnTheScreen();
      }
    },
  );

  itForPlatforms(
    'renders TWAP fields and hides incompatible inputs',
    async () => {
      renderProMarketWithTwapFlag(true);
      const { section, durationValue, randomize } = await openTwapOrderForm();

      expect(section).toBeOnTheScreen();
      expect(durationValue).toHaveTextContent('0h 30m');
      expect(
        screen.queryByTestId(ids.TWAP_DURATION_PICKER),
      ).not.toBeOnTheScreen();
      expect(randomize).not.toBeChecked();
      expect(screen.getByTestId(ids.REDUCE_ONLY)).toBeOnTheScreen();
      expect(screen.queryByTestId(ids.LIMIT_PRICE_INPUT)).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(ids.TRIGGER_PRICE_INPUT),
      ).not.toBeOnTheScreen();
      expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
    },
  );

  itForPlatforms('shows and clears TWAP minimum-size validation', async () => {
    renderProMarketWithTwapFlag(true);
    const { sizeInput } = await openTwapOrderForm();

    fireEvent.changeText(sizeInput, '99');

    await waitFor(() => {
      expect(
        screen.getByTestId(`${ids.NOTICE}-twap-min-size`),
      ).toHaveTextContent(
        strings(
          'perps.pro_order_form.twap.minimum_size',
          PERPS_TWAP_UI_CONFIG.MinimumSizeI18nValues,
        ),
      );
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
    });

    fireEvent.changeText(sizeInput, '100');

    await waitFor(() => {
      expect(
        screen.queryByTestId(`${ids.NOTICE}-twap-min-size`),
      ).not.toBeOnTheScreen();
    });
  });

  itForPlatforms('configures a randomized TWAP duration', async ({ os }) => {
    renderProMarketWithTwapFlag(true);
    const { sizeInput, randomize } = await openTwapOrderForm();
    const picker = await openTwapDurationSheet();
    const selectedDate = createTwapPickerDate(0, 30);

    fireEvent(
      picker,
      'onChange',
      {
        type: 'set',
        nativeEvent: { timestamp: selectedDate.getTime(), utcOffset: 0 },
      },
      selectedDate,
    );
    if (os === 'ios') {
      fireEvent.press(screen.getByTestId(ids.TWAP_DURATION_SHEET_CLOSE));
    }
    fireEvent.changeText(sizeInput, '100');
    fireEvent.press(randomize);

    await waitFor(() => {
      expect(randomize).toBeChecked();
      expect(screen.getByTestId(ids.TWAP_DURATION_VALUE)).toHaveTextContent(
        '0h 30m',
      );
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled();
    });
  });

  itForPlatforms(
    'shows Basic and Advanced tabs when only TWAP is enabled',
    async () => {
      renderProMarketWithTwapFlag(true);
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
      );

      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.BASIC_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB,
        ),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
      );

      expect(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.SCALE_OPTION,
        ),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps the shared Advanced sheet when TWAP is absent and supported Scale is enabled',
    async () => {
      renderProMarketWithScaleFlag(true);
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      const advancedTab = await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
      );
      fireEvent.press(advancedTab);

      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.BASIC_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB),
      ).toBeOnTheScreen();
      expect(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.SCALE_OPTION,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps the shared Basic and Triggered sheet when both advanced flags are off',
    async () => {
      renderProMarketWithScaleFlag(false);
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      await screen.findByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TABS);

      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.BASIC_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TRIGGERED_TAB),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.SCALE_OPTION,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms('hides TWAP when its remote flag is disabled', async () => {
    renderProMarketWithTwapFlag(false);
    await findSizeInput();

    fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
    await screen.findByTestId(
      PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
    );

    expect(
      screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
    ).not.toBeOnTheScreen();
  });

  itForPlatforms(
    'hides TWAP for a provider without TWAP placement support',
    async () => {
      renderProMarketWithTwapFlag(true, 'lighter');
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.MARKET_OPTION,
      );

      expect(
        screen.queryByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsOrderTypeBottomSheetSelectorsIDs.TWAP_OPTION),
      ).not.toBeOnTheScreen();
    },
  );

  itForPlatforms(
    'keeps the size stable while toggling between USD and the asset',
    async () => {
      renderFundedProMarket();
      const sizeInput = await findSizeInput();
      const unitButton = screen.getByTestId(ids.SIZE_UNIT_BUTTON);

      fireEvent.changeText(sizeInput, '100');
      await waitFor(() => expect(sizeInput).toHaveProp('value', '100'));
      fireEvent.press(unitButton);

      await waitFor(() => {
        expect(sizeInput).toHaveProp('value', '0.04');
        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (ETH)',
        );
      });
      fireEvent.press(unitButton);

      await waitFor(() => {
        expect(sizeInput).toHaveProp('value', '100');
        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (USD)',
        );
      });
    },
  );

  itForPlatforms('keeps coin sizing after opening another market', async () => {
    const { store } = renderPerpsProMarketView({
      streamOverrides: {
        account: createFundedAccountForViews('1000'),
        marketData: [
          createEthMarketForViews({ providerId: 'hyperliquid' }),
          createBtcMarketForViews({ providerId: 'hyperliquid' }),
        ],
        prices: {
          ETH: {
            symbol: 'ETH',
            price: '2500',
            markPrice: '2500',
            percentChange24h: '2',
            timestamp: 1,
            isTradable: true,
          },
          BTC: {
            symbol: 'BTC',
            price: '50000',
            markPrice: '50000',
            percentChange24h: '1',
            timestamp: 1,
            isTradable: true,
          },
        },
        positions: [createShortPositionForViews()],
      },
    });
    const unwire = wirePerpsControllerForStore(store);
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');
    await waitFor(() => expect(sizeInput).toHaveProp('value', '100'));
    fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));
    await waitFor(() => {
      expect(sizeInput).toHaveProp('value', '0.04');
      expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
        'Size (ETH)',
      );
    });
    // ETH szDecimals is 2, so a third decimal place is rejected.
    fireEvent.changeText(sizeInput, '0.123');
    expect(sizeInput).toHaveProp('value', '0.04');
    expect(
      (
        store.getState().engine.backgroundState.PerpsController as {
          orderBookPreferences?: { currency?: string };
        }
      ).orderBookPreferences?.currency,
    ).toBe('base');

    const btcRow = await screen.findByTestId(
      getPerpsProPositionRowSelector('BTC'),
    );
    fireEvent.press(within(btcRow).getByText('BTC'));

    await waitFor(() => {
      expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
        'Size (BTC)',
      );
    });
    const nextSizeInput = screen.getByTestId(ids.SIZE_INPUT);
    // BTC szDecimals is 5. A sixth decimal is rejected once market data lands.
    // Stay under the balance cap so the draft is not clamped back to USD.
    await waitFor(() => {
      fireEvent.changeText(nextSizeInput, '0.00123');
      fireEvent.changeText(nextSizeInput, '0.001234');
      expect(nextSizeInput).toHaveProp('value', '0.00123');
    });
    unwire();
  });

  itForPlatforms(
    'opens the size field and order book in the saved coin denomination',
    async () => {
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                orderBookPreferences: { currency: 'base', metric: 'total' },
                proLayoutPreferences: { orderBookExpanded: true },
              },
            },
          },
        },
      });
      await findSizeInput();
      await screen.findByTestId(orderBookValueHeaderId);

      expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
        'Size (ETH)',
      );
      expect(screen.getByTestId(orderBookValueHeaderId)).toHaveTextContent(
        'Total (ETH)',
      );
    },
  );

  itForPlatforms(
    'keeps the size field and order book on the same denomination',
    async () => {
      const mounted = renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                proLayoutPreferences: { orderBookExpanded: true },
              },
            },
          },
        },
      });
      const unwire = wirePerpsControllerForStore(mounted.store);

      try {
        const sizeInput = await findSizeInput();
        await screen.findByTestId(orderBookValueHeaderId);

        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (USD)',
        );
        expect(screen.getByTestId(orderBookValueHeaderId)).toHaveTextContent(
          'Total ($)',
        );

        fireEvent.changeText(sizeInput, '100');
        await waitFor(() => expect(sizeInput).toHaveProp('value', '100'));
        fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));

        await waitFor(() => {
          expect(sizeInput).toHaveProp('value', '0.04');
          expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
            'Size (ETH)',
          );
          expect(screen.getByTestId(orderBookValueHeaderId)).toHaveTextContent(
            'Total (ETH)',
          );
        });

        fireEvent.press(
          screen.getByTestId(
            `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-grouping-trigger`,
          ),
        );
        fireEvent.press(
          await screen.findByTestId(
            `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-config-sheet-currency-usd`,
          ),
        );
        fireEvent.press(
          screen.getByTestId(
            `${PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL}-config-sheet-apply`,
          ),
        );

        await waitFor(() => {
          expect(sizeInput).toHaveProp('value', '100');
          expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
            'Size (USD)',
          );
          expect(screen.getByTestId(orderBookValueHeaderId)).toHaveTextContent(
            'Total ($)',
          );
        });
      } finally {
        unwire();
      }
    },
  );

  itForPlatforms(
    'keeps asset sizing available when Scale ladder prices differ from the market',
    async () => {
      renderProMarketWithScaleFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));
      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (ETH)',
        ),
      );

      await openScaleOrderForm();
      fireEvent.press(screen.getByTestId(`${ids.SCALE_START_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_START_PRICE), '2000');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_END_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_END_PRICE), '2200');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_TOTAL_ORDERS}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_TOTAL_ORDERS), '3');

      await waitFor(() => {
        expect(sizeInput).toHaveProp('value', '0.04');
        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (ETH)',
        );
        expect(screen.getByTestId(ids.SIZE_UNIT_BUTTON)).toBeEnabled();
      });

      fireEvent.press(screen.getByTestId(ids.SIZE_UNIT_BUTTON));

      await waitFor(() => {
        expect(sizeInput).toHaveProp('value', '100');
        expect(screen.getByTestId(ids.SIZE_UNIT_LABEL)).toHaveTextContent(
          'Size (USD)',
        );
      });
    },
  );

  itForPlatforms(
    'clears a fully accepted Lighter Scale draft despite an overall failed result',
    async () => {
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      placeOrder.mockResolvedValueOnce({
        success: false,
        acceptedSize: '0.03',
        acceptedChildren: [
          { state: 'resting', orderId: 'scale-child-1' },
          { state: 'resting', orderId: 'scale-child-2' },
          { state: 'resting', orderId: 'scale-child-3' },
        ],
      });
      const getScalePriceLadder = jest.mocked(
        Engine.context.PerpsController.getScalePriceLadder,
      );
      getScalePriceLadder.mockResolvedValue({
        status: 'ready',
        providerId: 'lighter',
        prices: ['2000', '2100', '2200'],
        sizingPreview: {
          sizes: ['0.01', '0.01', '0.01'],
          totalSize: '0.03',
          totalNotional: '63',
          minimumBaseSize: '0.001',
          minimumQuoteAmount: '10',
          sizeDecimals: 3,
        },
      });
      renderProMarketWithScaleFlag(true, 'lighter');
      const sizeInput = await openScaleOrderForm();
      fireEvent.changeText(sizeInput, '100');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_START_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_START_PRICE), '2000');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_END_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_END_PRICE), '2200');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_TOTAL_ORDERS}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_TOTAL_ORDERS), '3');
      await waitFor(() =>
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled(),
      );

      fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '');
        expect(screen.getByTestId(ids.SCALE_START_PRICE)).toHaveProp(
          'value',
          '',
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
      });
    },
  );

  itForPlatforms(
    'previews slider sizing live and keeps it after drag-end commit',
    async () => {
      renderFundedProMarket();
      await findSizeInput();
      await waitForFeeQuoteToSettle();
      const initialValue = screen.getByTestId(ids.SIZE_INPUT).props.value;

      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 50);

      await waitFor(() => {
        const updatedSizeInput = screen.getByTestId(ids.SIZE_INPUT);
        expect(updatedSizeInput.props.value).not.toBe(initialValue);
        expect(
          Number(normalizePerpsNumericInput(updatedSizeInput.props.value)),
        ).toBeGreaterThan(0);
      });
      const previewValue = screen.getByTestId(ids.SIZE_INPUT).props.value;
      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 50);

      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
          'value',
          previewValue,
        ),
      );
    },
  );

  itForPlatforms(
    'keeps the CTA enabled without loading during live price validation',
    async () => {
      const validateOrder = jest.mocked(
        Engine.context.PerpsController.validateOrder,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      let resolvePendingValidation:
        | ((result: { isValid: boolean }) => void)
        | undefined;
      const pendingValidation = new Promise<{ isValid: boolean }>((resolve) => {
        resolvePendingValidation = resolve;
      });
      validateOrder.mockClear();
      validateOrder.mockResolvedValue({ isValid: true });
      placeOrder.mockClear();

      const { stream } = renderFundedProMarket();
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      fireEvent(sizeInput, 'blur');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      await waitFor(() => expect(placeOrderButton).toBeEnabled());

      validateOrder.mockReturnValue(pendingValidation);
      emitEthPrice(stream);

      // The emitted price re-runs validation through the form's debounce;
      // wait until the pending read is genuinely in flight on the new price
      // before asserting the CTA state, so this case exercises the
      // live-price path and not the already-settled first validation.
      await waitFor(() => expect(validateOrder).toHaveBeenCalledTimes(2));

      await waitFor(() => {
        expect(placeOrderButton).toBeOnTheScreen();
        expect(placeOrderButton).toBeEnabled();
        expect(placeOrderButton.props.accessibilityState).toEqual(
          expect.objectContaining({ disabled: false }),
        );
        expect(placeOrderButton.props.accessibilityState).not.toEqual(
          expect.objectContaining({ busy: true }),
        );
      });
      expect(placeOrder).not.toHaveBeenCalled();

      await act(async () => {
        resolvePendingValidation?.({ isValid: true });
        await pendingValidation;
      });
      validateOrder.mockResolvedValue({ isValid: true });

      await waitFor(() => {
        expect(placeOrderButton).toBeEnabled();
      });
    },
  );

  itForPlatforms(
    'blocks reduce-only orders when there is no open position',
    async () => {
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
          positions: [],
          orders: [],
        },
      });
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));

      await waitFor(() => {
        expect(
          screen.getByTestId(`${ids.NOTICE}-reduce-only`),
        ).toHaveTextContent(
          strings('perps.order.validation.reduce_only_no_position'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
        expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '');
      });

      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 50);
      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 50);

      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', ''),
      );
    },
  );

  itForPlatforms(
    'blocks reduce-only orders that match the open position direction',
    async () => {
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
          positions: [createLongPositionForViews()],
          orders: [],
        },
      });
      await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));

      await waitFor(() => {
        expect(
          screen.getByTestId(`${ids.NOTICE}-reduce-only`),
        ).toHaveTextContent(
          strings('perps.order.validation.reduce_only_wrong_side'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
        expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '');
      });

      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 50);
      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 50);

      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', ''),
      );
    },
  );

  itForPlatforms(
    'blocks reduce-only orders when size exceeds the open position',
    async () => {
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('100000'),
          positions: [createLongPositionForViews({ size: '-1' })],
          orders: [],
        },
      });
      const sizeInput = await findSizeInput();

      fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));
      fireEvent.changeText(sizeInput, '3000');

      await waitFor(() => {
        expect(
          screen.getByTestId(`${ids.NOTICE}-reduce-only`),
        ).toHaveTextContent(
          strings('perps.order.validation.reduce_only_too_large'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
        expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
        expect(sizeInput).toHaveProp('value', formatPerpsInput('3000'));
      });
    },
  );

  itForPlatforms(
    'sets the size slider max to the open position when Reduce Only is selected',
    async () => {
      renderPerpsProMarketView({
        streamOverrides: {
          account: createFundedAccountForViews('100'),
          positions: [createLongPositionForViews({ size: '-1' })],
          orders: [],
        },
      });
      await findSizeInput();
      await waitForFeeQuoteToSettle();
      const slider = screen.getByTestId(ids.SIZE_SLIDER);

      fireEvent(slider, 'valueChange', 2500);
      fireEvent(slider, 'dragEnd', 2500);

      await waitFor(() => {
        const marginCappedAmount = Number(
          normalizePerpsNumericInput(
            screen.getByTestId(ids.SIZE_INPUT).props.value,
          ),
        );
        expect(marginCappedAmount).toBeGreaterThan(0);
        expect(marginCappedAmount).toBeLessThan(2500);
      });

      fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));

      await waitFor(() => {
        expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
      });

      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 2500);
      fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 2500);

      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
          'value',
          formatPerpsInput('2500'),
        ),
      );
    },
  );

  itForPlatforms(
    'warns about an invalid stop-market price on blur without blocking it',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      expect(screen.queryByTestId(ids.LIMIT_PRICE_INPUT)).not.toBeOnTheScreen();
      expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen();
      fireEvent.changeText(triggerInput, '1000');

      // Mid-typing, the form stays quiet rather than judging a half-entered price.
      await waitFor(() => {
        expect(
          screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
        ).not.toBeOnTheScreen();
      });

      fireEvent(triggerInput, 'blur');

      // A stop on the wrong side of mid is advice, not a blocker: the user is
      // told about it and can still place the order.
      await waitFor(() => {
        expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
          strings('perps.order.validation.trigger_must_be_above_mid'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled();
      });
    },
  );

  itForPlatforms(
    'warns about a long take-market trigger above mid without blocking it',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_MARKET_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '3000');
      fireEvent(triggerInput, 'blur');

      await waitFor(() => {
        expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
          strings('perps.order.validation.trigger_must_be_below_mid'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled();
      });
    },
  );

  itForPlatforms(
    'warns about a short stop-limit trigger above mid without blocking it',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '3000');
      fireEvent.changeText(limitInput, '2950');
      fireEvent(limitInput, 'blur');

      expect(
        screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
      ).not.toBeOnTheScreen();

      fireEvent(triggerInput, 'blur');

      await waitFor(() => {
        expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
          strings('perps.order.validation.trigger_must_be_below_mid'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled();
      });
    },
  );

  itForPlatforms(
    'warns about a short take-limit trigger below mid without blocking it',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_LIMIT_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '1000');
      fireEvent.changeText(limitInput, '950');
      fireEvent(limitInput, 'blur');

      expect(
        screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
      ).not.toBeOnTheScreen();

      fireEvent(triggerInput, 'blur');

      await waitFor(() => {
        expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
          strings('perps.order.validation.trigger_must_be_above_mid'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled();
      });
    },
  );

  itForPlatforms('defers required trigger guidance until blur', async () => {
    renderProMarketWithTriggeredOrdersFlag(true);
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');

    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
    );

    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);

    await waitFor(() => {
      expect(
        screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
      ).not.toBeOnTheScreen();
      expect(placeOrderButton).toBeDisabled();
    });

    fireEvent(triggerInput, 'blur');

    await waitFor(() => {
      expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
        strings('perps.order.validation.please_set_a_trigger_price'),
      );
      expect(placeOrderButton).toBeDisabled();
    });
  });

  itForPlatforms(
    'blocks an empty ordinary limit price before showing blur guidance',
    async () => {
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION,
        ),
      );

      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      expect(
        screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
      ).not.toBeOnTheScreen();
      expect(placeOrderButton).toBeDisabled();

      fireEvent(limitInput, 'blur');

      await waitFor(() => {
        expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
          strings('perps.order.validation.limit_price_required'),
        );
        expect(placeOrderButton).toBeDisabled();
      });
    },
  );

  itForPlatforms('defers required limit guidance until blur', async () => {
    renderProMarketWithTriggeredOrdersFlag(true);
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');

    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
    );

    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
    fireEvent.changeText(triggerInput, '2600');

    await waitFor(() => {
      expect(
        screen.queryByTestId(ids.PRICE_CARD_MESSAGE),
      ).not.toBeOnTheScreen();
      expect(placeOrderButton).toBeDisabled();
    });

    fireEvent(limitInput, 'blur');

    await waitFor(() => {
      expect(screen.getByTestId(ids.PRICE_CARD_MESSAGE)).toHaveTextContent(
        strings('perps.order.validation.limit_price_required'),
      );
      expect(placeOrderButton).toBeDisabled();
    });
  });

  itForPlatforms(
    'submits a stop-limit order with triggerPrice and limit price',
    async () => {
      const validateOrder = jest.mocked(
        Engine.context.PerpsController.validateOrder,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      validateOrder.mockClear();
      placeOrder.mockClear();
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '2600');
      fireEvent(triggerInput, 'blur');
      fireEvent.changeText(limitInput, '2650');
      fireEvent(limitInput, 'blur');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      let finalValidation: Promise<unknown> | undefined;
      await waitFor(() => {
        const validationCallIndex = validateOrder.mock.calls.findIndex(
          ([params]) =>
            params.orderType === 'stop_limit' &&
            params.triggerPrice === '2600' &&
            params.price === '2650',
        );
        expect(validationCallIndex).toBeGreaterThanOrEqual(0);
        finalValidation = validateOrder.mock.results[validationCallIndex]
          ?.value as Promise<unknown>;
      });
      await act(async () => {
        await finalValidation;
      });
      await waitFor(() => {
        expect(placeOrderButton).not.toBeDisabled();
      });
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'stop_limit',
            triggerPrice: '2600',
            price: '2650',
          }),
        );
      });
      expect(placeOrder.mock.calls[0][0]).not.toHaveProperty('takeProfitPrice');
    },
  );

  itForPlatforms(
    'shows the final validation error and skips trigger-limit execution',
    async () => {
      const validateOrder = jest.mocked(
        Engine.context.PerpsController.validateOrder,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      validateOrder.mockClear();
      validateOrder.mockResolvedValue({ isValid: true });
      placeOrder.mockClear();

      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '2600');
      fireEvent(triggerInput, 'blur');
      fireEvent.changeText(limitInput, '2650');
      fireEvent(limitInput, 'blur');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      await waitFor(() => expect(placeOrderButton).toBeEnabled());

      await waitFor(() => {
        const validationCallIndex = validateOrder.mock.calls.findIndex(
          ([params]) =>
            params.orderType === 'stop_limit' &&
            params.triggerPrice === '2600' &&
            params.price === '2650',
        );
        expect(validationCallIndex).toBeGreaterThanOrEqual(0);
      });
      const validationCallIndex = validateOrder.mock.calls.findIndex(
        ([params]) =>
          params.orderType === 'stop_limit' &&
          params.triggerPrice === '2600' &&
          params.price === '2650',
      );
      await act(async () => {
        await validateOrder.mock.results[validationCallIndex]?.value;
      });

      const unclassifiedValidationError = 'Final validation failed';
      validateOrder.mockResolvedValueOnce({
        isValid: false,
        error: unclassifiedValidationError,
      });
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(
          screen.getByTestId(`${ids.NOTICE}-validation-0`),
        ).toHaveTextContent(strings('perps.order.validation.failed'));
        expect(screen.queryByText(unclassifiedValidationError)).toBeNull();
        expect(placeOrder).not.toHaveBeenCalled();
        expect(placeOrderButton).toBeDisabled();
      });
    },
  );

  itForPlatforms('submits a stop-market order with triggerPrice', async () => {
    const validateOrder = jest.mocked(
      Engine.context.PerpsController.validateOrder,
    );
    const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
    validateOrder.mockClear();
    placeOrder.mockClear();
    renderProMarketWithTriggeredOrdersFlag(true);
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');

    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
    );

    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    fireEvent.changeText(triggerInput, '2600');
    fireEvent(triggerInput, 'blur');

    const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
    let finalValidation: Promise<unknown> | undefined;
    await waitFor(() => {
      const idx = validateOrder.mock.calls.findIndex(
        ([params]) =>
          params.orderType === 'stop_market' && params.triggerPrice === '2600',
      );
      expect(idx).toBeGreaterThanOrEqual(0);
      finalValidation = validateOrder.mock.results[idx]
        ?.value as Promise<unknown>;
    });
    await act(async () => {
      await finalValidation;
    });
    await waitFor(() => expect(placeOrderButton).not.toBeDisabled());
    fireEvent.press(placeOrderButton);

    await waitFor(() => {
      expect(placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH',
          orderType: 'stop_market',
          triggerPrice: '2600',
        }),
      );
    });
    expect(placeOrder.mock.calls[0][0]).not.toHaveProperty('price');
  });

  itForPlatforms(
    'submits a take-profit-limit order with triggerPrice and limit price',
    async () => {
      const validateOrder = jest.mocked(
        Engine.context.PerpsController.validateOrder,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      validateOrder.mockClear();
      placeOrder.mockClear();
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_LIMIT_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '2600');
      fireEvent(triggerInput, 'blur');
      fireEvent.changeText(limitInput, '2650');
      fireEvent(limitInput, 'blur');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      let finalValidation: Promise<unknown> | undefined;
      await waitFor(() => {
        const idx = validateOrder.mock.calls.findIndex(
          ([params]) =>
            params.orderType === 'take_profit_limit' &&
            params.triggerPrice === '2600' &&
            params.price === '2650',
        );
        expect(idx).toBeGreaterThanOrEqual(0);
        finalValidation = validateOrder.mock.results[idx]
          ?.value as Promise<unknown>;
      });
      await act(async () => {
        await finalValidation;
      });
      await waitFor(() => expect(placeOrderButton).not.toBeDisabled());
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'take_profit_limit',
            triggerPrice: '2600',
            price: '2650',
          }),
        );
      });
    },
  );

  itForPlatforms(
    'submits a take-profit-market order with triggerPrice',
    async () => {
      const validateOrder = jest.mocked(
        Engine.context.PerpsController.validateOrder,
      );
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      validateOrder.mockClear();
      placeOrder.mockClear();
      renderProMarketWithTriggeredOrdersFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');

      await selectTriggeredOrderType(
        PerpsOrderTypeBottomSheetSelectorsIDs.TAKE_PROFIT_MARKET_OPTION,
      );

      const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
      fireEvent.changeText(triggerInput, '2000');
      fireEvent(triggerInput, 'blur');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      let finalValidation: Promise<unknown> | undefined;
      await waitFor(() => {
        const idx = validateOrder.mock.calls.findIndex(
          ([params]) =>
            params.orderType === 'take_profit_market' &&
            params.triggerPrice === '2000',
        );
        expect(idx).toBeGreaterThanOrEqual(0);
        finalValidation = validateOrder.mock.results[idx]
          ?.value as Promise<unknown>;
      });
      await act(async () => {
        await finalValidation;
      });
      await waitFor(() => expect(placeOrderButton).not.toBeDisabled());
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'take_profit_market',
            triggerPrice: '2000',
          }),
        );
      });
      expect(placeOrder.mock.calls[0][0]).not.toHaveProperty('price');
    },
  );

  itForPlatforms(
    'submits a TWAP order with default 30-minute duration',
    async () => {
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      placeOrder.mockClear();
      renderProMarketWithTwapFlag(true);
      const { sizeInput } = await openTwapOrderForm();

      fireEvent.changeText(sizeInput, '100');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      await waitFor(() => expect(placeOrderButton).not.toBeDisabled());
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'twap',
            twapDuration: 30,
            twapRandomize: false,
          }),
        );
      });
    },
  );

  itForPlatforms(
    'shows an invalid-range notice when Scale start price exceeds end price',
    async () => {
      renderProMarketWithScaleFlag(true);
      await findSizeInput();
      await waitFor(() =>
        expect(
          Engine.context.PerpsController.getOrderCapabilities,
        ).toHaveBeenCalled(),
      );
      await act(async () => Promise.resolve());

      await openScaleOrderForm();

      fireEvent.press(screen.getByTestId(`${ids.SCALE_START_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_START_PRICE), '2600');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_END_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_END_PRICE), '2200');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_TOTAL_ORDERS}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_TOTAL_ORDERS), '3');

      await waitFor(() => {
        expect(screen.getByTestId(`${ids.NOTICE}-scale`)).toHaveTextContent(
          strings('perps.pro_order_form.scale.validation.invalid_range'),
        );
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
      });
    },
  );

  itForPlatforms(
    'submits a Scale order with a valid price ladder',
    async () => {
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      placeOrder.mockClear();
      renderProMarketWithScaleFlag(true);
      const sizeInput = await findSizeInput();
      fireEvent.changeText(sizeInput, '100');
      await waitFor(() =>
        expect(
          Engine.context.PerpsController.getOrderCapabilities,
        ).toHaveBeenCalled(),
      );
      await act(async () => Promise.resolve());

      await openScaleOrderForm();

      fireEvent.press(screen.getByTestId(`${ids.SCALE_START_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_START_PRICE), '2200');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_END_PRICE}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_END_PRICE), '2600');
      fireEvent.press(screen.getByTestId(`${ids.SCALE_TOTAL_ORDERS}-field`));
      fireEvent.changeText(screen.getByTestId(ids.SCALE_TOTAL_ORDERS), '3');

      const placeOrderButton = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      await waitFor(() => expect(placeOrderButton).not.toBeDisabled());
      fireEvent.press(placeOrderButton);

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            orderType: 'scale',
            scaleMinPrice: '2200',
            scaleMaxPrice: '2600',
            scaleNumOrders: 3,
            scaleSkew: 1,
          }),
        );
      });
    },
  );

  itForPlatforms(
    'shows a max-distance error when Chase max distance is zero',
    async () => {
      jest
        .mocked(Engine.context.PerpsController.getOrderCapabilities)
        .mockResolvedValue({
          status: 'ready',
          providerId: 'hyperliquid',
          supportedStrategies: ['chase'],
          supportedTriggerOrderTypes: [
            'stop_market',
            'stop_limit',
            'take_profit_market',
            'take_profit_limit',
          ],
        });
      renderPerpsProMarketView({
        streamOverrides: { account: createFundedAccountForViews('1000') },
        overrides: {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsProModeEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  perpsMobileChase: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
      });

      const sizeInput = await findSizeInput();
      await waitFor(() =>
        expect(
          Engine.context.PerpsController.getOrderCapabilities,
        ).toHaveBeenCalled(),
      );
      await act(async () => Promise.resolve());
      fireEvent.changeText(sizeInput, '30');

      fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.ADVANCED_TAB,
        ),
      );
      fireEvent.press(
        await screen.findByTestId(
          PerpsOrderTypeBottomSheetSelectorsIDs.CHASE_OPTION,
        ),
      );

      expect(await screen.findByTestId(ids.CHASE_FORM)).toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(`${ids.CHASE_MAX_DISTANCE_INPUT}-field`),
      );
      fireEvent.changeText(
        screen.getByTestId(ids.CHASE_MAX_DISTANCE_INPUT),
        '0',
      );

      await waitFor(() => {
        expect(
          screen.getByTestId(`${ids.NOTICE}-chase-max-distance`),
        ).toBeOnTheScreen();
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeDisabled();
      });
    },
  );

  itForPlatforms(
    'fills a focused Scale start price from an order-book tap without switching type',
    async () => {
      const bookSpy = deliverProOrderBook('2400');
      try {
        const { store } = renderProMarketWithScaleFlag(true);
        showOrderBook(store);
        await openScaleOrderForm();
        fireEvent(screen.getByTestId(ids.SCALE_START_PRICE), 'focus');

        fireEvent.press(await pressTopBid());

        await waitFor(() => {
          expect(screen.getByTestId(ids.SCALE_START_PRICE)).toHaveProp(
            'value',
            formatPerpsInput('2400'),
          );
          expect(screen.getByTestId(ids.ORDER_TYPE_BUTTON)).toHaveTextContent(
            strings('perps.order.type.scale.title'),
          );
        });
      } finally {
        bookSpy.mockRestore();
      }
    },
  );

  itForPlatforms(
    'fills a focused Chase percent distance from an order-book tap',
    async () => {
      const bookSpy = deliverProOrderBook('2550');
      try {
        const { store } = renderChaseProMarket();
        showOrderBook(store);
        await openChaseOrderForm();
        fireEvent.press(screen.getByTestId(ids.CHASE_MAX_DISTANCE_UNIT));
        fireEvent(screen.getByTestId(ids.CHASE_MAX_DISTANCE_INPUT), 'focus');

        fireEvent.press(await pressTopBid());

        await waitFor(() => {
          expect(screen.getByTestId(ids.CHASE_MAX_DISTANCE_INPUT)).toHaveProp(
            'value',
            formatPerpsInput('2'),
          );
          expect(screen.getByTestId(ids.ORDER_TYPE_BUTTON)).toHaveTextContent(
            `${strings('perps.order.type.chase.title')}$2,500`,
          );
        });
      } finally {
        bookSpy.mockRestore();
      }
    },
  );

  itForPlatforms(
    'fills a focused stop-limit trigger from an order-book tap and leaves the limit price',
    async () => {
      const bookSpy = deliverProOrderBook('2490');
      try {
        const { store } = renderProMarketWithTriggeredOrdersFlag(true);
        showOrderBook(store);
        await findSizeInput();
        await selectTriggeredOrderType(
          PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
        );
        const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
        const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
        fireEvent.changeText(limitInput, '2400');
        fireEvent(triggerInput, 'focus');

        fireEvent.press(await pressTopBid());

        await waitFor(() => {
          expect(triggerInput).toHaveProp('value', formatPerpsInput('2490'));
          expect(limitInput).toHaveProp('value', formatPerpsInput('2400'));
          expect(screen.getByTestId(ids.ORDER_TYPE_BUTTON)).toHaveTextContent(
            strings('perps.order.type.stop_limit.title'),
          );
        });
      } finally {
        bookSpy.mockRestore();
      }
    },
  );
});

describe('PerpsProMarketView header actions', () => {
  it('shows Pro header actions including wallet, watchlist, and mode toggle', async () => {
    renderPerpsProMarketView();

    expect(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.HEADER_BACK_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsProMarketViewSelectorsIDs.HEADER_MARKET_LIST_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_FAVORITE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsModeToggleSelectorsIDs.PRO_SEGMENT),
    ).toBeOnTheScreen();

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON),
    );

    expect(
      await screen.findByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });

  it('badges the wallet button from a critical cross margin ratio and opens the balance sheet', async () => {
    renderPerpsProMarketView({
      crossMarginEnabled: true,
      streamOverrides: {
        account: createCrossMarginAccountForViews({
          maintenanceMargin: '800',
          marginUsed: '800',
          notional: '2000',
        }),
      },
    });

    const walletButton = await screen.findByTestId(
      PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON,
    );

    expect(walletButton).toHaveProp(
      'accessibilityLabel',
      `${strings('perps.market_details.wallet')}, ${strings(
        'perps.crossMarginSummary.account_ratio',
      )}`,
    );
    expect(
      screen.getByTestId(
        `${PerpsProMarketViewSelectorsIDs.HEADER_WALLET_BUTTON}-risk-badge`,
        { includeHiddenElements: true },
      ),
    ).toBeOnTheScreen();

    fireEvent.press(walletButton);

    expect(
      await screen.findByTestId(PerpsBalanceBottomSheetSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
  });
});

describe('Pro market order liquidity', () => {
  it.each([true, false])(
    'checks the exact fractional MAX close with shallow=%s and recovers when depth returns',
    async (shallow) => {
      const getMarkets = jest.mocked(Engine.context.PerpsController.getMarkets);
      const originalImplementation = getMarkets.getMockImplementation();
      getMarkets.mockResolvedValue([
        { name: 'ETH', szDecimals: 3, maxLeverage: 50, marginTableId: 1 },
      ]);
      try {
        const level = (price: number, size: number): OrderBookLevel => ({
          price: String(price),
          size: String(size),
          total: String(size),
          notional: String(price * size),
          totalNotional: String(price * size),
        });
        const makeBook = (bids: OrderBookLevel[]): OrderBookData => ({
          midPrice: '100',
          asks: [],
          bids,
          spread: '0',
          spreadPercentage: '0',
          lastUpdated: Date.now(),
          maxTotal: '1',
        });
        const blockedBook = makeBook(
          shallow ? [level(100, 0.5)] : [level(100, 0.5), level(96, 0.009)],
        );
        let deliver: ((book: OrderBookData) => void) | undefined;
        jest
          .mocked(Engine.context.PerpsController.subscribeToOrderBook)
          .mockImplementation(({ callback }) => {
            deliver = callback;
            callback(blockedBook);
            return () => undefined;
          });
        const market = {
          ...createEthMarketForViews({ price: '$100.00' }),
          providerId: 'hyperliquid' as const,
          szDecimals: 3,
        };
        const placeOrder = jest.mocked(
          Engine.context.PerpsController.placeOrder,
        );
        renderPerpsProMarketView({
          initialParams: { market },
          streamOverrides: {
            account: createFundedAccountForViews('1000'),
            marketData: [market],
            positions: [
              createLongPositionForViews({
                size: '0.509',
                entryPrice: '100',
                positionValue: '50.9',
                marginUsed: '10',
                liquidationPrice: '50',
              }),
            ],
            orders: [],
            prices: {
              ETH: {
                symbol: 'ETH',
                price: '100',
                markPrice: '100',
                percentChange24h: '0',
                timestamp: Date.now(),
                isTradable: true,
              },
            },
          },
        });
        await findSizeInput();
        fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));
        fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));
        await waitFor(() =>
          expect(screen.queryByTestId(ids.TPSL)).not.toBeOnTheScreen(),
        );
        fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 100);
        fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 100);

        const message = strings(
          shallow
            ? 'perps.slippage.insufficient_depth'
            : 'perps.slippage.cannot_fill',
        );
        expect(await screen.findByText(message)).toBeOnTheScreen();
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '50');
        const submit = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
        expect(submit).toBeDisabled();
        fireEvent.press(submit);
        expect(placeOrder).not.toHaveBeenCalled();

        await act(async () => {
          deliver?.(makeBook([level(100, 0.509)]));
        });
        await waitFor(() =>
          expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled(),
        );
        expect(screen.queryByText(message)).not.toBeOnTheScreen();
        await act(async () => {
          fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));
        });
        await waitFor(() =>
          expect(placeOrder).toHaveBeenCalledWith(
            expect.objectContaining({
              symbol: 'ETH',
              size: '0.509',
              reduceOnly: true,
              isBuy: false,
              isFullClose: true,
            }),
          ),
        );
        expect(placeOrder.mock.calls[0][0]).not.toHaveProperty('usdAmount');
      } finally {
        if (originalImplementation) {
          getMarkets.mockImplementation(originalImplementation);
        }
      }
    },
  );

  it.each([true, false, null])(
    'blocks shallow=%s and submits after visible depth recovers',
    async (shallow) => {
      const level = (price: number, size: number): OrderBookLevel => ({
        price: String(price),
        size: String(size),
        total: String(size),
        notional: String(price * size),
        totalNotional: String(price * size),
      });
      const makeBook = (asks: OrderBookLevel[]): OrderBookData => ({
        midPrice: '2500',
        asks,
        bids: [],
        spread: '0',
        spreadPercentage: '0',
        lastUpdated: Date.now(),
        maxTotal: '1',
      });
      const blockedBook = makeBook(
        shallow ? [level(2500, 0.001)] : [level(2500, 0.039), level(2600, 1)],
      );
      let deliver: ((book: OrderBookData) => void) | undefined;
      jest
        .mocked(Engine.context.PerpsController.subscribeToOrderBook)
        .mockImplementation(({ callback, onError }) => {
          deliver = callback;
          if (shallow === null) {
            onError?.(new Error('order book unavailable'));
          } else {
            callback(blockedBook);
          }
          return () => undefined;
        });
      const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
      renderFundedProMarket();
      const input = await findSizeInput();

      fireEvent.changeText(input, '100');
      const message = strings(
        shallow !== false
          ? 'perps.slippage.insufficient_depth'
          : 'perps.slippage.cannot_fill',
      );
      expect(await screen.findByText(message)).toBeOnTheScreen();
      const submit = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
      expect(submit).toBeDisabled();
      fireEvent.press(submit);
      expect(placeOrder).not.toHaveBeenCalled();

      await act(async () => {
        deliver?.(makeBook([level(2500, 1)]));
      });
      await waitFor(() =>
        expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).not.toBeDisabled(),
      );
      expect(screen.queryByText(message)).not.toBeOnTheScreen();
      await act(async () => {
        fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));
      });
      await waitFor(() =>
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            isBuy: true,
            orderType: 'market',
            usdAmount: '100',
          }),
        ),
      );
    },
  );

  it('keeps a limit order unblocked when the order book is unavailable', async () => {
    jest
      .mocked(Engine.context.PerpsController.subscribeToOrderBook)
      .mockImplementation(({ onError }) => {
        onError?.(new Error('order book unavailable'));
        return () => undefined;
      });
    const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
    renderFundedProMarket();
    fireEvent.changeText(await findSizeInput(), '100');
    const message = strings('perps.slippage.insufficient_depth');
    expect(await screen.findByText(message)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
    fireEvent.press(
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION,
      ),
    );
    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    fireEvent.changeText(limitInput, '2500');
    fireEvent(limitInput, 'blur');

    await waitFor(() =>
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).not.toBeDisabled(),
    );
    expect(screen.queryByText(message)).not.toBeOnTheScreen();
    await act(async () => {
      fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));
    });
    await waitFor(() =>
      expect(placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH',
          orderType: 'limit',
          price: '2500',
        }),
      ),
    );
  });

  it('keeps a market order enabled while the order book subscription is pending', async () => {
    renderFundedProMarket();
    fireEvent.changeText(await findSizeInput(), '100');

    await waitFor(() =>
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).not.toBeDisabled(),
    );
    expect(
      Engine.context.PerpsController.subscribeToOrderBook,
    ).toHaveBeenCalled();
    expect(
      screen.queryByText(strings('perps.slippage.insufficient_depth')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.slippage.cannot_fill')),
    ).not.toBeOnTheScreen();
  });
});

describe('Pro order book size on click', () => {
  const panelId = PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL;
  const bidRowId = `${panelId}-bid-row-0`;
  const settingsApplyId = `${panelId}-config-sheet-apply`;
  const ladderLevel = (price: string, size: string): OrderBookLevel => ({
    price,
    size,
    total: size,
    notional: String(Number(price) * Number(size)),
    totalNotional: String(Number(price) * Number(size)),
  });
  let ladderSpy: jest.SpyInstance | undefined;
  let unwireController: (() => void) | undefined;

  beforeEach(() => {
    // Hyperliquid reports its $10 order minimum through order capabilities.
    jest
      .mocked(Engine.context.PerpsController.getOrderCapabilities)
      .mockResolvedValue({
        status: 'ready',
        providerId: 'hyperliquid',
        supportedStrategies: [],
        orderLimits: { sizeDecimals: 4, minOrderNotionalUsd: 10 },
      });
  });

  // The ladder streams on its own Hyperliquid socket, not the Engine. Serving
  // it at that socket wrapper is the transport boundary, like nock for HTTP.
  const serveLadder = (
    bid: OrderBookLevel,
    midPrice = '2500',
    ask?: OrderBookLevel,
  ) => {
    ladderSpy = jest
      .spyOn(AggregatedOrderBookConnection.prototype, 'subscribe')
      .mockImplementation(({ callback, onStatusChange }) => {
        onStatusChange?.('connected');
        callback({
          bids: [bid],
          asks: ask ? [ask] : [],
          midPrice,
          spread: '0',
          spreadPercentage: '0',
          lastUpdated: Date.now(),
          maxTotal: bid.size,
        });
        return () => undefined;
      });
  };

  const renderProBook = (currency: 'usd' | 'base' = 'usd') =>
    renderPerpsProMarketView({
      streamOverrides: { account: createFundedAccountForViews('1000') },
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              orderBookPreferences: { currency, metric: 'size' },
              proLayoutPreferences: { orderBookExpanded: true },
            },
          },
        },
      },
    });

  const turnOnSizeOnClick = async () => {
    fireEvent.press(await screen.findByTestId(`${panelId}-grouping-trigger`));
    fireEvent(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_SIZE_ON_CLICK_SWITCH,
      ),
      'valueChange',
      true,
    );
    fireEvent.press(screen.getByTestId(settingsApplyId));
    await waitFor(() =>
      expect(screen.queryByTestId(settingsApplyId)).not.toBeOnTheScreen(),
    );
  };

  const tapBid = async () =>
    fireEvent.press(await screen.findByTestId(bidRowId));

  const placeAndReadOrder = async () => {
    const placeOrder = jest.mocked(Engine.context.PerpsController.placeOrder);
    await waitFor(() =>
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled(),
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));
    });
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1));
    return placeOrder.mock.calls[0][0];
  };

  afterEach(() => {
    ladderSpy?.mockRestore();
    ladderSpy = undefined;
    unwireController?.();
    unwireController = undefined;
  });

  it('reformats the live ladder when a new grouping is applied', async () => {
    serveLadder(
      ladderLevel('2430', '0.29'),
      '2500',
      ladderLevel('2570', '0.3'),
    );
    renderProBook();
    const bidPriceId = `${panelId}-bid-row-0-price`;
    const askPriceId = `${panelId}-ask-row-0-price`;
    await waitFor(() =>
      expect(screen.getByTestId(bidPriceId)).toHaveTextContent('$2,430'),
    );

    fireEvent.press(await screen.findByTestId(`${panelId}-grouping-trigger`));
    fireEvent.press(
      await screen.findByTestId(`${panelId}-config-sheet-grouping-100`),
    );
    fireEvent.press(screen.getByTestId(settingsApplyId));

    // Core's ladder format for a 100 step on a $2.5K mid.
    await waitFor(() =>
      expect(screen.getByTestId(bidPriceId)).toHaveTextContent('$2.4K'),
    );
    expect(screen.getByTestId(askPriceId)).toHaveTextContent('$2.6K');
  });

  it('fills only the price while size on click is off', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    const sizeBefore = (await findSizeInput()).props.value;

    await tapBid();

    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    await waitFor(() =>
      expect(limitInput).toHaveProp('value', formatPerpsInput('2490')),
    );
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', sizeBefore);
  });

  it('fills the row price and size and places exactly the row size', async () => {
    // $722.10 at 2,490 would size 0.30 ETH through the USD amount alone.
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    await findSizeInput();
    await turnOnSizeOnClick();

    await tapBid();

    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        formatPerpsInput('722.1'),
      ),
    );
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({
        orderType: 'limit',
        price: '2490',
        size: '0.29',
      }),
    );
    // Providers re-derive the size from a USD amount, so none is sent.
    expect(order).not.toHaveProperty('usdAmount');
  });

  it('shows the row size in coin and places it', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook('base');
    await findSizeInput();
    await turnOnSizeOnClick();

    await tapBid();

    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '0.29'),
    );
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({ price: '2490', size: '0.29' }),
    );
    expect(order).not.toHaveProperty('usdAmount');
  });

  it('fills the trigger price and size of a stop-market order', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    const { store } = renderProMarketWithTriggeredOrdersFlag(true);
    unwireController = wirePerpsControllerForStore(store);
    await findSizeInput();
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );
    await turnOnSizeOnClick();
    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_MARKET_OPTION,
    );

    await tapBid();

    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    await waitFor(() =>
      expect(triggerInput).toHaveProp('value', formatPerpsInput('2490')),
    );
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({
        orderType: 'stop_market',
        triggerPrice: '2490',
        size: '0.29',
      }),
    );
    expect(order).not.toHaveProperty('usdAmount');
  });

  it('fills the limit price and size of a stop-limit order', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    const { store } = renderProMarketWithTriggeredOrdersFlag(true);
    unwireController = wirePerpsControllerForStore(store);
    await findSizeInput();
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );
    await turnOnSizeOnClick();
    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
    );

    await tapBid();
    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    fireEvent.changeText(triggerInput, '2600');
    fireEvent(triggerInput, 'blur');

    expect(await findPriceInput(ids.LIMIT_PRICE_INPUT)).toHaveProp(
      'value',
      formatPerpsInput('2490'),
    );
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({
        orderType: 'stop_limit',
        price: '2490',
        triggerPrice: '2600',
        size: '0.29',
      }),
    );
    expect(order).not.toHaveProperty('usdAmount');
  });

  // A sell stop-limit at 2,400 with its trigger focused takes the 2,490 tap.
  const tapIntoFocusedStopLimitTrigger = async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    const { store } = renderProMarketWithTriggeredOrdersFlag(true);
    unwireController = wirePerpsControllerForStore(store);
    await findSizeInput();
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );
    await turnOnSizeOnClick();
    await selectTriggeredOrderType(
      PerpsOrderTypeBottomSheetSelectorsIDs.STOP_LIMIT_OPTION,
    );
    fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));
    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    fireEvent.changeText(limitInput, '2400');
    fireEvent(limitInput, 'blur');
    const triggerInput = await findPriceInput(ids.TRIGGER_PRICE_INPUT);
    fireEvent(triggerInput, 'focus');

    await tapBid();

    await waitFor(() =>
      expect(triggerInput).toHaveProp('value', formatPerpsInput('2490')),
    );
    expect(limitInput).toHaveProp('value', formatPerpsInput('2400'));
    return triggerInput;
  };

  it('keeps the row size when the tap fills a focused stop-limit trigger', async () => {
    await tapIntoFocusedStopLimitTrigger();

    // $722.10 at the 2,400 limit would size 0.31 ETH through the amount alone.
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({
        orderType: 'stop_limit',
        isBuy: false,
        price: '2400',
        triggerPrice: '2490',
        size: '0.29',
      }),
    );
    expect(order).not.toHaveProperty('usdAmount');
  });

  it('sizes from the amount again once the filled trigger changes', async () => {
    const triggerInput = await tapIntoFocusedStopLimitTrigger();

    fireEvent.changeText(triggerInput, '2480');
    fireEvent(triggerInput, 'blur');

    expect(await placeAndReadOrder()).toEqual(
      expect.objectContaining({
        price: '2400',
        triggerPrice: '2480',
        size: '0.31',
        usdAmount: '722.1',
      }),
    );
  });

  it('keeps the row size when the tap fills a focused Scale start price', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    const { store } = renderProMarketWithScaleFlag(true);
    unwireController = wirePerpsControllerForStore(store);
    await findSizeInput();
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );
    await turnOnSizeOnClick();
    await openScaleOrderForm();
    fireEvent(screen.getByTestId(ids.SCALE_START_PRICE), 'focus');

    await tapBid();

    await waitFor(() =>
      expect(screen.getByTestId(ids.SCALE_START_PRICE)).toHaveProp(
        'value',
        formatPerpsInput('2490'),
      ),
    );
    fireEvent.press(screen.getByTestId(`${ids.SCALE_END_PRICE}-field`));
    fireEvent.changeText(screen.getByTestId(ids.SCALE_END_PRICE), '2990');
    fireEvent.press(screen.getByTestId(`${ids.SCALE_TOTAL_ORDERS}-field`));
    fireEvent.changeText(screen.getByTestId(ids.SCALE_TOTAL_ORDERS), '3');

    // $722.10 over a 2,490 to 2,990 ladder would size 0.27 ETH from the amount.
    expect(await placeAndReadOrder()).toEqual(
      expect.objectContaining({
        orderType: 'scale',
        scaleMinPrice: '2490',
        scaleMaxPrice: '2990',
        scaleNumOrders: 3,
        size: '0.29',
      }),
    );
  });

  it('keeps the row size when the tap fills a focused Chase distance', async () => {
    serveLadder(ladderLevel('2400', '0.29'));
    const { store } = renderChaseProMarket();
    unwireController = wirePerpsControllerForStore(store);
    await findSizeInput();
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_EXPAND_BUTTON,
      ),
    );
    await turnOnSizeOnClick();
    await openChaseOrderForm();
    fireEvent(screen.getByTestId(ids.CHASE_MAX_DISTANCE_INPUT), 'focus');

    await tapBid();

    await waitFor(() =>
      expect(screen.getByTestId(ids.CHASE_MAX_DISTANCE_INPUT)).toHaveProp(
        'value',
        formatPerpsInput('100'),
      ),
    );
    // $696.00 at the 2,500 live price would size 0.28 ETH from the amount.
    const order = await placeAndReadOrder();
    expect(order).toEqual(
      expect.objectContaining({ orderType: 'chase', size: '0.29' }),
    );
    expect(order).not.toHaveProperty('usdAmount');
  });

  // 0.0002 BTC at 49,990 is $9.998, which reads as $10.00 once rounded to cents.
  it.each(['0.0001', '0.0002'])(
    'raises a %s BTC row below the market minimum to that minimum',
    async (rowSize) => {
      const market = {
        ...createBtcMarketForViews(),
        providerId: 'hyperliquid' as const,
        szDecimals: 5,
      };
      serveLadder(ladderLevel('49990', rowSize), '50000');
      renderPerpsProMarketView({
        initialParams: { market },
        streamOverrides: {
          account: createFundedAccountForViews('1000'),
          marketData: [market],
          prices: {
            BTC: {
              symbol: 'BTC',
              price: '50000',
              markPrice: '50000',
              percentChange24h: '0',
              timestamp: Date.now(),
              isTradable: true,
            },
          },
        },
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                proLayoutPreferences: { orderBookExpanded: true },
              },
            },
          },
        },
      });
      await findSizeInput();
      await turnOnSizeOnClick();

      await tapBid();

      await waitFor(() =>
        expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
          'value',
          formatPerpsInput('10'),
        ),
      );
      expect(await placeAndReadOrder()).toEqual(
        expect.objectContaining({ price: '49990', usdAmount: '10' }),
      );
    },
  );

  it('caps a row above the margin limit at the maximum size', async () => {
    // 2 ETH at 2,490 is $4,980, above what $1,000 of margin can open.
    serveLadder(ladderLevel('2490', '2'));
    renderProBook();
    const sizeBefore = (await findSizeInput()).props.value;
    await waitForFeeQuoteToSettle();
    await turnOnSizeOnClick();

    await tapBid();
    let filledSize = sizeBefore;
    await waitFor(() => {
      filledSize = screen.getByTestId(ids.SIZE_INPUT).props.value;
      expect(filledSize).not.toBe(sizeBefore);
    });
    fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 100);
    fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 100);

    // Dragging to MAX at the same price leaves the filled size unchanged.
    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        filledSize,
      ),
    );
    const order = await placeAndReadOrder();
    expect(order).toEqual(expect.objectContaining({ price: '2490' }));
    expect(order.size).not.toBe('2');
  });

  it('sizes from the amount again once the filled price changes', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    await findSizeInput();
    await turnOnSizeOnClick();
    await tapBid();
    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    await waitFor(() =>
      expect(limitInput).toHaveProp('value', formatPerpsInput('2490')),
    );

    fireEvent.changeText(limitInput, '2400');
    fireEvent(limitInput, 'blur');

    // $722.10 at 2,400 covers 0.31 ETH; the row's 0.29 no longer applies.
    expect(await placeAndReadOrder()).toEqual(
      expect.objectContaining({
        price: '2400',
        size: '0.31',
        usdAmount: '722.1',
      }),
    );
  });

  it('sizes from the amount after the size is typed away and back', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    await findSizeInput();
    await turnOnSizeOnClick();
    await tapBid();
    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        formatPerpsInput('722.1'),
      ),
    );

    fireEvent.changeText(screen.getByTestId(ids.SIZE_INPUT), '600');
    fireEvent(screen.getByTestId(ids.SIZE_INPUT), 'blur');
    fireEvent.changeText(screen.getByTestId(ids.SIZE_INPUT), '722.1');
    fireEvent(screen.getByTestId(ids.SIZE_INPUT), 'blur');

    // Typed back to $722.10, the amount sizes the order, not the row's 0.29.
    expect(await placeAndReadOrder()).toEqual(
      expect.objectContaining({
        price: '2490',
        size: '0.30',
        usdAmount: '722.1',
      }),
    );
  });

  it('sizes from the amount after the price is changed away and back', async () => {
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    await findSizeInput();
    await turnOnSizeOnClick();
    await tapBid();
    const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
    await waitFor(() =>
      expect(limitInput).toHaveProp('value', formatPerpsInput('2490')),
    );

    fireEvent.changeText(limitInput, '2400');
    fireEvent(limitInput, 'blur');
    fireEvent.changeText(limitInput, '2490');
    fireEvent(limitInput, 'blur');

    // Back at 2,490, the amount sizes the order, not the row's 0.29.
    expect(await placeAndReadOrder()).toEqual(
      expect.objectContaining({
        price: '2490',
        size: '0.30',
        usdAmount: '722.1',
      }),
    );
  });

  it('sizes a slider preview from the previewed amount after a row fill', async () => {
    const marginText = () =>
      within(screen.getByTestId(ids.SUMMARY_MARGIN)).getByText(/^\$/).props
        .children;
    serveLadder(ladderLevel('2490', '0.29'));
    renderProBook();
    await findSizeInput();
    await turnOnSizeOnClick();
    await tapBid();
    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        formatPerpsInput('722.1'),
      ),
    );
    // The fill makes the order a maker; the max waits for that quote.
    await waitForFeeQuoteToSettle();
    const filledMargin = marginText();

    fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'valueChange', 50);

    let previewSize = '';
    let previewMargin = filledMargin;
    await waitFor(() => {
      previewSize = screen.getByTestId(ids.SIZE_INPUT).props.value;
      previewMargin = marginText();
      expect(previewSize).not.toBe(formatPerpsInput('722.1'));
      expect(previewMargin).not.toBe(filledMargin);
    });
    fireEvent(screen.getByTestId(ids.SIZE_SLIDER), 'dragEnd', 50);

    // The preview already showed the size and margin the release commits.
    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        previewSize,
      ),
    );
    expect(marginText()).toBe(previewMargin);
  });

  it('fills only the price when the row price is missing', async () => {
    serveLadder(ladderLevel('', '1.5'));
    renderProBook();
    const sizeBefore = (await findSizeInput()).props.value;
    await turnOnSizeOnClick();

    await tapBid();

    expect(await findPriceInput(ids.LIMIT_PRICE_INPUT)).toHaveProp('value', '');
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', sizeBefore);
  });

  it.each(['', 'abc', '0'])(
    'fills only the price when the row size is %p',
    async (size) => {
      serveLadder(ladderLevel('2490', size));
      renderProBook();
      const sizeBefore = (await findSizeInput()).props.value;
      await turnOnSizeOnClick();

      await tapBid();

      const limitInput = await findPriceInput(ids.LIMIT_PRICE_INPUT);
      await waitFor(() =>
        expect(limitInput).toHaveProp('value', formatPerpsInput('2490')),
      );
      expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp(
        'value',
        sizeBefore,
      );
    },
  );
});

describe('Pro market Lighter limit order take profit and stop loss', () => {
  it('blocks a limit order with both TP and SL on a providerless market while Lighter is active', async () => {
    const market = createEthMarketForViews();
    renderPerpsProMarketView({
      initialParams: { market },
      streamOverrides: {
        marketData: [market],
        account: createFundedAccountForViews('1000'),
      },
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: { activeProvider: 'lighter' },
          },
        },
      },
      extraRoutes: [
        {
          name: Routes.PERPS.TPSL,
          Component: PerpsTPSLView as unknown as ComponentType<unknown>,
        },
      ],
    });

    fireEvent.changeText(await findSizeInput(), '10');
    fireEvent.press(screen.getByTestId(ids.ORDER_TYPE_BUTTON));
    fireEvent.press(
      await screen.findByTestId(
        PerpsOrderTypeBottomSheetSelectorsIDs.LIMIT_OPTION,
      ),
    );
    fireEvent.changeText(await findPriceInput(ids.LIMIT_PRICE_INPUT), '2600');
    const submit = screen.getByTestId(ids.PLACE_ORDER_BUTTON);
    await waitFor(() => expect(submit).toBeEnabled());

    fireEvent.press(screen.getByTestId(ids.TPSL));
    fireEvent.changeText(
      await screen.findByTestId(
        PerpsTPSLViewSelectorsIDs.TAKE_PROFIT_PRICE_INPUT,
      ),
      '2800',
    );
    fireEvent.changeText(
      screen.getByTestId(PerpsTPSLViewSelectorsIDs.STOP_LOSS_PRICE_INPUT),
      '2400',
    );
    await waitFor(() =>
      expect(
        screen.getByTestId(PerpsTPSLViewSelectorsIDs.SET_BUTTON),
      ).toBeEnabled(),
    );
    fireEvent.press(screen.getByTestId(PerpsTPSLViewSelectorsIDs.SET_BUTTON));
    await waitFor(() =>
      expect(
        screen.queryByTestId(PerpsTPSLViewSelectorsIDs.SET_BUTTON),
      ).not.toBeOnTheScreen(),
    );

    expect(
      await screen.findByText(
        strings('perps.order.validation.lighter_limit_tpsl_unsupported'),
      ),
    ).toBeOnTheScreen();
    await waitFor(() => expect(submit).toBeDisabled());
  });
});

describe('PerpsProMarketView section header button location', () => {
  const market = createEthMarketForViews();

  const screenViewedEvent = (trackEventSpy: jest.SpyInstance) =>
    trackEventSpy.mock.calls
      .map(
        ([event]) =>
          event as {
            name?: string;
            properties?: Record<string, unknown>;
          },
      )
      .find(
        (event) =>
          event.name === MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
      );

  it('forwards button_location on Perp Screen Viewed for a section header tap', async () => {
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');

    try {
      renderPerpsProMarketView({
        initialParams: {
          market,
          source: 'home_section',
          button_location: 'perps_section_header',
        },
      });

      await waitFor(() => {
        expect(screenViewedEvent(trackEventSpy)?.properties).toEqual(
          expect.objectContaining({
            [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]: 'perps_section_header',
            source: 'home_section',
          }),
        );
      });
    } finally {
      trackEventSpy.mockRestore();
    }
  });

  it('omits button_location on Perp Screen Viewed when the route param is absent', async () => {
    const trackEventSpy = jest.spyOn(analytics, 'trackEvent');

    try {
      renderPerpsProMarketView({
        initialParams: {
          market,
          source: 'home_section',
        },
      });

      await waitFor(() => {
        expect(screenViewedEvent(trackEventSpy)).toEqual(
          expect.objectContaining({
            name: MetaMetricsEvents.PERPS_SCREEN_VIEWED.category,
          }),
        );
      });

      expect(screenViewedEvent(trackEventSpy)?.properties).not.toHaveProperty(
        PERPS_EVENT_PROPERTY.BUTTON_LOCATION,
      );
    } finally {
      trackEventSpy.mockRestore();
    }
  });
});

describe('Pro fee display format', () => {
  const calculateFees = () =>
    Engine.context.PerpsController.calculateFees as jest.Mock;

  afterEach(() => {
    calculateFees().mockReset().mockResolvedValue({});
  });

  const renderTreatmentProMarket = ({
    positionSize,
  }: {
    positionSize?: string;
  } = {}) =>
    renderPerpsProMarketView({
      streamOverrides: {
        account: createFundedAccountForViews('10000'),
        positions: positionSize
          ? [createLongPositionForViews({ size: positionSize })]
          : [],
        orders: [],
      },
      overrides: {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FEE_DISPLAY_AB_TEST_KEY]: 'treatment',
              },
            },
          },
        },
      },
    });

  it('renders taker and maker rates for treatment and dollars after reduce-only', async () => {
    calculateFees().mockImplementation(({ isMaker }: { isMaker: boolean }) =>
      Promise.resolve(
        isMaker
          ? { protocolFeeRate: 0.00015, metamaskFeeRate: 0.00005 }
          : { protocolFeeRate: 0.00045, metamaskFeeRate: 0.00005 },
      ),
    );
    renderTreatmentProMarket({ positionSize: '-1' });
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '120');

    await waitFor(() => {
      expect(
        screen.getByTestId(ids.SUMMARY_FEES_VALUE_TAKER),
      ).toHaveTextContent('Taker 0.050% /');
      expect(
        screen.getByTestId(ids.SUMMARY_FEES_VALUE_MAKER),
      ).toHaveTextContent('Maker 0.020%');
    });
    // The maker side of the pair is priced as a resting limit by the
    // controller's stream default; the read itself is core's.
    expect(calculateFees()).toHaveBeenCalledWith(
      expect.objectContaining({ isMaker: true }),
    );

    fireEvent.press(screen.getByTestId(ids.REDUCE_ONLY));

    await waitFor(() => {
      expect(screen.getByTestId(ids.SUMMARY_FEES_VALUE)).toHaveTextContent(
        '$0.06',
      );
    });
    expect(
      screen.queryByTestId(ids.SUMMARY_FEES_VALUE_TAKER),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(ids.SUMMARY_FEES_VALUE_MAKER),
    ).not.toBeOnTheScreen();
  });

  it('keeps a treatment TWAP order on the dollar fee', async () => {
    calculateFees().mockImplementation(() =>
      Promise.resolve({
        protocolFeeRate: 0.0005,
        metamaskFeeRate: 0,
      }),
    );
    const { store } = renderProMarketWithTwapFlag(true);
    const remoteFeatureFlagController = store.getState().engine.backgroundState
      .RemoteFeatureFlagController as unknown as {
      remoteFeatureFlags: Record<string, unknown>;
    };
    act(() => {
      syncEngineControllerState(store, 'RemoteFeatureFlagController', {
        ...remoteFeatureFlagController,
        remoteFeatureFlags: {
          ...remoteFeatureFlagController.remoteFeatureFlags,
          [FEE_DISPLAY_AB_TEST_KEY]: 'treatment',
        },
      });
    });
    const { sizeInput } = await openTwapOrderForm();
    calculateFees().mockClear();
    fireEvent.changeText(sizeInput, '120');

    await waitFor(() => {
      expect(screen.getByTestId(ids.SUMMARY_FEES_VALUE)).toHaveTextContent(
        '$0.06',
      );
    });
    expect(
      screen.queryByTestId(ids.SUMMARY_FEES_VALUE_TAKER),
    ).not.toBeOnTheScreen();
    // The stream prices the taker side as a market fill and the maker side
    // as a resting limit by default; pricing per order type is core's read.
    expect(calculateFees()).toHaveBeenCalledWith(
      expect.objectContaining({ isMaker: false }),
    );
    // The subscription itself carries the order's own type, so the venue
    // prices a TWAP order as a TWAP, not as a resting limit.
    expect(
      getPerpsCvFeeRatesSubscriptions().some(
        (subscription) => subscription.orderType === 'twap',
      ),
    ).toBe(true);
  });
});

describe('Pro order form available to trade', () => {
  const availableLabel = (amount: string) =>
    strings('perps.pro_order_form.available_balance', { amount });
  const unknownLabel = strings(
    'perps.pro_order_form.available_balance_unavailable',
  );
  const ethAvailable = (long: string, short: string) => ({
    providerId: 'hyperliquid' as const,
    symbol: 'ETH',
    long,
    short,
  });

  const latestAvailableToTradeSubscription = () => {
    const mock = jest.mocked(
      Engine.context.PerpsController.subscribeToAvailableToTrade,
    );
    return mock.mock.calls.at(-1)?.[0];
  };

  it('shows the placeholder until the venue reports the market value', async () => {
    renderPerpsProMarketView({
      streamOverrides: { availableToTrade: null },
    });

    const label = await screen.findByTestId(ids.AVAILABLE_BALANCE);

    expect(label).toHaveTextContent(unknownLabel);
  });

  it('shows the long value, then the short value for a short order', async () => {
    renderPerpsProMarketView({
      streamOverrides: { availableToTrade: { long: '8.65', short: '9.65' } },
    });

    const longLabel = await screen.findByTestId(ids.AVAILABLE_BALANCE);
    expect(longLabel).toHaveTextContent(availableLabel('$8.65'));

    fireEvent.press(screen.getByTestId(ids.DIRECTION_SHORT));

    expect(screen.getByTestId(ids.AVAILABLE_BALANCE)).toHaveTextContent(
      availableLabel('$9.65'),
    );
  });

  it('shows a genuine zero as a value, not the placeholder', async () => {
    renderPerpsProMarketView({
      streamOverrides: { availableToTrade: { long: '0', short: '0' } },
    });

    const label = await screen.findByTestId(ids.AVAILABLE_BALANCE);

    expect(label).toHaveTextContent(availableLabel('$0'));
  });

  it('updates from the placeholder when the venue reports a value', async () => {
    renderPerpsProMarketView({
      streamOverrides: { availableToTrade: null },
    });

    const label = await screen.findByTestId(ids.AVAILABLE_BALANCE);
    expect(label).toHaveTextContent(unknownLabel);

    act(() => {
      latestAvailableToTradeSubscription()?.callback(
        ethAvailable('8.65', '9.65'),
      );
    });

    expect(screen.getByTestId(ids.AVAILABLE_BALANCE)).toHaveTextContent(
      availableLabel('$8.65'),
    );
  });

  it('keeps the placeholder when only the stream fails on a funded account', async () => {
    renderPerpsProMarketView({
      streamOverrides: {
        availableToTrade: null,
        account: createFundedAccountForViews('1000'),
      },
    });
    await screen.findByTestId(ids.AVAILABLE_BALANCE);

    act(() => {
      latestAvailableToTradeSubscription()?.onError?.(
        new Error('available to trade unavailable'),
      );
    });

    expect(screen.getByTestId(ids.AVAILABLE_BALANCE)).toHaveTextContent(
      unknownLabel,
    );
  });

  it('ignores a value reported for another market', async () => {
    renderPerpsProMarketView({
      streamOverrides: { availableToTrade: null },
    });
    await screen.findByTestId(ids.AVAILABLE_BALANCE);

    act(() => {
      latestAvailableToTradeSubscription()?.callback({
        ...ethAvailable('8.65', '9.65'),
        symbol: 'BTC',
      });
    });

    expect(screen.getByTestId(ids.AVAILABLE_BALANCE)).toHaveTextContent(
      unknownLabel,
    );
  });
});

describeForPlatforms('Pro watch-only account', () => {
  withWatchOnlyKeyring();
  withWatchOnlyBuildEnabled();

  it('refuses TWAP termination with the watch-only message and sends no request', async () => {
    mockTwapOrders([activeTwap]);
    renderProMarketWithTwapFlag(true, 'hyperliquid', true);
    await openTwapManagementTab();

    fireEvent.press(
      await screen.findByTestId(
        getPerpsProTwapTerminateSelector(
          getTwapOrderProviderId(activeTwap),
          activeTwap.orderId,
        ),
      ),
    );
    fireEvent.press(
      await screen.findByTestId(
        PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE_CONFIRM,
      ),
    );

    expect(
      await screen.findByText(strings('watch_only.blocked_message')),
    ).toBeOnTheScreen();
    expect(Engine.context.PerpsController.cancelOrder).not.toHaveBeenCalled();
  });

  it('refuses Chase termination with the watch-only message and sends no request', async () => {
    jest
      .mocked(Engine.context.PerpsController.getChaseOrders)
      .mockResolvedValue([activeChase]);
    jest.mocked(Engine.context.PerpsController.cancelOrder).mockClear();
    renderPerpsProMarketView({
      includeToasts: true,
      streamOverrides: { account: createFundedAccountForViews('1000') },
    });
    await openChaseManagementTab();

    fireEvent.press(
      await screen.findByTestId(
        getPerpsProChaseTerminateSelector(
          'active',
          'ETH',
          activeChase.handle,
          true,
        ),
      ),
    );

    expect(
      await screen.findByText(strings('watch_only.blocked_message')),
    ).toBeOnTheScreen();
    expect(Engine.context.PerpsController.cancelOrder).not.toHaveBeenCalled();
  });
});

describe('Pro positions for one market on both exchanges', () => {
  withLighterBuildEnabled();

  // Hyperliquid ETH is on screen; each exchange holds an ETH position.
  const renderEthOnBothExchanges = () => {
    const sameMarket = perpsTwoExchangeState('sameMarketOnBoth');
    return renderPerpsProMarketView({
      ...sameMarket,
      initialParams: {
        market: createEthMarketForViews({ providerId: 'hyperliquid' }),
      },
      streamOverrides: {
        ...sameMarket.streamOverrides,
        positions: [
          ...(sameMarket.streamOverrides.positions ?? []),
          createLongPositionForViews({
            providerId: 'hyperliquid',
            size: '0.02',
          }),
        ],
      },
    });
  };

  it('shows one position row per exchange for the same market', async () => {
    renderEthOnBothExchanges();

    await waitFor(() =>
      expect(
        screen.getByTestId(
          getPerpsProPositionRowSelector('ETH', 'hyperliquid'),
        ),
      ).toBeOnTheScreen(),
    );
    expect(
      screen.getByTestId(getPerpsProPositionRowSelector('ETH', 'lighter')),
    ).toBeOnTheScreen();
  });

  it('moves the screen to the Lighter market when its row is pressed', async () => {
    renderEthOnBothExchanges();
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');
    await waitFor(() => expect(sizeInput).toHaveProp('value', '100'));
    const lighterRow = screen.getByTestId(
      getPerpsProPositionRowSelector('ETH', 'lighter'),
    );

    fireEvent.press(within(lighterRow).getByText('ETH'));

    // The order form remounts for the Lighter market, so the draft clears.
    await waitFor(() =>
      expect(screen.getByTestId(ids.SIZE_INPUT)).not.toHaveProp('value', '100'),
    );

    // An order placed from the switched screen goes to Lighter.
    fireEvent.changeText(screen.getByTestId(ids.SIZE_INPUT), '20');
    await waitFor(() =>
      expect(screen.getByTestId(ids.PLACE_ORDER_BUTTON)).toBeEnabled(),
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId(ids.PLACE_ORDER_BUTTON));
    });
    await waitFor(() =>
      expect(Engine.context.PerpsController.placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
      ),
    );
  });

  it('keeps the order form when the row of the market on screen is pressed', async () => {
    renderEthOnBothExchanges();
    const sizeInput = await findSizeInput();
    fireEvent.changeText(sizeInput, '100');
    await waitFor(() => expect(sizeInput).toHaveProp('value', '100'));
    const hyperliquidRow = screen.getByTestId(
      getPerpsProPositionRowSelector('ETH', 'hyperliquid'),
    );

    fireEvent.press(within(hyperliquidRow).getByText('ETH'));

    // Switching markets remounts the form and clears the draft size.
    expect(screen.getByTestId(ids.SIZE_INPUT)).toHaveProp('value', '100');
  });
});
