import '../../../../../../../tests/component-view/mocks';
import {
  act,
  fireEvent,
  userEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { lightTheme } from '@metamask/design-tokens';
import NetInfo from '@react-native-community/netinfo';
import { strings } from '../../../../../../../locales/i18n';
import {
  renderBridgeViewWithModals as renderBridgeView,
  renderBridgeViewWithRecurringOrderDetails,
} from '../../../../../../../tests/component-view/renderers/bridge';
import { describeForPlatforms } from '../../../../../../../tests/component-view/platform';
import {
  setOrdersNetworkFilter,
  setRecurringEveryUnit,
  setRecurringEveryValue,
  setRecurringPriceRange,
  setRecurringRepeatCount,
  setSourceAmount,
} from '../../../../../../core/redux/slices/bridge';
import { BridgeViewSelectorsIDs } from '../BridgeView.testIds';
import { BridgeTabKey } from '../BridgeView.constants';
import { RecurringScheduleFieldsSelectorsIDs } from '../../../components/RecurringScheduleFields';
import { RecurringIntervalSheetSelectorsIDs } from '../../../components/RecurringIntervalSheet';
import { RecurringRepeatInfoSheetSelectorsIDs } from '../../../components/RecurringRepeatInfoSheet';
import { PriceRangeRowSelectorsIDs } from '../../../components/PriceRangeRow';
import { PriceRangeSheetSelectorsIDs } from '../../../components/PriceRangeSheet';
import { CostToleranceRowSelectorsIDs } from '../../../components/LimitOrderDetails/CostToleranceRow/testIds';
import { SwapsLimitOrderCostToleranceModalSelectorsIDs } from '../../../components/SwapsLimitOrderCostToleranceModal/testIds';
import { LimitOrderCostToleranceInfoSheetSelectorsIDs } from '../../../components/LimitOrderCostToleranceInfoSheet/LimitOrderCostToleranceInfoSheet.testIds';
import { OrdersTabsSelectorsIDs } from '../../../components/OrdersTabs';
import { OpenOrderRowSelectorsIDs } from '../../../components/OpenOrderRow';
import { BuildQuoteSelectors } from '../../../../Ramp/Aggregator/Views/BuildQuote/BuildQuote.testIds';
import {
  MOCK_RECURRING_CANCELLED_ORDER,
  MOCK_RECURRING_CANCELLED_UNFILLED_ORDER,
  MOCK_RECURRING_COMPLETED_ORDER,
  MOCK_RECURRING_EXPIRED_ORDER,
  MOCK_RECURRING_OPEN_ORDER,
  MOCK_RECURRING_OPEN_ORDER_2,
  MOCK_RECURRING_OPEN_ORDER_3,
} from '../../../api/recurringOrders.mock';
import { RecurringOrderDetailsViewSelectorsIDs } from '../../RecurringOrderDetailsView/RecurringOrderDetailsView.testIds';
import {
  type ListRecurringOrdersResponse,
  RecurringOrderState,
  type RecurringOrder,
} from '../../../api/recurringOrders.types';
import {
  formatRecurringExecutionPrice,
  formatRecurringInterval,
  formatRecurringOrderDate,
  formatRecurringPriceRange,
  formatRecurringTokenAmount,
  getRecurringOrderFilledPercent,
} from '../../../utils/recurringOrders';
import {
  applyPercentToPrice,
  formatExchangeRate,
  formatPriceRangeLabel,
  formatTokenPrice,
  type RecurringPriceRange,
  USD_PRICE_RANGE_CURRENCY,
} from '../../../utils/priceRange';
import {
  clearRecurringOrdersDataServiceMock,
  getMockRecurringOrders,
  setupRecurringOrdersDataServiceMock,
} from '../../../../../../../tests/component-view/api-mocking/recurringOrders';
import type NetInfoMock from '../../../../../../__mocks__/@react-native-community/netinfo';

const errorColor = lightTheme.colors.error.default;
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const MUSD_ADDRESS = '0xaca92e438df0b2401ff60da7e4337b687a2435da';
const ETH_USD_RATE = 2000;
const ETH_EUR_RATE = 1800;
const MUSD_ETH_PRICE = 0.0005;
const MUSD_USD_RATE = ETH_USD_RATE * MUSD_ETH_PRICE;
const PEPE_ETH_RATE = 0.00000000211;
const PEPE_USD_RATE = ETH_USD_RATE * PEPE_ETH_RATE;
const GROW_USD_RATE = 0.0196;
const recurringOrdersRequest = jest.fn(getMockRecurringOrders);
const STORED_USD_PRICE_RANGE: RecurringPriceRange = {
  tokenSide: 'dest',
  currency: USD_PRICE_RANGE_CURRENCY,
  min: '0.90',
  max: '1.10',
};

function renderRecurringPriceRangeView({
  currentCurrency = 'usd',
  destUsdRate = MUSD_USD_RATE,
}: {
  currentCurrency?: 'usd' | 'eur';
  destUsdRate?: number;
} = {}) {
  const ethFiatRate = currentCurrency === 'usd' ? ETH_USD_RATE : ETH_EUR_RATE;
  const musdFiatRate = ethFiatRate * (destUsdRate / ETH_USD_RATE);

  return renderBridgeView({
    deterministicFiat: true,
    overrides: {
      engine: {
        backgroundState: {
          AssetsController: {
            selectedCurrency: currentCurrency,
            assetsInfo: {
              'eip155:1/slip44:60': {
                type: 'native',
                decimals: 18,
                symbol: 'ETH',
                name: 'Ether',
              },
              [`eip155:1/erc20:${MUSD_ADDRESS}`]: {
                type: 'erc20',
                decimals: 18,
                symbol: 'mUSD',
                name: 'mUSD',
              },
            },
            assetsPrice: {
              'eip155:1/slip44:60': {
                assetPriceType: 'fungible',
                price: ethFiatRate,
                usdPrice: ETH_USD_RATE,
                lastUpdated: Date.now(),
              },
              // Priced at one USD and converted into the selected fiat. The
              // compat selector converts this into the native-denominated
              // market data the rate helpers expect.
              [`eip155:1/erc20:${MUSD_ADDRESS}`]: {
                assetPriceType: 'fungible',
                price: musdFiatRate,
                usdPrice: destUsdRate,
                lastUpdated: Date.now(),
              },
            },
          },
        },
      },
    },
  });
}

// The pressed page mounts as a preview before the tab commits, and the
// Recurring token defaults are only applied once it does. Without an `idle`
// event the commit waits on a real-time fallback that a slow runner can push
// past a `waitFor` timeout, so settle the pager and wait for the previous
// page to be swapped out.
async function openRecurringTab(
  renderResult: ReturnType<typeof renderBridgeView>,
) {
  fireEvent.press(
    renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_TAB),
  );

  await waitFor(() => {
    expect(
      renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_CONTAINER),
    ).toBeOnTheScreen();
  });
  await settlePager(renderResult);
  await waitFor(() => {
    expect(
      renderResult.getByTestId(
        `${BridgeViewSelectorsIDs.TAB_PAGE_SKELETON}-${BridgeTabKey.Market}`,
      ),
    ).toBeOnTheScreen();
  });
}

