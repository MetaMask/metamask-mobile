import React from 'react';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';
import PerpsOrderDetailsView from './PerpsOrderDetailsView';
import { type Order } from '@metamask/perps-controller';

let mockRouteParams: { order?: Order } = {};
const mockCancelOrder = jest.fn();
const mockShowToast = jest.fn();
const mockCancellationInProgress = jest
  .fn()
  .mockReturnValue({ type: 'progress' });
const mockCancellationSuccess = jest.fn().mockReturnValue({ type: 'success' });
const mockGetExplorerUrl = jest.fn();
const mockUsePerpsOrderFees = jest.fn((_params?: unknown) => ({
  totalFee: 0.5,
  makerFee: 0.2,
  takerFee: 0.3,
}));

// Mock dependencies
const mockGoBack = jest.fn();
const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    setOptions: jest.fn(),
  }),
  useRoute: () => ({
    params: mockRouteParams,
    key: 'test-route',
    name: 'PerpsOrderDetails',
  }),
}));

jest.mock('../../hooks/usePerpsTrading', () => ({
  usePerpsTrading: () => ({
    cancelOrder: mockCancelOrder,
  }),
}));

jest.mock('../../hooks/usePerpsMeasurement', () => ({
  usePerpsMeasurement: jest.fn(),
}));

jest.mock('../../hooks/usePerpsOrderFees', () => ({
  usePerpsOrderFees: (params: unknown) => mockUsePerpsOrderFees(params),
}));

jest.mock('../../hooks/usePerpsBlockExplorerUrl', () => ({
  usePerpsBlockExplorerUrl: () => ({
    getExplorerUrl: mockGetExplorerUrl,
  }),
}));

jest.mock('../../hooks/usePerpsToasts', () => ({
  __esModule: true,
  default: () => ({
    showToast: mockShowToast,
    PerpsToastOptions: {
      orderManagement: {
        shared: {
          cancellationInProgress: mockCancellationInProgress,
          cancellationSuccess: mockCancellationSuccess,
          cancellationFailed: { type: 'error' },
        },
      },
    },
  }),
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: () => ({ address: '0x1234' }),
}));

jest.mock('../../../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../../../util/theme');
  return {
    useTheme: jest.fn(() => mockTheme),
  };
});

jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn((key) => key),
}));

jest.mock('../../components/PerpsTokenLogo', () => 'PerpsTokenLogo');

jest.mock('../../hooks/usePerpsVenueBadgeProviderId', () => ({
  usePerpsVenueBadgeProviderId: jest.fn((id?: string) => id),
}));

jest.mock('../../utils/formatUtils', () => ({
  formatPerpsFiat: jest.fn((value) => `$${value.toFixed(2)}`),
  formatPositionSize: jest.fn((value) => value.toFixed(4)),
  formatOrderCardDate: jest.fn(() => 'Nov 25, 2025'),
  PRICE_RANGES_UNIVERSAL: [
    { min: 0, max: Infinity, decimals: 2, threshold: 0.000001 },
  ],
}));

// Mock component-library Button to be testable
jest.mock('../../../../../component-library/components/Buttons/Button', () => {
  const ReactModule = jest.requireActual('react');
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: function MockButton({
      label,
      onPress,
      testID,
    }: {
      label: string;
      onPress?: () => void;
      testID?: string;
    }) {
      return ReactModule.createElement(
        TouchableOpacity,
        { onPress, testID },
        ReactModule.createElement(Text, null, label),
      );
    },
    ButtonVariants: { Primary: 'Primary', Secondary: 'Secondary' },
    ButtonWidthTypes: { Full: 'Full' },
    ButtonSize: { Lg: 'Lg' },
  };
});

// Mock ButtonIcon for back button
jest.mock(
  '../../../../../component-library/components/Buttons/ButtonIcon',
  () => {
    const ReactModule = jest.requireActual('react');
    const { TouchableOpacity, Text } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: function MockButtonIcon({
        onPress,
        testID,
      }: {
        onPress?: () => void;
        testID?: string;
      }) {
        return ReactModule.createElement(
          TouchableOpacity,
          { onPress, testID: testID || 'back-button' },
          ReactModule.createElement(Text, null, 'Back'),
        );
      },
      ButtonIconSizes: { Md: 'Md' },
    };
  },
);

