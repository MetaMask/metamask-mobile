import React from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  act,
  fireEvent,
  render as renderRoot,
  screen,
  within,
} from '@testing-library/react-native';
import { typography } from '@metamask/design-tokens';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import { Provider } from 'react-redux';
import {
  Text as DSText,
  TextColor,
} from '@metamask/design-system-react-native';
import PerpsTradeScreen from './PerpsTradeScreen';
import type PerpsSlider from '../PerpsSlider';
import { KeypadTestIds } from '../../../../Base/Keypad/Keypad.testIds';
import {
  PerpsAmountDisplaySelectorsIDs,
  PerpsFeeDiscountLabelSelectorsIDs,
  PerpsTradeSheetSelectorsIDs,
} from '../../Perps.testIds';
import { convertAssetAmountToUsd } from '../../utils/assetAmountInput';
import configureStore from '../../../../../util/test/configureStore';

let store = configureStore({});

const render: typeof renderRoot = (ui, options) =>
  renderRoot(<Provider store={store}>{ui}</Provider>, options);

jest.mock('../../hooks/usePerpsOrderBookPreferences', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const state: {
    currency: 'usd' | 'base';
    writes: number;
    notify: () => void;
  } = {
    currency: 'usd',
    writes: 0,
    notify: () => undefined,
  };

  return {
    usePerpsOrderBookPreferences: () => {
      const [currency, setCurrency] = React.useState(state.currency);

      React.useLayoutEffect(() => {
        state.notify = () => setCurrency(state.currency);
        return () => {
          state.notify = () => undefined;
        };
      }, []);

      const setOrderBookPreferences = React.useCallback(
        (patch: { currency?: 'usd' | 'base' }) => {
          if (patch.currency) {
            state.writes += 1;
            state.currency = patch.currency;
            setCurrency(patch.currency);
          }
        },
        [],
      );

      return {
        preferences: { currency, metric: 'total' as const },
        setOrderBookPreferences,
      };
    },
    resetTestOrderBookCurrency: () => {
      state.currency = 'usd';
      state.writes = 0;
      state.notify = () => undefined;
    },
    setTestOrderBookCurrency: (currency: 'usd' | 'base') => {
      state.currency = currency;
      state.notify();
    },
    getTestOrderBookCurrency: () => state.currency,
    getTestOrderBookWriteCount: () => state.writes,
  };
});

const {
  resetTestOrderBookCurrency,
  setTestOrderBookCurrency,
  getTestOrderBookCurrency,
  getTestOrderBookWriteCount,
} = jest.requireMock('../../hooks/usePerpsOrderBookPreferences') as {
  resetTestOrderBookCurrency: () => void;
  setTestOrderBookCurrency: (currency: 'usd' | 'base') => void;
  getTestOrderBookCurrency: () => 'usd' | 'base';
  getTestOrderBookWriteCount: () => number;
};

jest.mock('../../../../../util/haptics');

const mockNavigateTo = jest.fn();
const mockPerpsRebateBanner = jest.fn(
  (_props: Record<string, unknown>) => null,
);
jest.mock('../PerpsRebateBanner', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => mockPerpsRebateBanner(props),
}));
let mockLivePriceHeaderProps:
  | { currentPrice: number; percentChange24h: number | null }
  | undefined;
let mockPerpsTokenLogoProps: { symbol: string; size: number } | undefined;
let mockPerpsSliderProps: React.ComponentProps<typeof PerpsSlider> | undefined;

const mockClose = jest.fn();

jest.mock('./PerpsTradeBottomSheet', () => ({
  PerpsTradeSheetTitleBanner: () => null,
  usePerpsTradeSheet: () => ({
    navigateTo: mockNavigateTo,
    close: mockClose,
    title: undefined,
    banner: undefined,
  }),
}));

jest.mock('../PerpsSlider', () => ({
  __esModule: true,
  default: (props: React.ComponentProps<typeof PerpsSlider>) => {
    mockPerpsSliderProps = props;
    return null;
  },
}));

const mockScrollToSection = jest.fn();
jest.mock('../../hooks/useScrollSectionIntoView', () => ({
  useScrollSectionIntoView: () => ({
    scrollViewRef: { current: null },
    onScroll: jest.fn(),
    scrollToSection: mockScrollToSection,
  }),
}));

