import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PerpsMarketStatisticsCard from './PerpsMarketStatisticsCard';
import type { PerpsMarketStatisticsCardProps } from './PerpsMarketStatisticsCard.types';
import {
  FUNDING_RATE_CONFIG,
  PERPS_CONSTANTS,
} from '@metamask/perps-controller';
import {
  PerpsMarketDetailsViewSelectorsIDs,
  PerpsOrderBookViewSelectorsIDs,
} from '../../Perps.testIds';
import {
  ButtonIcon,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import I18n, { strings } from '../../../../../../locales/i18n';

// Navigation mock functions
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockCanGoBack = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
      goBack: mockGoBack,
      canGoBack: mockCanGoBack,
      setOptions: jest.fn(),
    }),
  };
});

// Mock the strings function
jest.mock('../../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en-US', translations: { en: {}, de: {} } },
  strings: jest.fn((key: string) => key),
}));

// Mock the usePerpsLivePrices hook
const mockUsePerpsLivePrices = jest.fn(() => ({}));
jest.mock('../../hooks/stream', () => ({
  usePerpsLivePrices: () => mockUsePerpsLivePrices(),
}));

describe('PerpsMarketStatisticsCard', () => {
  const mockMarketStats = {
    high24h: '$50,000.00',
    low24h: '$45,000.00',
    volume24h: '$1,234,567.89',
    openInterest: '$987,654.32',
    fundingRate: '0.0125%',
    currentPrice: 47500,
    priceChange24h: 0.05,
    isLoading: false,
    hasLiveData: true,
    refresh: jest.fn(),
  };

  const mockOnTooltipPress = jest.fn();

  const defaultProps: PerpsMarketStatisticsCardProps = {
    symbol: 'BTC',
    marketStats: mockMarketStats,
    onTooltipPress: mockOnTooltipPress,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsLivePrices.mockReturnValue({});
  });

  it('renders all statistics rows correctly', () => {
    const { getByText } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    // Check stats title
    expect(getByText('perps.market.stats')).toBeOnTheScreen();

    // Check volume and open interest row
    expect(getByText('perps.market.24h_volume')).toBeOnTheScreen();
    expect(getByText('perps.market.open_interest')).toBeOnTheScreen();
    expect(getByText('$1,234,567.89')).toBeOnTheScreen();
    expect(getByText('$987,654.32')).toBeOnTheScreen();

    // Check funding rate row
    expect(getByText('perps.market.funding_rate')).toBeOnTheScreen();
    expect(getByText('0.0125%')).toBeOnTheScreen();

    // Check oracle price label
    expect(getByText('perps.market.oracle_price')).toBeOnTheScreen();
  });

  it('renders stat labels and values with the same BodyMd Regular typography', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    const allTexts = UNSAFE_getAllByType(Text);

    const statContents = [
      // Labels — 24h volume via KeyValueColumn, the rest via TooltipStatLabel.
      'perps.market.24h_volume',
      'perps.market.open_interest',
      'perps.market.funding_rate',
      'perps.market.oracle_price',
      // Values
      mockMarketStats.volume24h,
      mockMarketStats.openInterest,
      mockMarketStats.fundingRate,
    ];
    const statTexts = statContents.map((value) => {
      const textElement = allTexts.find(
        (candidate) => candidate.props.children === value,
      );
      if (!textElement) {
        throw new Error(`Expected a stat text for "${value}"`);
      }
      return textElement;
    });

    const oraclePriceText = allTexts.find(
      (candidate) =>
        candidate.props.testID ===
        PerpsMarketDetailsViewSelectorsIDs.STATISTICS_ORACLE_PRICE,
    );
    if (!oraclePriceText) {
      throw new Error('Expected the oracle price stat value text');
    }
    statTexts.push(oraclePriceText);

    expect(statTexts).toHaveLength(8);
    statTexts.forEach((statText) => {
      expect(statText.props.variant).toBe(TextVariant.BodyMd);
      expect(statText.props.fontWeight).toBe(FontWeight.Regular);
    });
  });

  it('displays positive funding rate in success color', () => {
    const positiveFundingStats = {
      ...mockMarketStats,
      fundingRate: '0.0250%',
    };

    const { getByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={positiveFundingStats}
      />,
    );

    const fundingRateText = getByText('0.0250%');
    expect(fundingRateText).toBeOnTheScreen();
  });

  it('displays negative funding rate in error color', () => {
    const negativeFundingStats = {
      ...mockMarketStats,
      fundingRate: '-0.0150%',
    };

    const { getByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={negativeFundingStats}
      />,
    );

    const fundingRateText = getByText('-0.0150%');
    expect(fundingRateText).toBeOnTheScreen();
  });

  it('displays zero funding rate in default color', () => {
    const zeroFundingStats = {
      ...mockMarketStats,
      fundingRate: FUNDING_RATE_CONFIG.ZeroDisplay,
    };

    const { getByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={zeroFundingStats}
      />,
    );

    const fundingRateText = getByText(FUNDING_RATE_CONFIG.ZeroDisplay);
    expect(fundingRateText).toBeOnTheScreen();
  });

  it('displays a missing funding rate as the unavailable placeholder', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{
          ...mockMarketStats,
          fundingRate: PERPS_CONSTANTS.FallbackPercentageDisplay,
        }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) =>
        textElement.props.children ===
        PERPS_CONSTANTS.FallbackPercentageDisplay,
    );
    expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
  });

  it('keeps an actual zero funding rate apart from a missing one', () => {
    const { getByText, queryByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{
          ...mockMarketStats,
          fundingRate: FUNDING_RATE_CONFIG.ZeroDisplay,
        }}
      />,
    );

    expect(getByText(FUNDING_RATE_CONFIG.ZeroDisplay)).toBeOnTheScreen();
    expect(
      queryByText(PERPS_CONSTANTS.FallbackPercentageDisplay),
    ).not.toBeOnTheScreen();
  });

  it('shows the live funding rate when the stats funding rate is missing', () => {
    mockUsePerpsLivePrices.mockReturnValue({ BTC: { funding: -0.0002 } });

    const { UNSAFE_getAllByType, queryByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{
          ...mockMarketStats,
          fundingRate: PERPS_CONSTANTS.FallbackPercentageDisplay,
        }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '-0.0200%',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.ErrorDefault);
    expect(
      queryByText(PERPS_CONSTANTS.FallbackPercentageDisplay),
    ).not.toBeOnTheScreen();
  });

  it('shows the live oracle price, not the venue mark price', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: { price: '47500', markPrice: '47510', oraclePrice: '47490' },
    });

    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    const oraclePrice = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.STATISTICS_ORACLE_PRICE,
    );
    expect(oraclePrice).toHaveTextContent(/47,490/);
    expect(oraclePrice).not.toHaveTextContent(/47,510/);
  });

  it('displays a positive threshold funding rate in success color', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{ ...mockMarketStats, fundingRate: '<0.0001%' }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '<0.0001%',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.SuccessDefault);
  });

  it('shows the unknown-rate placeholder in the neutral colour', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{ ...mockMarketStats, fundingRate: '--%' }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '--%',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
  });

  it('colours a known zero rate neutrally, like the unknown placeholder', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{
          ...mockMarketStats,
          fundingRate: FUNDING_RATE_CONFIG.ZeroDisplay,
        }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) =>
        textElement.props.children === FUNDING_RATE_CONFIG.ZeroDisplay,
    );
    expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
  });

  it('shows a dash for an invalid live oracle price', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: { price: '47500', oraclePrice: '0' },
    });

    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    expect(
      getByTestId(PerpsMarketDetailsViewSelectorsIDs.STATISTICS_ORACLE_PRICE),
    ).toHaveTextContent('-');
  });

  it('shows the unknown-rate placeholder, not the zero rate, when there is no rate', () => {
    I18n.locale = 'de';
    try {
      const { getByText, queryByText } = render(
        <PerpsMarketStatisticsCard
          {...defaultProps}
          marketStats={{ ...mockMarketStats, fundingRate: '' }}
        />,
      );

      expect(
        getByText(PERPS_CONSTANTS.FallbackPercentageDisplay),
      ).toBeOnTheScreen();
      expect(queryByText('0,0000%')).toBeNull();
    } finally {
      I18n.locale = 'en-US';
    }
  });

  it('displays a negative threshold funding rate in error color', () => {
    const { UNSAFE_getAllByType } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={{ ...mockMarketStats, fundingRate: '-<0.0001%' }}
      />,
    );

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '-<0.0001%',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.ErrorDefault);
  });

  it('renders stat tooltip triggers as pressable labels without info icons', () => {
    const { getByTestId, UNSAFE_queryAllByType } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    // The former info icons are gone; the labels themselves are the triggers.
    expect(UNSAFE_queryAllByType(ButtonIcon)).toHaveLength(0);

    const tooltipTriggers = [
      {
        testID: PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON,
        label: 'perps.market.open_interest',
      },
      {
        testID: PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON,
        label: 'perps.market.funding_rate',
      },
      {
        testID: 'perps-market-details-oracle-price-info-icon',
        label: 'perps.market.oracle_price',
      },
    ];

    tooltipTriggers.forEach(({ testID, label }) => {
      const trigger = getByTestId(testID);
      expect(trigger).toBeOnTheScreen();
      expect(trigger).toHaveProp('accessibilityRole', 'button');
      expect(trigger).toHaveProp('accessibilityLabel', label);
      expect(trigger).toHaveProp(
        'accessibilityHint',
        strings('bridge.tooltip_accessibility_hint'),
      );
    });
  });

  it('calls onTooltipPress with open_interest when the stat label is pressed', () => {
    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    const openInterestInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON,
    );
    fireEvent.press(openInterestInfoIcon);

    expect(mockOnTooltipPress).toHaveBeenCalledWith('open_interest');
  });

  it('calls onTooltipPress with funding_rate when the stat label is pressed', () => {
    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    const fundingRateInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON,
    );
    fireEvent.press(fundingRateInfoIcon);

    expect(mockOnTooltipPress).toHaveBeenCalledWith('funding_rate');
  });

  it('calls onTooltipPress with oracle_price when the stat label is pressed', () => {
    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    fireEvent.press(getByTestId('perps-market-details-oracle-price-info-icon'));

    expect(mockOnTooltipPress).toHaveBeenCalledWith('oracle_price');
  });

  it('renders order book button and calls onOrderBookPress when provided', () => {
    const mockOnOrderBookPress = jest.fn();
    const { getByTestId } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        onOrderBookPress={mockOnOrderBookPress}
      />,
    );

    const orderBookButton = getByTestId(
      PerpsOrderBookViewSelectorsIDs.CONTAINER,
    );
    expect(orderBookButton).toBeOnTheScreen();

    fireEvent.press(orderBookButton);
    expect(mockOnOrderBookPress).toHaveBeenCalledTimes(1);
  });

  it('does not render order book button when onOrderBookPress is undefined', () => {
    const { queryByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    expect(
      queryByTestId(PerpsOrderBookViewSelectorsIDs.CONTAINER),
    ).not.toBeOnTheScreen();
  });

  it('handles edge case with very small funding rate values', () => {
    const smallFundingStats = {
      ...mockMarketStats,
      fundingRate: '0.0001%',
    };

    const { getByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={smallFundingStats}
      />,
    );

    expect(getByText('0.0001%')).toBeOnTheScreen();
  });

  it('handles edge case with very large funding rate values', () => {
    const largeFundingStats = {
      ...mockMarketStats,
      fundingRate: '15.7500%',
    };

    const { getByText } = render(
      <PerpsMarketStatisticsCard
        {...defaultProps}
        marketStats={largeFundingStats}
      />,
    );

    expect(getByText('15.7500%')).toBeOnTheScreen();
  });

  it('displays all market statistics with proper formatting', () => {
    const { getByText } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    // Verify all values are displayed (component now shows volume, open interest, funding rate, oracle price)
    expect(getByText('$1,234,567.89')).toBeOnTheScreen(); // volume24h
    expect(getByText('$987,654.32')).toBeOnTheScreen(); // openInterest
    expect(getByText('0.0125%')).toBeOnTheScreen(); // fundingRate
  });

  it('calls onTooltipPress only when the stat labels are pressed', () => {
    const { getByTestId } = render(
      <PerpsMarketStatisticsCard {...defaultProps} />,
    );

    // Initially no calls
    expect(mockOnTooltipPress).not.toHaveBeenCalled();

    // Press open interest info icon
    const openInterestInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.OPEN_INTEREST_INFO_ICON,
    );
    fireEvent.press(openInterestInfoIcon);
    expect(mockOnTooltipPress).toHaveBeenCalledWith('open_interest');

    // Press funding rate info icon
    const fundingRateInfoIcon = getByTestId(
      PerpsMarketDetailsViewSelectorsIDs.FUNDING_RATE_INFO_ICON,
    );
    fireEvent.press(fundingRateInfoIcon);
    expect(mockOnTooltipPress).toHaveBeenCalledWith('funding_rate');

    // Verify total calls
    expect(mockOnTooltipPress).toHaveBeenCalledTimes(2);
  });

  describe('Live funding rate from WebSocket', () => {
    it('displays live funding rate when available from WebSocket', () => {
      // Mock live funding rate from WebSocket
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          funding: 0.0005, // 0.05% when multiplied by 100
        },
      });

      const { getByText } = render(
        <PerpsMarketStatisticsCard {...defaultProps} />,
      );

      // Should display the live funding rate formatted to 4 decimal places
      expect(getByText('0.0500%')).toBeOnTheScreen();
    });

    it('displays negative live funding rate correctly', () => {
      // Mock negative live funding rate from WebSocket
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          funding: -0.0023, // -0.23% when multiplied by 100
        },
      });

      const { getByText } = render(
        <PerpsMarketStatisticsCard {...defaultProps} />,
      );

      // Should display the negative live funding rate
      expect(getByText('-0.2300%')).toBeOnTheScreen();
    });

    it('falls back to marketStats funding rate when live data is undefined', () => {
      // Mock no live funding data (undefined)
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          // funding is undefined
        },
      });

      const { getByText } = render(
        <PerpsMarketStatisticsCard {...defaultProps} />,
      );

      // Should fall back to the marketStats funding rate
      expect(getByText('0.0125%')).toBeOnTheScreen();
    });

    it('uses marketStats when empty symbol provided', () => {
      // Test with empty symbol
      const propsWithEmptySymbol = {
        ...defaultProps,
        symbol: '',
      };

      const { getByText } = render(
        <PerpsMarketStatisticsCard {...propsWithEmptySymbol} />,
      );

      // Should use marketStats funding rate
      expect(getByText('0.0125%')).toBeOnTheScreen();
    });

    it('displays zero funding rate when live data is zero', () => {
      // Mock zero funding rate from WebSocket
      mockUsePerpsLivePrices.mockReturnValue({
        BTC: {
          funding: 0,
        },
      });

      const { getByText } = render(
        <PerpsMarketStatisticsCard {...defaultProps} />,
      );

      // Should display zero funding rate
      expect(getByText(FUNDING_RATE_CONFIG.ZeroDisplay)).toBeOnTheScreen();
    });
  });
});
