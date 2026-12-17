import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PerpsCloseAllPositionsView from './PerpsCloseAllPositionsView';
import { strings } from '../../../../../../locales/i18n';
import {
  usePerpsLivePositions,
  usePerpsCloseAllCalculations,
  usePerpsCloseAllPositions,
} from '../../hooks';
import { PerpsCloseAllPositionsViewSelectorsIDs } from '../../Perps.testIds';
import { ImpactMoment, playImpact } from '../../../../../util/haptics';

// Mock all dependencies
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: jest.fn(() => ({ navigate: jest.fn(), goBack: jest.fn() })),
}));
jest.mock('../../../../../util/haptics');

jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn((key: string) => key),
}));

jest.mock('../../hooks', () => ({
  usePerpsLivePositions: jest.fn(),
  usePerpsCloseAllCalculations: jest.fn(),
  usePerpsCloseAllPositions: jest.fn(),
}));

jest.mock('../../hooks/stream', () => ({
  usePerpsLivePrices: jest.fn(() => ({})),
}));

jest.mock('../../hooks/usePerpsToasts', () => ({
  __esModule: true,
  default: jest.fn(() => ({ showToast: jest.fn() })),
}));

jest.mock('../../../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../../../util/theme');
  return {
    useTheme: jest.fn(() => mockTheme),
  };
});

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: jest.fn(),
}));

const mockPerpsRebateBanner = jest.fn(
  (_props: Record<string, unknown>) => null,
);
jest.mock('../../components/PerpsRebateBanner', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => mockPerpsRebateBanner(props),
}));

const mockUsePerpsLivePositions = usePerpsLivePositions as jest.MockedFunction<
  typeof usePerpsLivePositions
>;
const mockUsePerpsCloseAllCalculations =
  usePerpsCloseAllCalculations as jest.MockedFunction<
    typeof usePerpsCloseAllCalculations
  >;
const mockUsePerpsCloseAllPositions =
  usePerpsCloseAllPositions as jest.MockedFunction<
    typeof usePerpsCloseAllPositions
  >;

