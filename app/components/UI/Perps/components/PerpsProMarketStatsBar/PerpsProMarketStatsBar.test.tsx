import React from 'react';
import { render, within } from '@testing-library/react-native';
import PerpsProMarketStatsBar from './PerpsProMarketStatsBar';
import type { PerpsProMarketStatsBarProps } from './PerpsProMarketStatsBar.types';
import { PERPS_CONSTANTS } from '@metamask/perps-controller';
import { FUNDING_RATE_CONFIG } from '../../constants/perpsConfig';
import { PerpsProMarketViewSelectorsIDs } from '../../Perps.testIds';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { UsePerpsMarketStatsReturn } from '../../hooks/usePerpsMarketStats';
import {
  formatPerpsFiat,
  PRICE_RANGES_UNIVERSAL,
} from '../../utils/formatUtils';
import I18n from '../../../../../../locales/i18n';

jest.mock('../../../../../../locales/i18n', () => ({
  __esModule: true,
  default: { locale: 'en-US', translations: { en: {}, de: {} } },
  strings: jest.fn((key: string) => key),
}));

jest.mock('@metamask/perps-controller', () => ({
  ...jest.requireActual('@metamask/perps-controller'),
  calculateFundingCountdown: jest.fn(() => '39:24'),
}));

const mockMarketStats: UsePerpsMarketStatsReturn = {
  high24h: '$50,000.00',
  low24h: '$45,000.00',
  volume24h: '$1.37B',
  openInterest: '$4.52B',
  fundingRate: '0.0100%',
  currentPrice: 64639,
  isLoading: false,
  dataSymbol: 'BTC',
  hasLiveData: true,
  hasError: false,
  refresh: jest.fn(),
};
const mockUsePerpsMarketStats = jest.fn(
  (_symbol?: string, _providerId?: string) => mockMarketStats,
);
jest.mock('../../hooks/usePerpsMarketStats', () => ({
  usePerpsMarketStats: (symbol: string, providerId?: string) =>
    mockUsePerpsMarketStats(symbol, providerId),
}));

const mockUsePerpsLivePrices = jest.fn(() => ({}));
jest.mock('../../hooks/stream', () => ({
  usePerpsLivePrices: () => mockUsePerpsLivePrices(),
}));