// The native pager never reports that it stopped scrolling in Jest, and the
// previous tab stays mounted until it does.
async function settlePager(renderResult: ReturnType<typeof renderBridgeView>) {
  await act(async () => {
    fireEvent(
      renderResult.getByTestId(BridgeViewSelectorsIDs.TABS_CONTENT),
      'pageScrollStateChanged',
      { nativeEvent: { pageScrollState: 'idle' } },
    );
  });
}

function assertRecurringOrderSummary(
  renderResult: ReturnType<typeof renderBridgeView>,
  order: RecurringOrder,
) {
  const filledPercent = getRecurringOrderFilledPercent(order);
  const interval = formatRecurringInterval(order.schedule);
  const summary = within(
    renderResult.getByTestId(RecurringOrderDetailsViewSelectorsIDs.SUMMARY),
  );

  expect(
    summary.getByText(strings('bridge.recurring.filled')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.interval')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.size_per_order')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.price_range.label')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.total_received')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.average_execution_price')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.start_date')),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(strings('bridge.recurring.end_date')),
  ).toBeOnTheScreen();
  expect(
    renderResult.getByTestId(
      RecurringOrderDetailsViewSelectorsIDs.FILLED_VALUE,
    ),
  ).toHaveTextContent(
    `${formatRecurringTokenAmount(
      order.fillData.src.amount,
      order.src.asset.decimals,
    )} / ${formatRecurringTokenAmount(
      order.totalAmount,
      order.src.asset.decimals,
    )} ${order.src.asset.symbol} (${filledPercent}%)`,
  );
  expect(
    summary.getByText(
      strings('bridge.recurring.schedule_summary', {
        interval,
        count: order.schedule.repeatCount,
      }),
    ),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(
      `${formatRecurringTokenAmount(
        order.src.amount,
        order.src.asset.decimals,
      )} ${order.src.asset.symbol}`,
    ),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(
      formatRecurringPriceRange({
        priceRange: order.priceRange,
        currentCurrency: 'USD',
        usdToCurrentCurrencyRate: 1,
      }),
    ),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(
      `${formatRecurringTokenAmount(
        order.fillData.dest.amount,
        order.dest.asset.decimals,
      )} ${order.dest.asset.symbol}`,
    ),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(
      formatRecurringExecutionPrice({
        priceUsd: order.fillData.averageExecutionPriceUsd,
        currentCurrency: 'USD',
        usdToCurrentCurrencyRate: 1,
      }),
    ),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(formatRecurringOrderDate(order.timingData.createdAt)),
  ).toBeOnTheScreen();
  expect(
    summary.getByText(formatRecurringOrderDate(order.timingData.endsAt)),
  ).toBeOnTheScreen();
}

function assertRecurringOrderRow(
  renderResult: ReturnType<typeof renderBridgeView>,
  order: RecurringOrder,
) {
  const isOpen = order.state === RecurringOrderState.Open;
  const row = within(
    renderResult.getByTestId(
      isOpen
        ? RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(order.id)
        : RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(order.id),
    ),
  );

  expect(
    row.getByText(
      strings('bridge.recurring.pair', {
        source: order.src.asset.symbol,
        dest: order.dest.asset.symbol,
      }),
    ),
  ).toBeOnTheScreen();
  expect(
    row.getByText(
      strings('bridge.recurring.schedule_summary', {
        interval: formatRecurringInterval(order.schedule),
        count: order.schedule.repeatCount,
      }),
    ),
  ).toBeOnTheScreen();
  expect(
    row.getByText(
      `+${formatRecurringTokenAmount(
        order.fillData.dest.amount,
        order.dest.asset.decimals,
      )} ${order.dest.asset.symbol}`,
    ),
  ).toBeOnTheScreen();
  const isClosedUnfilled = order.state === RecurringOrderState.Cancelled;
  const filledPercent = getRecurringOrderFilledPercent(order);
  expect(
    row.getByText(
      isClosedUnfilled
        ? strings('bridge.recurring.cancelled_at_percent', {
            percent: filledPercent,
          })
        : strings('bridge.recurring.percent_filled', {
            percent: filledPercent,
          }),
    ),
  ).toBeOnTheScreen();

  expect(
    row.queryByText(strings('bridge.recurring.completed')),
  ).not.toBeOnTheScreen();
  expect(
    row.queryByText(strings('bridge.recurring.cancelled')),
  ).not.toBeOnTheScreen();
  expect(
    row.queryByText(strings('bridge.limit.expired')),
  ).not.toBeOnTheScreen();

  expect(row.getByTestId(OpenOrderRowSelectorsIDs.TITLE)).toHaveStyle({
    color: isClosedUnfilled
      ? lightTheme.colors.text.alternative
      : lightTheme.colors.text.default,
  });
  const isClosedUnfilledPrimary =
    isClosedUnfilled && order.fillData.count === 0;
  expect(row.getByTestId(OpenOrderRowSelectorsIDs.PRIMARY)).toHaveStyle({
    color: isClosedUnfilledPrimary
      ? lightTheme.colors.text.alternative
      : lightTheme.colors.success.default,
  });
}

async function openEveryKeypad(
  renderResult: ReturnType<typeof renderBridgeView>,
) {
  fireEvent(
    renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    'pressIn',
  );

  await waitFor(() => {
    expect(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    ).toBeOnTheScreen();
  });
}

async function openRepeatKeypad(
  renderResult: ReturnType<typeof renderBridgeView>,
) {
  fireEvent(
    renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT),
    'pressIn',
  );

  await waitFor(() => {
    expect(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    ).toBeOnTheScreen();
  });
}

async function openAmountKeypad(
  renderResult: ReturnType<typeof renderBridgeView>,
) {
  fireEvent(
    renderResult.getByTestId(
      BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_INPUT,
    ),
    'pressIn',
  );

  await waitFor(() => {
    expect(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    ).toBeOnTheScreen();
  });
}

async function seedPriceRangeAfterTokens(
  renderResult: ReturnType<typeof renderBridgeView>,
  priceRange: RecurringPriceRange,
) {
  await waitFor(() => {
    expect(renderResult.store.getState().bridge.destToken?.symbol).toBe('mUSD');
  });
  act(() => {
    renderResult.store.dispatch(setRecurringPriceRange(priceRange));
  });
}