jest.mock('../PerpsOICapWarning', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../PerpsServiceInterruptionBanner', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../PerpsTokenLogo', () => ({
  __esModule: true,
  default: (props: { symbol: string; size: number }) => {
    mockPerpsTokenLogoProps = props;
    return null;
  },
}));

jest.mock('../LivePriceDisplay/LivePriceHeader', () => ({
  __esModule: true,
  default: (props: {
    currentPrice: number;
    percentChange24h: number | null;
  }) => {
    mockLivePriceHeaderProps = props;
    return null;
  },
}));

jest.mock('../../../shared/MembershipVipBadge/MembershipVipBadge', () => {
  const ReactActual = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: () =>
      ReactActual.createElement(View, { testID: 'rewards-vip-badge' }),
  };
});

const defaultProps: React.ComponentProps<typeof PerpsTradeScreen> = {
  asset: 'SOL',
  oiCapSymbol: 'SOL',
  direction: 'long',
  leverage: 3,
  maxLeverage: 40,
  currentPrice: 98.5,
  percentChange24h: 3.02,
  orderType: 'market',
  autoCloseText: 'TP Off, SL Off',
  showAutoClose: true,
  margin: '$3.41',
  marginMode: 'isolated',
  liquidationPrice: '$68.29',
  liquidationDistance: '30.05%',
  amount: '10',
  tokenAmount: '0.11',
  amountPrice: 98.5,
  sizeDecimals: 2,
  sliderMaximum: 100,
  isAmountDisabled: false,
  isAmountLoading: false,
  isHeaderLoading: false,
  isPayWithLoading: false,
  isMarginLoading: false,
  isLiquidationLoading: false,
  isFeeLoading: false,
  isOrderTypeDisabled: false,
  areLimitPricePresetsDisabled: false,
  hasAmountError: false,
  showAmountWarning: false,
  isInputFocused: false,
  isLimitPriceFocused: false,
  payWithName: 'Perps balance',
  payWithBalance: '$1,285.82',
  showPayWith: true,
  isPayWithDisabled: false,
  feePercentage: '0.143',
  isSubmitting: false,
  isSubmitDisabled: false,
  errorMessages: [],
  isAtOICap: false,
  showServiceInterruptionBanner: false,
  onAmountPress: jest.fn(),
  onSliderValueChange: jest.fn(),
  onSliderDragEnd: jest.fn(),
  onKeypadChange: jest.fn(),
  onPercentagePress: jest.fn(),
  onMaxPress: jest.fn(),
  onDonePress: jest.fn(),
  onOrderTypeToggle: jest.fn(),
  onLimitPricePress: jest.fn(),
  onLimitPriceKeypadChange: jest.fn(),
  onLimitPricePresetPress: jest.fn(),
  onLimitPriceDonePress: jest.fn(),
  onPayWithPress: jest.fn(),
  onSubmit: jest.fn(),
};