describe('PerpsCloseAllPositionsView', () => {
  const mockPositions = [
    {
      symbol: 'BTC',
      size: '0.5',
      entryPrice: '50000',
      positionValue: '25000',
      unrealizedPnl: '100',
      marginUsed: '1000',
      leverage: { type: 'cross' as const, value: 25 },
      liquidationPrice: '48000',
      maxLeverage: 50,
      returnOnEquity: '10',
      cumulativeFunding: {
        allTime: '0',
        sinceOpen: '0',
        sinceChange: '0',
      },
      roi: '10',
      takeProfitPrice: undefined,
      stopLossPrice: undefined,
      takeProfitCount: 0,
      stopLossCount: 0,
      marketPrice: '50200',
      timestamp: 1700000000000, // fixed epoch ms – 2023-11-14T22:13:20.000Z
    },
  ];

  const mockCalculations = {
    totalMargin: 1000,
    totalPnl: 100,
    totalFees: 10,
    originalTotalFees: 12,
    receiveAmount: 1090,
    totalEstimatedPoints: 50,
    avgFeeDiscountPercentage: 5,
    feeSource: undefined,
    feeDiscountKind: 'vip' as const,
    avgBonusBips: 10,
    avgMetamaskFeeRate: 0.01,
    avgProtocolFeeRate: 0.00045,
    avgOriginalMetamaskFeeRate: 0.015,
    isLoading: false,
    isFetchingInBackground: false,
    hasError: false,
    shouldShowRewards: true,
  };

  const mockCloseAllHook = {
    isClosing: false,
    positionCount: 1,
    handleCloseAll: jest.fn(),
    handleKeepPositions: jest.fn(),
    error: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockUsePerpsLivePositions.mockReturnValue({
      positions: mockPositions,
      isInitialLoading: false,
    });
    mockUsePerpsCloseAllCalculations.mockReturnValue(mockCalculations);
    mockUsePerpsCloseAllPositions.mockReturnValue(mockCloseAllHook);
  });

  it('keeps close-all confirmation haptics off by default', () => {
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    fireEvent.press(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON),
    );

    expect(mockCloseAllHook.handleCloseAll).toHaveBeenCalledTimes(1);
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('plays PrimaryCTA once for opted-in close-all confirmation', () => {
    const { getByTestId } = render(
      <PerpsCloseAllPositionsView enableHaptics />,
    );

    fireEvent.press(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON),
    );

    expect(mockCloseAllHook.handleCloseAll).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
  });

  it('renders loading state when initially loading positions', () => {
    // Arrange
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: true,
    });

    // Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.TITLE),
    ).toBeOnTheScreen();
  });

  it('renders empty state when no positions', () => {
    // Arrange
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });

    // Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.EMPTY_STATE),
    ).toBeOnTheScreen();
  });

  it('renders close all positions view with positions', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.TITLE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.DESCRIPTION),
    ).toBeOnTheScreen();
  });

  it('renders loading state when closing', () => {
    // Arrange
    mockUsePerpsCloseAllPositions.mockReturnValue({
      ...mockCloseAllHook,
      isClosing: true,
    });

    // Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSING_STATE),
    ).toBeOnTheScreen();
  });

  it('displays footer buttons with correct labels', () => {
    // Arrange & Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.KEEP_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON),
    ).toBeOnTheScreen();
  });

  it('shows closing label on close button when in progress', () => {
    // Arrange
    mockUsePerpsCloseAllPositions.mockReturnValue({
      ...mockCloseAllHook,
      isClosing: true,
    });

    // Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSE_ALL_BUTTON),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.CLOSING_STATE),
    ).toBeOnTheScreen();
  });

  describe('copy naming the markets being closed', () => {
    const mockStrings = strings as jest.MockedFunction<typeof strings>;

    it('names the count and exchange in the description for multiple positions', () => {
      mockUsePerpsLivePositions.mockReturnValue({
        positions: [mockPositions[0], { ...mockPositions[0], symbol: 'ETH' }],
        isInitialLoading: false,
      });

      render(<PerpsCloseAllPositionsView />);

      expect(mockStrings).toHaveBeenCalledWith(
        'perps.close_all_modal.description_exchange',
        { count: 2, exchange: 'Hyperliquid' },
      );
    });

    // Singular vs plural is i18n's job now, so the rendered wording is asserted
    // in the view test where `strings` is not mocked.
    it('passes the count through for a lone position', () => {
      render(<PerpsCloseAllPositionsView />);

      expect(mockStrings).toHaveBeenCalledWith(
        'perps.close_all_modal.description_exchange',
        { count: 1, exchange: 'Hyperliquid' },
      );
    });

    it('labels the confirm button with the count', () => {
      render(<PerpsCloseAllPositionsView />);

      expect(mockStrings).toHaveBeenCalledWith(
        'perps.close_all_modal.close_count',
        { count: 1 },
      );
    });

    it('keeps "all" in the title when no filter is active', () => {
      render(<PerpsCloseAllPositionsView />);

      expect(mockStrings).toHaveBeenCalledWith('perps.close_all_modal.title');
    });

    it('drops "all" from the title when a filter is active', () => {
      render(<PerpsCloseAllPositionsView isFiltered />);

      expect(mockStrings).toHaveBeenCalledWith(
        'perps.close_all_modal.title_filtered',
      );
      expect(mockStrings).not.toHaveBeenCalledWith(
        'perps.close_all_modal.title',
      );
    });
  });

  it('renders with empty positions gracefully', () => {
    // Arrange
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [],
      isInitialLoading: false,
    });

    // Act
    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.EMPTY_STATE),
    ).toBeOnTheScreen();
  });

  it('renders the close summary rows when not closing', () => {
    // Arrange & Act
    const { getByTestId, queryByTestId } = render(
      <PerpsCloseAllPositionsView />,
    );

    // Assert
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.DESCRIPTION),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.MARGIN_VALUE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.FEES_VALUE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.RECEIVE_VALUE),
    ).toBeOnTheScreen();
    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.PNL_ROW),
    ).toBeOnTheScreen();
    // One exchange only: the picker stays hidden and the copy names it.
    expect(
      queryByTestId(PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR),
    ).toBeNull();
  });

  it('scopes the summary and the close request to the selected exchange', () => {
    const hyperliquidPosition = {
      ...mockPositions[0],
      providerId: 'hyperliquid' as const,
    };
    const lighterPosition = {
      ...mockPositions[0],
      symbol: 'ETH',
      providerId: 'lighter' as const,
    };
    mockUsePerpsLivePositions.mockReturnValue({
      positions: [hyperliquidPosition, lighterPosition],
      isInitialLoading: false,
    });

    const { getByTestId } = render(<PerpsCloseAllPositionsView />);

    expect(
      getByTestId(PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR}-option-hyperliquid`,
      ),
    ).toBeOnTheScreen();
    expect(
      getByTestId(
        `${PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR}-option-lighter`,
      ),
    ).toBeOnTheScreen();
    expect(mockUsePerpsCloseAllPositions).toHaveBeenLastCalledWith(
      [hyperliquidPosition],
      expect.anything(),
    );
    expect(mockUsePerpsCloseAllCalculations).toHaveBeenLastCalledWith(
      expect.objectContaining({ positions: [hyperliquidPosition] }),
    );

    fireEvent.press(
      getByTestId(
        `${PerpsCloseAllPositionsViewSelectorsIDs.EXCHANGE_SELECTOR}-option-lighter`,
      ),
    );

    expect(mockUsePerpsCloseAllPositions).toHaveBeenLastCalledWith(
      [lighterPosition],
      expect.anything(),
    );
    expect(mockUsePerpsCloseAllCalculations).toHaveBeenLastCalledWith(
      expect.objectContaining({ positions: [lighterPosition] }),
    );
  });

  it('renders the close-all rebate banner', () => {
    render(<PerpsCloseAllPositionsView />);

    expect(mockPerpsRebateBanner).toHaveBeenCalledWith({
      containerClassName: 'px-4 mb-3',
    });
  });
});
