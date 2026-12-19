import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react-native';
import PerpsMarketRowItem from './PerpsMarketRowItem';
import {
  PERPS_CONSTANTS,
  type PerpsMarketData,
} from '@metamask/perps-controller';
import { getPerpsMarketRowItemSelector } from '../../Perps.testIds';
import { strings } from '../../../../../../locales/i18n';
import { lightTheme } from '@metamask/design-tokens';

// The row's funding description for an unknown rate, built from its message key
// so a copy change does not break the placeholder assertions.
const UNKNOWN_FUNDING_DESCRIPTION = `BTC · ${
  PERPS_CONSTANTS.FallbackPercentageDisplay
} ${strings('perps.sort.funding_rate_short')}`;

// Mock PerpsTokenLogo
jest.mock('../PerpsTokenLogo', () => {
  const { View } = jest.requireActual('react-native');
  return function MockPerpsTokenLogo({
    symbol,
    testID,
  }: {
    symbol: string;
    testID?: string;
  }) {
    return <View testID={testID || 'perps-token-logo'} data-symbol={symbol} />;
  };
});

jest.mock('../../hooks/stream', () => ({
  usePerpsLivePrices: jest.fn(() => ({})), // Return empty object - no live prices in tests
}));

const { usePerpsLivePrices } = jest.requireMock('../../hooks/stream');
const mockUsePerpsLivePrices = usePerpsLivePrices as jest.MockedFunction<
  typeof usePerpsLivePrices
>;

jest.mock('../../selectors/featureFlags', () => ({
  selectPerpsShowFullAssetNamesFlag: jest.fn(),
}));

// Mock react-redux for AvatarToken component
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

const { selectPerpsShowFullAssetNamesFlag } = jest.requireMock(
  '../../selectors/featureFlags',
);
const { useSelector } = jest.requireMock('react-redux');
const mockUseSelector = useSelector as jest.MockedFunction<
  (selector: unknown) => unknown
>;

// Returns the feature-flag value only for the full asset names selector,
// and false for every other selector (e.g. selectIsIpfsGatewayEnabled).
const mockSelectors = (showFullAssetNames: boolean) => {
  mockUseSelector.mockImplementation((selector) =>
    selector === selectPerpsShowFullAssetNamesFlag ? showFullAssetNames : false,
  );
};