describe('PerpsTradeScreen errors', () => {
  beforeEach(() => {
    store = configureStore({});
    resetTestOrderBookCurrency();
    jest.clearAllMocks();
    mockLivePriceHeaderProps = undefined;
    mockPerpsTokenLogoProps = undefined;
    mockPerpsSliderProps = undefined;
  });

  it('closes the sheet after submit only when closesSheetOnSubmit is set', () => {
    const onSubmit = jest.fn();
    const { unmount } = render(
      <PerpsTradeScreen {...defaultProps} onSubmit={onSubmit} />,
    );
    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(mockClose).not.toHaveBeenCalled();
    unmount();

    render(
      <PerpsTradeScreen
        {...defaultProps}
        onSubmit={onSubmit}
        closesSheetOnSubmit
      />,
    );
    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
    );

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('dims the amount section only when the amount warning is shown', () => {
    const { unmount } = render(<PerpsTradeScreen {...defaultProps} />);
    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED),
    ).toBeNull();
    unmount();

    render(<PerpsTradeScreen {...defaultProps} showAmountWarning />);

    // Hidden from the accessibility tree on purpose, so query past it.
    const amountSection = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED,
      { includeHiddenElements: true },
    );
    expect(amountSection).toBeOnTheScreen();
    expect(amountSection.props.accessibilityElementsHidden).toBe(true);
    expect(amountSection.props.importantForAccessibility).toBe(
      'no-hide-descendants',
    );
  });

  it('propagates every form error to an accessible alert', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        hasAmountError
        isSubmitDisabled
        errorMessages={[
          { key: 'minimum', message: 'Minimum order is $10' },
          { key: 'quote', message: 'No payment quote available' },
        ]}
      />,
    );

    expect(
      screen.getByRole('alert', { name: 'Minimum order is $10' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('alert', { name: 'No payment quote available' }),
    ).toBeOnTheScreen();
  });

  it('wires primary Trade actions to the sheet and order handlers', () => {
    const onSubmit = jest.fn();
    const onPayWithPress = jest.fn();
    const onOrderTypeToggle = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        onOrderTypeToggle={onOrderTypeToggle}
        onPayWithPress={onPayWithPress}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.ORDER_TYPE_BUTTON),
    );
    expect(onOrderTypeToggle).toHaveBeenCalledTimes(1);

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LEVERAGE_ROW),
    );
    expect(mockNavigateTo).toHaveBeenCalledWith('leverage');

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW),
    );
    expect(onPayWithPress).toHaveBeenCalledTimes(1);
    expect(mockNavigateTo).toHaveBeenCalledWith('payWith');

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW),
    );
    expect(mockNavigateTo).toHaveBeenCalledWith('tpsl');

    fireEvent.press(screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_ROW));
    expect(mockNavigateTo).toHaveBeenCalledWith('marginInfo');

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_ROW),
    );
    expect(mockNavigateTo).toHaveBeenCalledWith('liquidationInfo');

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
    );
    expect(onSubmit).toHaveBeenCalledTimes(1);

    expect(screen.getByLabelText('Market order type')).toBeOnTheScreen();
    expect(
      screen.getByLabelText('Margin, Isolated, $3.41. About margin'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent('Isolated');
  });

  it('names cross margin on the margin row', () => {
    render(<PerpsTradeScreen {...defaultProps} marginMode="cross" />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent('Cross');
    expect(
      screen.getByLabelText('Margin, Cross, $3.41. About margin'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Isolated')).not.toBeOnTheScreen();
  });

  it('holds the margin label until the position stream resolves', () => {
    render(<PerpsTradeScreen {...defaultProps} marginMode={undefined} />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_MODE_TAG),
    ).toHaveTextContent(PERPS_CONSTANTS.FallbackDataDisplay);
    expect(
      screen.getByLabelText(
        `Margin, ${PERPS_CONSTANTS.FallbackDataDisplay}, $3.41. About margin`,
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText('Isolated')).not.toBeOnTheScreen();
    expect(screen.queryByText('Cross')).not.toBeOnTheScreen();
  });

  it('shows the payment asset icon beside the pay with value', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        payWithIcon={<Text testID="pay-with-icon">USDC</Text>}
      />,
    );

    expect(
      within(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW),
      ).getByTestId('pay-with-icon'),
    ).toBeOnTheScreen();
  });

  it('hides the payment asset icon while the pay with row is loading', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        isPayWithLoading
        payWithIcon={<Text testID="pay-with-icon">USDC</Text>}
      />,
    );

    expect(screen.queryByTestId('pay-with-icon')).toBeNull();
  });

  it('shows the market maximum leverage in the header, not the selected one', () => {
    render(
      <PerpsTradeScreen {...defaultProps} leverage={3} maxLeverage={40} />,
    );

    // `getByText` only matches host <Text> nodes, so this also guards against
    // the label being emitted as bare strings inside the Tag's <View>, which
    // React Native does not draw.
    expect(
      within(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.MAX_LEVERAGE_TAG),
      ).getByText('40x'),
    ).toBeOnTheScreen();
    expect(screen.getByLabelText('Up to 40x leverage')).toBeOnTheScreen();
    // The selected leverage still lives in the Leverage row.
    expect(screen.getByLabelText('Leverage, 3x')).toBeOnTheScreen();
  });

  it('omits the max leverage tag until market data resolves', () => {
    render(<PerpsTradeScreen {...defaultProps} maxLeverage={null} />);

    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.MAX_LEVERAGE_TAG),
    ).not.toBeOnTheScreen();
  });

  it('shows the liquidation price with its distance and a trend icon', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        liquidationPrice="$68.29"
        liquidationDistance="30.05%"
      />,
    );

    // Value IDs let device recipes read the numbers without parsing the row's
    // accessibility label.
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE),
    ).toHaveTextContent('$68.29');
    expect(
      screen.getByTestId(
        PerpsTradeSheetSelectorsIDs.LIQUIDATION_DISTANCE_VALUE,
      ),
    ).toHaveTextContent('30.05%');
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_TREND_ICON),
    ).toBeOnTheScreen();
    expect(
      screen.getByLabelText(
        'Liquidation price, $68.29, 30.05%. About liquidation price',
      ),
    ).toBeOnTheScreen();
  });

  it('shows only the fallback when no liquidation price is available', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        liquidationPrice="--"
        liquidationDistance={undefined}
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_VALUE),
    ).toHaveTextContent('--');
    expect(
      screen.queryByTestId(
        PerpsTradeSheetSelectorsIDs.LIQUIDATION_DISTANCE_VALUE,
      ),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.LIQUIDATION_TREND_ICON),
    ).not.toBeOnTheScreen();
  });

  it('applies a keypad digit to the USD amount', () => {
    const onKeypadChange = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        amount="0"
        isInputFocused
        onKeypadChange={onKeypadChange}
      />,
    );

    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_1));

    expect(onKeypadChange).toHaveBeenCalledWith(
      expect.objectContaining({ value: '1', valueAsNumber: 1 }),
    );
    expect(onKeypadChange.mock.calls[0][0].isAssetAmount).toBeUndefined();
  });

  it('keeps a pre-price USD edit in USD after the price arrives', () => {
    setTestOrderBookCurrency('base');
    const onKeypadChange = jest.fn();
    const { rerender } = render(
      <PerpsTradeScreen
        {...defaultProps}
        amount="0"
        tokenAmount="0"
        amountPrice={0}
        isInputFocused
        onKeypadChange={onKeypadChange}
      />,
    );

    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_5));

    expect(onKeypadChange).toHaveBeenCalledWith(
      expect.objectContaining({ value: '5', valueAsNumber: 5 }),
    );
    expect(onKeypadChange.mock.calls[0][0].isAssetAmount).toBeUndefined();

    onKeypadChange.mockClear();
    rerender(
      <Provider store={store}>
        <PerpsTradeScreen
          {...defaultProps}
          amount="5"
          tokenAmount="0.2"
          amountPrice={25}
          isInputFocused
          onKeypadChange={onKeypadChange}
        />
      </Provider>,
    );

    expect(
      screen.getByRole('button', { name: /Show asset value/ }),
    ).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_0));

    expect(onKeypadChange).toHaveBeenCalledWith(
      expect.objectContaining({ value: '50', valueAsNumber: 50 }),
    );
    expect(onKeypadChange.mock.calls[0][0].isAssetAmount).toBeUndefined();
  });

  it('keeps the USD keypad when a saved coin unit has no price yet', () => {
    setTestOrderBookCurrency('base');
    const onKeypadChange = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        amount="0"
        tokenAmount="1.5"
        amountPrice={0}
        isInputFocused
        onKeypadChange={onKeypadChange}
      />,
    );

    expect(
      screen.getByRole('button', { name: /Show asset value/ }),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
    ).not.toBeOnTheScreen();

    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_1));

    expect(onKeypadChange).toHaveBeenCalledWith(
      expect.objectContaining({ value: '1', valueAsNumber: 1 }),
    );
    expect(onKeypadChange.mock.calls[0][0].isAssetAmount).toBeUndefined();
  });

  it('ignores the size toggle before a price can project coin', () => {
    render(<PerpsTradeScreen {...defaultProps} amountPrice={0} />);

    fireEvent.press(screen.getByRole('button', { name: /Show asset value/ }));
    fireEvent.press(screen.getByRole('button', { name: /Show asset value/ }));

    expect(getTestOrderBookCurrency()).toBe('usd');
    expect(getTestOrderBookWriteCount()).toBe(0);
    expect(
      screen.getByRole('button', { name: /Show asset value/ }),
    ).toBeOnTheScreen();
  });

  it('ignores the size toggle while a pre-price USD edit is held', () => {
    setTestOrderBookCurrency('base');
    const onKeypadChange = jest.fn();
    const { rerender } = render(
      <PerpsTradeScreen
        {...defaultProps}
        amount="0"
        tokenAmount="1.5"
        amountPrice={0}
        isInputFocused
        onKeypadChange={onKeypadChange}
      />,
    );

    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_1));
    const writesBeforeToggle = getTestOrderBookWriteCount();

    rerender(
      <Provider store={store}>
        <PerpsTradeScreen
          {...defaultProps}
          amount="1"
          tokenAmount="1.5"
          amountPrice={25}
          isInputFocused
          onKeypadChange={onKeypadChange}
        />
      </Provider>,
    );

    fireEvent.press(screen.getByRole('button', { name: /Show asset value/ }));

    expect(getTestOrderBookWriteCount()).toBe(writesBeforeToggle);
    expect(getTestOrderBookCurrency()).toBe('base');
    expect(
      screen.getByRole('button', { name: /Show asset value/ }),
    ).toBeOnTheScreen();
  });

  it('applies a keypad digit to the coin amount after the display toggle', () => {
    const onKeypadChange = jest.fn();
    const peoplePrice = 1 / 121;
    render(
      <PerpsTradeScreen
        {...defaultProps}
        asset="PEOPLE"
        amount="0"
        tokenAmount="0"
        amountPrice={peoplePrice}
        sizeDecimals={0}
        isInputFocused
        onKeypadChange={onKeypadChange}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: /Show asset value/ }));
    fireEvent.press(screen.getByTestId(KeypadTestIds.KEY_1));

    expect(onKeypadChange).toHaveBeenCalledWith(
      expect.objectContaining({
        value: convertAssetAmountToUsd('1', peoplePrice),
        isAssetAmount: true,
      }),
    );
    expect(
      screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL),
    ).toHaveTextContent(/^1$/);
    expect(
      screen.getByTestId(PerpsAmountDisplaySelectorsIDs.AMOUNT_UNIT_LABEL),
    ).toHaveTextContent('PEOPLE');
  });

  it('draws the Figma swap glyph in the fiat/token toggle', () => {
    render(<PerpsTradeScreen {...defaultProps} />);

    const toggle = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.AMOUNT_TOGGLE,
    );

    expect(within(toggle).getByTestId('perps-swap-icon')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: /Show asset value/ }),
    ).toBeOnTheScreen();
  });

  it('writes the order-book currency when the trade sheet switches back to USD', () => {
    setTestOrderBookCurrency('base');
    render(<PerpsTradeScreen {...defaultProps} />);

    fireEvent.press(screen.getByRole('button', { name: /Show fiat value/ }));

    expect(getTestOrderBookCurrency()).toBe('usd');
  });

  it('keeps coin sizing after the trade screen remounts', () => {
    const { unmount } = render(<PerpsTradeScreen {...defaultProps} />);

    fireEvent.press(screen.getByRole('button', { name: /Show asset value/ }));
    expect(
      screen.getByRole('button', { name: /Show fiat value/ }),
    ).toBeOnTheScreen();

    unmount();
    render(<PerpsTradeScreen {...defaultProps} />);

    expect(
      screen.getByRole('button', { name: /Show fiat value/ }),
    ).toBeOnTheScreen();
  });

  it('never shows a slippage row in the Trade sheet', () => {
    render(<PerpsTradeScreen {...defaultProps} />);

    expect(screen.queryByText('Slippage')).not.toBeOnTheScreen();
  });

  it('renders the same full-size slider as the close-position sheet', () => {
    render(<PerpsTradeScreen {...defaultProps} sliderMaximum={250} />);

    expect(mockPerpsSliderProps).toEqual(
      expect.objectContaining({
        value: 10,
        minimumValue: 0,
        maximumValue: 250,
        step: 1,
        showPercentageLabels: true,
        disabled: false,
        onValueChange: defaultProps.onSliderValueChange,
        onDragEnd: defaultProps.onSliderDragEnd,
        ignoreUntilLayout: true,
        layoutTestID: PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER_LAYOUT,
        testID: PerpsTradeSheetSelectorsIDs.AMOUNT_SLIDER,
      }),
    );
    // Both A/B bottom sheets share one slider control, so the Trade sheet
    // must not opt into a different variant.
    expect(mockPerpsSliderProps).not.toHaveProperty('variant');
  });

  it('opens Auto close for a limit order that has no limit price yet', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice={undefined}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW),
    );

    expect(mockNavigateTo).toHaveBeenCalledWith('tpsl');
  });

  it('hides Auto close when TP/SL is unavailable for the order flow', () => {
    render(<PerpsTradeScreen {...defaultProps} showAutoClose={false} />);

    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.AUTO_CLOSE_ROW),
    ).not.toBeOnTheScreen();
  });

  it('hides the order CTA while the market is at its OI cap', () => {
    render(<PerpsTradeScreen {...defaultProps} isAtOICap />);

    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('hides Pay With when token payments are unavailable', () => {
    render(<PerpsTradeScreen {...defaultProps} showPayWith={false} />);

    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW),
    ).not.toBeOnTheScreen();
  });

  it('passes coherent live market data to the compact header', () => {
    render(
      <PerpsTradeScreen {...defaultProps} asset="PEPE" oiCapSymbol="kPEPE" />,
    );

    expect(mockLivePriceHeaderProps).toEqual(
      expect.objectContaining({
        currentPrice: 98.5,
        percentChange24h: 3.02,
      }),
    );
    expect(mockPerpsTokenLogoProps).toEqual({
      symbol: 'kPEPE',
      size: 40,
    });
  });

  it('renders skeletons for unresolved dynamic values', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        isHeaderLoading
        isPayWithLoading
        isMarginLoading
        isLiquidationLoading
        isFeeLoading
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.PAY_WITH_SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.MARGIN_SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        PerpsTradeSheetSelectorsIDs.LIQUIDATION_PRICE_SKELETON,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_SKELETON),
    ).toBeOnTheScreen();
  });

  // The header centres its text column and the fee line sits at the bottom of
  // a bottom-anchored sheet, so either placeholder being shorter than the text
  // it replaces makes the title (or the whole sheet) jump when the value loads.
  it('sizes the header price and fee skeletons to the text lines they replace', () => {
    render(<PerpsTradeScreen {...defaultProps} isHeaderLoading isFeeLoading />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.HEADER_SKELETON),
    ).toHaveStyle({ height: typography.sBodySM.lineHeight });
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_SKELETON),
    ).toHaveStyle({ height: typography.sBodyXS.lineHeight });
  });

  it('shows the VIP badge beside the fee for discounted users', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        feeDiscountPercentage={15}
        feeDiscountKind="vip"
      />,
    );

    expect(screen.getByTestId('rewards-vip-badge')).toBeOnTheScreen();
  });

  it('shows a struck-through promo fee under the order button', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        feePercentage="0.063"
        originalFeePercentage="0.143"
        feeDiscountPercentage={80}
        feeDiscountKind="promotional"
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent('Includes 0.143% 0.063% fee after promo');
    expect(
      within(
        screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
      ).queryByTestId(PerpsFeeDiscountLabelSelectorsIDs.LABEL),
    ).not.toBeOnTheScreen();
    expect(
      screen.getByLabelText('Includes 0.063% fee after promo, was 0.143%'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsFeeDiscountLabelSelectorsIDs.LABEL).props
        .accessibilityLabel,
    ).toBeUndefined();
    expect(
      screen.getByTestId(PerpsFeeDiscountLabelSelectorsIDs.LABEL),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('rewards-vip-badge')).not.toBeOnTheScreen();
  });

  it('keeps the bridge fee on a promo caption', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        originalFeePercentage="0.200"
        feeDiscountPercentage={80}
        feeDiscountKind="promotional"
        bridgeFee="$0.15"
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent(
      'Includes 0.200% 0.143% fee after promo + $0.15 bridge fee',
    );
    expect(
      screen.getByLabelText(
        'Includes 0.143% fee after promo, was 0.200%, plus $0.15 bridge fee',
      ),
    ).toBeOnTheScreen();
  });

  it('shows the trade fee without a bridge fee', () => {
    render(<PerpsTradeScreen {...defaultProps} />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent('Includes 0.143% fee');
    expect(screen.queryByText(/bridge fee/)).not.toBeOnTheScreen();
  });

  it('appends the bridge fee to the trade fee', () => {
    render(<PerpsTradeScreen {...defaultProps} bridgeFee="$0.15" />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent('Includes 0.143% fee + $0.15 bridge fee');
  });

  it('hides the fee line when the combined percent is missing', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        feePercentage={undefined}
        feeDiscountKind="member"
        bridgeFee="$0.15"
      />,
    );

    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).not.toBeOnTheScreen();
  });

  it('keeps the bridge fee on a member Orange line', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        feePercentage="0.045"
        bridgeFee="$0.15"
        feeDiscountKind="member"
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent('Includes 0.045% fee + $0.15 bridge fee with Orange');
  });

  it('shows the Orange fee line for a member rate with no discount percent', () => {
    render(<PerpsTradeScreen {...defaultProps} feeDiscountKind="member" />);

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).toHaveTextContent('Includes 0.143% fee with Orange');
  });

  it('shows the fee skeleton instead of a partial fee line while fees are loading', () => {
    render(
      <PerpsTradeScreen {...defaultProps} isFeeLoading bridgeFee="$0.15" />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.FEE_SKELETON),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.FEE_TEXT),
    ).not.toBeOnTheScreen();
  });

  it('shows the limit price row for a limit order', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice="98.50"
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_ROW),
    ).toBeOnTheScreen();
    expect(screen.getByText('$98.5')).toBeOnTheScreen();
  });

  it('prompts for an unset limit price instead of displaying a zero price', () => {
    render(<PerpsTradeScreen {...defaultProps} orderType="limit" />);

    expect(screen.getByText('Set price')).toBeOnTheScreen();
    expect(screen.queryByText('$0.00')).not.toBeOnTheScreen();
  });

  it('colors Set price as an error when the limit price is unset', () => {
    render(<PerpsTradeScreen {...defaultProps} orderType="limit" />);

    const setPriceText = screen
      .UNSAFE_getAllByType(DSText)
      .find((text) => text.props.children === 'Set price');

    expect(setPriceText?.props.color).toBe(TextColor.ErrorDefault);
  });

  it('colors the limit price as default once a price is entered', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice="98.50"
      />,
    );

    const priceText = screen
      .UNSAFE_getAllByType(DSText)
      .find((text) => text.props.children === '$98.5');

    expect(priceText?.props.color).toBe(TextColor.TextDefault);
  });

  it('shows a limit-price crossing warning', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice="100"
        limitPriceWarning="This order will execute immediately."
      />,
    );

    expect(
      screen.getByRole('alert', {
        name: 'This order will execute immediately.',
      }),
    ).toBeOnTheScreen();
  });

  it('disables Pay With for hardware accounts', () => {
    const onPayWithPress = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        isPayWithDisabled
        onPayWithPress={onPayWithPress}
      />,
    );

    const payWithRow = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.PAY_WITH_ROW,
    );
    expect(payWithRow.props.accessibilityState).toEqual({ disabled: true });
    fireEvent.press(payWithRow);
    expect(onPayWithPress).not.toHaveBeenCalled();
    expect(mockNavigateTo).not.toHaveBeenCalledWith('payWith');
  });

  it('closes the amount keypad from its own Done button', () => {
    const onDonePress = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        isInputFocused
        onDonePress={onDonePress}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON),
    );

    expect(onDonePress).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('shows the reused keypad while editing a limit price', () => {
    const onLimitPriceDonePress = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        isLimitPriceFocused
        onLimitPriceDonePress={onLimitPriceDonePress}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON),
    );

    expect(onLimitPriceDonePress).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByTestId(PerpsTradeSheetSelectorsIDs.PLACE_ORDER_BUTTON),
    ).not.toBeOnTheScreen();
  });

  it('preserves in-progress limit price input while editing', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice="98.50"
        isLimitPriceFocused
      />,
    );

    expect(screen.getByText('$98.50')).toBeOnTheScreen();
    expect(screen.queryByText('$98.5')).not.toBeOnTheScreen();
  });

  it('renders the limit price keypad outside the scrolling content while editing a limit price', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        limitPrice="100"
        limitPriceWarning="Limit price is below current price. Your order may execute as a market order."
        isLimitPriceFocused
      />,
    );

    const scrollContent = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.CONTENT_SCROLL,
    );

    // The keypad being part of the clipped stack pushed its bottom row below
    // the sheet on small screens, so it must live outside the scroll area.
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      within(scrollContent).queryByTestId(
        PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(scrollContent).getByTestId(
        PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_ROW,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('alert', {
        name: 'Limit price is below current price. Your order may execute as a market order.',
      }),
    ).toBeOnTheScreen();
  });

  it('renders the amount keypad outside the scrolling content while editing the amount', () => {
    render(<PerpsTradeScreen {...defaultProps} isInputFocused />);

    const scrollContent = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.CONTENT_SCROLL,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON),
    ).toBeOnTheScreen();
    expect(
      within(scrollContent).queryByTestId(
        PerpsTradeSheetSelectorsIDs.AMOUNT_KEYPAD_DONE_BUTTON,
      ),
    ).not.toBeOnTheScreen();
    expect(
      within(scrollContent).getByTestId(
        PerpsAmountDisplaySelectorsIDs.AMOUNT_LABEL,
      ),
    ).toBeOnTheScreen();
  });

  it('scrolls the limit price section into view after the keypad settles', () => {
    jest.useFakeTimers();
    try {
      render(
        <PerpsTradeScreen
          {...defaultProps}
          orderType="limit"
          isLimitPriceFocused
        />,
      );

      act(() => {
        jest.advanceTimersByTime(50);
      });

      expect(mockScrollToSection).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('scrolls the limit price section again when the warning changes its height', () => {
    jest.useFakeTimers();
    try {
      const { rerender } = render(
        <PerpsTradeScreen
          {...defaultProps}
          orderType="limit"
          isLimitPriceFocused
        />,
      );

      act(() => {
        jest.advanceTimersByTime(50);
      });
      rerender(
        <PerpsTradeScreen
          {...defaultProps}
          orderType="limit"
          isLimitPriceFocused
          limitPriceWarning="Limit price is below current price. Your order may execute as a market order."
        />,
      );
      act(() => {
        jest.advanceTimersByTime(50);
      });

      expect(mockScrollToSection).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('scrolls the limit price section into view when the keypad footer lays out', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        isLimitPriceFocused
      />,
    );

    fireEvent(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON),
      'layout',
      { nativeEvent: { layout: { x: 0, y: 0, width: 100, height: 40 } } },
    );

    expect(mockScrollToSection).toHaveBeenCalledTimes(1);
  });

  it('does not scroll anything while the limit keypad is closed', () => {
    render(<PerpsTradeScreen {...defaultProps} />);

    expect(mockScrollToSection).not.toHaveBeenCalled();
  });

  it.each([
    ['25%', PerpsTradeSheetSelectorsIDs.KEYPAD_25_PERCENT_BUTTON, 0.25],
    ['50%', PerpsTradeSheetSelectorsIDs.KEYPAD_50_PERCENT_BUTTON, 0.5],
  ] as const)(
    'applies the %s quick percentage while editing the amount',
    (_label, selector, percentage) => {
      const onPercentagePress = jest.fn();
      render(
        <PerpsTradeScreen
          {...defaultProps}
          isInputFocused
          onPercentagePress={onPercentagePress}
        />,
      );

      fireEvent.press(screen.getByTestId(selector));

      expect(onPercentagePress).toHaveBeenCalledWith(percentage);
    },
  );

  it('opens the limit keypad without a crossing warning when none applies', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        isLimitPriceFocused
      />,
    );

    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON),
    ).toBeOnTheScreen();
    expect(screen.queryByRole('alert')).not.toBeOnTheScreen();
  });

  it('keeps the amount keypad available while the zero-balance warning dims the amount section', () => {
    render(
      <PerpsTradeScreen {...defaultProps} showAmountWarning isInputFocused />,
    );

    // Hidden from the accessibility tree on purpose, so query past it.
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.AMOUNT_SECTION_DISABLED, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_25_PERCENT_BUTTON, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsTradeSheetSelectorsIDs.KEYPAD_MAX_BUTTON, {
        includeHiddenElements: true,
      }),
    ).toBeOnTheScreen();
  });

  it.each([
    ['LIMIT_PRICE_PRESET_MID', 'mid'],
    ['LIMIT_PRICE_PRESET_BOOK', 'book'],
    ['LIMIT_PRICE_PRESET_PERCENTAGE_1', 'percentage-1'],
    ['LIMIT_PRICE_PRESET_PERCENTAGE_2', 'percentage-2'],
  ] as const)('applies the %s quick pick', (selector, preset) => {
    const onLimitPricePresetPress = jest.fn();
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        isLimitPriceFocused
        onLimitPricePresetPress={onLimitPricePresetPress}
      />,
    );

    fireEvent.press(screen.getByTestId(PerpsTradeSheetSelectorsIDs[selector]));

    expect(onLimitPricePresetPress).toHaveBeenCalledWith(preset);
  });

  it('tightens the padding of the five-button limit price preset row so labels are not clipped', () => {
    render(
      <PerpsTradeScreen
        {...defaultProps}
        orderType="limit"
        isLimitPriceFocused
      />,
    );

    const doneButton = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.KEYPAD_DONE_BUTTON,
    );
    const midButton = screen.getByTestId(
      PerpsTradeSheetSelectorsIDs.LIMIT_PRICE_PRESET_MID,
    );

    // The design system button applies `px-4` by default; the override must
    // win so five buttons fit their labels side by side.
    [doneButton, midButton].forEach((button) => {
      const style = StyleSheet.flatten(button.props.style);
      expect(style).toMatchObject({ flexGrow: 1 });
      expect(style.paddingLeft ?? style.paddingHorizontal).toBe(4);
    });
  });
});