describe('PerpsProMarketStatsBar', () => {
  const defaultProps: PerpsProMarketStatsBarProps = {
    symbol: 'BTC',
  };

  const renderComponent = (props: Partial<PerpsProMarketStatsBarProps> = {}) =>
    render(<PerpsProMarketStatsBar {...defaultProps} {...props} />);

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsMarketStats.mockReturnValue(mockMarketStats);
    mockUsePerpsLivePrices.mockReturnValue({});
  });

  it('renders the stats bar container and horizontal scroll region', () => {
    const { getByTestId } = renderComponent();

    expect(
      getByTestId(PerpsProMarketViewSelectorsIDs.STATS_BAR),
    ).toBeOnTheScreen();
    const scroll = getByTestId(PerpsProMarketViewSelectorsIDs.STATS_BAR_SCROLL);
    expect(scroll).toBeOnTheScreen();
    expect(scroll).toHaveProp('horizontal', true);
  });

  it('renders every Figma stat item label and value inline', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        price: '64615.00',
        markPrice: '64620.00',
        oraclePrice: '64639.00',
        funding: 0.0001,
      },
    });

    const { getByText } = renderComponent();

    // Labels (Figma: Funding, 24h vol, Open interest, Mark price, Oracle price)
    expect(getByText('perps.market.funding')).toBeOnTheScreen();
    expect(getByText('perps.market.24h_vol')).toBeOnTheScreen();
    expect(getByText('perps.market.open_interest')).toBeOnTheScreen();
    expect(getByText('perps.market.mark_price')).toBeOnTheScreen();
    expect(getByText('perps.market.oracle_price')).toBeOnTheScreen();

    // Values — funding uses "rate / countdown" (not stacked / parenthesized)
    expect(getByText('0.0100% / 39:24')).toBeOnTheScreen();
    expect(getByText('$1.37B')).toBeOnTheScreen();
    expect(getByText('$4.52B')).toBeOnTheScreen();
  });

  it('renders every stat value with the same BodyMd Regular typography', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        markPrice: '64620.00',
        oraclePrice: '64639.00',
      },
    });

    const { UNSAFE_getAllByType } = renderComponent();

    const valueContents = [
      '0.0100% / 39:24', // funding rate + countdown
      mockMarketStats.volume24h, // 24h volume
      mockMarketStats.openInterest, // open interest
      formatPerpsFiat(64620, { ranges: PRICE_RANGES_UNIVERSAL }), // mark price
      formatPerpsFiat(64639, { ranges: PRICE_RANGES_UNIVERSAL }), // oracle price
    ];

    const allTexts = UNSAFE_getAllByType(Text);
    const valueTexts = valueContents.map((value) => {
      const textElement = allTexts.find(
        (candidate) => candidate.props.children === value,
      );
      if (!textElement) {
        throw new Error(`Expected a stat value text for "${value}"`);
      }
      return textElement;
    });

    expect(valueTexts).toHaveLength(5);
    valueTexts.forEach((valueText) => {
      expect(valueText.props.variant).toBe(TextVariant.BodyMd);
      expect(valueText.props.fontWeight).toBe(FontWeight.Regular);
    });
  });

  it('keeps each label and value on the same row (not stacked)', () => {
    const { getByTestId, getByText } = renderComponent();

    const fundingItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_FUNDING_RATE,
    );
    const label = getByText('perps.market.funding');
    const value = getByText('0.0100% / 39:24');

    // Both the label and the combined rate/countdown value are children of the
    // same row container (inline KeyValue), not stacked in separate columns.
    expect(fundingItem).toContainElement(label);
    expect(fundingItem).toContainElement(value);
  });

  it('subscribes to live stats using the provided symbol', () => {
    renderComponent({ symbol: 'ETH' });

    expect(mockUsePerpsMarketStats).toHaveBeenCalledWith('ETH', undefined);
  });

  it('scopes live stats to the market exchange', () => {
    renderComponent({ symbol: 'ETH', providerId: 'lighter' });

    expect(mockUsePerpsMarketStats).toHaveBeenCalledWith('ETH', 'lighter');
  });

  it('keeps readiness loading until live volume or open interest arrives', () => {
    const onResolvedStateChange = jest.fn();
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      dataSymbol: 'BTC',
      hasLiveData: false,
    });

    const view = renderComponent({ onResolvedStateChange });

    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'loading');

    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      dataSymbol: 'BTC',
      hasLiveData: true,
    });
    view.rerender(
      <PerpsProMarketStatsBar
        {...defaultProps}
        onResolvedStateChange={onResolvedStateChange}
      />,
    );

    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'content');
  });

  it('prefers the live WebSocket funding rate when available', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: { funding: 0.0005 },
    });

    const { getByText } = renderComponent();

    expect(getByText('0.0500% / 39:24')).toBeOnTheScreen();
  });

  it('falls back to the stats hook funding rate when live data is undefined', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {},
    });

    const { getByText } = renderComponent();

    expect(getByText('0.0100% / 39:24')).toBeOnTheScreen();
  });

  it('displays the zero funding rate when there is no funding data', () => {
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      fundingRate: FUNDING_RATE_CONFIG.ZeroDisplay,
    });

    const { getByText } = renderComponent();

    expect(
      getByText(`${FUNDING_RATE_CONFIG.ZeroDisplay} / 39:24`),
    ).toBeOnTheScreen();
  });

  it('keeps a missing funding rate in the default color', () => {
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      fundingRate: PERPS_CONSTANTS.FallbackPercentageDisplay,
    });

    const { UNSAFE_getAllByType } = renderComponent();

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) =>
        textElement.props.children ===
        `${PERPS_CONSTANTS.FallbackPercentageDisplay} / 39:24`,
    );
    expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
  });

  describe('in a non-English app language', () => {
    afterEach(() => {
      I18n.locale = 'en-US';
    });

    it('colours a localized zero rate neutrally', () => {
      I18n.locale = 'de';
      mockUsePerpsMarketStats.mockReturnValue({
        ...mockMarketStats,
        fundingRate: '0,0000%',
      });

      const { UNSAFE_getAllByType } = renderComponent();

      const fundingRateText = UNSAFE_getAllByType(Text).find(
        (textElement) => textElement.props.children === '0,0000% / 39:24',
      );
      expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
    });

    it('shows the unknown-rate placeholder, not the zero rate, when there is no rate', () => {
      I18n.locale = 'de';
      mockUsePerpsMarketStats.mockReturnValue({
        ...mockMarketStats,
        fundingRate: '',
      });

      const { getByText, queryByText } = renderComponent();

      expect(
        getByText(`${PERPS_CONSTANTS.FallbackPercentageDisplay} / 39:24`),
      ).toBeOnTheScreen();
      expect(queryByText('0,0000% / 39:24')).toBeNull();
    });
  });

  it('displays a positive threshold funding rate in success color', () => {
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      fundingRate: '<0.0001%',
    });

    const { UNSAFE_getAllByType } = renderComponent();

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '<0.0001% / 39:24',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.SuccessDefault);
  });

  it('shows the unknown-rate placeholder in the default colour', () => {
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      fundingRate: '--%',
    });

    const { UNSAFE_getAllByType } = renderComponent();

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '--% / 39:24',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.TextDefault);
  });

  it('displays a negative threshold funding rate in error color', () => {
    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      fundingRate: '-<0.0001%',
    });

    const { UNSAFE_getAllByType } = renderComponent();

    const fundingRateText = UNSAFE_getAllByType(Text).find(
      (textElement) => textElement.props.children === '-<0.0001% / 39:24',
    );
    expect(fundingRateText?.props.color).toBe(TextColor.ErrorDefault);
  });

  it('reflects live volume updates on re-render', () => {
    const { getByText, queryByText, rerender } = renderComponent();

    expect(getByText('$1.37B')).toBeOnTheScreen();

    mockUsePerpsMarketStats.mockReturnValue({
      ...mockMarketStats,
      volume24h: '$2.00B',
    });
    rerender(<PerpsProMarketStatsBar {...defaultProps} />);

    expect(getByText('$2.00B')).toBeOnTheScreen();
    expect(queryByText('$1.37B')).not.toBeOnTheScreen();
  });

  it('renders mark from markPrice and oracle from oraclePrice, not the mid', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: {
        price: '83900',
        markPrice: '83908',
        oraclePrice: '83947',
      },
    });

    const { getByTestId } = renderComponent();

    const markItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_MARK_PRICE,
    );
    const oracleItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_ORACLE_PRICE,
    );

    // Mid, mark and oracle are three distinct values from three distinct
    // fields: `price` is the mid, `markPrice` the venue mark, `oraclePrice`
    // the exchange oracle. Each row shows only its own.
    expect(within(markItem).getByText(/\$83,908/)).toBeOnTheScreen();
    expect(within(markItem).queryByText(/\$83,900/)).toBeNull();
    expect(within(markItem).queryByText(/\$83,947/)).toBeNull();
    expect(within(oracleItem).getByText(/\$83,947/)).toBeOnTheScreen();
    expect(within(oracleItem).queryByText(/\$83,900/)).toBeNull();
    expect(within(oracleItem).queryByText(/\$83,908/)).toBeNull();
  });

  it('renders a fallback for mark price when only the mid and oracle price are available', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: { price: '83900', oraclePrice: '83947' },
    });

    const { getByTestId } = renderComponent();

    const markItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_MARK_PRICE,
    );
    const oracleItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_ORACLE_PRICE,
    );

    // Mark must not silently fall back to the mid or the oracle value.
    expect(within(markItem).getByText('-')).toBeOnTheScreen();
    expect(within(markItem).queryByText(/\$83,900/)).toBeNull();
    expect(within(oracleItem).getByText(/\$83,947/)).toBeOnTheScreen();
  });

  it('renders a fallback for oracle price when only the mid and mark price are available', () => {
    mockUsePerpsLivePrices.mockReturnValue({
      BTC: { price: '83900', markPrice: '83908' },
    });

    const { getByTestId } = renderComponent();

    const markItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_MARK_PRICE,
    );
    const oracleItem = getByTestId(
      PerpsProMarketViewSelectorsIDs.STATS_BAR_ORACLE_PRICE,
    );

    // Oracle must not silently fall back to the mid or the mark value.
    expect(within(markItem).getByText(/\$83,908/)).toBeOnTheScreen();
    expect(within(oracleItem).getByText('-')).toBeOnTheScreen();
    expect(within(oracleItem).queryByText(/\$83,900/)).toBeNull();
  });
});
