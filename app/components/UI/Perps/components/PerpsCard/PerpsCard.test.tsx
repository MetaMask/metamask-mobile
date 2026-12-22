import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import PerpsCard from './PerpsCard';
import Routes from '../../../../../constants/navigation/Routes';
import { usePerpsMarkets } from '../../hooks/usePerpsMarkets';
import { selectPerpsCrossMarginEnabledFlag } from '../../selectors/featureFlags';
import {
  defaultPerpsPositionMock,
  defaultPerpsOrderMock,
} from '../../__mocks__/perpsHooksMocks';

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualReactNavigation = jest.requireActual('@react-navigation/native');
  return {
    ...actualReactNavigation,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false), // Default: privacy mode off
}));

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(() => ({ track: jest.fn() })),
}));

jest.mock('../../../../../component-library/hooks', () => ({
  useStyles: () => ({
    styles: {
      card: {},
      cardContent: {},
      cardLeft: {},
      assetIcon: {},
      cardInfo: {},
      cardRight: {},
    },
  }),
}));

jest.mock('../../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    if (key === 'perps.order.long_label' || key === 'perps.market.long') {
      return 'Long';
    }
    if (key === 'perps.order.short_label' || key === 'perps.market.short') {
      return 'Short';
    }
    if (key === 'perps.order.type.limit.title') {
      return 'Limit';
    }
    if (key === 'perps.market.long_lowercase') {
      return 'long';
    }
    if (key === 'perps.market.short_lowercase') {
      return 'short';
    }
    return key;
  },
}));

jest.mock('../../hooks/usePerpsMarkets', () => ({
  usePerpsMarkets: jest.fn(),
}));

jest.mock('../PerpsTokenLogo', () => 'PerpsTokenLogo');

