/**
 * Component view tests for PerpsOrderView.
 * State-driven via Redux and stream overrides; no hook mocks.
 */
import '../../../../../../tests/component-view/mocks';
import { createRouteParamsProbe } from '../../../../../../tests/component-view/render';

import type { ComponentType } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';
import {
  calculatePositionSize,
  CandlePeriod,
  PERPS_CONSTANTS,
  PERPS_ERROR_CODES,
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
  type CandleData,
  type CrossLiquidationEstimate,
  type PriceUpdate,
  type OrderBookData,
  type OrderBookLevel,
  type OrderResult,
  type Position,
} from '@metamask/perps-controller';
import {
  TransactionStatus,
  TransactionType,
} from '@metamask/transaction-controller';
import {
  PaymentOverride,
  type TransactionConfig,
} from '@metamask/transaction-pay-controller';
import ExtendedKeyringTypes from '../../../../../constants/keyringTypes';
import Engine from '../../../../../core/Engine';
import EngineService from '../../../../../core/EngineService';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import Routes from '../../../../../constants/navigation/Routes';
import { strings } from '../../../../../../locales/i18n';
import { crossMarginMarketInfo } from '../../../../../../tests/component-view/helpers/perpsMarginModeTestHelpers';
import {
  wirePerpsControllerForStore,
  withLighterBuildEnabled,
} from '../../../../../../tests/component-view/helpers/perpsViewTestHelpers';
import {
  defaultPositionForViews,
  renderPerpsOrderView,
  type PerpsExtraRoute,
  type PerpsStreamOverrides,
} from '../../../../../../tests/component-view/renderers/perpsViewRenderer';
import {
  PerpsAmountDisplaySelectorsIDs,
  PerpsLeverageBottomSheetSelectorsIDs,
  PerpsTPSLViewSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../../Perps.testIds';
import {
  createCrossMarginAccountForViews,
  createEthMarketForViews,
  createFundedAccountForViews,
  createLongPositionForViews,
} from '../../../../../../tests/component-view/fixtures/perpsViewFixtures';
import { perpsTwoExchangeState } from '../../../../../../tests/component-view/presets/perpsTwoExchangePresets';
import {
  formatPercentage,
  formatPerpsFiat,
  formatPositionSize,
  PRICE_RANGES_MINIMAL_VIEW,
  PRICE_RANGES_UNIVERSAL,
} from '../../utils/formatUtils';
import { resetPerpsCufTraceForTests } from '../../utils/perpsCufTrace';
import { PERPS_ANALYTICS_SIZE_UNIT } from '../../constants/perpsAnalytics';
import { KeypadTestIds } from '../../../../Base/Keypad/Keypad.testIds';

const readAmountLabelValue = () => {
  const { children } = screen.getByTestId(
    PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL,
  ).props;
  const text = Array.isArray(children)
    ? children.join('')
    : String(children ?? '');
  return Number(text.replace(/[^0-9.]/g, ''));
};

const GRANT_FEE_QUOTE = {
  feeRate: 0.0007,
  feeAmount: 0.7,
  protocolFeeRate: 0.00045,
  protocolFeeAmount: 0.45,
  metamaskFeeRate: 0.00025,
  metamaskFeeAmount: 0.25,
  chargesMetamaskBuilderFee: true,
  feeSource: 'grant',
  metamaskFeeDiscountBips: 7500,
  undiscountedMetamaskFeeRate: 0.001,
} as const;

const account = createFundedAccountForViews('1000');
const accountWithBalance = createFundedAccountForViews;
const ethMarket = createEthMarketForViews();

const eligibleOverrides = {
  engine: {
    backgroundState: {
      PerpsController: {
        isEligible: true,
        isFirstTimeUser: { mainnet: false, testnet: false },
      },
    },
  },
};

const marketDetailsRoute: PerpsExtraRoute = {
  name: Routes.PERPS.MARKET_DETAILS,
  mount: 'perps-root',
};

const emitEthPrice = (
  stream: { emitPrices: (prices: Record<string, PriceUpdate>) => void },
  percentChange24h = '2',
  price = '2500',
): void => {
  act(() => {
    stream.emitPrices({
      ETH: {
        symbol: 'ETH',
        price,
        markPrice: price,
        percentChange24h,
        timestamp: Date.now(),
        isTradable: true,
      },
    });
  });
};

const waitForDeferredOrderData = async (): Promise<void> => {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
};

// A price or form change after the first validation keeps the CTA disabled
// for the real ValidationDebounceMs (300ms) debounce plus the protocol
// validation round-trip, and a loaded CV shard can stall the worker for
// seconds on top of that, so the enabled state can land past the waitFor
// default. Budget for that boundary instead of the default.
const PLACE_ORDER_ENABLED_TIMEOUT_MS = 10000;
// The TP/SL failure toast replaces the submitted toast only after the order's
// CUF confirm race settles, which parks the chain for the real
// PERPS_CUF_STREAM_CONFIRM_RACE_MS (1s) when no fill is streamed, and a
// loaded CV shard can stall the worker for seconds beyond it.
const TP_SL_TOAST_TIMEOUT_MS = 10000;
const waitForEnabledPlaceOrderButton = async (
  testId: string = PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
): Promise<ReturnType<typeof screen.getByTestId>> => {
  await waitFor(
    () => {
      expect(screen.getByTestId(testId)).not.toBeDisabled();
    },
    { timeout: PLACE_ORDER_ENABLED_TIMEOUT_MS },
  );
  return screen.getByTestId(testId);
};

describe('PerpsOrderView', () => {
  const originalRequestAnimationFrame = global.requestAnimationFrame;

  beforeAll(() => {
    global.requestAnimationFrame = jest.fn((callback) => {
      setTimeout(() => callback(Date.now()), 0);
      return 1;
    });
  });

  afterAll(() => {
    global.requestAnimationFrame = originalRequestAnimationFrame;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    // Hyperliquid reports its $10 order minimum through order capabilities.
    jest
      .mocked(Engine.context.PerpsController.getOrderCapabilities)
      .mockResolvedValue({
        status: 'ready',
        providerId: 'hyperliquid',
        supportedStrategies: ['twap', 'scale', 'chase'],
        orderLimits: { sizeDecimals: 5, minOrderNotionalUsd: 10 },
      });
    jest
      .mocked(Engine.context.PerpsController.calculateLiquidationPrice)
      .mockReset()
      .mockResolvedValue('0.00');
    jest
      .mocked(Engine.context.PerpsController.estimateCrossLiquidation)
      .mockReset()
      .mockResolvedValue({ status: 'unavailable', reason: 'provider' });
    jest
      .mocked(Engine.context.PerpsController.getMarginModeLock)
      .mockReset()
      .mockResolvedValue({
        status: 'unlocked',
        providerId: 'hyperliquid',
      });
    jest
      .mocked(Engine.context.PerpsController.updatePositionTPSL)
      .mockReset()
      .mockResolvedValue({ success: true });
    jest
      .mocked(Engine.context.PerpsController.subscribeToOrderBook)
      .mockReset();
    jest
      .mocked(Engine.context.PerpsController.subscribeToOrderBook)
      .mockImplementation(() => (): void => undefined);
    (Engine.context.PerpsController.placeOrder as jest.Mock)
      .mockReset()
      .mockResolvedValue({
        success: true,
        orderId: 'component-view-order',
      });
    // Place-order confirmation waits on a module-level resolver. A prior case
    // that leaves that waiter pending blocks the next submit, so the TP/SL
    // error toast never replaces "Order submitted".
    resetPerpsCufTraceForTests();
    (
      Engine.context.PerpsController.calculateFees as jest.Mock
    ).mockResolvedValue({});
  });

  afterEach(async () => {
    await act(async () => {
      cleanup();
    });
  });

  it.each([
    {
      label: 'a lifecycle-stale code',
      failure: {
        success: false as const,
        error: PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
      },
      messageKey: 'perps.errors.clientReinitializing',
      hiddenText: undefined,
    },
    {
      label: 'a provider-tagged code whose text is unclassified',
      failure: {
        success: false as const,
        error: 'Hyperliquid signer 0xabc returned an internal stack trace',
        errorCode: PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
        errorDetails: {
          code: PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
          provider: 'hyperliquid',
        },
      } satisfies OrderResult,
      messageKey: 'perps.errors.clientReinitializing',
      hiddenText: 'Hyperliquid signer 0xabc returned an internal stack trace',
    },
    {
      label: 'unclassified venue text',
      failure: {
        success: false as const,
        error: 'Hyperliquid signer 0xabc returned an internal stack trace',
        errorCode: PERPS_ERROR_CODES.UNKNOWN_ERROR,
        errorDetails: {
          code: PERPS_ERROR_CODES.UNKNOWN_ERROR,
          provider: 'hyperliquid',
        },
      } satisfies OrderResult,
      messageKey: 'perps.errors.unknownError',
      hiddenText: 'Hyperliquid signer 0xabc returned an internal stack trace',
    },
  ])(
    'shows translated TP/SL copy for $label after submitting a market order',
    async ({ failure, messageKey, hiddenText }) => {
      const placeOrder = Engine.context.PerpsController.placeOrder as jest.Mock;
      const updatePositionTPSL = Engine.context.PerpsController
        .updatePositionTPSL as jest.Mock;
      // Once is consumed by any earlier call in the same case, and the
      // following call then resolves success and never shows the error toast.
      updatePositionTPSL.mockResolvedValue(failure);
      const { stream } = renderPerpsOrderView({
        includeToasts: true,
        overrides: {
          engine: {
            backgroundState: {
              PerpsController: {
                ...eligibleOverrides.engine.backgroundState.PerpsController,
                tradeConfigurations: {
                  mainnet: {
                    hyperliquid: {
                      ETH: {
                        pendingConfig: {
                          takeProfitPrice: '3500',
                          timestamp: Date.now(),
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        initialParams: {
          asset: 'ETH',
          direction: 'long',
          amount: '120',
          leverage: 4,
        },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [marketDetailsRoute],
      });
      await waitForDeferredOrderData();
      emitEthPrice(stream);
      await waitForEnabledPlaceOrderButton(
        PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
      );
      // The separate TP/SL update runs only after pending take-profit is on
      // the form. The place button can enable first; pressing then leaves the
      // in-progress "Order submitted" toast up and never shows the error.
      await waitFor(() => {
        expect(
          screen.getByText(
            new RegExp(
              `${strings('perps.order.tp')} (?!${strings('perps.order.off')})`,
            ),
          ),
        ).toBeOnTheScreen();
      });

      await act(async () => {
        fireEvent.press(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
        );
      });

      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_DETAILS}`),
      ).toBeOnTheScreen();
      // The TP/SL failure toast replaces the submitted toast only after the
      // order's CUF confirm race settles — the TP_SL_TOAST_TIMEOUT_MS
      // boundary above.
      expect(
        await screen.findByText(
          strings(messageKey),
          {},
          { timeout: TP_SL_TOAST_TIMEOUT_MS },
        ),
      ).toBeOnTheScreen();
      expect(placeOrder).toHaveBeenCalledTimes(1);
      expect(updatePositionTPSL).toHaveBeenCalledTimes(1);
      expect(updatePositionTPSL).toHaveBeenCalledWith({
        symbol: 'ETH',
        providerId: 'hyperliquid',
        takeProfitPrice: '3500',
        stopLossPrice: undefined,
      });
      expect(
        screen.getByText(strings('perps.position.tpsl.update_failed')),
      ).toBeOnTheScreen();
      if (hiddenText) {
        expect(screen.queryByText(hiddenText)).not.toBeOnTheScreen();
      }
    },
  );

  it('shows translated TP/SL copy for a missing error after submitting a market order', async () => {
    const placeOrder = Engine.context.PerpsController.placeOrder as jest.Mock;
    const updatePositionTPSL = Engine.context.PerpsController
      .updatePositionTPSL as jest.Mock;
    updatePositionTPSL.mockResolvedValue({ success: false as const });
    const { stream } = renderPerpsOrderView({
      includeToasts: true,
      overrides: {
        engine: {
          backgroundState: {
            PerpsController: {
              ...eligibleOverrides.engine.backgroundState.PerpsController,
              tradeConfigurations: {
                mainnet: {
                  hyperliquid: {
                    ETH: {
                      pendingConfig: {
                        takeProfitPrice: '3500',
                        timestamp: Date.now(),
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      initialParams: {
        asset: 'ETH',
        direction: 'long',
        amount: '120',
        leverage: 4,
      },
      streamOverrides: {
        account,
        positions: [],
        orders: [],
        marketData: [ethMarket],
      },
      extraRoutes: [marketDetailsRoute],
    });
    await waitForDeferredOrderData();
    emitEthPrice(stream);
    await waitForEnabledPlaceOrderButton(
      PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
    );
    await waitFor(() => {
      expect(
        screen.getByText(
          new RegExp(
            `${strings('perps.order.tp')} (?!${strings('perps.order.off')})`,
          ),
        ),
      ).toBeOnTheScreen();
    });

    await act(async () => {
      fireEvent.press(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
      );
    });

    expect(
      await screen.findByTestId(`route-${Routes.PERPS.MARKET_DETAILS}`),
    ).toBeOnTheScreen();
    // Same CUF confirm-race boundary as the TP/SL cases above (see
    // TP_SL_TOAST_TIMEOUT_MS): the failure toast replaces the submitted toast
    // only after the race settles.
    expect(
      await screen.findByText(
        strings('perps.errors.unknownError'),
        {},
        { timeout: TP_SL_TOAST_TIMEOUT_MS },
      ),
    ).toBeOnTheScreen();
    expect(placeOrder).toHaveBeenCalledTimes(1);
    expect(updatePositionTPSL).toHaveBeenCalledTimes(1);
    expect(updatePositionTPSL).toHaveBeenCalledWith({
      symbol: 'ETH',
      providerId: 'hyperliquid',
      takeProfitPrice: '3500',
      stopLossPrice: undefined,
    });
    expect(
      screen.getByText(strings('perps.position.tpsl.update_failed')),
    ).toBeOnTheScreen();
  });

  it('returns to the Perps tab when Go back is pressed on the asset not tradable toast', async () => {
    renderPerpsOrderView({
      includeToasts: true,
      overrides: eligibleOverrides,
      initialParams: {
        asset: 'NOTLISTED',
        direction: 'long',
        amount: '120',
        leverage: 4,
      },
      streamOverrides: {
        account,
        positions: [],
        orders: [],
        marketData: [ethMarket],
      },
      extraRoutes: [{ name: Routes.PERPS.ROOT }],
    });

    await waitFor(() => {
      expect(
        screen.getByText(strings('perps.order.error.invalid_asset')),
      ).toBeOnTheScreen();
    });
    fireEvent.press(screen.getByText(strings('perps.order.error.go_back')));

    await waitFor(() => {
      expect(
        screen.getByTestId(`route-${Routes.PERPS.ROOT}`),
      ).toBeOnTheScreen();
    });
  });

  it('keeps a blocking minimum-amount error visible next to the insufficient-funds banner', async () => {
    const { stream } = renderPerpsOrderView({
      overrides: eligibleOverrides,
      initialParams: {
        asset: 'ETH',
        direction: 'long',
        amount: '5',
        leverage: 1,
      },
      streamOverrides: {
        account: accountWithBalance('0.00004'),
        positions: [],
        orders: [],
        marketData: [ethMarket],
      },
    });

    await waitForDeferredOrderData();
    emitEthPrice(stream);

    await waitFor(() => {
      expect(
        screen.queryAllByText(
          strings('perps.order.validation.insufficient_funds_to_cover_trade'),
        ),
      ).toHaveLength(1);
    });
    // The banner covers the balance message only; the minimum-amount error is a
    // separate blocking reason and must still reach the trader.
    expect(screen.queryByText(/^Insufficient balance\./)).toBeNull();
    expect(screen.getByText(/^Minimum order size/)).toBeOnTheScreen();
  });

  describe('Trade sheet (bottom-sheet treatment)', () => {
    const tradeSheetParams = {
      asset: 'ETH',
      direction: 'long',
      amount: '120',
      leverage: 4,
    };
    const cachedEthPrice: PriceUpdate = {
      symbol: 'ETH',
      price: '2700',
      percentChange24h: '0.02',
      timestamp: 1,
      isTradable: true,
    };
    const cachedEthChart: CandleData = {
      symbol: 'ETH',
      interval: CandlePeriod.FifteenMinutes,
      candles: [
        {
          time: Date.now(),
          open: '2737.9',
          high: '2737.9',
          low: '2737.9',
          close: '2737.9',
          volume: '1',
        },
      ],
    };
    const headerCache = {
      cachedPrices: { ETH: cachedEthPrice },
      cachedCandles: cachedEthChart,
    };
    const chartPeriodOverrides = {
      settings: {
        perpsChartPreferences: {
          preferredCandlePeriod: CandlePeriod.FifteenMinutes,
        },
      },
    };

    const headerPriceText = (price: number): string =>
      formatPerpsFiat(price, { ranges: PRICE_RANGES_UNIVERSAL });
    const headerChangeText = (percent: number): string =>
      formatPercentage(String(percent));

    const renderTradeSheet = (
      options: {
        initialParams?: Record<string, unknown>;
        streamOverrides?: PerpsStreamOverrides;
      } = {},
    ): ReturnType<typeof renderPerpsOrderView> =>
      renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...chartPeriodOverrides,
        },
        initialParams: { ...tradeSheetParams, ...options.initialParams },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
          ...options.streamOverrides,
        },
        extraRoutes: [marketDetailsRoute],
      });

    const findEnabledSubmitButton = (): Promise<
      ReturnType<typeof screen.getByTestId>
    > =>
      waitForEnabledPlaceOrderButton(
        PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
      );

    it('turns the order button into Add funds that opens the Ramp token picker when the balance is zero', async () => {
      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...chartPeriodOverrides,
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              // A known location lets goToBuy skip the eligibility modal.
              GeolocationController: { location: 'US', status: 'complete' },
            },
          },
        },
        initialParams: tradeSheetParams,
        streamOverrides: {
          account: accountWithBalance('0'),
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [
          marketDetailsRoute,
          {
            name: Routes.RAMP.TOKEN_SELECTION,
            Component: createRouteParamsProbe(
              Routes.RAMP.TOKEN_SELECTION,
            ) as ComponentType<unknown>,
            mount: 'root',
          },
        ],
      });
      await waitForDeferredOrderData();
      emitEthPrice(stream);

      const addFunds = await findEnabledSubmitButton();
      expect(within(addFunds).getByText('Add funds')).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED,
          {
            includeHiddenElements: true,
          },
        ),
      ).toBeOnTheScreen();

      // Only the bottom error is shown, not a second warning under the amount.
      expect(
        screen.getAllByText(
          strings('perps.order.validation.insufficient_funds_to_cover_trade'),
        ),
      ).toHaveLength(1);

      await act(async () => {
        fireEvent.press(addFunds);
      });

      const rampParams = await screen.findByTestId(
        `route-${Routes.RAMP.TOKEN_SELECTION}-params`,
      );
      // No preset asset: Ramp opens its token picker first.
      expect(rampParams).not.toHaveTextContent('assetId', { exact: false });
    });

    it('still opens Ramp when the location has to be refreshed after the sheet closes', async () => {
      // Unknown location makes goToBuy await a geolocation refresh, which
      // finishes after the order screen has been dismissed.
      (
        Engine.context.GeolocationController.refreshGeolocation as jest.Mock
      ).mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        return 'US';
      });
      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...chartPeriodOverrides,
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              GeolocationController: { location: 'UNKNOWN', status: 'idle' },
            },
          },
        },
        initialParams: tradeSheetParams,
        streamOverrides: {
          account: accountWithBalance('0'),
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [
          marketDetailsRoute,
          {
            name: Routes.RAMP.TOKEN_SELECTION,
            Component: createRouteParamsProbe(
              Routes.RAMP.TOKEN_SELECTION,
            ) as ComponentType<unknown>,
            mount: 'root',
          },
        ],
      });
      await waitForDeferredOrderData();
      emitEthPrice(stream);

      const addFunds = await findEnabledSubmitButton();
      await act(async () => {
        fireEvent.press(addFunds);
      });

      expect(
        await screen.findByTestId(
          `route-${Routes.RAMP.TOKEN_SELECTION}-params`,
        ),
      ).toBeOnTheScreen();
      expect(
        Engine.context.GeolocationController.refreshGeolocation,
      ).toHaveBeenCalled();
    });

    it('shows promotional pricing when Core returns a grant fee quote', async () => {
      const calculateFees = Engine.context.PerpsController
        .calculateFees as jest.Mock;
      calculateFees.mockResolvedValue(GRANT_FEE_QUOTE);
      const { stream } = renderTradeSheet();
      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
      ).toHaveTextContent(
        strings('perps.trade_sheet.includes_fee_after_promo', {
          originalFeePercentage: '0.145',
          feePercentage: '0.070',
        }),
      );
    });

    it('shows the spendable Perps balance on the pay with row when it differs from the total', async () => {
      const spendableBalance = '250.5';
      const totalBalance = '5000';
      const availableLabel = formatPerpsFiat(spendableBalance, {
        ranges: PRICE_RANGES_MINIMAL_VIEW,
      });
      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...chartPeriodOverrides,
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsTradeWithAnyTokenIsEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
        initialParams: tradeSheetParams,
        streamOverrides: {
          account: {
            ...accountWithBalance(spendableBalance),
            totalBalance,
          },
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [marketDetailsRoute],
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByLabelText(
          `${strings('confirm.label.pay_with')}, ${strings(
            'perps.adjust_margin.perps_balance',
          )} (${availableLabel})`,
        ),
      ).toBeOnTheScreen();
    });

    it('shows available to trade on the pay with row instead of venue withdrawable', async () => {
      const withdrawableBalance = '400';
      const availableToTrade = 800;
      const availableLabel = formatPerpsFiat(availableToTrade, {
        ranges: PRICE_RANGES_MINIMAL_VIEW,
      });
      const withdrawableLabel = formatPerpsFiat(withdrawableBalance, {
        ranges: PRICE_RANGES_MINIMAL_VIEW,
      });
      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...chartPeriodOverrides,
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsTradeWithAnyTokenIsEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                },
              },
            },
          },
        },
        initialParams: tradeSheetParams,
        streamOverrides: {
          account: {
            ...createCrossMarginAccountForViews({
              balance: withdrawableBalance,
              accountValue: '1000',
              maintenanceMargin: '100',
              marginUsed: '200',
              notional: '2000',
            }),
            totalBalance: '1000',
          },
          availableToTrade: {
            long: String(availableToTrade),
            short: String(availableToTrade),
          },
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [marketDetailsRoute],
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByLabelText(
          `${strings('confirm.label.pay_with')}, ${strings(
            'perps.adjust_margin.perps_balance',
          )} (${availableLabel})`,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByLabelText(
          `${strings('confirm.label.pay_with')}, ${strings(
            'perps.adjust_margin.perps_balance',
          )} (${withdrawableLabel})`,
        ),
      ).toBeNull();
    });

    it('leaves the sheet for the market page as soon as the order is submitted', async () => {
      const placeOrder = Engine.context.PerpsController.placeOrder as jest.Mock;
      let resolveOrder: (result: { success: boolean }) => void = () =>
        undefined;
      placeOrder.mockReturnValue(
        new Promise<{ success: boolean }>((resolve) => {
          resolveOrder = resolve;
        }),
      );
      const { stream } = renderTradeSheet();
      await waitForDeferredOrderData();
      emitEthPrice(stream);
      const submitButton = await findEnabledSubmitButton();

      await act(async () => {
        fireEvent.press(submitButton);
      });

      // The market page shows while execution is still pending.
      expect(
        await screen.findByTestId(`route-${Routes.PERPS.MARKET_DETAILS}`),
      ).toBeOnTheScreen();
      expect(placeOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          symbol: 'ETH',
          isBuy: true,
          orderType: 'market',
          leverage: 4,
          usdAmount: '120',
        }),
      );
      await act(async () => {
        resolveOrder({ success: true });
      });
      placeOrder.mockResolvedValue({ success: true });
    });

    it('places the order and stays off the market page when stayOnCurrentScreen is set', async () => {
      const placeOrder = Engine.context.PerpsController.placeOrder as jest.Mock;
      placeOrder.mockResolvedValue({ success: true });
      const { stream } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        initialParams: {
          ...tradeSheetParams,
          stayOnCurrentScreen: true,
        },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
        extraRoutes: [marketDetailsRoute],
      });
      await waitForDeferredOrderData();
      emitEthPrice(stream);
      const submitButton = await findEnabledSubmitButton();

      await act(async () => {
        fireEvent.press(submitButton);
      });

      await waitFor(() => {
        expect(placeOrder).toHaveBeenCalledWith(
          expect.objectContaining({
            symbol: 'ETH',
            isBuy: true,
            orderType: 'market',
          }),
        );
      });
      expect(
        screen.queryByTestId(`route-${Routes.PERPS.MARKET_DETAILS}`),
      ).toBeNull();
    });

    // Dismissing the sheet runs its exit animation and `onClose` before the
    // navigation transition would unmount the view. The view framework renders
    // the design-system BottomSheet as a plain View (no backdrop or swipe), so
    // the dismissal itself cannot be driven here; the sheet-reported-closed half
    // of this guard lives in PerpsOrderView.test.tsx. This covers the other
    // half: the view is gone before validation settles.
    it('does not place an order when the sheet is gone while validation is pending', async () => {
      const validateOrder = Engine.context.PerpsController
        .validateOrder as jest.Mock;
      const placeOrder = Engine.context.PerpsController.placeOrder as jest.Mock;
      let holdValidation = false;
      let resolvePendingValidation: (result: {
        isValid: boolean;
      }) => void = () => undefined;
      const pendingValidation = new Promise<{ isValid: boolean }>((resolve) => {
        resolvePendingValidation = resolve;
      });
      validateOrder.mockImplementation(() =>
        holdValidation ? pendingValidation : Promise.resolve({ isValid: true }),
      );
      const { stream, unmount } = renderTradeSheet();
      await waitForDeferredOrderData();
      emitEthPrice(stream);
      const submitButton = await findEnabledSubmitButton();

      // A price move re-validates the order; hold that validation open so the
      // submit below has to await it.
      holdValidation = true;
      const validationCallsBefore = validateOrder.mock.calls.length;
      emitEthPrice(stream, '2', '2510');
      await waitFor(() => {
        expect(validateOrder.mock.calls.length).toBeGreaterThan(
          validationCallsBefore,
        );
      });
      await act(async () => {
        fireEvent.press(submitButton);
      });
      expect(placeOrder).not.toHaveBeenCalled();

      await act(async () => {
        unmount();
      });
      await act(async () => {
        resolvePendingValidation({ isValid: true });
        await pendingValidation;
      });
      validateOrder.mockResolvedValue({ isValid: true });

      expect(placeOrder).not.toHaveBeenCalled();
    });

    it('shows the cached asset-screen chart price (lightweight fallback) before a new price tick', async () => {
      renderTradeSheet({
        initialParams: {
          chartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        },
        streamOverrides: headerCache,
      });

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).toHaveTextContent(headerPriceText(2737.9));
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_CHANGE),
      ).toHaveTextContent(headerChangeText(0.02));
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
      ).not.toBeOnTheScreen();
    });

    it('falls back to the cached mid when the chart cache is stale', async () => {
      renderTradeSheet({
        streamOverrides: { ...headerCache, chartCacheFresh: false },
      });

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).toHaveTextContent(headerPriceText(2700));
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_CHANGE),
      ).toHaveTextContent(headerChangeText(0.02));
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
      ).not.toBeOnTheScreen();
    });

    it('shows the focused price when chart and mid caches are absent', async () => {
      renderTradeSheet({
        streamOverrides: {
          cachedFocusedPrice: {
            symbol: 'ETH',
            price: '2715',
            percentChange24h: '0.5',
            timestamp: 1,
            isTradable: true,
          },
        },
      });

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).toHaveTextContent(headerPriceText(2715));
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_CHANGE),
      ).toHaveTextContent(headerChangeText(0.5));
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
      ).not.toBeOnTheScreen();
    });

    it('does not use the chart close when the Advanced Chart is active', async () => {
      renderTradeSheet({
        initialParams: {
          chartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED,
        },
        streamOverrides: headerCache,
      });

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).toHaveTextContent(headerPriceText(2700));
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_CHANGE),
      ).toHaveTextContent(headerChangeText(0.02));
    });

    it('shows the header skeleton when nothing is cached yet', async () => {
      renderTradeSheet();

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).not.toBeOnTheScreen();
    });

    it('follows the live mid once the sheet subscription delivers', async () => {
      const { stream } = renderTradeSheet({
        initialParams: {
          chartLibrary: PERPS_EVENT_VALUE.CHART_LIBRARY.LIGHTWEIGHT,
        },
        streamOverrides: headerCache,
      });

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
      ).toHaveTextContent(headerPriceText(2737.9));

      emitEthPrice(stream, '1.5', '2740');

      await waitFor(() => {
        expect(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_PRICE),
        ).toHaveTextContent(headerPriceText(2740));
        expect(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_CHANGE),
        ).toHaveTextContent(headerChangeText(1.5));
      });
      expect(
        screen.queryByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
      ).not.toBeOnTheScreen();
    });
  });

  // Typed amount stays after Done; a pre-layout 0% slider commit must not reset it.
  describe('amount keypad commit', () => {
    const SHORT_BALANCE = '13.67';
    const SHORT_PRICE = '941.95';

    beforeEach(() => {
      // Margin-based max waits on a resolved fee quote before the slider has a
      // non-zero range.
      (
        Engine.context.PerpsController.calculateFees as jest.Mock
      ).mockResolvedValue({
        feeRate: 0.0005,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00005,
      });
    });

    const readDisplayedAmount = () => readAmountLabelValue();

    const waitForDisplayedAmount = (expected: number): Promise<void> =>
      waitFor(() => expect(readDisplayedAmount()).toBe(expected));

    const renderShortTradeSheet = async (amount: string): Promise<void> => {
      const { stream } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        initialParams: {
          asset: 'ETH',
          direction: 'short',
          amount,
          leverage: 10,
        },
        streamOverrides: {
          account: accountWithBalance(SHORT_BALANCE),
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream, '-2.14', SHORT_PRICE);

      expect(
        await screen.findByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
      ).toBeOnTheScreen();
    };

    const amountSlider = (): ReturnType<typeof screen.getByTestId> =>
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER);

    const layOutAmountSlider = (): void => {
      fireEvent(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER_LAYOUT),
        'layout',
        {
          nativeEvent: {
            layout: { width: 320, height: 48, x: 0, y: 0 },
          },
        },
      );
    };

    const openAmountKeypad = async (): Promise<void> => {
      fireEvent.press(
        screen.getByTestId(PerpsAmountDisplaySelectorsIDs.TOUCHABLE),
      );

      expect(
        await screen.findByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
        ),
      ).toBeOnTheScreen();
    };

    const pressKeypadDigit = (digit: '0' | '1' | '2'): void => {
      const testId = {
        '0': KeypadTestIds.KEY_0,
        '1': KeypadTestIds.KEY_1,
        '2': KeypadTestIds.KEY_2,
      }[digit];

      fireEvent.press(screen.getByTestId(testId));
    };

    const clearKeypadAmount = async (): Promise<void> => {
      const digits = String(Math.trunc(Math.abs(readDisplayedAmount()))).length;

      for (let index = 0; index < digits; index += 1) {
        fireEvent.press(screen.getByTestId(KeypadTestIds.DELETE_BUTTON));
      }

      await waitForDisplayedAmount(0);
    };

    const typeAmount = async (
      digits: readonly ('0' | '1' | '2')[],
    ): Promise<void> => {
      for (const digit of digits) {
        pressKeypadDigit(digit);
      }
    };

    const doneAmountKeypad = (): void => {
      fireEvent.press(
        screen.getByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
        ),
      );
    };

    // Done unmounts the keypad and mounts the slider under the finger that
    // released the button. Android delivers that touch to the new track before
    // it has a width, and a 0-width track maps the touch to 0%.
    const deliverPreLayoutSliderTouch = (): void => {
      fireEvent(amountSlider(), 'valueChange', 0);
      fireEvent(amountSlider(), 'dragEnd', 0);
    };

    it('keeps a typed amount after Done when the size was first set with the slider', async () => {
      await renderShortTradeSheet('0');
      layOutAmountSlider();

      fireEvent(amountSlider(), 'valueChange', 25);
      fireEvent(amountSlider(), 'dragEnd', 25);

      await waitFor(() => {
        expect(readDisplayedAmount()).toBeGreaterThan(0);
      });

      await openAmountKeypad();
      await clearKeypadAmount();
      await typeAmount(['1', '0']);
      await waitForDisplayedAmount(10);

      doneAmountKeypad();
      await waitForDisplayedAmount(10);
      deliverPreLayoutSliderTouch();

      await waitForDisplayedAmount(10);
      expect(
        screen.queryByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
        ),
      ).not.toBeOnTheScreen();
      expect(amountSlider().props.accessibilityValue?.text).not.toBe('0%');
    });

    it('keeps a typed amount after Done when the keypad is opened on an empty size', async () => {
      await renderShortTradeSheet('0');
      await openAmountKeypad();
      await typeAmount(['2', '0']);
      await waitForDisplayedAmount(20);

      doneAmountKeypad();
      await waitForDisplayedAmount(20);
      deliverPreLayoutSliderTouch();

      await waitForDisplayedAmount(20);
      expect(
        screen.queryByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
        ),
      ).not.toBeOnTheScreen();
      expect(amountSlider().props.accessibilityValue?.text).not.toBe('0%');
    });
  });

  const crossAccount = createCrossMarginAccountForViews({
    balance: '1000',
    maintenanceMargin: '200',
    marginUsed: '500',
    notional: '6250',
  });
  const expectedCrossLiquidationPrice = '$2,183.6';
  const mockCrossLiquidationEstimate = (
    estimate: CrossLiquidationEstimate = {
      status: 'price',
      price: '2183.6007130124776',
    },
  ) =>
    jest
      .mocked(Engine.context.PerpsController.estimateCrossLiquidation)
      .mockResolvedValue(estimate);
  const existingCrossPositionStream = {
    account: crossAccount,
    positions: [
      {
        ...defaultPositionForViews,
        liquidationPrice: '1900',
        leverage: { value: 10, type: 'cross' as const },
      },
    ],
    orders: [],
    marketData: [ethMarket],
  };
  const installCrossMarginMarket = () => {
    const getMarkets = jest.mocked(Engine.context.PerpsController.getMarkets);
    const previous = getMarkets.getMockImplementation();
    getMarkets.mockResolvedValue([crossMarginMarketInfo]);
    return () => {
      if (previous) {
        getMarkets.mockImplementation(previous);
      }
    };
  };
  const existingCrossOrderParams = {
    asset: 'ETH',
    direction: 'long' as const,
    amount: '120',
    leverage: 10,
  };

  describe('cross liquidation estimate', () => {
    let restoreMarkets: () => void = () => undefined;

    beforeEach(() => {
      restoreMarkets = installCrossMarginMarket();
      mockCrossLiquidationEstimate();
    });

    afterEach(() => {
      restoreMarkets();
    });

    it('shows the cross liquidation estimate on a lite cross order', async () => {
      const { stream } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
        streamOverrides: existingCrossPositionStream,
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE,
          ),
        ).toHaveTextContent(expectedCrossLiquidationPrice);
      });
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.cross_title'));

      fireEvent.press(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_ROW),
      );
      expect(
        await screen.findByText(
          strings('perps.tooltips.cross_liquidation_price.content'),
        ),
      ).toBeOnTheScreen();
      expect(
        screen.queryByText(
          strings('perps.tooltips.cross_no_liquidation_price.content'),
        ),
      ).not.toBeOnTheScreen();

      fireEvent.press(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
      );
      fireEvent.press(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW),
      );

      expect(
        await screen.findByTestId(
          PerpsTPSLViewSelectorsIDs.LIQUIDATION_PRICE_VALUE,
        ),
      ).toHaveTextContent(expectedCrossLiquidationPrice);
    });

    it('shows the cross liquidation estimate in the leverage sheet of a lite cross order', async () => {
      const { stream } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
        streamOverrides: existingCrossPositionStream,
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);
      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE,
          ),
        ).toHaveTextContent(expectedCrossLiquidationPrice);
      });

      fireEvent.press(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.LEVERAGE_ROW),
      );

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsLeverageBottomSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE,
          ),
        ).toHaveTextContent(expectedCrossLiquidationPrice);
      });
    });

    it('omits the remaining liquidation price from auto close when a cross reduce does not flip', async () => {
      const { stream } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        crossMarginEnabled: true,
        initialParams: {
          ...existingCrossOrderParams,
          direction: 'short',
        },
        streamOverrides: existingCrossPositionStream,
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      await waitFor(() => {
        expect(
          screen.getByTestId(
            PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE,
          ),
        ).toHaveTextContent(/\$/);
      });

      fireEvent.press(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW),
      );

      expect(
        await screen.findByTestId(
          PerpsTPSLViewSelectorsIDs.LIQUIDATION_PRICE_VALUE,
        ),
      ).toHaveTextContent('--');
    });
  });

  it('labels the lite trade sheet Isolated for an isolated position', async () => {
    const { stream } = renderPerpsOrderView({
      overrides: eligibleOverrides,
      initialParams: { ...existingCrossOrderParams },
      streamOverrides: {
        ...existingCrossPositionStream,
        positions: [
          {
            ...existingCrossPositionStream.positions[0],
            leverage: { value: 10, type: 'isolated' },
          },
        ],
      },
    });

    await waitForDeferredOrderData();
    emitEthPrice(stream);

    expect(
      await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
  });

  it('labels the lite trade sheet Isolated when no position is open', async () => {
    const { stream } = renderPerpsOrderView({
      overrides: eligibleOverrides,
      initialParams: { ...existingCrossOrderParams },
      streamOverrides: {
        ...existingCrossPositionStream,
        positions: [],
      },
    });

    await waitForDeferredOrderData();
    emitEthPrice(stream);

    expect(
      await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
  });

  it('holds the lite margin label until a cross position arrives', async () => {
    const { stream } = renderPerpsOrderView({
      overrides: eligibleOverrides,
      crossMarginEnabled: true,
      initialParams: { ...existingCrossOrderParams },
      streamOverrides: {
        ...existingCrossPositionStream,
        positions: null,
      },
    });

    await waitForDeferredOrderData();
    emitEthPrice(stream);

    expect(
      await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent(PERPS_CONSTANTS.FallbackDataDisplay);
    expect(
      screen.queryByText(strings('perps.margin_mode.cross_title')),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByText(strings('perps.margin_mode.isolated_title')),
    ).not.toBeOnTheScreen();

    await act(async () => {
      stream.emitPositions(existingCrossPositionStream.positions);
    });

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent(strings('perps.margin_mode.cross_title'));
  });

  describe('same symbol open on both venues', () => {
    withLighterBuildEnabled();

    const bothVenues = ({
      activeProvider,
      effectiveProvider,
      defaultProvider = effectiveProvider ?? 'hyperliquid',
      lighter,
      hyperliquid,
    }: {
      activeProvider: 'aggregated' | 'lighter';
      effectiveProvider: 'lighter' | 'hyperliquid' | null;
      defaultProvider?: 'lighter' | 'hyperliquid';
      lighter: Position['leverage'];
      hyperliquid: Position['leverage'];
    }): Required<
      Pick<
        NonNullable<Parameters<typeof renderPerpsOrderView>[0]>,
        'overrides' | 'streamOverrides'
      >
    > => {
      const twoExchange = perpsTwoExchangeState('sameMarketOnBoth');
      const [presetPosition] = twoExchange.streamOverrides.positions ?? [];
      const lighterPosition = createLongPositionForViews({
        ...(presetPosition as Partial<Position>),
        providerId: 'lighter',
        leverage: lighter,
      });

      return {
        overrides: {
          ...twoExchange.overrides,
          engine: {
            ...twoExchange.overrides.engine,
            backgroundState: {
              ...twoExchange.overrides.engine?.backgroundState,
              PerpsController: {
                ...twoExchange.overrides.engine?.backgroundState
                  ?.PerpsController,
                activeProvider,
                defaultProvider,
                effectiveProvider,
              },
            },
          },
        },
        streamOverrides: {
          ...twoExchange.streamOverrides,
          positions: [
            lighterPosition,
            createLongPositionForViews({
              ...lighterPosition,
              providerId: 'hyperliquid',
              leverage: hyperliquid,
            }),
          ],
        },
      };
    };

    it('follows the route provider when it disagrees with the live venue', async () => {
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'aggregated',
          effectiveProvider: 'hyperliquid',
          lighter: { value: 10, type: 'isolated' },
          hyperliquid: { value: 10, type: 'cross' },
        }),
        crossMarginEnabled: true,
        initialParams: {
          ...existingCrossOrderParams,
          providerId: 'lighter',
        },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
    });

    it('labels an aggregated order from the live Lighter venue', async () => {
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'aggregated',
          effectiveProvider: 'lighter',
          lighter: { value: 10, type: 'cross' },
          hyperliquid: { value: 10, type: 'isolated' },
        }),
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.cross_title'));
    });

    it('estimates the cross liquidation against the live venue, not the saved default', async () => {
      const estimateCrossLiquidation = mockCrossLiquidationEstimate();
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'aggregated',
          effectiveProvider: 'lighter',
          defaultProvider: 'hyperliquid',
          lighter: { value: 10, type: 'cross' },
          hyperliquid: { value: 10, type: 'isolated' },
        }),
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      await waitFor(() => {
        expect(estimateCrossLiquidation).toHaveBeenCalledWith(
          expect.objectContaining({ symbol: 'ETH', providerId: 'lighter' }),
        );
      });
      expect(estimateCrossLiquidation).not.toHaveBeenCalledWith(
        expect.objectContaining({ providerId: 'hyperliquid' }),
      );
    });

    it('labels an aggregated order from the saved default before the live venue resolves', async () => {
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'aggregated',
          effectiveProvider: null,
          defaultProvider: 'hyperliquid',
          lighter: { value: 10, type: 'cross' },
          hyperliquid: { value: 10, type: 'isolated' },
        }),
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
    });

    it('labels a direct Lighter order from that venue when the route has none', async () => {
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'lighter',
          effectiveProvider: 'lighter',
          lighter: { value: 10, type: 'isolated' },
          hyperliquid: { value: 10, type: 'cross' },
        }),
        crossMarginEnabled: true,
        initialParams: { ...existingCrossOrderParams },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
    });

    it('keeps the isolated label when cross margin is off', async () => {
      const { stream } = renderPerpsOrderView({
        ...bothVenues({
          activeProvider: 'aggregated',
          effectiveProvider: 'lighter',
          lighter: { value: 10, type: 'cross' },
          hyperliquid: { value: 10, type: 'isolated' },
        }),
        initialParams: { ...existingCrossOrderParams },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
      ).toHaveTextContent(strings('perps.margin_mode.isolated_title'));
    });
  });

  describe('market order liquidity', () => {
    const bookLevel = (price: number, size: number): OrderBookLevel => ({
      price: String(price),
      size: String(size),
      total: String(size),
      notional: String(price * size),
      totalNotional: String(price * size),
    });
    const book = (
      levels: OrderBookLevel[],
      direction: 'long' | 'short',
    ): OrderBookData => ({
      midPrice: '2500',
      asks: direction === 'long' ? levels : [],
      bids: direction === 'short' ? levels : [],
      spread: '0',
      spreadPercentage: '0',
      lastUpdated: Date.now(),
      maxTotal: '1',
    });

    it.each([
      { direction: 'long' as const, shallow: null },
      { direction: 'long' as const, shallow: true },
      { direction: 'short' as const, shallow: true },
      { direction: 'long' as const, shallow: false },
      { direction: 'short' as const, shallow: false },
    ])(
      'blocks the $direction order with shallow=$shallow, then submits after depth recovers',
      async ({ direction, shallow }) => {
        const placeOrder = jest.mocked(
          Engine.context.PerpsController.placeOrder,
        );
        const blockedBook = book(
          shallow
            ? [bookLevel(2500, 0.001)]
            : [
                bookLevel(2500, 0.049),
                bookLevel(direction === 'long' ? 2600 : 2400, 1),
              ],
          direction,
        );
        // The live book hook throttles and can resubscribe. Replaying only the
        // first payload drops a recovered book that arrived inside the throttle
        // window, so the CTA stays disabled. Keep the latest book and fan it
        // out to every active subscriber.
        const subscribers = new Set<(value: OrderBookData) => void>();
        let latestBook: OrderBookData | undefined =
          shallow === null ? undefined : blockedBook;
        const deliver = (value: OrderBookData): void => {
          latestBook = value;
          subscribers.forEach((subscriber) => {
            subscriber(value);
          });
        };
        jest
          .mocked(Engine.context.PerpsController.subscribeToOrderBook)
          .mockImplementation(({ callback, onError }) => {
            subscribers.add(callback);
            if (latestBook) {
              callback(latestBook);
            } else {
              onError?.(new Error('order book unavailable'));
            }
            return (): void => {
              subscribers.delete(callback);
            };
          });
        const { stream } = renderPerpsOrderView({
          overrides: eligibleOverrides,
          initialParams: {
            asset: 'ETH',
            direction,
            amount: '120',
            leverage: 4,
          },
          streamOverrides: {
            account,
            positions: [],
            orders: [],
            marketData: [ethMarket],
          },
          extraRoutes: [marketDetailsRoute],
        });

        await waitForDeferredOrderData();
        emitEthPrice(stream);
        const message = strings(
          shallow !== false
            ? 'perps.slippage.insufficient_depth'
            : 'perps.slippage.cannot_fill_reduce_size',
        );
        expect(await screen.findByText(message)).toBeOnTheScreen();
        const submitId = PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON;
        const submit = await screen.findByTestId(submitId);
        expect(submit).toBeDisabled();
        fireEvent.press(submit);
        expect(placeOrder).not.toHaveBeenCalled();

        await act(async () => {
          deliver(book([bookLevel(2500, 1)], direction));
        });
        await waitForEnabledPlaceOrderButton(submitId);
        expect(screen.queryByText(message)).not.toBeOnTheScreen();
        await act(async () => {
          fireEvent.press(screen.getByTestId(submitId));
        });
        await waitFor(() =>
          expect(placeOrder).toHaveBeenCalledWith(
            expect.objectContaining({
              symbol: 'ETH',
              isBuy: direction === 'long',
              orderType: 'market',
              usdAmount: '120',
            }),
          ),
        );
      },
    );
  });

  describe('saved size unit on the real Trade sheet', () => {
    const savedCoinSettings = {
      engine: {
        backgroundState: {
          PerpsController: {
            isEligible: true,
            isFirstTimeUser: { mainnet: false, testnet: false },
            orderBookPreferences: {
              currency: 'base' as const,
              metric: 'total' as const,
            },
          },
        },
      },
    };

    const sizeUnitEvents = (
      events: { name: string; properties: Record<string, unknown> }[],
      name: string,
    ): typeof events => events.filter((event) => event.name === name);

    const orderBookCurrency = (store: {
      getState: () => {
        engine: {
          backgroundState: {
            PerpsController?: {
              orderBookPreferences?: { currency?: string };
            };
          };
        };
      };
    }): string | undefined =>
      store.getState().engine.backgroundState.PerpsController
        ?.orderBookPreferences?.currency;

    it('shows USD and reports usd before the price, then coin once the price can project it', async () => {
      const events: { name: string; properties: Record<string, unknown> }[] =
        [];
      const trackEventSpy = jest
        .spyOn(analytics, 'trackEvent')
        .mockImplementation((event) => {
          events.push({
            name: event.name,
            properties: event.properties as Record<string, unknown>,
          });
        });

      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...savedCoinSettings,
        },
        initialParams: {
          asset: 'ETH',
          direction: 'long',
          amount: '120',
          leverage: 4,
        },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
      });

      expect(
        await screen.findByRole('button', {
          name: new RegExp(strings('perps.trade_sheet.show_asset_value')),
        }),
      ).toBeOnTheScreen();

      await waitFor(() => {
        const considered = sizeUnitEvents(
          events,
          MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED.category,
        );
        expect(considered.length).toBeGreaterThan(0);
        expect(considered[0].properties[PERPS_ANALYTICS_SIZE_UNIT]).toBe('usd');
      });

      emitEthPrice(stream);

      expect(
        await screen.findByRole('button', {
          name: new RegExp(strings('perps.trade_sheet.show_fiat_value')),
        }),
      ).toBeOnTheScreen();

      fireEvent.press(
        await waitForEnabledPlaceOrderButton(
          PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON,
        ),
      );

      await waitFor(() => {
        const placeOrders = sizeUnitEvents(
          events,
          MetaMetricsEvents.PERPS_UI_INTERACTION.category,
        ).filter(
          (event) =>
            event.properties[PERPS_EVENT_PROPERTY.BUTTON_CLICKED] ===
            PERPS_EVENT_VALUE.BUTTON_CLICKED.PLACE_ORDER,
        );
        expect(placeOrders).toEqual([
          expect.objectContaining({
            properties: expect.objectContaining({
              [PERPS_ANALYTICS_SIZE_UNIT]: 'coin',
            }),
          }),
        ]);
      });

      trackEventSpy.mockRestore();
    });

    it('reports usd on Considered after a pre-price USD edit once the price arrives', async () => {
      const events: { name: string; properties: Record<string, unknown> }[] =
        [];
      const trackEventSpy = jest
        .spyOn(analytics, 'trackEvent')
        .mockImplementation((event) => {
          events.push({
            name: event.name,
            properties: event.properties as Record<string, unknown>,
          });
        });

      const { stream } = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          ...savedCoinSettings,
        },
        initialParams: {
          asset: 'ETH',
          direction: 'long',
          amount: '0',
          leverage: 4,
        },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
      });

      fireEvent.press(
        await screen.findByTestId(PerpsAmountDisplaySelectorsIDs.TOUCHABLE),
      );
      fireEvent.press(await screen.findByTestId(KeypadTestIds.KEY_5));
      emitEthPrice(stream);

      expect(
        await screen.findByRole('button', {
          name: new RegExp(strings('perps.trade_sheet.show_asset_value')),
        }),
      ).toBeOnTheScreen();

      await waitFor(() => {
        const considered = sizeUnitEvents(
          events,
          MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED.category,
        );
        expect(considered.length).toBeGreaterThan(0);
        expect(
          considered.every(
            (event) => event.properties[PERPS_ANALYTICS_SIZE_UNIT] === 'usd',
          ),
        ).toBe(true);
      });

      trackEventSpy.mockRestore();
    });

    it('keeps coin sizing after leaving the trade sheet for a tooltip', async () => {
      const amount = '100';
      const price = 2500;
      const szDecimals = 2;
      const coinAmount = formatPositionSize(
        calculatePositionSize({
          amount,
          price,
          szDecimals,
        }),
      );
      const { stream, store } = renderPerpsOrderView({
        overrides: eligibleOverrides,
        initialParams: {
          asset: 'ETH',
          direction: 'long',
          amount,
          leverage: 4,
          defaultSzDecimals: szDecimals,
        },
        streamOverrides: {
          account,
          positions: [],
          orders: [],
          marketData: [ethMarket],
        },
      });
      const unwire = wirePerpsControllerForStore(store);

      try {
        await waitForDeferredOrderData();
        emitEthPrice(stream, '2', String(price));
        // The header can paint a cached mid before order sizing has a price.
        // The coin subtitle appears only once that price can project USD, which
        // is also when the toggle is allowed to persist coin.
        await screen.findByText(`${coinAmount} ETH`);

        fireEvent.press(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_TOGGLE),
        );

        expect(
          await screen.findByRole('button', {
            name: new RegExp(strings('perps.trade_sheet.show_fiat_value')),
          }),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
        ).toHaveTextContent(coinAmount);
        expect(
          screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
        ).toHaveTextContent('ETH');
        expect(orderBookCurrency(store)).toBe('base');

        fireEvent.press(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_ROW),
        );

        expect(
          await screen.findByTestId(PerpsTradeSheetSelectorsIDs.INFO_SCREEN),
        ).toBeOnTheScreen();

        fireEvent.press(
          screen.getByTestId(PerpsTradeSheetSelectorsIDs.INFO_BACK_BUTTON),
        );

        expect(
          await screen.findByRole('button', {
            name: new RegExp(strings('perps.trade_sheet.show_fiat_value')),
          }),
        ).toBeOnTheScreen();
        expect(
          screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
        ).toHaveTextContent(coinAmount);
        expect(
          screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
        ).toHaveTextContent('ETH');
        expect(orderBookCurrency(store)).toBe('base');
        expect(
          screen.queryByTestId(PerpsTradeSheetSelectorsIDs.INFO_SCREEN),
        ).not.toBeOnTheScreen();
      } finally {
        unwire();
      }
    });
  });

  describe('Money account selection', () => {
    const moneyAccountName = strings(
      'confirm.pay_with_bottom_sheet.money_account',
    );
    const perpsBalanceName = strings('perps.adjust_margin.perps_balance');
    const payWithLabel = strings('confirm.label.pay_with');
    const confirmationTxId = 'perps-cv-confirmation-tx';
    const moneyKeyringId = 'perps-order-money-keyring';
    const moneyAddress = '0x1111111111111111111111111111111111111111';
    // 1,000,000 mUSD in atomic units (6 decimals). Higher than any fixture token.
    const fundedMoneyBalance = '1000000000000';

    type OrderViewStore = ReturnType<typeof renderPerpsOrderView>['store'];

    interface PayControllerStub {
      setTransactionConfig: (
        transactionId: string,
        update: (config: TransactionConfig) => void,
      ) => void;
      updateFiatPayment: () => void;
      updatePaymentToken: () => void;
    }

    let orderViewStore: OrderViewStore | undefined;
    let moneyBalanceFetches = 0;
    let moneyBalance = fundedMoneyBalance;
    let restoreMessenger: (() => void) | undefined;
    let previousPayController: PayControllerStub | undefined;
    let previousFetchGasFeeEstimates: unknown;
    let restoreFlushState: (() => void) | undefined;
    let previousPayState: unknown;

    const payControllerKey = 'TransactionPayController';

    const engineWithState = Engine as unknown as {
      state?: Record<string, unknown>;
    };

    const payControllerContext = () =>
      Engine.context as unknown as {
        TransactionPayController?: PayControllerStub;
      };

    const publishPayTransactionData = (
      transactionId: string,
      data: Record<string, unknown>,
    ) => {
      const store = orderViewStore;
      if (!store) {
        return;
      }
      const backgroundState = store.getState().engine.backgroundState as Record<
        string,
        | {
            transactionData?: Record<string, Record<string, unknown>>;
          }
        | undefined
      >;
      const current = backgroundState[payControllerKey] ?? {
        transactionData: {},
      };
      const nextController = {
        ...current,
        transactionData: {
          ...(current.transactionData ?? {}),
          [transactionId]: {
            ...(current.transactionData?.[transactionId] ?? {}),
            ...data,
          },
        },
      };
      engineWithState.state = {
        ...(engineWithState.state ?? {}),
        [payControllerKey]: nextController,
      };
      store.dispatch(updateBgState({ key: payControllerKey }));
    };

    const publishPaymentOverride = (
      transactionId: string,
      paymentOverride: PaymentOverride,
    ) => publishPayTransactionData(transactionId, { paymentOverride });

    beforeEach(() => {
      moneyBalanceFetches = 0;
      moneyBalance = fundedMoneyBalance;
      orderViewStore = undefined;
      // Pay quotes and totals written by an earlier test must not reach this one.
      previousPayState = engineWithState.state?.[payControllerKey];
      if (engineWithState.state) {
        delete engineWithState.state[payControllerKey];
      }
      const messengerCall = Engine.controllerMessenger.call as jest.Mock;
      const previousImplementation = messengerCall.getMockImplementation();
      messengerCall.mockImplementation((action: string, ...args: unknown[]) => {
        if (action === 'MoneyAccountBalanceService:fetchBalanceWithFallback') {
          moneyBalanceFetches += 1;
          return Promise.resolve({
            musdBalance: '0',
            vmusdValueInMusd: moneyBalance,
            totalBalance: moneyBalance,
            source: 'api',
            usedFallback: false,
          });
        }
        return previousImplementation
          ? previousImplementation(action, ...args)
          : Promise.resolve(undefined);
      });
      restoreMessenger = () => {
        if (previousImplementation) {
          messengerCall.mockImplementation(previousImplementation);
        } else {
          messengerCall.mockReset();
        }
      };

      const engineContext = payControllerContext();
      previousPayController = engineContext.TransactionPayController;
      engineContext.TransactionPayController = {
        setTransactionConfig(transactionId, update) {
          const config: TransactionConfig = {};
          update(config);
          if (config.paymentOverride) {
            publishPaymentOverride(transactionId, config.paymentOverride);
          }
        },
        updateFiatPayment() {
          return undefined;
        },
        updatePaymentToken() {
          return undefined;
        },
      };

      const gasFeeController = Engine.context.GasFeeController as unknown as {
        fetchGasFeeEstimates?: () => Promise<undefined>;
      };
      previousFetchGasFeeEstimates = gasFeeController.fetchGasFeeEstimates;
      gasFeeController.fetchGasFeeEstimates = async () => undefined;
      const flushState = jest
        .spyOn(EngineService, 'flushState')
        .mockImplementation(() => undefined);
      restoreFlushState = () => {
        flushState.mockRestore();
      };
    });

    afterEach(() => {
      restoreMessenger?.();
      restoreMessenger = undefined;
      const engineContext = payControllerContext();
      if (previousPayController === undefined) {
        delete engineContext.TransactionPayController;
      } else {
        engineContext.TransactionPayController = previousPayController;
      }
      const gasFeeController = Engine.context.GasFeeController as {
        fetchGasFeeEstimates?: unknown;
      };
      if (previousFetchGasFeeEstimates === undefined) {
        delete gasFeeController.fetchGasFeeEstimates;
      } else {
        gasFeeController.fetchGasFeeEstimates = previousFetchGasFeeEstimates;
      }
      restoreFlushState?.();
      restoreFlushState = undefined;
      orderViewStore = undefined;
      if (engineWithState.state) {
        if (previousPayState === undefined) {
          delete engineWithState.state[payControllerKey];
        } else {
          engineWithState.state[payControllerKey] = previousPayState;
        }
      }
    });

    const renderMoneyAccountOrder = (streamOverrides: PerpsStreamOverrides) => {
      const result = renderPerpsOrderView({
        overrides: {
          ...eligibleOverrides,
          settings: {
            perpsChartPreferences: {
              preferredCandlePeriod: CandlePeriod.FifteenMinutes,
            },
          },
          engine: {
            backgroundState: {
              ...eligibleOverrides.engine.backgroundState,
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  perpsTradeWithAnyTokenIsEnabled: {
                    enabled: true,
                    minimumVersion: '0.0.0',
                  },
                  confirmations_pay_extended: {
                    enableMoneyAccountTransactions: {
                      perpsDepositAndOrder: true,
                    },
                    defaultPaySelectedSection: {
                      perpsDepositAndOrder: 'money-account',
                    },
                  },
                },
              },
              KeyringController: {
                keyrings: [
                  {
                    type: ExtendedKeyringTypes.hd,
                    accounts: [],
                    metadata: { id: moneyKeyringId, name: '' },
                  },
                ],
              },
              MoneyAccountController: {
                moneyAccounts: {
                  'money-1': {
                    id: 'money-1',
                    address: moneyAddress,
                    type: 'eip155:eoa',
                    scopes: [],
                    methods: [],
                    options: {
                      entropy: {
                        type: 'mnemonic',
                        id: moneyKeyringId,
                        derivationPath: "m/44'/60'/1'/0/0",
                        groupIndex: 0,
                      },
                      exportable: false,
                    },
                  },
                },
              },
              TransactionController: {
                transactions: [
                  {
                    id: confirmationTxId,
                    chainId: '0xa4b1',
                    networkClientId: 'arbitrum-mainnet',
                    status: TransactionStatus.unapproved,
                    time: 0,
                    type: TransactionType.perpsDepositAndOrder,
                    txParams: {
                      from: '0x1234567890123456789012345678901234567890',
                      to: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
                      value: '0x0',
                      data: '0xa9059cbb000000000000000000000000000000000000000000000000000000000000dead0000000000000000000000000000000000000000000000000000000000000000',
                    },
                  },
                ],
              },
            },
          },
        },
        initialParams: {
          asset: 'ETH',
          direction: 'long',
          amount: '120',
          leverage: 4,
        },
        streamOverrides: {
          positions: [],
          orders: [],
          marketData: [ethMarket],
          ...streamOverrides,
        },
        extraRoutes: [marketDetailsRoute],
      });
      orderViewStore = result.store;
      return result;
    };

    const payWithRow = () =>
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW);

    it('keeps Perps balance selected while available to trade has not arrived', async () => {
      const { stream } = renderMoneyAccountOrder({
        account: accountWithBalance('1000'),
        availableToTrade: null,
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      expect(
        await screen.findByTestId(
          PerpsTradeSheetSelectorsIDs.PAY_WITH_SKELETON,
        ),
      ).toBeOnTheScreen();
      // The balance query and the sheet-open callback are the two async gates
      // that would otherwise select the Money account. Wait for both, then
      // assert the hold-back.
      await waitFor(() => {
        expect(moneyBalanceFetches).toBeGreaterThan(0);
      });
      await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      });

      expect(payWithRow().props.accessibilityLabel).toContain(perpsBalanceName);
      expect(payWithRow().props.accessibilityLabel).not.toContain(
        moneyAccountName,
      );
      expect(screen.queryByText(moneyAccountName)).toBeNull();
    });

    const usdcArbitrum = '0xaf88d065e77c8cc2239327c5edb3a432268e5831';

    // Renders a $120 ETH long at 4x paid from the Money account, with the Pay
    // state the order view reads: the deposit token, a payment token and a
    // settled price. Pay amount writes are the real transaction data writes.
    const renderPayAmountOrder = async () => {
      const payAmountWrites = jest.mocked(
        Engine.context.TransactionController.updateEditableParams,
      );
      payAmountWrites.mockClear();
      (
        Engine.context.PerpsController.calculateFees as jest.Mock
      ).mockResolvedValue({
        feeRate: 0.0005,
        feeAmount: 0,
        protocolFeeRate: 0.00045,
        metamaskFeeRate: 0.00005,
      });
      const { stream } = renderMoneyAccountOrder({
        account: accountWithBalance('0'),
        availableToTrade: { long: '0', short: '0' },
      });
      await waitForDeferredOrderData();
      act(() =>
        publishPayTransactionData(confirmationTxId, {
          tokens: [{ address: usdcArbitrum, chainId: '0xa4b1', decimals: 6 }],
          paymentToken: {
            assetId: `eip155:42161/erc20:${usdcArbitrum}`,
            balanceFiat: String(Number(moneyBalance) / 1e6),
            balanceHuman: String(Number(moneyBalance) / 1e6),
            balanceRaw: moneyBalance,
            balanceUsd: String(Number(moneyBalance) / 1e6),
            decimals: 6,
            symbol: 'USDC',
          },
        }),
      );
      emitEthPrice(stream);
      const writtenUsd = () =>
        payAmountWrites.mock.calls.map(
          ([, txParams]) =>
            Number(BigInt(`0x${String(txParams.data).slice(-64)}`)) / 1e6,
        );
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeGreaterThan(30);
      });
      // Once the fee rate and price are known, the form can clamp the $120 size
      // to what the balance allows, which writes a new Pay amount. Wait for the
      // amount display and for writes to stop, so a test's quote answers the
      // last request rather than one that is about to be replaced.
      await screen.findByTestId(PerpsAmountDisplaySelectorsIDs.TOUCHABLE);
      let settledWrites = -1;
      while (settledWrites !== payAmountWrites.mock.calls.length) {
        settledWrites = payAmountWrites.mock.calls.length;
        await waitForDeferredOrderData();
      }
      const emitTick = async (price: string) => {
        emitEthPrice(stream, '2', price);
        await waitForDeferredOrderData();
      };
      return { payAmountWrites, writtenUsd, emitTick };
    };

    // Pay quote totals for a source amount in USD, with the given maximum
    // source gas paid in the same token.
    const publishPayQuote = (sourceUsd: number, maxGasUsd: number) => {
      const usdAmount = (usd: number) => ({
        usd: String(usd),
        fiat: String(usd),
        raw: String(Math.round(usd * 1e6)),
        human: String(usd),
      });
      act(() =>
        publishPayTransactionData(confirmationTxId, {
          isLoading: false,
          quotes: [{ strategy: 'relay' }],
          totals: {
            fees: {
              isSourceGasFeeToken: true,
              provider: { usd: '0', fiat: '0' },
              sourceNetwork: {
                estimate: usdAmount(maxGasUsd),
                max: usdAmount(maxGasUsd),
              },
              targetNetwork: { usd: '0', fiat: '0' },
            },
            sourceAmount: usdAmount(sourceUsd),
            targetAmount: { usd: String(sourceUsd), fiat: String(sourceUsd) },
            total: { usd: String(sourceUsd), fiat: String(sourceUsd) },
            estimatedDuration: 0,
          },
        }),
      );
    };

    const commitSixtyDollarSize = async () => {
      fireEvent.press(
        await screen.findByTestId(PerpsAmountDisplaySelectorsIDs.TOUCHABLE),
      );
      await screen.findByTestId(
        PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
      );
      for (let index = 0; index < 3; index += 1) {
        fireEvent.press(screen.getByTestId(KeypadTestIds.DELETE_BUTTON));
      }
      fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_6));
      fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_0));
      fireEvent.press(
        screen.getByTestId(
          PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
        ),
      );
    };

    it('keeps the Pay amount through in-band mark ticks', async () => {
      // Arrange
      const { payAmountWrites, emitTick } = await renderPayAmountOrder();
      const writesAfterQuote = payAmountWrites.mock.calls.length;

      // Act: mark ticks that move the required deposit by a few cents
      for (const price of ['2501', '2502', '2499', '2503']) {
        await emitTick(price);
      }

      // Assert: no new Pay amount
      expect(payAmountWrites.mock.calls.length).toBe(writesAfterQuote);
    });

    it('keeps a covering Pay quote after a mark drop', async () => {
      // Arrange: Pay returns an executable quote for the written amount
      const { payAmountWrites, writtenUsd, emitTick } =
        await renderPayAmountOrder();
      const writesAfterQuote = payAmountWrites.mock.calls.length;
      publishPayQuote(writtenUsd().at(-1) ?? 0, 0);
      await waitForEnabledPlaceOrderButton();

      // Act: the mark drops
      await emitTick('2450');

      // Assert: the covering quote stays, and the order stays placeable
      expect(payAmountWrites.mock.calls.length).toBe(writesAfterQuote);
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
      ).not.toBeDisabled();
    });

    it('writes a larger Pay amount when the mark rises past the quote', async () => {
      // Arrange
      const { writtenUsd, emitTick } = await renderPayAmountOrder();
      const quotedUsd = writtenUsd().at(-1) ?? 0;

      // Act: the mark rises past what the quoted amount covers
      await emitTick('2600');

      // Assert: a new, larger Pay amount
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeGreaterThan(quotedUsd);
      });
    });

    it('writes a smaller Pay amount for a smaller committed size', async () => {
      // Arrange
      const { writtenUsd } = await renderPayAmountOrder();
      const quotedUsd = writtenUsd().at(-1) ?? 0;
      await waitFor(() => {
        expect(
          screen.queryByTestId(
            PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED,
          ),
        ).toBeNull();
      });

      // Act: the user commits a $60 size on the keypad
      await commitSixtyDollarSize();

      // Assert: the smaller size writes a smaller Pay amount
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeLessThan(quotedUsd * 0.7);
      });
    });

    it('drops headroom Pay cannot fund and re-enables Place Order on the exact quote', async () => {
      // Arrange: $32.40 funds the exact ~$32.25 deposit plus $0.10 gas, not
      // the deposit with headroom plus gas.
      moneyBalance = '32400000';
      const { writtenUsd } = await renderPayAmountOrder();
      const bufferedUsd = writtenUsd().at(-1) ?? 0;

      // Act: Pay quotes the buffered amount with $0.10 maximum gas
      publishPayQuote(bufferedUsd, 0.1);

      // Assert: the exact deposit replaces the buffered one
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeLessThan(bufferedUsd);
      });
      const exactUsd = writtenUsd().at(-1) ?? 0;
      expect(exactUsd + 0.1).toBeLessThanOrEqual(32.4);

      // Act: Pay returns the replacement quote for the exact amount
      publishPayQuote(exactUsd, 0.1);

      // Assert: the order can be placed
      await waitForEnabledPlaceOrderButton();
    });

    it('retries a lower exact Pay amount after a mark drop when the exact quote is unfunded', async () => {
      // Arrange: $33.00 funds neither the buffered nor the exact ~$32.25
      // deposit plus $0.85 gas
      moneyBalance = '33000000';
      const { writtenUsd, emitTick } = await renderPayAmountOrder();
      publishPayQuote(writtenUsd().at(-1) ?? 0, 0.85);
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeLessThan(32.4);
      });
      const exactUsd = writtenUsd().at(-1) ?? 0;
      expect(exactUsd + 0.85).toBeGreaterThan(33);
      publishPayQuote(exactUsd, 0.85);
      expect(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
      ).toBeDisabled();

      // Act: the mark drops the required deposit
      await emitTick('2470');

      // Assert: a smaller exact amount replaces the rejected quote
      await waitFor(() => {
        expect(writtenUsd().at(-1)).toBeLessThan(exactUsd);
      });
      const lowerUsd = writtenUsd().at(-1) ?? 0;
      expect(lowerUsd + 0.85).toBeLessThanOrEqual(33);

      // Act: Pay returns the replacement quote
      publishPayQuote(lowerUsd, 0.85);

      // Assert: the order can be placed
      await waitForEnabledPlaceOrderButton();
    });

    it('keeps headroom for a new size while the earlier quote still shows insufficient funds', async () => {
      // Arrange: the $60 request with no Pay result yet
      moneyBalance = '32400000';
      const first = await renderPayAmountOrder();
      await commitSixtyDollarSize();
      await waitFor(() => {
        expect(first.writtenUsd().at(-1)).toBeLessThan(25);
      });
      const sixtyWithoutAlertUsd = first.writtenUsd().at(-1);
      await act(async () => {
        cleanup();
      });

      // Arrange: an insufficient result for the $120 request
      const second = await renderPayAmountOrder();
      publishPayQuote(second.writtenUsd().at(-1) ?? 0, 0.1);
      await waitFor(() => {
        expect(second.writtenUsd().at(-1)).toBeLessThan(32.4);
      });

      // Act: commit the same $60 size before Pay returns anything new
      await commitSixtyDollarSize();

      // Assert: the $60 request keeps its headroom; the old alert does not apply
      await waitFor(() => {
        expect(second.writtenUsd().at(-1)).toBeLessThan(25);
      });
      expect(second.writtenUsd().at(-1)).toBe(sixtyWithoutAlertUsd);
    });

    it('selects the Money account once available to trade is zero', async () => {
      const { stream } = renderMoneyAccountOrder({
        account: accountWithBalance('0'),
        availableToTrade: { long: '0', short: '0' },
      });

      await waitForDeferredOrderData();
      emitEthPrice(stream);

      // Money balance query plus the sheet open callback.
      await waitFor(() => {
        expect(payWithRow().props.accessibilityLabel).toContain(
          `${payWithLabel}, ${moneyAccountName}`,
        );
        expect(
          screen.queryByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_SKELETON),
        ).toBeNull();
      });

      expect(
        screen.getByText(moneyAccountName, { exact: false }),
      ).toBeOnTheScreen();
      expect(payWithRow().props.accessibilityLabel).not.toContain(
        perpsBalanceName,
      );
    });
  });
});