describe('PerpsMarketRowItem', () => {
  const mockMarketData: PerpsMarketData = {
    symbol: 'BTC',
    name: 'Bitcoin',
    maxLeverage: '50x',
    price: '$52,000',
    change24h: '+$2,000',
    change24hPercent: '+4.00%',
    volume: '$2.5B',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Default to the production default (flag off) so tickers are shown; the
    // "Full Asset Name Feature Flag" block opts into the flag-on branch.
    mockSelectors(false);
  });

  describe('Component Rendering', () => {
    it.each(['BTC', 'kPEPE'])(
      'subscribes a Lighter row to its own venue: %s',
      (symbol) => {
        render(
          <PerpsMarketRowItem
            market={{ ...mockMarketData, symbol, providerId: 'lighter' }}
          />,
        );
        expect(mockUsePerpsLivePrices).toHaveBeenCalledWith(
          expect.objectContaining({ symbols: [symbol], providerId: 'lighter' }),
        );
      },
    );
    it('renders all market data correctly', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.getByText('50x')).toBeOnTheScreen();
      expect(screen.getByText('$52,000')).toBeOnTheScreen();
      expect(screen.getByText('+4.00%')).toBeOnTheScreen();
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('renders as a touchable component', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      expect(rowItem).toBeOnTheScreen();
    });

    it('dims the row without a background when pressed', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      act(() => {
        fireEvent(rowItem, 'responderGrant', {
          nativeEvent: { touches: [] },
          persist: jest.fn(),
        });
      });

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.rowItem('BTC')),
      ).toHaveStyle({
        backgroundColor: 'transparent',
        opacity: 0.7,
      });
    });
  });

  describe('Asset Image Handling', () => {
    it('renders PerpsTokenLogo component', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      const tokenLogo = screen.getByTestId(
        getPerpsMarketRowItemSelector.tokenLogo('BTC'),
      );
      expect(tokenLogo).toBeOnTheScreen();
      // data-symbol not available on host elements
    });
  });

  describe('Interaction Handling', () => {
    it('calls onPress callback when pressed', async () => {
      const mockOnPress = jest.fn();
      render(
        <PerpsMarketRowItem market={mockMarketData} onPress={mockOnPress} />,
      );

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      fireEvent.press(rowItem);

      expect(mockOnPress).toHaveBeenCalledTimes(1);
      expect(mockOnPress).toHaveBeenCalledWith(mockMarketData);
    });

    it('does not throw error when onPress is undefined', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      expect(() => fireEvent.press(rowItem)).not.toThrow();
    });

    it('does not throw error when onPress is null', () => {
      render(
        <PerpsMarketRowItem market={mockMarketData} onPress={undefined} />,
      );

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      expect(() => fireEvent.press(rowItem)).not.toThrow();
    });
  });

  describe('Market Data Variations', () => {
    it('handles different symbols correctly', () => {
      const ethMarket = {
        ...mockMarketData,
        symbol: 'ETH',
        name: 'Ethereum',
      };

      render(<PerpsMarketRowItem market={ethMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('ETH')),
      ).toHaveTextContent('ETH');
      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.rowItem('ETH')),
      ).toBeOnTheScreen();
    });

    it('handles different leverage values', () => {
      const customLeverageMarket = {
        ...mockMarketData,
        maxLeverage: '25x',
      };

      render(<PerpsMarketRowItem market={customLeverageMarket} />);

      expect(screen.getByText('25x')).toBeOnTheScreen();
    });

    it('handles different price formats', () => {
      const customPriceMarket = {
        ...mockMarketData,
        price: '$0.1234',
      };

      render(<PerpsMarketRowItem market={customPriceMarket} />);

      expect(screen.getByText('$0.1234')).toBeOnTheScreen();
    });

    it('handles different volume formats', () => {
      const customVolumeMarket = {
        ...mockMarketData,
        volume: '$150M',
      };

      render(<PerpsMarketRowItem market={customVolumeMarket} />);

      expect(screen.getByText('BTC · $150M Vol')).toBeOnTheScreen();
    });

    it('handles large price changes', () => {
      const largePriceChangeMarket = {
        ...mockMarketData,
        change24h: '+$25,000',
        change24hPercent: '+85.50%',
      };

      render(<PerpsMarketRowItem market={largePriceChangeMarket} />);

      expect(screen.getByText('+85.50%')).toBeOnTheScreen();
    });
  });

  describe('Full Asset Name Feature Flag', () => {
    it('shows the full asset name when the flag is enabled', () => {
      mockSelectors(true);

      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('Bitcoin');
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('shows the ticker symbol when the flag is disabled', () => {
      mockSelectors(false);

      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.queryByText('Bitcoin')).not.toBeOnTheScreen();
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('strips the provider prefix from the ticker when the flag is disabled', () => {
      mockSelectors(false);

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, symbol: 'xyz:TSLA', name: 'Tesla' }}
        />,
      );

      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.assetLabel('xyz:TSLA'),
        ),
      ).toHaveTextContent('TSLA');
      expect(screen.queryByText('xyz:TSLA')).not.toBeOnTheScreen();
      expect(screen.queryByText('Tesla')).not.toBeOnTheScreen();
      expect(screen.getByText('TSLA · $2.5B Vol')).toBeOnTheScreen();
    });

    it('shows the full asset name for a provider-prefixed symbol when the flag is enabled', () => {
      mockSelectors(true);

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, symbol: 'xyz:TSLA', name: 'Tesla' }}
        />,
      );

      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.assetLabel('xyz:TSLA'),
        ),
      ).toHaveTextContent('Tesla');
      expect(screen.queryByText('xyz:TSLA')).not.toBeOnTheScreen();
      expect(screen.getByText('TSLA · $2.5B Vol')).toBeOnTheScreen();
    });

    it('falls back to the ticker in the title when the flag is enabled but name is missing', () => {
      mockSelectors(true);

      render(<PerpsMarketRowItem market={{ ...mockMarketData, name: '' }} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });
  });

  // Markets with no human-readable name render the ticker as the title, so the
  // second row has to repeat it rather than treating it as redundant.
  describe('Ticker In Second Row', () => {
    it.each([true, false])(
      'shows the ticker in the second row when the full asset name flag is %s',
      (showFullAssetNames) => {
        // Arrange
        mockSelectors(showFullAssetNames);

        // Act
        render(<PerpsMarketRowItem market={mockMarketData} />);

        // Assert
        expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
      },
    );

    it('shows the ticker in the second row when the name falls back to the symbol', () => {
      // Arrange
      mockSelectors(true);

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, name: 'BTC', symbol: 'BTC' }}
        />,
      );

      // Act
      const assetLabel = screen.getByTestId(
        getPerpsMarketRowItemSelector.assetLabel('BTC'),
      );

      // Assert - the ticker is duplicated between the two rows by design
      expect(assetLabel).toHaveTextContent('BTC');
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('shows the bare ticker in the second row when the HIP-3 stripped symbol equals the name', () => {
      // Arrange
      mockSelectors(true);

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, symbol: 'xyz:AAPL', name: 'AAPL' }}
        />,
      );

      // Act
      const assetLabel = screen.getByTestId(
        getPerpsMarketRowItemSelector.assetLabel('xyz:AAPL'),
      );

      // Assert - the provider prefix is stripped from both rows
      expect(assetLabel).toHaveTextContent('AAPL');
      expect(screen.getByText('AAPL · $2.5B Vol')).toBeOnTheScreen();
      expect(screen.queryByText('xyz:AAPL · $2.5B Vol')).not.toBeOnTheScreen();
    });

    it('shows the ticker in the second row when the name is missing', () => {
      // Arrange
      mockSelectors(true);

      // Act
      render(<PerpsMarketRowItem market={{ ...mockMarketData, name: '' }} />);

      // Assert
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('shows the ticker in the second row for the funding rate metric', () => {
      // Arrange
      mockSelectors(false);

      // Act
      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, fundingRate: 0.0005 }}
          displayMetric="fundingRate"
        />,
      );

      // Assert
      expect(screen.getByText('BTC · 0.0500% Funding')).toBeOnTheScreen();
    });

    it('shows the ticker in the second row for the price change metric, which has no metric label', () => {
      // Arrange
      mockSelectors(false);

      // Act
      render(
        <PerpsMarketRowItem
          market={mockMarketData}
          displayMetric="priceChange"
        />,
      );

      // Assert
      expect(screen.getByText('BTC · +4.00%')).toBeOnTheScreen();
    });
  });

  describe('Edge Cases', () => {
    it('handles very long symbol names', () => {
      const longSymbolMarket = {
        ...mockMarketData,
        symbol: 'VERYLONGSYMBOLNAME',
        name: 'Very Long Asset Name Token',
      };

      render(<PerpsMarketRowItem market={longSymbolMarket} />);

      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.assetLabel('VERYLONGSYMBOLNAME'),
        ),
      ).toHaveTextContent('VERYLONGSYMBOLNAME');
      expect(
        screen.getByTestId(
          getPerpsMarketRowItemSelector.rowItem('VERYLONGSYMBOLNAME'),
        ),
      ).toBeOnTheScreen();
    });

    it('handles special characters in market data', () => {
      const specialCharMarket = {
        ...mockMarketData,
        symbol: 'BTC/USD',
        name: 'Bitcoin / USD',
        change24h: '+$1,000',
        change24hPercent: '+2.50%',
      };

      render(<PerpsMarketRowItem market={specialCharMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC/USD')),
      ).toHaveTextContent('BTC/USD');
      expect(screen.getByText('+2.50%')).toBeOnTheScreen();
    });

    it('handles unicode characters', () => {
      const unicodeMarket = {
        ...mockMarketData,
        symbol: 'BTC€',
        name: 'Bitcoin Euro',
        price: '€45,000',
        change24h: '+€2,000',
        change24hPercent: '+4.65%',
      };

      render(<PerpsMarketRowItem market={unicodeMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC€')),
      ).toHaveTextContent('BTC€');
      expect(screen.getByText('€45,000')).toBeOnTheScreen();
    });
  });

  describe('Component Structure', () => {
    it('maintains correct component hierarchy', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      // Should have a TouchableOpacity as root with the correct testID
      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      expect(rowItem).toBeOnTheScreen();
    });

    it('uses correct testID for avatar', () => {
      const customMarket = {
        ...mockMarketData,
        symbol: 'ETH',
      };

      render(<PerpsMarketRowItem market={customMarket} />);

      const avatar = screen.getByTestId(
        getPerpsMarketRowItemSelector.tokenLogo('ETH'),
      );
      expect(avatar).toBeOnTheScreen();

      // Also assert the row container keeps its own testID
      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('ETH'),
      );
      expect(rowItem).toBeOnTheScreen();
    });
  });

  describe('Multiple Press Handling', () => {
    it('handles multiple rapid presses correctly', async () => {
      const mockOnPress = jest.fn();
      render(
        <PerpsMarketRowItem market={mockMarketData} onPress={mockOnPress} />,
      );

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );

      fireEvent.press(rowItem);
      fireEvent.press(rowItem);
      fireEvent.press(rowItem);

      expect(mockOnPress).toHaveBeenCalledTimes(3);
      expect(mockOnPress).toHaveBeenCalledWith(mockMarketData);
    });
  });

  describe('Live Price Updates', () => {
    beforeEach(() => {
      // Reset the mock to default empty object
      mockUsePerpsLivePrices.mockReturnValue({});
    });

    it('subscribes to live prices with correct parameters', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(mockUsePerpsLivePrices).toHaveBeenCalledWith({
        symbols: ['BTC'],
        throttleMs: 3000,
      });
    });

    it('opts out of live price subscriptions for constrained watchlist rows', () => {
      render(
        <PerpsMarketRowItem market={mockMarketData} enableLivePrices={false} />,
      );

      expect(mockUsePerpsLivePrices).toHaveBeenCalledWith({
        symbols: [],
        throttleMs: 3000,
      });
    });

    it('updates price when live price is available', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '55000.00',
          percentChange24h: '5.77',
          volume24h: 3000000000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      // Should show the new live price
      expect(screen.getByText('$55,000')).toBeOnTheScreen();
      // Should show updated volume (2 decimals with formatVolume)
      expect(screen.getByText('BTC · $3.00B Vol')).toBeOnTheScreen();
    });

    it('does not update when live price matches current price', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '52000.00', // Same as mockMarketData.price
          percentChange24h: '4.00',
          volume24h: 2500000000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      // Should keep original data when price is the same
      expect(screen.getByText('$52,000')).toBeOnTheScreen();
      expect(screen.getByText('+4.00%')).toBeOnTheScreen();
    });

    it('handles negative price changes correctly', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '48000.00',
          percentChange24h: '-7.84',
          volume24h: 2000000000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(screen.getByText('$48,000')).toBeOnTheScreen();
    });

    it('handles zero percent change correctly', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '50000.00',
          percentChange24h: '0',
          volume24h: 1500000000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(screen.getByText('$50,000')).toBeOnTheScreen();
    });

    it('handles -100% change correctly', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '0.00',
          percentChange24h: '-100',
          volume24h: 0,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      // Price shows $0, volume shows $0.00 Vol
      expect(screen.getByText('$0')).toBeOnTheScreen();
      expect(screen.getByText('BTC · $0.00 Vol')).toBeOnTheScreen();
    });

    it('formats different volume ranges correctly', () => {
      // Test billions (2 decimals with formatVolume)
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '50000', volume24h: 5500000000 },
      });
      const { rerender } = render(
        <PerpsMarketRowItem market={mockMarketData} />,
      );
      expect(screen.getByText('BTC · $5.50B Vol')).toBeOnTheScreen(); // B shows 2 decimals

      // Test millions (2 decimals with formatVolume)
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '50000', volume24h: 750000000 },
      });
      rerender(<PerpsMarketRowItem market={{ ...mockMarketData }} />);
      expect(screen.getByText('BTC · $750.00M Vol')).toBeOnTheScreen(); // M shows 2 decimals

      // Test thousands (0 decimals with formatVolume)
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '50000', volume24h: 50000 },
      });
      rerender(<PerpsMarketRowItem market={{ ...mockMarketData }} />);
      expect(screen.getByText('BTC · $50K Vol')).toBeOnTheScreen(); // K shows no decimals

      // Test small values (2 decimals with formatVolume)
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '50000', volume24h: 123.45 },
      });
      rerender(<PerpsMarketRowItem market={{ ...mockMarketData }} />);
      expect(screen.getByText('BTC · $123.45 Vol')).toBeOnTheScreen(); // Shows 2 decimals
    });

    it('handles missing live price fields gracefully', () => {
      // Only price provided
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '53000.00' },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(screen.getByText('$53,000')).toBeOnTheScreen();
      // Should keep original change data when percentChange24h is missing
      expect(screen.getByText('+4.00%')).toBeOnTheScreen();
      // Should keep original volume when volume24h is missing
      expect(screen.getByText('BTC · $2.5B Vol')).toBeOnTheScreen();
    });

    it('handles live prices for multiple symbols independently', () => {
      const ethMarket: PerpsMarketData = {
        symbol: 'ETH',
        name: 'Ethereum',
        maxLeverage: '25x',
        price: '$3,000',
        change24h: '-$50',
        change24hPercent: '-1.64%',
        volume: '$1.2B',
      };

      // Mock live prices for both BTC and ETH
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: { price: '55000.00' },
        ETH: { price: '3200.00' },
      });

      // Render ETH market
      render(<PerpsMarketRowItem market={ethMarket} />);

      // Should only subscribe to ETH
      expect(mockUsePerpsLivePrices).toHaveBeenCalledWith({
        symbols: ['ETH'],
        throttleMs: 3000,
      });

      // Should show ETH's live price, not BTC's
      expect(screen.getByText('$3,200')).toBeOnTheScreen();
    });

    it('passes updated market data to onPress callback', async () => {
      const mockOnPress = jest.fn();

      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '55000.00',
          percentChange24h: '5.77',
          volume24h: 3000000000,
        },
      });

      render(
        <PerpsMarketRowItem market={mockMarketData} onPress={mockOnPress} />,
      );

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      fireEvent.press(rowItem);

      // Should pass the updated market data with live prices
      expect(mockOnPress).toHaveBeenCalledTimes(1);
      // Verify it was called with an object containing the symbol
      expect(mockOnPress.mock.calls[0][0].symbol).toBe('BTC');
    });

    it('handles very small price values', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '0.000123',
          percentChange24h: '15.5',
          volume24h: 1000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      // With PRICE_RANGES_UNIVERSAL, small prices use appropriate precision
      expect(screen.getByText('$0.000123')).toBeOnTheScreen();
    });

    it('handles very large price values', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '99999999.99',
          percentChange24h: '2.5',
          volume24h: 10000000000,
        },
      });

      render(<PerpsMarketRowItem market={mockMarketData} />);

      // With 5 significant digits, this rounds to $100,000,000 (trailing zeros removed)
      expect(screen.getByText('$100,000,000')).toBeOnTheScreen();
      expect(screen.getByText('+2.50%')).toBeOnTheScreen();
      expect(screen.getByText('BTC · $10.00B Vol')).toBeOnTheScreen();
    });
  });

  describe('Price Change Color Indication', () => {
    beforeEach(() => {
      // Use the provided market props (no live-price override) so the change
      // percentage is deterministic for these assertions.
      mockUsePerpsLivePrices.mockReturnValue({});
    });

    it('shows positive change', () => {
      const positiveMarket = {
        ...mockMarketData,
        change24h: '+$500',
        change24hPercent: '+1.00%',
      };

      render(<PerpsMarketRowItem market={positiveMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.getByText('+1.00%')).toBeOnTheScreen();
    });

    it('shows negative change', () => {
      const negativeMarket = {
        ...mockMarketData,
        change24h: '-$500',
        change24hPercent: '-1.00%',
      };

      render(<PerpsMarketRowItem market={negativeMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.getByText('-1.00%')).toBeOnTheScreen();
    });

    it('handles zero change correctly', () => {
      const zeroChangeMarket = {
        ...mockMarketData,
        change24h: '+$0',
        change24hPercent: '+0.00%',
      };

      render(<PerpsMarketRowItem market={zeroChangeMarket} />);

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.assetLabel('BTC')),
      ).toHaveTextContent('BTC');
      expect(screen.getByText('+0.00%')).toBeOnTheScreen();
    });

    it('colours a live loss red when its dollar change rounds to zero', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        DOGE: { price: '0.043062', percentChange24h: '-4.6' },
      });

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, symbol: 'DOGE', price: '$0.04500' }}
        />,
      );

      expect(screen.getByText('-4.60%')).toHaveStyle({
        color: lightTheme.colors.error.default,
      });
    });

    it('colours a live gain green', () => {
      mockUsePerpsLivePrices.mockReturnValue({
        DOGE: { price: '0.043062', percentChange24h: '4.6' },
      });

      render(
        <PerpsMarketRowItem
          market={{ ...mockMarketData, symbol: 'DOGE', price: '$0.04100' }}
        />,
      );

      expect(screen.getByText('+4.60%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });
    });

    it.each([
      {
        title: 'colours a loss red even when the dollar change shows +$0.00',
        change24hPercent: '-4.60%',
        value: -4.6,
        color: lightTheme.colors.error.default,
      },
      {
        title: 'colours a change shown as +0.00% green',
        change24hPercent: '+0.00%',
        value: -0.001,
        color: lightTheme.colors.success.default,
      },
    ])('$title', ({ change24hPercent, value, color }) => {
      render(
        <PerpsMarketRowItem
          market={{
            ...mockMarketData,
            change24h: '+$0.00',
            change24hPercent,
            numericValues: { change24hPercent: value },
          }}
        />,
      );

      expect(screen.getByText(change24hPercent)).toHaveStyle({ color });
    });
  });

  describe('Funding Rate Display', () => {
    beforeEach(() => {
      // Reset mock to return no live prices for these tests
      mockUsePerpsLivePrices.mockReturnValue({});
    });

    it('displays funding rate when displayMetric is fundingRate', () => {
      const marketWithFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.0005, // 0.05% when formatted
      };

      render(
        <PerpsMarketRowItem
          market={marketWithFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display formatted funding rate using formatFundingRate utility
      expect(screen.getByText('BTC · 0.0500% Funding')).toBeOnTheScreen();
    });

    it('displays negative funding rate correctly', () => {
      const marketWithNegativeFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: -0.0023, // -0.23% when formatted
      };

      render(
        <PerpsMarketRowItem
          market={marketWithNegativeFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display negative funding rate
      expect(screen.getByText('BTC · -0.2300% Funding')).toBeOnTheScreen();
    });

    it('displays the funding placeholder when fundingRate is undefined', () => {
      const marketWithoutFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: undefined,
      };

      render(
        <PerpsMarketRowItem
          market={marketWithoutFundingRate}
          displayMetric="fundingRate"
        />,
      );

      expect(screen.getByText(UNKNOWN_FUNDING_DESCRIPTION)).toBeOnTheScreen();
    });

    it('displays the funding placeholder when fundingRate is null', () => {
      const marketWithNullFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: null as unknown as number,
      };

      render(
        <PerpsMarketRowItem
          market={marketWithNullFundingRate}
          displayMetric="fundingRate"
        />,
      );

      expect(screen.getByText(UNKNOWN_FUNDING_DESCRIPTION)).toBeOnTheScreen();
    });

    it('displays zero funding rate when fundingRate is 0', () => {
      const marketWithZeroFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0,
      };

      render(
        <PerpsMarketRowItem
          market={marketWithZeroFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display zero funding rate
      expect(screen.getByText('BTC · 0.0000% Funding')).toBeOnTheScreen();
    });

    it('updates funding rate from live WebSocket data', () => {
      const marketWithInitialFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.0001, // Initial: 0.01%
      };

      // Mock live funding rate update
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '52000.00', // Same price to test funding rate update without price change
          funding: 0.0005, // Updated: 0.05%
        },
      });

      render(
        <PerpsMarketRowItem
          market={marketWithInitialFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display the updated live funding rate
      expect(screen.getByText('BTC · 0.0500% Funding')).toBeOnTheScreen();
    });

    it('updates funding rate even when price has not changed', () => {
      const marketWithInitialFundingRate: PerpsMarketData = {
        ...mockMarketData,
        price: '$52,000',
        fundingRate: 0.0001, // Initial: 0.01%
      };

      // Mock live data with same price but different funding rate
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '52000.00', // Same as market.price when formatted
          funding: 0.0012, // Updated: 0.12%
        },
      });

      render(
        <PerpsMarketRowItem
          market={marketWithInitialFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display the updated funding rate even though price didn't change
      expect(screen.getByText('BTC · 0.1200% Funding')).toBeOnTheScreen();
      // Price should remain the same
      expect(screen.getByText('$52,000')).toBeOnTheScreen();
    });

    it('does not update when funding rate has not changed', () => {
      const marketWithFundingRate: PerpsMarketData = {
        ...mockMarketData,
        price: '$52,000',
        fundingRate: 0.0005, // 0.05%
      };

      // Mock live data with same price and same funding rate
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '52000.00', // Same price
          funding: 0.0005, // Same funding rate
        },
      });

      render(
        <PerpsMarketRowItem
          market={marketWithFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display the original funding rate
      expect(screen.getByText('BTC · 0.0500% Funding')).toBeOnTheScreen();
    });

    it('handles very small funding rates correctly', () => {
      mockUsePerpsLivePrices.mockReturnValue({});
      const marketWithSmallFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.000001, // 0.0001% when formatted
      };

      render(
        <PerpsMarketRowItem
          market={marketWithSmallFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display with 4 decimal places
      expect(screen.getByText('BTC · 0.0001% Funding')).toBeOnTheScreen();
    });

    it('handles large funding rates correctly', () => {
      mockUsePerpsLivePrices.mockReturnValue({});
      const marketWithLargeFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.1575, // 15.75% when formatted
      };

      render(
        <PerpsMarketRowItem
          market={marketWithLargeFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should display with 4 decimal places
      expect(screen.getByText('BTC · 15.7500% Funding')).toBeOnTheScreen();
    });

    it('uses formatFundingRate utility for consistent formatting', () => {
      mockUsePerpsLivePrices.mockReturnValue({});
      const marketWithFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.0125, // 1.25% when formatted
      };

      render(
        <PerpsMarketRowItem
          market={marketWithFundingRate}
          displayMetric="fundingRate"
        />,
      );

      // Should use formatFundingRate which formats to 4 decimal places
      // This ensures consistency with PerpsMarketStatisticsCard
      expect(screen.getByText('BTC · 1.2500% Funding')).toBeOnTheScreen();
    });

    it('passes updated funding rate to onPress callback', async () => {
      const mockOnPress = jest.fn();
      const marketWithInitialFundingRate: PerpsMarketData = {
        ...mockMarketData,
        fundingRate: 0.0001,
      };

      // Mock live funding rate update
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          price: '52000.00',
          funding: 0.0005, // Updated funding rate
        },
      });

      render(
        <PerpsMarketRowItem
          market={marketWithInitialFundingRate}
          displayMetric="fundingRate"
          onPress={mockOnPress}
        />,
      );

      const rowItem = screen.getByTestId(
        getPerpsMarketRowItemSelector.rowItem('BTC'),
      );
      fireEvent.press(rowItem);

      // Should pass the updated market data with live funding rate
      expect(mockOnPress).toHaveBeenCalledTimes(1);
      expect(mockOnPress.mock.calls[0][0].fundingRate).toBe(0.0005);
    });
  });

  describe('Add to Watchlist Button', () => {
    it('does not render an add button when onAddPress is not provided', () => {
      render(<PerpsMarketRowItem market={mockMarketData} />);

      expect(
        screen.queryByTestId(getPerpsMarketRowItemSelector.addButton('BTC')),
      ).toBeNull();
    });

    it('renders a trailing add button when onAddPress is provided', () => {
      const mockOnAddPress = jest.fn();
      render(
        <PerpsMarketRowItem
          market={mockMarketData}
          onAddPress={mockOnAddPress}
        />,
      );

      expect(
        screen.getByTestId(getPerpsMarketRowItemSelector.addButton('BTC')),
      ).toBeOnTheScreen();
    });

    it('calls onAddPress with current market data when the add button is pressed', () => {
      const mockOnAddPress = jest.fn();
      render(
        <PerpsMarketRowItem
          market={mockMarketData}
          onAddPress={mockOnAddPress}
        />,
      );

      fireEvent.press(
        screen.getByTestId(getPerpsMarketRowItemSelector.addButton('BTC')),
      );

      expect(mockOnAddPress).toHaveBeenCalledTimes(1);
      expect(mockOnAddPress.mock.calls[0][0].symbol).toBe('BTC');
    });

    it('pressing the add button does not trigger onPress', () => {
      const mockOnPress = jest.fn();
      const mockOnAddPress = jest.fn();
      render(
        <PerpsMarketRowItem
          market={mockMarketData}
          onPress={mockOnPress}
          onAddPress={mockOnAddPress}
        />,
      );

      fireEvent.press(
        screen.getByTestId(getPerpsMarketRowItemSelector.addButton('BTC')),
      );

      expect(mockOnAddPress).toHaveBeenCalledTimes(1);
      expect(mockOnPress).not.toHaveBeenCalled();
    });

    it('renders removeButton instead of addButton when isWatchlisted is true', () => {
      const mockOnPress = jest.fn();
      const mockOnWatchlistPress = jest.fn();
      render(
        <PerpsMarketRowItem
          market={mockMarketData}
          isWatchlisted
          onPress={mockOnPress}
          onWatchlistPress={mockOnWatchlistPress}
        />,
      );

      expect(
        screen.queryByTestId(getPerpsMarketRowItemSelector.addButton('BTC')),
      ).toBeNull();
      const removeButton = screen.getByTestId(
        getPerpsMarketRowItemSelector.removeButton('BTC'),
      );
      expect(removeButton).toBeOnTheScreen();

      fireEvent.press(removeButton);

      expect(mockOnWatchlistPress).toHaveBeenCalledTimes(1);
      expect(mockOnWatchlistPress.mock.calls[0][0].symbol).toBe('BTC');
      expect(mockOnPress).not.toHaveBeenCalled();
    });

    it('renders the Perp type tag when showTypeTag is true', () => {
      render(<PerpsMarketRowItem market={mockMarketData} showTypeTag />);

      expect(screen.getByText('Perp')).toBeOnTheScreen();
      expect(screen.getByText('50x')).toBeOnTheScreen();
    });
  });
});