describe('PerpsCard', () => {
  const mockPosition = { ...defaultPerpsPositionMock };
  const mockOrder = { ...defaultPerpsOrderMock };
  const mockUsePerpsMarkets = jest.mocked(usePerpsMarkets);

  beforeEach(() => {
    jest.clearAllMocks();
    (useSelector as jest.Mock).mockReturnValue(false);
    // Set up default mock return value
    mockUsePerpsMarkets.mockReturnValue({
      markets: [
        {
          symbol: 'ETH',
          name: 'Ethereum',
          maxLeverage: '50',
          price: '$3,000.00',
          change24h: '+$150.00',
          change24hPercent: '+5.0%',
          volume: '$1.2B',
          volumeNumber: 1200000000,
        },
      ],
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      isRefreshing: false,
    });
  });

  describe('margin mode tag', () => {
    const crossPosition = {
      ...mockPosition,
      leverage: { type: 'cross' as const, value: 3 },
    };

    beforeEach(() => {
      (useSelector as jest.Mock).mockImplementation(
        (selector: unknown) => selector === selectPerpsCrossMarginEnabledFlag,
      );
    });

    it('labels Cross in compact position rows', () => {
      const { getByTestId } = render(
        <PerpsCard position={crossPosition} testID="compact" />,
      );

      expect(getByTestId('compact-margin-tag')).toBeOnTheScreen();
    });

    it('keeps isolated compact rows free of the Cross label', () => {
      const { queryByTestId } = render(
        <PerpsCard
          position={{
            ...mockPosition,
            leverage: { type: 'isolated', value: 3 },
          }}
          testID="compact"
        />,
      );

      expect(queryByTestId('compact-margin-tag')).not.toBeOnTheScreen();
    });

    it('omits the Cross label when the consumer turns it off', () => {
      const { getByTestId, queryByTestId } = render(
        <PerpsCard
          position={crossPosition}
          testID="compact"
          showMarginModeTag={false}
        />,
      );

      expect(getByTestId('compact-direction-tag')).toBeOnTheScreen();
      expect(queryByTestId('compact-margin-tag')).not.toBeOnTheScreen();
    });

    it('omits the Cross label while the flag is off', () => {
      (useSelector as jest.Mock).mockReturnValue(false);

      const { queryByTestId } = render(
        <PerpsCard position={crossPosition} testID="compact" />,
      );

      expect(queryByTestId('compact-margin-tag')).not.toBeOnTheScreen();
    });
  });

  describe('Press feedback', () => {
    it('dims the row without a background when pressed', () => {
      const { getByTestId } = render(
        <PerpsCard position={mockPosition} testID="test-position-card" />,
      );

      act(() => {
        fireEvent(getByTestId('test-position-card'), 'responderGrant', {
          nativeEvent: { touches: [] },
          persist: jest.fn(),
        });
      });

      expect(getByTestId('test-position-card')).toHaveStyle({
        backgroundColor: 'transparent',
        opacity: 0.7,
      });
    });
  });

  describe('Navigation', () => {
    it('navigates to position tab when position card is pressed', () => {
      // Act
      const { getByTestId } = render(
        <PerpsCard position={mockPosition} testID="test-position-card" />,
      );

      const card = getByTestId('test-position-card');
      fireEvent.press(card);

      // Assert
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market: expect.objectContaining({
            symbol: 'ETH',
          }),
          initialTab: 'position',
        },
      });
    });

    it('navigates to orders tab when order card is pressed', () => {
      // Act
      const { getByTestId } = render(
        <PerpsCard order={mockOrder} testID="test-order-card" />,
      );

      const card = getByTestId('test-order-card');
      fireEvent.press(card);

      // Assert
      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: {
          market: expect.objectContaining({
            symbol: 'ETH',
          }),
          initialTab: 'orders',
        },
      });
    });

    it('opens the market on the exchange that holds the position', () => {
      const { getByTestId } = render(
        <PerpsCard
          position={{ ...mockPosition, providerId: 'lighter' }}
          testID="test-position-card"
        />,
      );

      fireEvent.press(getByTestId('test-position-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: expect.objectContaining({
          initialTab: 'position',
          providerId: 'lighter',
        }),
      });
    });

    it('opens the market on the exchange that holds the order', () => {
      const { getByTestId } = render(
        <PerpsCard
          order={{ ...mockOrder, providerId: 'lighter' }}
          testID="test-order-card"
        />,
      );

      fireEvent.press(getByTestId('test-order-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: expect.objectContaining({
          initialTab: 'orders',
          providerId: 'lighter',
        }),
      });
    });

    it('still navigates when the position venue has no listed market row', () => {
      const { getByTestId } = render(
        <PerpsCard
          position={{ ...mockPosition, providerId: 'hyperliquid' }}
          testID="test-position-card"
        />,
      );

      fireEvent.press(getByTestId('test-position-card'));

      expect(mockNavigate).toHaveBeenCalledWith(Routes.PERPS.ROOT, {
        screen: Routes.PERPS.MARKET_DETAILS,
        params: expect.objectContaining({
          initialTab: 'position',
          providerId: 'hyperliquid',
        }),
      });
    });

    it('calls custom onPress when provided', () => {
      // Arrange
      const customOnPress = jest.fn();

      // Act
      const { getByTestId } = render(
        <PerpsCard
          position={mockPosition}
          onPress={customOnPress}
          testID="test-card"
        />,
      );

      const card = getByTestId('test-card');
      fireEvent.press(card);

      // Assert
      expect(customOnPress).toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate when no market data is available', () => {
      // Arrange
      mockUsePerpsMarkets.mockReturnValue({
        markets: [],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      // Act
      const { getByTestId } = render(
        <PerpsCard position={mockPosition} testID="test-card" />,
      );

      const card = getByTestId('test-card');
      fireEvent.press(card);

      // Assert
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate when market symbol does not match', () => {
      // Arrange
      mockUsePerpsMarkets.mockReturnValue({
        markets: [
          {
            symbol: 'BTC', // Different symbol from position.coin (ETH)
            name: 'Bitcoin',
            maxLeverage: '25',
            price: '$50,000.00',
            change24h: '+$1,250.00',
            change24hPercent: '+2.5%',
            volume: '$2.1B',
            volumeNumber: 2100000000,
          },
        ],
        isLoading: false,
        error: null,
        refresh: jest.fn(),
        isRefreshing: false,
      });

      // Act
      const { getByTestId } = render(
        <PerpsCard position={mockPosition} testID="test-card" />,
      );

      const card = getByTestId('test-card');
      fireEvent.press(card);

      // Assert
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('Rendering', () => {
    it('renders position card with correct content', () => {
      // Arrange & Act
      const { getByText, getByTestId } = render(
        <PerpsCard position={mockPosition} testID="test-position-card" />,
      );

      // Assert
      expect(getByText('ETH')).toBeOnTheScreen();
      expect(getByText('3x Long')).toBeOnTheScreen();
      expect(getByTestId('test-position-card-direction-tag')).toBeOnTheScreen();
      expect(getByText('1.5 ETH • $4,350')).toBeOnTheScreen();
      expect(getByText('+$150.00')).toBeOnTheScreen();
      expect(getByText('+10.3%')).toBeOnTheScreen();
    });

    it('renders order card with correct content', () => {
      // Arrange & Act
      const { getByText } = render(
        <PerpsCard order={mockOrder} testID="test-order-card" />,
      );

      // Assert
      expect(getByText('Limit long')).toBeDefined();
      expect(getByText('1 ETH')).toBeDefined();
      expect(getByText('$3,000')).toBeDefined();
      expect(getByText('perps.order.limit_price')).toBeDefined();
    });

    it('returns null when neither position nor order is provided', () => {
      // Arrange & Act
      const { queryByTestId } = render(<PerpsCard testID="test-card" />);

      // Assert
      expect(queryByTestId('test-card')).toBeNull();
    });
  });

  describe('Data Display', () => {
    it('displays correct PnL color for positive position', () => {
      // Arrange
      const positivePosition = {
        ...mockPosition,
        unrealizedPnl: '100.50',
        returnOnEquity: '0.05',
      };

      // Act
      const { getByText } = render(
        <PerpsCard position={positivePosition} testID="test-card" />,
      );

      // Assert
      expect(getByText('+$100.50')).toBeOnTheScreen();
      expect(getByText('+5.0%')).toBeOnTheScreen();
    });

    it('displays correct PnL color for negative position', () => {
      // Arrange
      const negativePosition = {
        ...mockPosition,
        unrealizedPnl: '-50.25',
        returnOnEquity: '-0.025',
      };

      // Act
      const { getByText } = render(
        <PerpsCard position={negativePosition} testID="test-card" />,
      );

      // Assert
      expect(getByText('-$50.25')).toBeOnTheScreen();
      expect(getByText('-2.5%')).toBeOnTheScreen();
    });

    it('displays short position correctly', () => {
      // Arrange
      const shortPosition = {
        ...mockPosition,
        size: '-1.5',
      };

      // Act
      const { getByText } = render(
        <PerpsCard position={shortPosition} testID="test-card" />,
      );

      // Assert
      expect(getByText('ETH')).toBeOnTheScreen();
      expect(getByText('3x Short')).toBeOnTheScreen();
      expect(getByText('1.5 ETH • $4,350')).toBeOnTheScreen();
    });

    it('displays order side correctly', () => {
      // Arrange
      const sellOrder = {
        ...mockOrder,
        side: 'sell' as const,
      };

      // Act
      const { getByText } = render(
        <PerpsCard order={sellOrder} testID="test-card" />,
      );

      // Assert
      expect(getByText('Limit short')).toBeDefined();
    });

    it('formats low-price order with adaptive sig-dig instead of threshold', () => {
      // Arrange
      const lowPriceOrder = {
        ...mockOrder,
        symbol: 'PUMP',
        price: '0.001',
      };

      // Act
      const { getByText, queryByText } = render(
        <PerpsCard order={lowPriceOrder} testID="test-card" />,
      );

      // Assert — must show actual price, not <$0.01
      expect(getByText('$0.001')).toBeOnTheScreen();
      expect(queryByText('<$0.01')).toBeNull();
    });

    it('uses limit price label for trigger-limit orders', () => {
      const triggerOrder = {
        ...mockOrder,
        isTrigger: true,
        orderType: 'limit' as const,
        triggerOrderType: 'take_profit_limit' as const,
        triggerPrice: '3100',
        price: '2800',
        detailedOrderType: 'Take Profit Limit',
      };

      const { getByText } = render(
        <PerpsCard order={triggerOrder} testID="test-card" />,
      );

      expect(getByText('$2,800')).toBeOnTheScreen();
      expect(getByText('perps.order.limit_price')).toBeOnTheScreen();
    });

    it('uses market price label for trigger-market with trigger and cap prices', () => {
      const triggerMarketOrder = {
        ...mockOrder,
        isTrigger: true,
        orderType: 'market' as const,
        triggerOrderType: 'stop_market' as const,
        triggerPrice: '3000',
        price: '2970',
        detailedOrderType: 'Stop Market',
      };

      const { getByText, queryByText } = render(
        <PerpsCard order={triggerMarketOrder} testID="test-card" />,
      );

      expect(getByText('perps.order.market')).toBeOnTheScreen();
      expect(getByText('perps.order.market_price')).toBeOnTheScreen();
      expect(queryByText('perps.order.trigger_price')).toBeNull();
    });

    it('uses limit price label when trigger-limit order has invalid trigger price', () => {
      const triggerLimitOrderWithoutValidTriggerPrice = {
        ...mockOrder,
        isTrigger: true,
        orderType: 'limit' as const,
        detailedOrderType: 'Take Profit Limit',
        triggerOrderType: 'take_profit_limit' as const,
        triggerPrice: '0',
        price: '2800',
      };

      const { getByText, queryByText } = render(
        <PerpsCard
          order={triggerLimitOrderWithoutValidTriggerPrice}
          testID="test-card"
        />,
      );

      expect(getByText('$2,800')).toBeDefined();
      expect(getByText('perps.order.limit_price')).toBeDefined();
      expect(queryByText('perps.order.trigger_price')).toBeNull();
    });

    it('shows unavailable price for trigger-limit order without a limit price', () => {
      const triggerLimitOrderWithoutPrice = {
        ...mockOrder,
        isTrigger: true,
        orderType: 'limit' as const,
        triggerOrderType: 'take_profit_limit' as const,
        detailedOrderType: 'Take Profit Limit',
        triggerPrice: '2800',
        price: '0',
      };

      const { getByText, queryByText } = render(
        <PerpsCard order={triggerLimitOrderWithoutPrice} testID="test-card" />,
      );

      expect(getByText('$---')).toBeOnTheScreen();
      expect(getByText('perps.order.limit_price')).toBeOnTheScreen();
      expect(queryByText('perps.order.market')).toBeNull();
    });

    it('keeps limit price label for non-trigger limit orders when triggerPrice is "0"', () => {
      const limitOrderWithZeroTriggerPrice = {
        ...mockOrder,
        isTrigger: false,
        orderType: 'limit' as const,
        detailedOrderType: 'Limit',
        triggerPrice: '0',
        price: '2000',
      };

      const { getByText, queryByText } = render(
        <PerpsCard order={limitOrderWithZeroTriggerPrice} testID="test-card" />,
      );

      expect(getByText('$2,000')).toBeDefined();
      expect(getByText('perps.order.limit_price')).toBeDefined();
      expect(queryByText('perps.order.market_price')).toBeNull();
    });
  });

  describe('Privacy Mode', () => {
    const DOTS_SHORT = '•'.repeat(6); // SensitiveTextLength.Short

    it('hides position value and PnL label when privacy mode is enabled', () => {
      // Arrange
      (useSelector as jest.Mock).mockReturnValue(true);
      const positivePosition = {
        ...mockPosition,
        positionValue: '4350.00',
        unrealizedPnl: '150.00',
        returnOnEquity: '0.103',
      };

      // Act
      const { queryByText, getAllByText } = render(
        <PerpsCard position={positivePosition} testID="test-card" />,
      );

      // Assert - right-side financial values replaced with dots
      expect(queryByText('1.5 ETH • $4,350')).toBeNull();
      expect(queryByText('+$150.00')).toBeNull();
      expect(queryByText('+10.3%')).toBeNull();
      const hiddenElements = getAllByText(DOTS_SHORT);
      expect(hiddenElements.length).toBeGreaterThanOrEqual(3);
    });

    it('shows position value and PnL label when privacy mode is disabled', () => {
      // Arrange
      (useSelector as jest.Mock).mockReturnValue(false);
      const positivePosition = {
        ...mockPosition,
        unrealizedPnl: '100.50',
        returnOnEquity: '0.05',
      };

      // Act
      const { getByText, queryByText } = render(
        <PerpsCard position={positivePosition} testID="test-card" />,
      );

      // Assert - actual values visible, no hiding dots
      expect(getByText('+$100.50')).toBeOnTheScreen();
      expect(getByText('+5.0%')).toBeOnTheScreen();
      expect(queryByText(DOTS_SHORT)).toBeNull();
    });

    it('hides order price value but not the order type label when privacy mode is enabled', () => {
      // Arrange
      (useSelector as jest.Mock).mockReturnValue(true);

      // Act
      const { queryByText, getAllByText, getByText } = render(
        <PerpsCard order={mockOrder} testID="test-card" />,
      );

      // Assert - price value is hidden, but non-financial order type label is not
      expect(queryByText('$3,000')).toBeNull();
      const hiddenElements = getAllByText(DOTS_SHORT);
      expect(hiddenElements.length).toBeGreaterThanOrEqual(1);
      expect(getByText('perps.order.limit_price')).toBeOnTheScreen();
    });

    it('does not hide non-financial labels (symbol, direction) when privacy mode is enabled', () => {
      // Arrange
      (useSelector as jest.Mock).mockReturnValue(true);

      // Act
      const { getByText, queryByText } = render(
        <PerpsCard position={mockPosition} testID="test-card" />,
      );

      // Assert - title stays visible; size is treated as sensitive
      expect(getByText('ETH')).toBeOnTheScreen();
      expect(getByText('3x Long')).toBeOnTheScreen();
      expect(queryByText('1.5 ETH • $4,350')).toBeNull();
    });
  });
});