describe('PerpsOrderDetailsView', () => {
  const mockOrder: Order = {
    orderId: 'order-123',
    symbol: 'BTC',
    size: '0.5',
    originalSize: '0.5',
    filledSize: '0',
    remainingSize: '0.5',
    price: '50000',
    side: 'buy',
    orderType: 'limit',
    timestamp: Date.now(),
    status: 'open',
    reduceOnly: false,
  };

  const mockPartiallyFilledOrder: Order = {
    ...mockOrder,
    orderId: 'order-456',
    filledSize: '0.25',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockRouteParams = { order: mockOrder };
    mockCancelOrder.mockResolvedValue({ success: true });
    mockGetExplorerUrl.mockReturnValue('https://explorer.test.com');
  });

  afterEach(() => {
    mockRouteParams = {};
  });

  it("cancels on the order's venue", async () => {
    // Arrange
    mockRouteParams = { order: { ...mockOrder, providerId: 'lighter' } };
    render(<PerpsOrderDetailsView />);

    // Act
    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    // Assert: without it Core cancels on the default venue
    await waitFor(() => {
      expect(mockCancelOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-123',
          providerId: 'lighter',
        }),
      );
    });
  });

  it('renders order details view with order data', () => {
    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('BTC')).toBeOnTheScreen();
  });

  it('passes the order venue to the token logo for the badge', () => {
    mockRouteParams = { order: { ...mockOrder, providerId: 'lighter' } };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.UNSAFE_getByType('PerpsTokenLogo' as never).props.providerId,
    ).toBe('lighter');
  });

  it('strips DEX prefix from visible asset symbol while preserving raw symbol for cancellation', async () => {
    mockRouteParams = {
      order: {
        ...mockOrder,
        symbol: 'xyz:MSTR',
      },
    };

    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('MSTR')).toBeOnTheScreen();
    expect(screen.getAllByText('0.5000 MSTR')).toHaveLength(2);
    expect(screen.queryByText('xyz:MSTR')).not.toBeOnTheScreen();

    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    await waitFor(() => {
      expect(mockCancelOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-123',
          symbol: 'xyz:MSTR',
        }),
      );
    });
  });

  it('renders error state when no order is provided', () => {
    mockRouteParams = {};

    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('perps.errors.order_not_found')).toBeOnTheScreen();
  });

  it('renders cancel order button', () => {
    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.cancel_order'),
    ).toBeOnTheScreen();
  });

  it('renders cancel order button label', () => {
    render(<PerpsOrderDetailsView />);

    // Verify cancel button is rendered (this is one of the key actions)
    expect(
      screen.getByText('perps.order_details.cancel_order'),
    ).toBeOnTheScreen();
  });

  it('hides cancel action for synthetic placeholder orders', () => {
    mockRouteParams = {
      order: {
        ...mockOrder,
        orderId: 'parent-order-1-synthetic-tp',
        isSynthetic: true,
      },
    };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.queryByText('perps.order_details.cancel_order'),
    ).not.toBeOnTheScreen();
  });

  it('shows cancel action for synthetic orders with real child order IDs', () => {
    mockRouteParams = {
      order: {
        ...mockOrder,
        orderId: 'child-tp-order-123',
        isSynthetic: true,
      },
    };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.cancel_order'),
    ).toBeOnTheScreen();
  });

  it('cancels synthetic orders when backed by a real child order ID', async () => {
    mockRouteParams = {
      order: {
        ...mockOrder,
        orderId: 'child-tp-order-123',
        isSynthetic: true,
      },
    };

    render(<PerpsOrderDetailsView />);

    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    await waitFor(() => {
      expect(mockCancelOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'child-tp-order-123',
          symbol: 'BTC',
        }),
      );
    });
  });

  it('renders order date', () => {
    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('Nov 25, 2025')).toBeOnTheScreen();
  });

  it('renders limit price label', () => {
    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('perps.order_details.price')).toBeOnTheScreen();
  });

  it('formats order price with adaptive sig-dig ranges', () => {
    // Arrange
    const { formatPerpsFiat: mockFormatPerpsFiat } = jest.requireMock(
      '../../utils/formatUtils',
    ) as { formatPerpsFiat: jest.Mock };

    // Act
    render(<PerpsOrderDetailsView />);

    // Assert — the price call (50000) must pass a ranges option
    const priceCall = mockFormatPerpsFiat.mock.calls.find(
      (call: unknown[]) => call[0] === 50000,
    );
    expect(priceCall).toBeDefined();
    expect(priceCall[1]).toBeDefined();
    expect(priceCall[1].ranges).toBeDefined();
  });

  it('renders original size, order value and reduce-only rows', () => {
    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.original_size'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('perps.order_details.order_value'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('perps.order_details.reduce_only'),
    ).toBeOnTheScreen();
    expect(screen.getByText('perps.order_details.no')).toBeOnTheScreen();
  });

  it('renders price below trigger condition for short take-profit orders', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      isTrigger: true,
      triggerPrice: '51000',
      detailedOrderType: 'Take Profit Limit',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.trigger_condition'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('perps.order_details.price_below'),
    ).toBeOnTheScreen();
    expect(screen.getByText('$50000.00')).toBeOnTheScreen();
    expect(screen.getByText('perps.order_details.yes')).toBeOnTheScreen();
  });

  it('renders price above trigger condition for short stop-loss orders', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      isTrigger: true,
      triggerPrice: '8712',
      detailedOrderType: 'Stop Market',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.trigger_condition'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('perps.order_details.price_above'),
    ).toBeOnTheScreen();
    expect(screen.getByText('perps.order_details.market')).toBeOnTheScreen();
    expect(screen.getByText('perps.order_details.yes')).toBeOnTheScreen();
  });

  it('shows market in Price row while using best-available estimate for notional rows when execution price is unavailable', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      isTrigger: true,
      triggerPrice: '51000',
      price: '0',
      detailedOrderType: 'Take Profit Limit',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('perps.order_details.market')).toBeOnTheScreen();
    expect(screen.getByText('$25500.00')).toBeOnTheScreen();
  });

  it('uses trigger fallback amount as best-available estimate for fee calculation when execution price is unavailable', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      isTrigger: true,
      triggerPrice: '51000',
      price: '0',
      detailedOrderType: 'Take Profit Limit',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(mockUsePerpsOrderFees).toHaveBeenCalledWith(
      expect.objectContaining({
        orderType: 'limit',
        amount: '25500',
      }),
    );
  });

  it('shows non-zero fallback display when both execution and trigger prices are unavailable', () => {
    const incompleteOrder: Order = {
      ...mockOrder,
      orderType: 'limit',
      detailedOrderType: 'Take Profit Limit',
      isTrigger: true,
      price: '0',
      triggerPrice: '',
    };
    mockRouteParams = { order: incompleteOrder };

    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('perps.order_details.market')).toBeOnTheScreen();
    expect(screen.getAllByText('$---')).toHaveLength(2);
    expect(screen.queryByText('$0.00')).not.toBeOnTheScreen();
  });

  it('calculates order value using execution price when both trigger and execution prices exist', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      size: '2',
      originalSize: '2',
      isTrigger: true,
      triggerPrice: '80',
      price: '100',
      detailedOrderType: 'Take Profit Limit',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('$100.00')).toBeOnTheScreen();
    expect(screen.getByText('$200.00')).toBeOnTheScreen();
    expect(screen.queryByText('$160.00')).not.toBeOnTheScreen();
  });

  it('uses deterministic fallback for ambiguous trigger types (buy side, trigger below price)', () => {
    const triggerOrder: Order = {
      ...mockOrder,
      isTrigger: true,
      triggerPrice: '87.12',
      price: '95.84',
      detailedOrderType: 'Market',
      reduceOnly: true,
      side: 'buy',
    };
    mockRouteParams = { order: triggerOrder };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.trigger_condition'),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('perps.order_details.price_above'),
    ).toBeOnTheScreen();
  });

  it('calls goBack when back button is pressed', () => {
    render(<PerpsOrderDetailsView />);

    fireEvent.press(screen.getByTestId('back-button'));

    expect(mockGoBack).toHaveBeenCalled();
  });

  it('cancels order successfully when cancel button is pressed', async () => {
    render(<PerpsOrderDetailsView />);

    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    await waitFor(() => {
      expect(mockCancelOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: 'order-123',
          symbol: 'BTC',
        }),
      );
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
      expect(mockGoBack).toHaveBeenCalled();
    });
  });

  it('passes long direction to cancel toasts for a reduce-only sell (limit close of a long)', async () => {
    // Arrange - a limit close on a long position rests as a reduce-only sell
    mockRouteParams = {
      order: { ...mockOrder, reduceOnly: true, side: 'sell' as const },
    };
    render(<PerpsOrderDetailsView />);

    // Act
    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    // Assert - direction reflects the position being closed, not the order side
    await waitFor(() => {
      expect(mockCancellationInProgress).toHaveBeenCalledWith(
        'long',
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });
    await waitFor(() => {
      expect(mockCancellationSuccess).toHaveBeenCalledWith(
        true,
        expect.anything(),
        'long',
        expect.anything(),
        expect.anything(),
      );
    });
  });

  it('passes short direction to cancel toasts for a non-reduce-only sell (opening short)', async () => {
    // Arrange - a regular short entry order
    mockRouteParams = {
      order: { ...mockOrder, reduceOnly: false, side: 'sell' as const },
    };
    render(<PerpsOrderDetailsView />);

    // Act
    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    // Assert
    await waitFor(() => {
      expect(mockCancellationInProgress).toHaveBeenCalledWith(
        'short',
        expect.anything(),
        expect.anything(),
        expect.anything(),
      );
    });
  });

  it('shows error toast when cancel order fails', async () => {
    mockCancelOrder.mockResolvedValue({ success: false });
    render(<PerpsOrderDetailsView />);

    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    await waitFor(() => {
      expect(mockCancelOrder).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
    });
  });

  it('shows error toast when cancel order throws exception', async () => {
    mockCancelOrder.mockRejectedValue(new Error('Network error'));
    render(<PerpsOrderDetailsView />);

    fireEvent.press(screen.getByText('perps.order_details.cancel_order'));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalled();
    });
  });

  it('does not show the fill percentage status for partially filled orders', () => {
    mockRouteParams = { order: mockPartiallyFilledOrder };
    render(<PerpsOrderDetailsView />);

    expect(screen.queryByText('50% filled')).toBeNull();
    expect(screen.queryByText('perps.order_details.status')).toBeNull();
  });

  it('does not show the open status for unfilled orders', () => {
    render(<PerpsOrderDetailsView />);

    expect(screen.queryByText('perps.order_details.open')).toBeNull();
    expect(screen.queryByText('perps.order_details.status')).toBeNull();
  });

  it('renders short direction for sell orders', () => {
    const sellOrder = { ...mockOrder, side: 'sell' as const };
    mockRouteParams = { order: sellOrder };
    render(<PerpsOrderDetailsView />);

    expect(screen.getByText('BTC')).toBeOnTheScreen();
  });

  it('renders take profit and stop loss rows when prices are available', () => {
    const orderWithTpSl: Order = {
      ...mockOrder,
      takeProfitPrice: '52000',
      stopLossPrice: '48000',
    };
    mockRouteParams = { order: orderWithTpSl };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.getByText('perps.order_details.take_profit'),
    ).toBeOnTheScreen();
    expect(screen.getByText('perps.order_details.stop_loss')).toBeOnTheScreen();
    expect(screen.getByText('$52000.00')).toBeOnTheScreen();
    expect(screen.getByText('$48000.00')).toBeOnTheScreen();
  });

  it('hides take profit and stop loss rows when prices are not available', () => {
    render(<PerpsOrderDetailsView />);

    expect(
      screen.queryByText('perps.order_details.take_profit'),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByText('perps.order_details.stop_loss'),
    ).not.toBeOnTheScreen();
  });

  it('hides take profit and stop loss rows for invalid values', () => {
    const orderWithInvalidTpSl: Order = {
      ...mockOrder,
      takeProfitPrice: '0',
      stopLossPrice: 'abc',
    };
    mockRouteParams = { order: orderWithInvalidTpSl };

    render(<PerpsOrderDetailsView />);

    expect(
      screen.queryByText('perps.order_details.take_profit'),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByText('perps.order_details.stop_loss'),
    ).not.toBeOnTheScreen();
  });
});