async function openPriceRangeSheet(
  renderResult: ReturnType<typeof renderBridgeView>,
  expectedTokenSymbol = 'ETH',
) {
  fireEvent.press(renderResult.getByTestId(PriceRangeRowSelectorsIDs.ROW));

  await waitFor(() => {
    expect(
      renderResult.getByTestId(PriceRangeSheetSelectorsIDs.SHEET),
    ).toBeOnTheScreen();
  });
  await waitFor(() => {
    expect(
      renderResult.getByText(
        strings('bridge.recurring.price_range.min_token_price', {
          symbol: expectedTokenSymbol,
        }),
      ),
    ).toBeOnTheScreen();
  });
}

async function openPriceRangeKeypad(
  renderResult: ReturnType<typeof renderBridgeView>,
  field: 'min' | 'max',
) {
  fireEvent(
    renderResult.getByTestId(
      field === 'min'
        ? PriceRangeSheetSelectorsIDs.MIN_INPUT
        : PriceRangeSheetSelectorsIDs.MAX_INPUT,
    ),
    'pressIn',
  );

  await waitFor(() => {
    expect(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    ).toBeOnTheScreen();
  });
}

function typePriceRangeDigits(
  renderResult: ReturnType<typeof renderBridgeView>,
  digits: string,
): void {
  for (const digit of digits) {
    fireEvent.press(
      renderResult.getByTestId(
        digit === '.' ? 'keypad-key-dot' : `keypad-key-${digit}`,
      ),
    );
  }
}

async function selectPriceRangeDestToken(
  renderResult: ReturnType<typeof renderBridgeView>,
) {
  fireEvent.press(
    renderResult.getByTestId(PriceRangeSheetSelectorsIDs.TOKEN_OPTION('dest')),
  );

  await waitFor(() => {
    expect(
      renderResult.getByText(
        strings('bridge.recurring.price_range.min_token_price', {
          symbol: 'mUSD',
        }),
      ),
    ).toBeOnTheScreen();
  });
}

describeForPlatforms('BridgeRecurringBuyView', () => {
  beforeEach(() => {
    netInfoMock.__setMockNetInfo({
      type: 'wifi',
      isInternetReachable: true,
    });
    recurringOrdersRequest.mockClear();
    recurringOrdersRequest.mockImplementation(getMockRecurringOrders);
    setupRecurringOrdersDataServiceMock({
      recurringOrders: recurringOrdersRequest,
    });
  });

  afterEach(() => {
    clearRecurringOrdersDataServiceMock();
    netInfoMock.__resetMockNetInfo();
  });

  it('shows default every 1 hour and repeat 10 after opening the recurring tab', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);

    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('1');
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    ).toHaveTextContent(strings('bridge.recurring.unit.hour'));
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveDisplayValue('10');
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).not.toHaveStyle({ color: errorColor });
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).not.toHaveStyle({ color: errorColor });
  });

  it('adds spacing above visible banners only', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    const bannersWrapper = renderResult.getByTestId(
      BridgeViewSelectorsIDs.RECURRING_BANNERS_WRAPPER,
    );

    fireEvent(bannersWrapper, 'layout', {
      nativeEvent: { layout: { height: 20, width: 0, x: 0, y: 0 } },
    });
    expect(bannersWrapper).toHaveStyle({ marginTop: 8 });

    fireEvent(bannersWrapper, 'layout', {
      nativeEvent: { layout: { height: 20, width: 0, x: 0, y: 0 } },
    });
    expect(bannersWrapper).toHaveStyle({ marginTop: 8 });

    fireEvent(bannersWrapper, 'layout', {
      nativeEvent: { layout: { height: 0, width: 0, x: 0, y: 0 } },
    });
    expect(bannersWrapper).not.toHaveStyle({ marginTop: 8 });
  });

  it('appends keypad digits to the every value', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(renderResult.getByTestId('keypad-key-2'));

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('12');
    });
  });

  it('shows the plural every unit only when every is greater than 1', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(renderResult.getByTestId('keypad-key-2'));

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit_plural.hour'));
    });

    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit.hour'));
    });
  });

  it('updates only the repeat value when the repeat input is focused', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
      'pressIn',
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).toBeOnTheScreen();
    });
    expect(renderResult.queryByText('25%')).not.toBeOnTheScreen();
    expect(renderResult.queryByText('50%')).not.toBeOnTheScreen();
    expect(renderResult.queryByText('75%')).not.toBeOnTheScreen();
    fireEvent.press(renderResult.getByTestId('keypad-key-1'));

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
        ),
      ).toHaveDisplayValue('101');
    });
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('1');
  });

  it.each([
    ['source amount', openAmountKeypad],
    ['Every', openEveryKeypad],
    ['Repeats', openRepeatKeypad],
  ])(
    'closes the keypad when tapping outside the active %s input',
    async (_inputName, openKeypad) => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openKeypad(renderResult);
      fireEvent(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_BUY_DISMISS_AREA,
        ),
        'responderRelease',
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
        ).not.toBeOnTheScreen();
      });
    },
  );

  it('closes the keypad when tapping a banner', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent(
      renderResult.getByTestId(
        BridgeViewSelectorsIDs.RECURRING_BANNERS_WRAPPER,
      ),
      'touchEnd',
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).not.toBeOnTheScreen();
    });
  });

  it('keeps every at 0 and invalid after the keypad is closed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('0');
    });
    fireEvent(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.CONTAINER),
      'responderRelease',
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).not.toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('0');
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveStyle({ color: errorColor });
    expect(
      renderResult.queryByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_ERROR,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps repeat at 0 and invalid after the keypad is closed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
      'pressIn',
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
        ),
      ).toHaveDisplayValue('0');
    });
    fireEvent(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.CONTAINER),
      'responderRelease',
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).not.toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveDisplayValue('0');
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveStyle({ color: errorColor });
    expect(
      renderResult.queryByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_ERROR,
      ),
    ).not.toBeOnTheScreen();
  });

  it('keeps a 0 every value after leaving and returning to the recurring tab', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('0');
    });

    fireEvent.press(
      renderResult.getByTestId(BridgeViewSelectorsIDs.MARKET_TAB),
    );
    await settlePager(renderResult);
    await waitFor(() => {
      expect(
        renderResult.queryByTestId(
          RecurringScheduleFieldsSelectorsIDs.CONTAINER,
        ),
      ).not.toBeOnTheScreen();
    });

    await openRecurringTab(renderResult);

    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('0');
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveStyle({ color: errorColor });
  });

  it('does not add a decimal when the period key is pressed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(renderResult.getByTestId('keypad-key-dot'));

    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('1');
  });

  it('commits the selected interval unit when an option is pressed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringIntervalSheetSelectorsIDs.OPTION('day'),
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit.day'));
    });
  });

  it('commits month as the interval unit when an option is pressed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringIntervalSheetSelectorsIDs.OPTION('month'),
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit.month'));
    });
  });

  it('opens the repeat info sheet from the info icon', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INFO_BUTTON,
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringRepeatInfoSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(RecurringRepeatInfoSheetSelectorsIDs.BODY),
    ).toHaveTextContent(strings('bridge.recurring.repeat_info_body'));
  });

  it('closes the repeat info sheet from the close button', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INFO_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringRepeatInfoSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringRepeatInfoSheetSelectorsIDs.CLOSE_BUTTON,
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(RecurringRepeatInfoSheetSelectorsIDs.SHEET),
      ).not.toBeOnTheScreen();
    });
  });

  it('keeps the previous interval unit when the sheet is dismissed', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.CLOSE_BUTTON),
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).not.toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    ).toHaveTextContent(strings('bridge.recurring.unit.hour'));
  });

  it('resets every to 1 when the interval unit changes', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(renderResult.getByTestId('keypad-key-2'));
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('2');
    });

    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringIntervalSheetSelectorsIDs.OPTION('day'),
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit.day'));
    });
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue('1');
  });

  it('keeps every when the selected interval unit is pressed again', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(renderResult.getByTestId('keypad-key-2'));
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('2');
    });

    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringIntervalSheetSelectorsIDs.OPTION('hour'),
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('2');
    });
  });

  it('shows only the hourly max when every also exceeds the duration limit', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openEveryKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(renderResult.getByTestId('keypad-key-9'));
    fireEvent.press(renderResult.getByTestId('keypad-key-9'));
    fireEvent.press(renderResult.getByTestId('keypad-key-9'));
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('999');
    });

    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveStyle({ color: errorColor });
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_ERROR),
    ).toHaveTextContent(strings('bridge.recurring.max_is', { max: 24 }));
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).not.toHaveStyle({ color: errorColor });
    expect(
      renderResult.queryByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_ERROR,
      ),
    ).not.toBeOnTheScreen();
  });

  it('shows Max is 180 on repeat when 1 day times 181 exceeds 180 days', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    fireEvent.press(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(RecurringIntervalSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });
    fireEvent.press(
      renderResult.getByTestId(
        RecurringIntervalSheetSelectorsIDs.OPTION('day'),
      ),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
        ),
      ).toHaveTextContent(strings('bridge.recurring.unit.day'));
    });

    await openRepeatKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(renderResult.getByTestId('keypad-key-1'));
    fireEvent.press(renderResult.getByTestId('keypad-key-8'));
    fireEvent.press(renderResult.getByTestId('keypad-key-1'));
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
        ),
      ).toHaveDisplayValue('181');
    });

    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveStyle({ color: errorColor });
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_ERROR,
      ),
    ).toHaveTextContent(strings('bridge.recurring.max_is', { max: 180 }));
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).not.toHaveStyle({ color: errorColor });
    expect(
      renderResult.queryByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_ERROR,
      ),
    ).not.toBeOnTheScreen();
  });

  it('marks the repeat value invalid when it is 0', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);
    await openRepeatKeypad(renderResult);
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    fireEvent.press(
      renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    );
    await waitFor(() => {
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
        ),
      ).toHaveDisplayValue('0');
    });

    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveStyle({ color: errorColor });
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).not.toHaveStyle({ color: errorColor });
    expect(
      renderResult.queryByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_ERROR,
      ),
    ).not.toBeOnTheScreen();
  });

  describe('swap inputs', () => {
    it('renders the source and destination token areas above the schedule fields', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);

      expect(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_AREA,
        ),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_DEST_TOKEN_AREA,
        ),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.CONTAINER),
      ).toBeOnTheScreen();
    });

    it('opens the keypad with the amount quick picks when the source amount is pressed', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);

      expect(renderResult.getByText('25%')).toBeOnTheScreen();
      expect(
        renderResult.queryByTestId(
          BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
        ),
      ).not.toBeOnTheScreen();
    });

    it('replaces amount quick picks with the keypad confirm button after a source amount is entered', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);
      fireEvent.press(renderResult.getByTestId('keypad-key-2'));

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
          ),
        ).toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD),
      ).toHaveTextContent(strings('bridge.recurring.preview_order'));
      expect(renderResult.queryByText('25%')).not.toBeOnTheScreen();
    });

    it('shows the recurring minimum until the source amount reaches it', async () => {
      const renderResult = renderRecurringPriceRangeView({
        currentCurrency: 'eur',
      });

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);
      act(() => {
        renderResult.store.dispatch(setSourceAmount('0.01'));
      });

      await waitFor(() => {
        const confirmButton = renderResult.getByTestId(
          BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
        );
        expect(confirmButton).toHaveTextContent(
          strings('bridge.recurring.min_order_amount', { amount: '€90' }),
        );
        expect(confirmButton.props.accessibilityState.busy).not.toBe(true);
        expect(confirmButton.props.accessibilityState.disabled).toBe(true);
      });

      act(() => {
        renderResult.store.dispatch(setSourceAmount('0.05'));
      });

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
          ),
        ).toHaveTextContent(strings('bridge.recurring.preview_order'));
      });
    });

    it('hides amount quick picks when the every field uses the shared keypad', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);
      expect(renderResult.getByText('25%')).toBeOnTheScreen();

      fireEvent(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
        'pressIn',
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
        ).toBeOnTheScreen();
      });
      expect(renderResult.queryByText('25%')).not.toBeOnTheScreen();
      expect(renderResult.queryByText('50%')).not.toBeOnTheScreen();
      expect(renderResult.queryByText('75%')).not.toBeOnTheScreen();

      fireEvent.press(renderResult.getByTestId('keypad-key-2'));

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
          ),
        ).toHaveDisplayValue('12');
      });
    });

    it('keeps the keypad confirm button when the every field is focused after an amount is entered', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);
      fireEvent.press(renderResult.getByTestId('keypad-key-2'));
      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
          ),
        ).toBeOnTheScreen();
      });

      fireEvent(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
        'pressIn',
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.CONFIRM_BUTTON_KEYPAD,
          ),
        ).toBeOnTheScreen();
      });
      expect(renderResult.queryByText('25%')).not.toBeOnTheScreen();
    });

    it('returns the keypad to the amount after the schedule was edited', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openEveryKeypad(renderResult);
      fireEvent.press(renderResult.getByTestId('keypad-key-2'));
      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
          ),
        ).toHaveDisplayValue('12');
      });

      await openAmountKeypad(renderResult);
      fireEvent.press(renderResult.getByTestId('keypad-key-3'));

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_INPUT,
          ),
        ).toHaveDisplayValue('3');
      });
      expect(
        renderResult.getByTestId(
          RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT,
        ),
      ).toHaveDisplayValue('12');
    });

    it('shows You get on dest and does not fill a dest amount after source amount is entered', async () => {
      const renderResult = renderBridgeView();

      await openRecurringTab(renderResult);
      await openAmountKeypad(renderResult);
      fireEvent.press(renderResult.getByTestId('keypad-key-2'));

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_INPUT,
          ),
        ).toHaveDisplayValue('2');
      });
      expect(
        renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_DEST_YOU_GET),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByText(strings('bridge.recurring.you_get')),
      ).toBeOnTheScreen();
      expect(
        renderResult.queryByTestId(
          BridgeViewSelectorsIDs.RECURRING_DEST_TOKEN_INPUT,
        ),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_DEST_TOKEN_AREA,
        ),
      ).toBeOnTheScreen();
    });
  });

  it('loads complete API orders in Open and History', async () => {
    const renderResult = renderBridgeView();
    await openRecurringTab(renderResult);

    await renderResult.findByTestId(
      RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
        MOCK_RECURRING_OPEN_ORDER_3.id,
      ),
    );
    [
      MOCK_RECURRING_OPEN_ORDER_3,
      MOCK_RECURRING_OPEN_ORDER_2,
      MOCK_RECURRING_OPEN_ORDER,
    ].forEach((order) => assertRecurringOrderRow(renderResult, order));

    await userEvent.press(
      renderResult.getByTestId(OrdersTabsSelectorsIDs.HISTORY_TAB),
    );

    await renderResult.findByTestId(
      RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
        MOCK_RECURRING_COMPLETED_ORDER.id,
      ),
    );
    [
      MOCK_RECURRING_COMPLETED_ORDER,
      MOCK_RECURRING_CANCELLED_ORDER,
      MOCK_RECURRING_CANCELLED_UNFILLED_ORDER,
      MOCK_RECURRING_EXPIRED_ORDER,
    ].forEach((order) => assertRecurringOrderRow(renderResult, order));
  });

  describe('order row warning icon', () => {
    const fillDataIssuesByOrderId: Record<
      string,
      Partial<RecurringOrder['fillData']>
    > = {
      [MOCK_RECURRING_OPEN_ORDER.id]: { skippedCount: 1, failedCount: 0 },
      [MOCK_RECURRING_OPEN_ORDER_2.id]: { skippedCount: 0, failedCount: 1 },
      [MOCK_RECURRING_OPEN_ORDER_3.id]: { skippedCount: 0, failedCount: 0 },
      [MOCK_RECURRING_COMPLETED_ORDER.id]: { skippedCount: 1, failedCount: 0 },
      [MOCK_RECURRING_CANCELLED_ORDER.id]: { skippedCount: 0, failedCount: 0 },
    };

    function getRowWarningIcon(
      renderResult: ReturnType<typeof renderBridgeView>,
      rowTestId: string,
    ) {
      return within(renderResult.getByTestId(rowTestId)).queryByLabelText(
        strings('bridge.recurring.swap_issue_warning'),
      );
    }

    beforeEach(() => {
      recurringOrdersRequest.mockImplementation(async (params) => {
        const response = await getMockRecurringOrders(params);

        return {
          ...response,
          orders: response.orders.map((order) => ({
            ...order,
            fillData: {
              ...order.fillData,
              ...fillDataIssuesByOrderId[order.id],
            },
          })),
        };
      });
    });

    it('shows a labelled warning icon on Open orders rows with a skipped or failed sub-swap', async () => {
      const renderResult = renderBridgeView();
      await openRecurringTab(renderResult);

      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER.id,
        ),
      );

      expect(
        getRowWarningIcon(
          renderResult,
          RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
            MOCK_RECURRING_OPEN_ORDER.id,
          ),
        ),
      ).toBeOnTheScreen();
      expect(
        getRowWarningIcon(
          renderResult,
          RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
            MOCK_RECURRING_OPEN_ORDER_2.id,
          ),
        ),
      ).toBeOnTheScreen();
      expect(
        getRowWarningIcon(
          renderResult,
          RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
            MOCK_RECURRING_OPEN_ORDER_3.id,
          ),
        ),
      ).not.toBeOnTheScreen();
    });

    it('keeps the labelled warning icon on History rows once a sub-swap was skipped', async () => {
      const renderResult = renderBridgeView();
      await openRecurringTab(renderResult);
      await userEvent.press(
        renderResult.getByTestId(OrdersTabsSelectorsIDs.HISTORY_TAB),
      );

      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
          MOCK_RECURRING_COMPLETED_ORDER.id,
        ),
      );

      expect(
        getRowWarningIcon(
          renderResult,
          RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
            MOCK_RECURRING_COMPLETED_ORDER.id,
          ),
        ),
      ).toBeOnTheScreen();
      expect(
        getRowWarningIcon(
          renderResult,
          RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
            MOCK_RECURRING_CANCELLED_ORDER.id,
          ),
        ),
      ).not.toBeOnTheScreen();
    });
  });

  it('refreshes the active Open orders query', async () => {
    const renderResult = renderBridgeView();
    await openRecurringTab(renderResult);
    await renderResult.findByTestId(
      RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
        MOCK_RECURRING_OPEN_ORDER.id,
      ),
    );
    recurringOrdersRequest.mockClear();

    await act(async () => {
      await renderResult
        .getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_SCROLL)
        .props.refreshControl.props.onRefresh();
    });

    expect(recurringOrdersRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        orderStates: [RecurringOrderState.Open],
      }),
    );
  });

  it('refreshes the active History orders query', async () => {
    const renderResult = renderBridgeView();
    await openRecurringTab(renderResult);
    await userEvent.press(
      renderResult.getByTestId(OrdersTabsSelectorsIDs.HISTORY_TAB),
    );
    await renderResult.findByTestId(
      RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
        MOCK_RECURRING_COMPLETED_ORDER.id,
      ),
    );
    recurringOrdersRequest.mockClear();

    await act(async () => {
      await renderResult
        .getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_SCROLL)
        .props.refreshControl.props.onRefresh();
    });

    expect(recurringOrdersRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        orderStates: [
          RecurringOrderState.Completed,
          RecurringOrderState.Cancelled,
        ],
      }),
    );
  });

  it('keeps the refresh spinner visible until Open orders refreshes', async () => {
    const renderResult = renderBridgeView();
    await openRecurringTab(renderResult);
    await renderResult.findByTestId(
      RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
        MOCK_RECURRING_OPEN_ORDER.id,
      ),
    );
    recurringOrdersRequest.mockClear();

    let resolveRequest!: (response: ListRecurringOrdersResponse) => void;
    const pendingRequest = new Promise<ListRecurringOrdersResponse>(
      (resolve) => {
        resolveRequest = resolve;
      },
    );
    recurringOrdersRequest.mockImplementationOnce(() => pendingRequest);

    let refreshPromise = Promise.resolve();
    await act(async () => {
      refreshPromise = renderResult
        .getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_SCROLL)
        .props.refreshControl.props.onRefresh();
    });

    expect(
      renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_SCROLL)
        .props.refreshControl.props.refreshing,
    ).toBe(true);

    await act(async () => {
      resolveRequest({ orders: [], hasNextPage: false, total: 0 });
      await refreshPromise;
    });

    expect(
      renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_SCROLL)
        .props.refreshControl.props.refreshing,
    ).toBe(false);
  });

  it('reloads only matching orders when the network filter changes', async () => {
    const renderResult = renderBridgeView();
    await openRecurringTab(renderResult);
    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER_3.id,
        ),
      ),
    ).toBeOnTheScreen();
    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER_2.id,
        ),
      ),
    ).toBeOnTheScreen();
    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER.id,
        ),
      ),
    ).toBeOnTheScreen();

    act(() => {
      renderResult.store.dispatch(setOrdersNetworkFilter('eip155:56'));
    });

    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER_2.id,
        ),
      ),
    ).toBeOnTheScreen();
    await waitFor(() => {
      expect(
        renderResult.queryByTestId(
          RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
            MOCK_RECURRING_OPEN_ORDER_3.id,
          ),
        ),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.queryByTestId(
          RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
            MOCK_RECURRING_OPEN_ORDER.id,
          ),
        ),
      ).not.toBeOnTheScreen();
    });
  });

  it('opens the in-progress order details and returns to Open orders', async () => {
    const renderResult = renderBridgeViewWithRecurringOrderDetails();

    await openRecurringTab(renderResult);
    await userEvent.press(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER.id,
        ),
      ),
    );

    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.SUMMARY,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.SOURCE_TOKEN_AVATAR,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.SOURCE_NETWORK_BADGE,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.DESTINATION_TOKEN_AVATAR,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.DESTINATION_NETWORK_BADGE,
      ),
    ).toBeOnTheScreen();
    assertRecurringOrderSummary(renderResult, MOCK_RECURRING_OPEN_ORDER);
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.CANCEL_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.queryByTestId(
        RecurringOrderDetailsViewSelectorsIDs.DUPLICATE_BUTTON,
      ),
    ).not.toBeOnTheScreen();

    await userEvent.press(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.BACK_BUTTON,
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(
          RecurringOrderDetailsViewSelectorsIDs.SCREEN,
        ),
      ).not.toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_CONTAINER),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.OPEN_ORDER_ROW(
          MOCK_RECURRING_OPEN_ORDER.id,
        ),
      ),
    ).toBeOnTheScreen();
  });

  it('duplicates a completed order into the recurring form', async () => {
    const renderResult = renderBridgeViewWithRecurringOrderDetails();

    await openRecurringTab(renderResult);
    act(() => {
      renderResult.store.dispatch(setSourceAmount('4'));
      renderResult.store.dispatch(setRecurringEveryUnit('hour'));
      renderResult.store.dispatch(setRecurringEveryValue('2'));
      renderResult.store.dispatch(setRecurringRepeatCount('9'));
      renderResult.store.dispatch(
        setRecurringPriceRange(STORED_USD_PRICE_RANGE),
      );
    });
    await userEvent.press(
      renderResult.getByTestId(OrdersTabsSelectorsIDs.HISTORY_TAB),
    );
    await userEvent.press(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.HISTORY_ORDER_ROW(
          MOCK_RECURRING_COMPLETED_ORDER.id,
        ),
      ),
    );

    expect(
      await renderResult.findByTestId(
        RecurringOrderDetailsViewSelectorsIDs.SUMMARY,
      ),
    ).toBeOnTheScreen();
    assertRecurringOrderSummary(renderResult, MOCK_RECURRING_COMPLETED_ORDER);
    expect(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.DUPLICATE_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(
      renderResult.queryByTestId(
        RecurringOrderDetailsViewSelectorsIDs.CANCEL_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    expect(
      renderResult.queryByTestId(
        RecurringOrderDetailsViewSelectorsIDs.CANCEL_SHEET,
      ),
    ).not.toBeOnTheScreen();

    await userEvent.press(
      renderResult.getByTestId(
        RecurringOrderDetailsViewSelectorsIDs.DUPLICATE_BUTTON,
      ),
    );

    await waitFor(() => {
      expect(
        renderResult.queryByTestId(
          RecurringOrderDetailsViewSelectorsIDs.SCREEN,
        ),
      ).not.toBeOnTheScreen();
    });
    expect(
      renderResult.getByTestId(BridgeViewSelectorsIDs.RECURRING_BUY_CONTAINER),
    ).toBeOnTheScreen();
    expect(
      within(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_AREA,
        ),
      ).getByText(MOCK_RECURRING_COMPLETED_ORDER.src.asset.symbol),
    ).toBeOnTheScreen();
    expect(
      within(
        renderResult.getByTestId(
          BridgeViewSelectorsIDs.RECURRING_DEST_TOKEN_AREA,
        ),
      ).getByText(MOCK_RECURRING_COMPLETED_ORDER.dest.asset.symbol),
    ).toBeOnTheScreen();
    expect(
      renderResult.getByTestId(RecurringScheduleFieldsSelectorsIDs.EVERY_INPUT),
    ).toHaveDisplayValue(String(MOCK_RECURRING_COMPLETED_ORDER.schedule.every));
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.EVERY_UNIT_BUTTON,
      ),
    ).toHaveTextContent(
      strings(
        `bridge.recurring.unit.${MOCK_RECURRING_COMPLETED_ORDER.schedule.unit}`,
      ),
    );
    expect(
      renderResult.getByTestId(
        RecurringScheduleFieldsSelectorsIDs.REPEAT_INPUT,
      ),
    ).toHaveDisplayValue(
      String(MOCK_RECURRING_COMPLETED_ORDER.schedule.repeatCount),
    );
    expect(
      renderResult.getByTestId(
        BridgeViewSelectorsIDs.RECURRING_SOURCE_TOKEN_INPUT,
      ),
    ).toHaveDisplayValue('0.0015');
    expect(
      renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
    ).toHaveTextContent(strings('bridge.recurring.price_range.not_set'));
    expect(renderResult.store.getState().bridge.sourceAmount).toBe('0.0015');
    expect(
      renderResult.store.getState().bridge.recurring.priceRange,
    ).toBeUndefined();
    expect(renderResult.store.getState().bridge.isDestTokenManuallySet).toBe(
      true,
    );
  });

  it('hides the footer confirm button after opening the tab without a quote', async () => {
    const renderResult = renderBridgeView();

    await openRecurringTab(renderResult);

    expect(
      renderResult.queryByTestId(BridgeViewSelectorsIDs.CONFIRM_BUTTON),
    ).not.toBeOnTheScreen();
  });

  describe('price tolerance', () => {
    it('updates the recurring override and opens the shared info sheet', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      expect(
        renderResult.getByTestId(CostToleranceRowSelectorsIDs.VALUE),
      ).toHaveTextContent('3%');
      fireEvent.press(
        renderResult.getByTestId(CostToleranceRowSelectorsIDs.CONTAINER),
      );
      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            SwapsLimitOrderCostToleranceModalSelectorsIDs.DEFAULT_SHEET,
          ),
        ).toBeOnTheScreen();
      });
      fireEvent.press(
        renderResult.getByTestId(
          SwapsLimitOrderCostToleranceModalSelectorsIDs.OPTION('2'),
        ),
      );
      fireEvent.press(renderResult.getByText(strings('bridge.confirm')));

      await waitFor(() => {
        expect(
          renderResult.getByTestId(CostToleranceRowSelectorsIDs.VALUE),
        ).toHaveTextContent('2%');
      });
      expect(renderResult.store.getState().bridge.recurringPriceTolerance).toBe(
        '2',
      );

      fireEvent.press(
        renderResult.getByTestId(CostToleranceRowSelectorsIDs.TOOLTIP),
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(
            LimitOrderCostToleranceInfoSheetSelectorsIDs.SHEET,
          ),
        ).toBeOnTheScreen();
      });
    });
  });

  describe('price range', () => {
    it('dismisses the keypad from the label without opening the sheet', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openEveryKeypad(renderResult);
      fireEvent(
        renderResult.getByText(
          strings('bridge.recurring.price_range.input_label'),
        ),
        'responderRelease',
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
      ).not.toBeOnTheScreen();
    });

    it('opens the unset price range sheet with market price placeholders', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);

      expect(
        renderResult.getByText('Price range (optional)'),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(strings('bridge.recurring.price_range.not_set'));
      expect(
        renderResult.queryByTestId(PriceRangeRowSelectorsIDs.AVATAR),
      ).not.toBeOnTheScreen();

      await openAmountKeypad(renderResult);
      await openPriceRangeSheet(renderResult);

      expect(
        renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.PRICE),
      ).toHaveTextContent(formatTokenPrice('ETH', ETH_USD_RATE, 'USD'));
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.EXCHANGE_RATE),
      ).toHaveTextContent(
        formatExchangeRate({
          selected: 'source',
          sourceSymbol: 'ETH',
          destSymbol: 'mUSD',
          quoteRate: ETH_USD_RATE / MUSD_USD_RATE,
        }),
      );
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
      ).toHaveProp('placeholder', 'Market price');
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveProp('placeholder', 'Market price');
    });

    it('sets a sub-cent range from percentage presets', async () => {
      const renderResult = renderRecurringPriceRangeView({
        destUsdRate: PEPE_USD_RATE,
      });
      const min = applyPercentToPrice(PEPE_USD_RATE, -1);
      const max = applyPercentToPrice(PEPE_USD_RATE, 1);

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      await selectPriceRangeDestToken(renderResult);
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.PRICE),
      ).toHaveTextContent(formatTokenPrice('mUSD', PEPE_USD_RATE, 'USD'));
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -1),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.PERCENT('max', 1)),
      );
      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue(min);
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
        ).toHaveDisplayValue(max);
      });
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(formatPriceRangeLabel(min, max, 'usd'));
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        {
          tokenSide: 'dest',
          currency: 'usd',
          min,
          max,
        },
      );
    });

    it('stores up to twelve decimal places for manual sub-cent input', async () => {
      const renderResult = renderRecurringPriceRangeView({
        destUsdRate: PEPE_USD_RATE,
      });

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      await selectPriceRangeDestToken(renderResult);
      await openPriceRangeKeypad(renderResult, 'min');
      typePriceRangeDigits(renderResult, '0.0000042112345');

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue('0.000004211234');
      });
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        {
          tokenSide: 'dest',
          currency: 'usd',
          min: '0.000004211234',
          max: '',
        },
      );
    });

    it('preserves selected percentages for a two-cent token', async () => {
      const renderResult = renderRecurringPriceRangeView({
        destUsdRate: GROW_USD_RATE,
      });
      const min = applyPercentToPrice(GROW_USD_RATE, -25);
      const max = applyPercentToPrice(GROW_USD_RATE, 25);

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      await selectPriceRangeDestToken(renderResult);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -25),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('max', 25),
        ),
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue(min);
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
        ).toHaveDisplayValue(max);
      });
      expect(min).toBe('0.01470');
      expect(max).toBe('0.02450');
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON)
          .props.accessibilityState.disabled,
      ).toBe(false);
    });

    it('discards pending min and max when the sheet is closed', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -10),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLOSE_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(strings('bridge.recurring.price_range.not_set'));

      await openPriceRangeSheet(renderResult);

      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
      ).toHaveDisplayValue('');
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue('');
    });

    it('clears min and max independently without closing the sheet', async () => {
      const renderResult = renderRecurringPriceRangeView();
      const expectedMax = applyPercentToPrice(ETH_USD_RATE, 10);

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -10),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('max', 10),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MIN),
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue('');
      });
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue(expectedMax);
      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MIN),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MAX),
      ).toBeOnTheScreen();

      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MAX),
      );

      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue('');
      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MAX),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
      const confirmButton = renderResult.getByTestId(
        PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON,
      );
      expect(confirmButton).toBeOnTheScreen();
      expect(confirmButton.props.accessibilityState.disabled).toBe(false);
    });

    it('saves EUR percentage values when EUR is selected', async () => {
      const renderResult = renderRecurringPriceRangeView({
        currentCurrency: 'eur',
      });
      const min = applyPercentToPrice(ETH_EUR_RATE, -10);
      const max = applyPercentToPrice(ETH_EUR_RATE, 10);

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.PRICE),
      ).toHaveTextContent(formatTokenPrice('ETH', ETH_EUR_RATE, 'EUR'));
      expect(renderResult.getAllByText('€')).toHaveLength(2);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -10),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('max', 10),
        ),
      );

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue(min);
      });
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue(max);
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(formatPriceRangeLabel(min, max, 'EUR'));
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        {
          tokenSide: 'source',
          currency: 'eur',
          min,
          max,
        },
      );
    });

    it('updates titles and clears fields when the token segment changes', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -10),
        ),
      );
      await selectPriceRangeDestToken(renderResult);

      expect(
        renderResult.getByText(
          strings('bridge.recurring.price_range.max_token_price', {
            symbol: 'mUSD',
          }),
        ),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
      ).toHaveDisplayValue('');
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue('');
    });

    it('keeps confirm enabled when min and max are empty', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);

      const confirmButton = renderResult.getByTestId(
        PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON,
      );
      expect(confirmButton.props.accessibilityState.disabled).toBe(false);
      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
      ).not.toBeOnTheScreen();
    });

    it.each([
      {
        bound: 'min' as const,
        percent: -10,
        min: applyPercentToPrice(ETH_USD_RATE, -10),
        max: '',
      },
      {
        bound: 'max' as const,
        percent: 10,
        min: '',
        max: applyPercentToPrice(ETH_USD_RATE, 10),
      },
    ])(
      'enables confirm and saves a $bound-only range',
      async ({ bound, percent, min, max }) => {
        const renderResult = renderRecurringPriceRangeView();

        await openRecurringTab(renderResult);
        await openPriceRangeSheet(renderResult);
        fireEvent.press(
          renderResult.getByTestId(
            PriceRangeSheetSelectorsIDs.PERCENT(bound, percent),
          ),
        );

        const confirmButton = renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON,
        );
        expect(confirmButton.props.accessibilityState.disabled).toBe(false);
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
        ).not.toBeOnTheScreen();
        fireEvent.press(confirmButton);

        await waitFor(() => {
          expect(
            renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
          ).not.toBeOnTheScreen();
        });
        expect(
          renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
        ).toHaveTextContent(
          formatPriceRangeLabel(min, max, USD_PRICE_RANGE_CURRENCY),
        );
        expect(
          renderResult.store.getState().bridge.recurring.priceRange,
        ).toEqual({
          tokenSide: 'source',
          currency: 'usd',
          min,
          max,
        });
      },
    );

    it('keeps confirm disabled when min is not less than max', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);

      await openPriceRangeKeypad(renderResult, 'min');
      typePriceRangeDigits(renderResult, '2000');
      await openPriceRangeKeypad(renderResult, 'max');
      typePriceRangeDigits(renderResult, '1000');

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
        ).toHaveDisplayValue('2000');
      });
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue('1000');
      const stillDisabledConfirm = renderResult.getByTestId(
        PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON,
      );
      expect(stillDisabledConfirm).toBeDisabled();
      expect(stillDisabledConfirm.props.accessibilityState.disabled).toBe(true);
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
      ).toHaveTextContent(
        strings('bridge.recurring.price_range.max_must_exceed_min'),
      );
    });

    it('shows the inverted range error when min equals max', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);

      await openPriceRangeKeypad(renderResult, 'min');
      typePriceRangeDigits(renderResult, '2000');
      await openPriceRangeKeypad(renderResult, 'max');
      typePriceRangeDigits(renderResult, '2000');

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
        ).toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON)
          .props.accessibilityState.disabled,
      ).toBe(true);
    });

    it('hides the inverted range error when max is cleared', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);

      await openPriceRangeKeypad(renderResult, 'min');
      typePriceRangeDigits(renderResult, '2000');
      await openPriceRangeKeypad(renderResult, 'max');
      typePriceRangeDigits(renderResult, '1000');

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
        ).toBeOnTheScreen();
      });

      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MAX),
      );

      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
      ).not.toBeOnTheScreen();
    });

    it('keeps the max field on screen while the keypad is open', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      await openPriceRangeKeypad(renderResult, 'max');

      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toBeOnTheScreen();
      expect(
        renderResult.getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
      ).toBeOnTheScreen();
    });

    it('closes the keypad when the sheet is pressed outside it', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      await openPriceRangeKeypad(renderResult, 'max');
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.KEYPAD_DISMISS),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.SHEET),
      ).toBeOnTheScreen();
    });

    it('writes the confirmed range onto the row', async () => {
      const renderResult = renderRecurringPriceRangeView();
      const min = applyPercentToPrice(ETH_USD_RATE, -10);
      const max = applyPercentToPrice(ETH_USD_RATE, 10);

      await openRecurringTab(renderResult);
      await openPriceRangeSheet(renderResult);
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('min', -10),
        ),
      );
      fireEvent.press(
        renderResult.getByTestId(
          PriceRangeSheetSelectorsIDs.PERCENT('max', 10),
        ),
      );
      expect(
        renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.MAX_ERROR),
      ).not.toBeOnTheScreen();
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(
        formatPriceRangeLabel(min, max, USD_PRICE_RANGE_CURRENCY),
      );
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.AVATAR),
      ).toBeOnTheScreen();
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        {
          tokenSide: 'source',
          currency: 'usd',
          min,
          max,
        },
      );
    });

    it('clears the stored range when empty min and max are confirmed', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await seedPriceRangeAfterTokens(renderResult, STORED_USD_PRICE_RANGE);
      await openPriceRangeSheet(renderResult, 'mUSD');
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MIN),
      );
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CLEAR_MAX),
      );
      fireEvent.press(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.CONFIRM_BUTTON),
      );

      await waitFor(() => {
        expect(
          renderResult.queryByTestId(PriceRangeSheetSelectorsIDs.SHEET),
        ).not.toBeOnTheScreen();
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(strings('bridge.recurring.price_range.not_set'));
      expect(
        renderResult.queryByTestId(PriceRangeRowSelectorsIDs.AVATAR),
      ).not.toBeOnTheScreen();
      expect(
        renderResult.store.getState().bridge.recurring.priceRange,
      ).toBeUndefined();
    });

    it('labels a stored USD range and starts a fresh EUR draft', async () => {
      const renderResult = renderRecurringPriceRangeView({
        currentCurrency: 'eur',
      });

      await openRecurringTab(renderResult);
      await seedPriceRangeAfterTokens(renderResult, STORED_USD_PRICE_RANGE);

      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
      ).toHaveTextContent(
        formatPriceRangeLabel(
          STORED_USD_PRICE_RANGE.min,
          STORED_USD_PRICE_RANGE.max,
          USD_PRICE_RANGE_CURRENCY,
        ),
      );
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.AVATAR),
      ).toBeOnTheScreen();
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        STORED_USD_PRICE_RANGE,
      );

      await openPriceRangeSheet(renderResult, 'mUSD');

      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
      ).toHaveDisplayValue('');
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue('');
      expect(renderResult.store.getState().bridge.recurring.priceRange).toEqual(
        STORED_USD_PRICE_RANGE,
      );
    });

    it('shows the stored range when USD is selected', async () => {
      const renderResult = renderRecurringPriceRangeView();

      await openRecurringTab(renderResult);
      await seedPriceRangeAfterTokens(renderResult, STORED_USD_PRICE_RANGE);

      await waitFor(() => {
        expect(
          renderResult.getByTestId(PriceRangeRowSelectorsIDs.VALUE),
        ).toHaveTextContent(
          formatPriceRangeLabel(
            STORED_USD_PRICE_RANGE.min,
            STORED_USD_PRICE_RANGE.max,
            STORED_USD_PRICE_RANGE.currency,
          ),
        );
      });
      expect(
        renderResult.getByTestId(PriceRangeRowSelectorsIDs.AVATAR),
      ).toBeOnTheScreen();

      await openPriceRangeSheet(renderResult, 'mUSD');

      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MIN_INPUT),
      ).toHaveDisplayValue(STORED_USD_PRICE_RANGE.min);
      expect(
        renderResult.getByTestId(PriceRangeSheetSelectorsIDs.MAX_INPUT),
      ).toHaveDisplayValue(STORED_USD_PRICE_RANGE.max);
    });
  });
});
