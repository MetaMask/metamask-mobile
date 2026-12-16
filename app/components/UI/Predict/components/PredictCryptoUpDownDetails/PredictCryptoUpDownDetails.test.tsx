import React from 'react';
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import PredictCryptoUpDownDetails from './PredictCryptoUpDownDetails';
import {
  PredictCryptoUpDownDetailsSelectorsIDs,
  PredictMarketDetailsSelectorsIDs,
} from '../../Predict.testIds';
import {
  Recurrence,
  type PredictMarket,
  type PredictSeries,
} from '../../types';
import usePredictShare from '../../hooks/usePredictShare';
import { usePredictSeries } from '../../hooks/usePredictSeries';
import { useCryptoTargetPrice } from '../../hooks/useCryptoTargetPrice';
import { formatTime } from '../TimeSlotPicker/TimeSlotPicker.utils';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';

const mockUsePredictShare = usePredictShare as jest.Mock;
const mockUsePredictSeries = usePredictSeries as jest.Mock;
const mockUseCryptoTargetPrice = useCryptoTargetPrice as jest.Mock;
let mockChartCurrentPrice: number | undefined;

interface HeaderCompactStandardMockProps {
  testID?: string;
  endButtonIconProps?: {
    testID?: string;
    onPress?: () => void;
  }[];
}

interface TimeSlotPickerMockProps {
  onMarketSelected: (market: PredictMarket) => void;
  markets: PredictMarket[];
  selectedMarketId?: string;
  hideLiveIndicator?: boolean;
}

jest.mock('@metamask/design-system-twrnc-preset', () => ({
  useTailwind: () => ({
    style: jest.fn(() => ({})),
  }),
}));

jest.mock('../../../../../util/theme', () => {
  const { mockTheme } = jest.requireActual('../../../../../util/theme');
  return {
    useTheme: jest.fn(() => mockTheme),
  };
});

const mockUseBottomSafeAreaInset = jest.fn(() => 0);
jest.mock('../../../../hooks/useBottomSafeAreaInset', () => ({
  useBottomSafeAreaInset: () => mockUseBottomSafeAreaInset(),
}));

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    useSafeAreaInsets: jest.fn(() => ({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    })),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 375, height: 812 }),
  };
});

jest.mock('react-native-reanimated', () => {
  const { ScrollView, View } = jest.requireActual('react-native');
  const actual = jest.requireActual('react-native-reanimated');
  // The component uses `import Animated from 'react-native-reanimated'` (default export)
  // and then accesses `Animated.ScrollView`. The default export must include ScrollView.
  const MockAnimated = {
    ...actual.default,
    ScrollView,
    View,
  };
  return {
    __esModule: true,
    ...actual,
    default: MockAnimated,
    useSharedValue: jest.fn((initialValue: number) => ({
      value: initialValue,
    })),
    useAnimatedScrollHandler: jest.fn(() => jest.fn()),
  };
});

let mockPredictBrandRefreshEnabled = false;
jest.mock('react-redux', () => {
  const { selectPredictBrandRefreshEnabled } = jest.requireActual(
    '../../../../../selectors/featureFlagController/predictBrandRefresh',
  );
  return {
    ...jest.requireActual('react-redux'),
    useSelector: (selector: unknown) =>
      selector === selectPredictBrandRefreshEnabled
        ? mockPredictBrandRefreshEnabled
        : undefined,
  };
});

jest.mock(
  '../../../../../component-library/components-temp/CapsuleGlass',
  () => {
    const { View } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: ({ children }: { children: React.ReactNode }) => (
        <View testID="capsule">{children}</View>
      ),
    };
  },
);

jest.mock(
  '../../../../../component-library/components-temp/HeaderCompactStandard',
  () => {
    const { View, TouchableOpacity } = jest.requireActual('react-native');
    return {
      __esModule: true,
      default: jest.fn((props: HeaderCompactStandardMockProps) => (
        <View testID={props.testID} {...props}>
          {props.endButtonIconProps?.map((btn, index) => (
            <TouchableOpacity
              key={index}
              testID={btn.testID}
              onPress={btn.onPress}
            />
          ))}
        </View>
      )),
    };
  },
);

jest.mock('../../hooks/usePredictShare', () => {
  const mockUsePredictShareFn = jest.fn(
    ({ marketId, marketSlug }: { marketId?: string; marketSlug?: string }) => ({
      handleSharePress: jest.fn(),
      marketId,
      marketSlug,
    }),
  );
  return {
    __esModule: true,
    default: mockUsePredictShareFn,
  };
});

jest.mock('../../hooks/usePredictSeries', () => ({
  usePredictSeries: jest.fn(),
}));

jest.mock('../../hooks/useCryptoTargetPrice', () => ({
  useCryptoTargetPrice: jest.fn(() => ({ data: undefined })),
}));

jest.mock('../../hooks/usePredictPrices', () => ({
  usePredictPrices: jest.fn(() => ({
    prices: { providerId: '', results: [] },
    isFetching: false,
    error: null,
    refetch: jest.fn(),
  })),
}));

jest.mock('../../hooks/useLiveMarketPrices', () => ({
  useLiveMarketPrices: jest.fn(() => ({
    prices: new Map(),
    getPrice: jest.fn(() => undefined),
    isConnected: false,
    lastUpdateTime: null,
  })),
}));

jest.mock('../../utils/format', () => ({
  ...jest.requireActual('../../utils/format'),
  formatMarketEndDate: jest.fn(() => 'April 9, 1:45 PM'),
}));

jest.mock('../TimeSlotPicker', () => {
  const { View, TouchableOpacity } = jest.requireActual('react-native');
  return {
    TimeSlotPicker: jest.fn(
      ({
        onMarketSelected,
        markets,
        selectedMarketId,
        hideLiveIndicator,
      }: TimeSlotPickerMockProps) => (
        <View
          testID="mock-time-slot-picker"
          accessibilityLabel={`selected:${selectedMarketId ?? 'none'};hideLive:${String(Boolean(hideLiveIndicator))}`}
        >
          {markets.map((m) => (
            <TouchableOpacity
              key={m.id}
              testID={`mock-time-slot-${m.id}`}
              onPress={() => onMarketSelected(m)}
            />
          ))}
        </View>
      ),
    ),
  };
});

jest.mock('../PredictCryptoUpDownChart', () => {
  const { TouchableOpacity } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: jest.fn(({ market, targetPrice, color, onCurrentPriceChange }) => (
      <TouchableOpacity
        testID="mock-predict-crypto-up-down-chart"
        accessibilityLabel={`market:${market.id};target:${targetPrice ?? 'none'};color:${color ?? 'none'}`}
        onPress={() => {
          if (typeof mockChartCurrentPrice === 'number') {
            onCurrentPriceChange?.(mockChartCurrentPrice);
          }
        }}
      />
    )),
  };
});

jest.mock(
  '../../views/PredictMarketDetails/components/PredictMarketDetailsActions',
  () => {
    const React = jest.requireActual('react');
    const { TouchableOpacity } = jest.requireActual('react-native');

    return {
      __esModule: true,
      default: jest.fn(
        ({
          hasPositivePnl,
          onClaimPress,
        }: {
          hasPositivePnl: boolean;
          onClaimPress: () => void;
        }) =>
          hasPositivePnl
            ? React.createElement(TouchableOpacity, {
                testID: 'predict-market-details-claim-winnings-button',
                onPress: onClaimPress,
              })
            : null,
      ),
    };
  },
);

jest.mock('../PredictCryptoUpDownPositions', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');

  return {
    __esModule: true,
    default: jest.fn(
      ({
        rows,
      }: {
        rows: { position: { id: string }; market: { id: string } }[];
      }) =>
        React.createElement(View, {
          testID: 'mock-predict-crypto-up-down-positions',
          accessibilityLabel: `positionIds:${rows
            .map((r) => r.position.id)
            .join(',')}`,
        }),
    ),
  };
});

const mockUsePredictSeriesPositions = jest.fn();
jest.mock('../../hooks/usePredictSeriesPositions', () => ({
  usePredictSeriesPositions: (...args: unknown[]) =>
    mockUsePredictSeriesPositions(...args),
}));

const createMockMarket = (
  overrides: Partial<PredictMarket> = {},
): PredictMarket & { series: PredictSeries } =>
  ({
    id: 'market-1',
    providerId: 'polymarket',
    slug: 'btc-up-or-down-5m',
    title: 'BTC Up or Down - 5 Minutes',
    description: 'Will BTC go up or down?',
    image: 'https://example.com/btc.png',
    status: 'open',
    recurrence: Recurrence.NONE,
    category: 'crypto',
    tags: ['crypto', 'up-or-down'],
    outcomes: [],
    liquidity: 100,
    volume: 200,
    endDate: '2026-04-09T19:45:00Z',
    series: {
      id: 's1',
      slug: 'btc-up-or-down-5m',
      title: 'BTC Up or Down - 5 Minutes',
      recurrence: '5m',
    },
    ...overrides,
  }) as PredictMarket & { series: PredictSeries };

const getChartMarketId = () => {
  const chart = screen.getByTestId('mock-predict-crypto-up-down-chart');
  const label = chart.props.accessibilityLabel as string | undefined;
  return label?.match(/^market:([^;]+)/)?.[1];
};

const getChartTargetPrice = () => {
  const chart = screen.getByTestId('mock-predict-crypto-up-down-chart');
  const label = chart.props.accessibilityLabel as string | undefined;
  return label?.match(/;target:([^;]+)/)?.[1];
};

const getChartColor = () => {
  const chart = screen.getByTestId('mock-predict-crypto-up-down-chart');
  const label = chart.props.accessibilityLabel as string | undefined;
  return label?.match(/;color:(.+)$/)?.[1];
};

const getSelectedTimeSlotMarketId = () => {
  const picker = screen.getByTestId('mock-time-slot-picker');
  const label = picker.props.accessibilityLabel as string | undefined;
  return label?.match(/^selected:([^;]+)/)?.[1];
};

const getTimeSlotHideLiveIndicator = (): boolean => {
  const picker = screen.getByTestId('mock-time-slot-picker');
  const label = picker.props.accessibilityLabel as string | undefined;
  return label?.match(/;hideLive:(true|false)$/)?.[1] === 'true';
};

const getPositionsRowIds = () => {
  const positions = screen.queryByTestId(
    'mock-predict-crypto-up-down-positions',
  );
  if (!positions) return [];
  const label = positions.props.accessibilityLabel as string | undefined;
  return (
    label
      ?.replace(/^positionIds:/, '')
      .split(',')
      .filter(Boolean) ?? []
  );
};

interface MockSeriesPositionRow {
  position: { id: string; marketId: string };
  market: { id: string };
  marketStatus: string;
}

const setSeriesPositionRows = (rows: MockSeriesPositionRow[]) => {
  mockUsePredictSeriesPositions.mockReturnValue({ rows, isLoading: false });
};

describe('PredictCryptoUpDownDetails', () => {
  const mockOnBack = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockPredictBrandRefreshEnabled = false;
    mockChartCurrentPrice = undefined;
    mockUsePredictSeries.mockReturnValue({
      data: [
        createMockMarket({ id: 'market-1' }),
        createMockMarket({ id: 'market-2', endDate: '2026-04-09T19:50:00Z' }),
      ],
    });
    mockUseCryptoTargetPrice.mockReturnValue({ data: 78000 });
    mockUsePredictSeriesPositions.mockReturnValue({
      rows: [],
      isLoading: false,
    });
  });

  it('renders the screen container with correct testID', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.SCREEN),
    ).toBeOnTheScreen();
  });

  it('renders the header with the series title text', () => {
    const market = createMockMarket({
      series: {
        id: 's1',
        slug: 'btc-up-or-down-5m',
        title: 'BTC Up or Down - 5 Minutes',
        recurrence: '5m',
      },
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(
      screen.getAllByText('BTC Up or Down - 5 Minutes').length,
    ).toBeGreaterThan(0);
  });

  it('renders the formatted endDate as subtitle in the header', () => {
    const market = createMockMarket({
      endDate: '2026-04-09T19:45:00Z',
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(screen.getAllByText('April 9, 1:45 PM').length).toBeGreaterThan(0);
  });

  it('shows settlement information for TWAP markets', () => {
    const market = createMockMarket({
      priceToBeat: 78000,
      twapWindowSeconds: 30,
    });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId(
        PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(mockUseCryptoTargetPrice).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        twapWindowSeconds: 60,
      }),
    );

    fireEvent.press(
      screen.getByTestId(
        PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_BUTTON,
      ),
    );

    expect(
      screen.getByTestId(
        PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_SHEET,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('How this market settles')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "This market settles on BTC's average price over 60 seconds, not the price at the exact moment it closes.",
      ),
    ).toBeOnTheScreen();
  });

  it('does not show settlement information for non-TWAP markets', () => {
    render(
      <PredictCryptoUpDownDetails
        market={createMockMarket()}
        onBack={mockOnBack}
      />,
    );

    expect(
      screen.queryByTestId(
        PredictCryptoUpDownDetailsSelectorsIDs.TWAP_INFO_BUTTON,
      ),
    ).not.toBeOnTheScreen();
  });

  it('renders the share button in the header end area', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.SHARE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('renders the current header without glass capsules when the brand refresh is off', () => {
    render(
      <PredictCryptoUpDownDetails
        market={createMockMarket()}
        onBack={mockOnBack}
      />,
    );

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('capsule')).toBeNull();
  });

  it('renders back and share in glass capsules when the brand refresh is on', () => {
    mockPredictBrandRefreshEnabled = true;

    render(
      <PredictCryptoUpDownDetails
        market={createMockMarket()}
        onBack={mockOnBack}
      />,
    );
    fireEvent.press(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.BACK_BUTTON),
    );

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.HEADER),
    ).toBeOnTheScreen();
    expect(screen.getAllByTestId('capsule')).toHaveLength(2);
    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.SHARE_BUTTON),
    ).toBeOnTheScreen();
    expect(mockOnBack).toHaveBeenCalledTimes(1);
  });

  it('calls usePredictShare with market id and slug', () => {
    const market = createMockMarket({
      id: 'market-123',
      slug: 'btc-up-or-down-5m',
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(mockUsePredictShare).toHaveBeenCalledWith({
      marketId: 'market-123',
      marketSlug: 'btc-up-or-down-5m',
    });
  });

  it('updates usePredictShare params when a different time slot is selected', () => {
    const initialMarket = createMockMarket({
      id: 'market-1',
      slug: 'btc-up-or-down-5m',
    });
    const selectedMarket = createMockMarket({
      id: 'market-2',
      slug: 'btc-up-or-down-15m',
      endDate: '2026-04-09T19:50:00Z',
    });
    mockUsePredictSeries.mockReturnValue({
      data: [initialMarket, selectedMarket],
    });

    render(
      <PredictCryptoUpDownDetails market={initialMarket} onBack={mockOnBack} />,
    );

    fireEvent.press(screen.getByTestId('mock-time-slot-market-2'));

    expect(mockUsePredictShare).toHaveBeenLastCalledWith({
      marketId: 'market-2',
      marketSlug: 'btc-up-or-down-15m',
    });
  });

  it('renders the title section with the series title text', () => {
    const market = createMockMarket({
      series: {
        id: 's1',
        slug: 'btc-up-or-down-5m',
        title: 'BTC Up or Down - 5 Minutes',
        recurrence: '5m',
      },
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    const titleSection = screen.getByTestId(
      PredictCryptoUpDownDetailsSelectorsIDs.TITLE_SECTION,
    );
    expect(titleSection).toBeOnTheScreen();
    expect(
      screen.getAllByText('BTC Up or Down - 5 Minutes').length,
    ).toBeGreaterThan(0);
  });

  it('renders the title section with formatted endDate as bottom label', () => {
    const market = createMockMarket({
      endDate: '2026-04-09T19:45:00Z',
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    const titleSection = screen.getByTestId(
      PredictCryptoUpDownDetailsSelectorsIDs.TITLE_SECTION,
    );
    expect(titleSection).toBeOnTheScreen();
    expect(screen.getAllByText('April 9, 1:45 PM').length).toBeGreaterThan(0);
  });

  it('renders no subtitle text when endDate is undefined', () => {
    const market = createMockMarket({
      endDate: undefined,
    });
    mockUsePredictSeries.mockReturnValue({
      data: [market],
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(screen.queryByText('April 9, 1:45 PM')).not.toBeOnTheScreen();
  });

  it('renders TimeSlotPicker', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(screen.getByTestId('mock-time-slot-picker')).toBeOnTheScreen();
  });

  it('renders PredictCryptoUpDownChart', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId('mock-predict-crypto-up-down-chart'),
    ).toBeOnTheScreen();
  });

  describe('gold market', () => {
    const goldSeries: PredictSeries = {
      id: '12967',
      slug: 'gold-up-or-down-15m',
      title: 'Gold Up or Down 15m',
      recurrence: '15m',
    };
    const createGoldMarket = (
      endDate: string,
      overrides: Partial<PredictMarket> = {},
    ): PredictMarket & { series: PredictSeries } =>
      createMockMarket({
        slug: 'xau-updown-15m-1794338100',
        tags: ['finance', 'gold', 'up-or-down'],
        series: goldSeries,
        priceToBeat: 4031.35,
        endDate,
        ...overrides,
      });

    it('shows the chart and the price to beat while a window is live', () => {
      const now = Date.UTC(2026, 10, 10, 19, 20, 0);
      jest.useFakeTimers();
      jest.setSystemTime(now);
      try {
        const market = createGoldMarket(
          new Date(now + 10 * 60 * 1000).toISOString(),
        );
        mockUsePredictSeries.mockReturnValue({ data: [market] });

        render(
          <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
        );

        expect(getChartMarketId()).toBe('market-1');
        expect(getTimeSlotHideLiveIndicator()).toBe(false);
        expect(
          screen.queryByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.PRICE_SUMMARY,
          ),
        ).toBeOnTheScreen();
      } finally {
        jest.useRealTimers();
      }
    });

    it('hides the chart and shows the market-break state during a daily break with a queued reopen slot', () => {
      const now = Date.UTC(2026, 10, 10, 22, 33, 0);
      const reopenStartTime = '2026-11-10T23:15:00.000Z';
      const reopenEndDate = '2026-11-10T23:30:00.000Z';
      jest.useFakeTimers();
      jest.setSystemTime(now);
      try {
        const postBreakMarket = createGoldMarket(reopenEndDate, {
          id: 'gold-post-break',
          startTime: reopenStartTime,
          priceToBeat: undefined,
        });
        mockUseCryptoTargetPrice.mockReturnValue({
          data: undefined,
          isFetching: false,
        });
        mockUsePredictSeries.mockReturnValue({ data: [postBreakMarket] });

        const { UNSAFE_queryAllByType: queryAllByType } = render(
          <PredictCryptoUpDownDetails
            market={postBreakMarket}
            onBack={mockOnBack}
            onBetPress={jest.fn()}
          />,
        );

        expect(
          screen.queryByTestId('mock-predict-crypto-up-down-chart'),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).toBeOnTheScreen();
        expect(
          screen.getByText(
            `Market is on a break. Live chart resumes at ${formatTime(reopenStartTime)}.`,
          ),
        ).toBeOnTheScreen();
        expect(getTimeSlotHideLiveIndicator()).toBe(true);
        expect(queryAllByType(Skeleton)).toHaveLength(0);
        expect(screen.getAllByText('--').length).toBeGreaterThanOrEqual(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows the market-break state immediately before series loads when selected slot starts in the future, then mounts chart at reopen boundary', () => {
      const now = Date.UTC(2026, 10, 10, 23, 10, 0);
      const reopenStartTime = '2026-11-10T23:15:00.000Z';
      const reopenEndDate = '2026-11-10T23:30:00.000Z';
      jest.useFakeTimers();
      jest.setSystemTime(now);
      try {
        const postBreakMarket = createGoldMarket(reopenEndDate, {
          id: 'gold-post-break',
          startTime: reopenStartTime,
          priceToBeat: undefined,
        });
        mockUseCryptoTargetPrice.mockReturnValue({ data: undefined });
        mockUsePredictSeries.mockReturnValue({ data: undefined });

        const { rerender } = render(
          <PredictCryptoUpDownDetails
            market={postBreakMarket}
            onBack={mockOnBack}
          />,
        );

        expect(
          screen.queryByTestId('mock-predict-crypto-up-down-chart'),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).toBeOnTheScreen();

        mockUsePredictSeries.mockReturnValue({ data: [postBreakMarket] });
        rerender(
          <PredictCryptoUpDownDetails
            market={postBreakMarket}
            onBack={mockOnBack}
          />,
        );

        act(() => {
          jest.advanceTimersByTime(5 * 60 * 1000);
        });

        expect(getChartMarketId()).toBe('gold-post-break');
        expect(
          screen.queryByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).not.toBeOnTheScreen();
        expect(getTimeSlotHideLiveIndicator()).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows the weekend closed fallback when no window is live and the series is empty', () => {
      const now = Date.UTC(2026, 10, 14, 15, 0, 0);
      jest.useFakeTimers();
      jest.setSystemTime(now);
      try {
        const market = createGoldMarket(
          new Date(now - 18 * 60 * 60 * 1000).toISOString(),
          { priceToBeat: undefined },
        );
        mockUseCryptoTargetPrice.mockReturnValue({ data: undefined });
        mockUsePredictSeries.mockReturnValue({ data: [] });

        const { UNSAFE_queryAllByType: queryAllByType } = render(
          <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
        );

        expect(
          screen.queryByTestId('mock-predict-crypto-up-down-chart'),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).toBeOnTheScreen();
        expect(
          screen.getByText(
            'Market is closed. Live chart resumes when trading reopens.',
          ),
        ).toBeOnTheScreen();
        expect(getTimeSlotHideLiveIndicator()).toBe(true);
        expect(queryAllByType(Skeleton)).toHaveLength(0);
        expect(
          screen.getByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.PRICE_SUMMARY,
          ),
        ).toBeOnTheScreen();
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps BTC markets unchanged even when a future startTime is present', () => {
      const now = Date.UTC(2026, 10, 10, 22, 33, 0);
      jest.useFakeTimers();
      jest.setSystemTime(now);
      try {
        const btcMarket = createMockMarket({
          id: 'btc-future',
          slug: 'btc-up-or-down-15m',
          tags: ['crypto', 'bitcoin', 'up-or-down'],
          startTime: '2026-11-10T23:15:00.000Z',
          endDate: '2026-11-10T23:30:00.000Z',
          series: {
            id: 'btc-15m',
            slug: 'btc-up-or-down-15m',
            title: 'BTC Up or Down 15m',
            recurrence: '15m',
          },
        });
        mockUsePredictSeries.mockReturnValue({ data: [btcMarket] });

        render(
          <PredictCryptoUpDownDetails market={btcMarket} onBack={mockOnBack} />,
        );

        expect(getChartMarketId()).toBe('btc-future');
        expect(getTimeSlotHideLiveIndicator()).toBe(false);
        expect(
          screen.queryByTestId(
            PredictCryptoUpDownDetailsSelectorsIDs.MARKET_BREAK,
          ),
        ).not.toBeOnTheScreen();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('uses the Bitcoin accent color for BTC markets', () => {
    const market = createMockMarket({
      slug: 'btc-up-or-down-5m',
      tags: ['crypto', 'up-or-down', 'bitcoin'],
    });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(getChartColor()).toBe('rgb(247, 147, 26)');
  });

  it('uses the Ethereum accent color for ETH markets', () => {
    const ethSeries: PredictSeries = {
      id: 's-eth',
      slug: 'eth-up-or-down-5m',
      title: 'ETH Up or Down - 5 Minutes',
      recurrence: '5m',
    };
    const market = createMockMarket({
      slug: 'eth-up-or-down-5m',
      tags: ['crypto', 'up-or-down', 'ethereum'],
      series: ethSeries,
    });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(getChartColor()).toBe('rgb(94, 109, 183)');
  });

  it('falls back to the default accent color for unmapped crypto symbols', () => {
    const market = createMockMarket({
      slug: 'unknown-up-or-down-5m',
      tags: ['crypto', 'up-or-down'],
    });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(getChartColor()).toBe('rgb(245, 158, 11)');
  });

  it('renders claim action without a buy callback when positive pnl is available', () => {
    const market = createMockMarket();
    const onClaimPress = jest.fn();

    render(
      <PredictCryptoUpDownDetails
        market={market}
        onBack={mockOnBack}
        onClaimPress={onClaimPress}
        hasPositivePnl
      />,
    );

    const claimButton = screen.getByTestId(
      PredictMarketDetailsSelectorsIDs.CLAIM_WINNINGS_BUTTON,
    );
    expect(claimButton).toBeOnTheScreen();

    fireEvent.press(claimButton);

    expect(onClaimPress).toHaveBeenCalledTimes(1);
  });

  describe('actions bottom padding', () => {
    const getActionsPaddingBottom = () =>
      StyleSheet.flatten(
        screen.getByTestId(
          PredictCryptoUpDownDetailsSelectorsIDs.ACTIONS_CONTAINER,
        ).props.style,
      ).paddingBottom;

    let platform: jest.ReplaceProperty<typeof Platform.OS> | undefined;

    afterEach(() => {
      platform?.restore();
      mockUseBottomSafeAreaInset.mockReturnValue(0);
    });

    it('keeps the fixed footer padding on iOS', () => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
      mockUseBottomSafeAreaInset.mockReturnValue(34);

      render(
        <PredictCryptoUpDownDetails
          market={createMockMarket()}
          onBack={mockOnBack}
          onBetPress={jest.fn()}
        />,
      );

      expect(getActionsPaddingBottom()).toBe(32);
    });

    it('clears a three-button Android navigation bar', () => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
      mockUseBottomSafeAreaInset.mockReturnValue(48);

      render(
        <PredictCryptoUpDownDetails
          market={createMockMarket()}
          onBack={mockOnBack}
          onBetPress={jest.fn()}
        />,
      );

      expect(getActionsPaddingBottom()).toBe(72);
    });
  });

  it('leaves refresh unavailable when no refresh handler is provided', () => {
    render(
      <PredictCryptoUpDownDetails
        market={createMockMarket()}
        onBack={mockOnBack}
      />,
    );

    const scrollView = screen.getByTestId(
      PredictCryptoUpDownDetailsSelectorsIDs.SCROLL_VIEW,
    );
    expect(scrollView.props.refreshControl).toBeUndefined();
    expect(scrollView.props.accessibilityActions).toBeUndefined();
  });

  it('shows native refresh feedback and refreshes when a handler is provided', async () => {
    jest
      .mocked(AccessibilityInfo.isScreenReaderEnabled)
      .mockResolvedValueOnce(true);
    const market = createMockMarket();
    const onRefresh = jest.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <PredictCryptoUpDownDetails
        market={market}
        onBack={mockOnBack}
        onRefresh={onRefresh}
        refreshing
      />,
    );
    const getControl = () =>
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.SCROLL_VIEW)
        .props.refreshControl;
    await waitFor(() => expect(getControl()?.props.enabled).toBe(true));
    expect(getControl().props.refreshing).toBe(true);

    rerender(
      <PredictCryptoUpDownDetails
        market={market}
        onBack={mockOnBack}
        onRefresh={onRefresh}
      />,
    );
    act(() => {
      getControl().props.onRefresh();
    });

    await waitFor(() => {
      expect(onRefresh).toHaveBeenCalledTimes(1);
      expect(getControl().props.refreshing).toBe(false);
    });
  });

  it('renders the target price summary above the chart', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(
      screen.getByTestId(PredictCryptoUpDownDetailsSelectorsIDs.PRICE_SUMMARY),
    ).toBeOnTheScreen();
    expect(screen.getByText('Price to beat')).toBeOnTheScreen();
    expect(screen.getByText('$78,000.00')).toBeOnTheScreen();
  });

  it('uses market threshold as target price while fetched target is unavailable', () => {
    const market = createMockMarket({
      outcomes: [
        {
          id: 'outcome-1',
          providerId: 'polymarket',
          marketId: 'market-1',
          title: 'BTC Up or Down',
          description: '',
          image: '',
          status: 'open',
          tokens: [],
          volume: 0,
          groupItemTitle: 'BTC',
          groupItemThreshold: 77123,
        },
      ],
    });
    mockUsePredictSeries.mockReturnValue({ data: [market] });
    mockUseCryptoTargetPrice.mockReturnValue({
      data: undefined,
      isFetching: true,
    });

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(screen.getByText('$77,123.00')).toBeOnTheScreen();
    expect(getChartTargetPrice()).toBe('77123');
  });

  it('renders signed positive current price deltas with USD formatting', () => {
    const market = createMockMarket();
    mockChartCurrentPrice = 78010;

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    fireEvent.press(screen.getByTestId('mock-predict-crypto-up-down-chart'));

    expect(screen.getByText('$78,010.00')).toBeOnTheScreen();
    expect(screen.getByText('+$10.00')).toBeOnTheScreen();
  });

  it('renders signed negative current price deltas with USD formatting', () => {
    const market = createMockMarket();
    mockChartCurrentPrice = 77998.77;

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    fireEvent.press(screen.getByTestId('mock-predict-crypto-up-down-chart'));

    expect(screen.getByText('$77,998.77')).toBeOnTheScreen();
    expect(screen.getByText('-$1.23')).toBeOnTheScreen();
  });

  it('keeps series query params stable across live price updates in the same window', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const previousDateNow = Date.now;
    const dateNowMock = jest.fn(() => now);
    Date.now = dateNowMock;
    const market = createMockMarket();
    mockChartCurrentPrice = 78010;

    try {
      render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );
      const initialQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];

      dateNowMock.mockReturnValue(now + 1000);
      fireEvent.press(screen.getByTestId('mock-predict-crypto-up-down-chart'));

      const updatedQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];
      expect(updatedQueryParams).toEqual(initialQueryParams);
    } finally {
      Date.now = previousDateNow;
    }
  });

  it('refreshes series query params when the current recurrence window elapses', () => {
    const now = Date.UTC(2026, 0, 1, 0, 1, 0);
    jest.useFakeTimers();
    jest.setSystemTime(now);
    const market = createMockMarket({ endDate: undefined });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    try {
      render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );
      const initialQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];

      act(() => {
        jest.advanceTimersByTime(4 * 60 * 1000);
      });

      const updatedQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];
      expect(updatedQueryParams.endDateMin).not.toBe(
        initialQueryParams.endDateMin,
      );
      expect(updatedQueryParams.endDateMax).not.toBe(
        initialQueryParams.endDateMax,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('stops refreshing series query params after unmount', () => {
    const now = Date.UTC(2026, 0, 1, 0, 1, 0);
    jest.useFakeTimers();
    jest.setSystemTime(now);
    const market = createMockMarket({ endDate: undefined });
    mockUsePredictSeries.mockReturnValue({ data: [market] });

    try {
      const { unmount } = render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );
      const callCountBeforeUnmount = mockUsePredictSeries.mock.calls.length;

      unmount();
      act(() => {
        jest.advanceTimersByTime(10 * 60 * 1000);
      });

      expect(mockUsePredictSeries).toHaveBeenCalledTimes(
        callCountBeforeUnmount,
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it('uses the selected market recurrence for series query window duration', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const fiveMinuteMarket = createMockMarket({
      id: 'market-5m',
      endDate: new Date(now + 5 * 60 * 1000).toISOString(),
      series: {
        id: 's1',
        slug: 'btc-up-or-down-5m',
        title: 'BTC Up or Down - 5 Minutes',
        recurrence: '5m',
      },
    });
    const fifteenMinuteMarket = createMockMarket({
      id: 'market-15m',
      endDate: new Date(now + 15 * 60 * 1000).toISOString(),
      series: {
        id: 's1',
        slug: 'btc-up-or-down-15m',
        title: 'BTC Up or Down - 15 Minutes',
        recurrence: '15m',
      },
    });
    mockUsePredictSeries.mockReturnValue({
      data: [fiveMinuteMarket, fifteenMinuteMarket],
    });

    try {
      render(
        <PredictCryptoUpDownDetails
          market={fiveMinuteMarket}
          onBack={mockOnBack}
        />,
      );

      fireEvent.press(screen.getByTestId('mock-time-slot-market-15m'));

      const selectedQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];
      const queryWindowMs =
        new Date(selectedQueryParams.endDateMax).getTime() -
        new Date(selectedQueryParams.endDateMin).getTime();

      expect(queryWindowMs).toBe(13 * 15 * 60 * 1000);
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('uses the selected recurrence window immediately when recurrence changes', () => {
    const now = Date.UTC(2026, 0, 1, 0, 7, 0);
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const fiveMinuteMarket = createMockMarket({
      id: 'market-5m',
      endDate: undefined,
      series: {
        id: 's1',
        slug: 'btc-up-or-down-5m',
        title: 'BTC Up or Down - 5 Minutes',
        recurrence: '5m',
      },
    });
    const fifteenMinuteMarket = createMockMarket({
      id: 'market-15m',
      endDate: undefined,
      series: {
        id: 's1',
        slug: 'btc-up-or-down-15m',
        title: 'BTC Up or Down - 15 Minutes',
        recurrence: '15m',
      },
    });
    mockUsePredictSeries.mockReturnValue({
      data: [fiveMinuteMarket, fifteenMinuteMarket],
    });

    try {
      render(
        <PredictCryptoUpDownDetails
          market={fiveMinuteMarket}
          onBack={mockOnBack}
        />,
      );

      fireEvent.press(screen.getByTestId('mock-time-slot-market-15m'));

      const selectedQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];
      const expectedWindowStart = Date.UTC(2026, 0, 1, 0, 0, 0);

      expect(new Date(selectedQueryParams.endDateMin).getTime()).toBe(
        expectedWindowStart - 3 * 15 * 60 * 1000,
      );
      expect(new Date(selectedQueryParams.endDateMax).getTime()).toBe(
        expectedWindowStart + 10 * 15 * 60 * 1000,
      );
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('anchors the series query window to the selected slot instead of the prop market', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const laterPropMarket = createMockMarket({
      id: 'later-market',
      endDate: new Date(now + 60 * 60 * 1000).toISOString(),
    });
    const earlierSelectedMarket = createMockMarket({
      id: 'earlier-market',
      endDate: new Date(now + 5 * 60 * 1000).toISOString(),
    });
    mockUsePredictSeries.mockReturnValue({
      data: [laterPropMarket, earlierSelectedMarket],
    });

    try {
      render(
        <PredictCryptoUpDownDetails
          market={laterPropMarket}
          onBack={mockOnBack}
        />,
      );

      fireEvent.press(screen.getByTestId('mock-time-slot-earlier-market'));

      const selectedQueryParams =
        mockUsePredictSeries.mock.calls[
          mockUsePredictSeries.mock.calls.length - 1
        ][0];

      expect(new Date(selectedQueryParams.endDateMin).getTime()).toBe(
        now - 2 * 5 * 60 * 1000,
      );
      expect(new Date(selectedQueryParams.endDateMax).getTime()).toBe(
        now + 11 * 5 * 60 * 1000,
      );
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('updates the selected time slot when a different time slot is pressed', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(getSelectedTimeSlotMarketId()).toBe('market-1');

    fireEvent.press(screen.getByTestId('mock-time-slot-market-2'));

    expect(getSelectedTimeSlotMarketId()).toBe('market-2');
  });

  it('anchors the chart to the live market and keeps it stable when the user selects a future time slot', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const liveMarket = createMockMarket({
        id: 'live-market',
        endDate: new Date(now + 60_000).toISOString(),
      });
      const futureMarket = createMockMarket({
        id: 'future-market',
        endDate: new Date(now + 5 * 60_000).toISOString(),
      });
      mockUsePredictSeries.mockReturnValue({
        data: [liveMarket, futureMarket],
      });

      render(
        <PredictCryptoUpDownDetails market={liveMarket} onBack={mockOnBack} />,
      );

      expect(getChartMarketId()).toBe('live-market');
      expect(getSelectedTimeSlotMarketId()).toBe('live-market');

      fireEvent.press(screen.getByTestId('mock-time-slot-future-market'));

      expect(getChartMarketId()).toBe('live-market');
      expect(getSelectedTimeSlotMarketId()).toBe('future-market');
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('falls back to the selected market for the chart when the series has no live market', () => {
    const market = createMockMarket();

    render(<PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />);

    expect(getChartMarketId()).toBe('market-1');

    fireEvent.press(screen.getByTestId('mock-time-slot-market-2'));

    expect(getChartMarketId()).toBe('market-2');
  });

  it('syncs selected market when the market prop changes', () => {
    const market = createMockMarket();
    const nextMarket = createMockMarket({
      id: 'market-3',
      slug: 'eth-up-or-down-5m',
      endDate: '2026-04-09T19:55:00Z',
    });

    const { rerender } = render(
      <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
    );

    rerender(
      <PredictCryptoUpDownDetails market={nextMarket} onBack={mockOnBack} />,
    );

    expect(getChartMarketId()).toBe('market-3');
  });

  it('ignores stale series markets while a new market prop series is loading', async () => {
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(123);
    const oldSeries = {
      id: 'old-series',
      slug: 'btc-up-or-down-5m',
      title: 'BTC Up or Down - 5 Minutes',
      recurrence: '5m',
    };
    const newSeries = {
      id: 'new-series',
      slug: 'eth-up-or-down-5m',
      title: 'ETH Up or Down - 5 Minutes',
      recurrence: '5m',
    };
    const initialMarket = createMockMarket({
      id: 'old-expired-market',
      endDate: new Date(0).toISOString(),
      series: oldSeries,
    });
    const staleLiveMarket = createMockMarket({
      id: 'old-live-market',
      endDate: '2026-04-09T19:50:00Z',
      series: oldSeries,
    });
    const nextMarket = createMockMarket({
      id: 'new-expired-market',
      endDate: new Date(0).toISOString(),
      series: newSeries,
    });
    mockUsePredictSeries.mockReturnValue({
      data: [staleLiveMarket],
    });

    try {
      const { rerender } = render(
        <PredictCryptoUpDownDetails
          market={initialMarket}
          onBack={mockOnBack}
        />,
      );

      rerender(
        <PredictCryptoUpDownDetails market={nextMarket} onBack={mockOnBack} />,
      );

      await waitFor(() =>
        expect(getChartMarketId()).toBe('new-expired-market'),
      );
      expect(screen.queryByTestId('mock-time-slot-old-live-market')).toBeNull();
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('auto-advances to the live market slot when the initial market has already ended', async () => {
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(123);
    // Date.now() is mocked to 123 ms (near epoch).
    // An endDate of new Date(0).toISOString() (epoch zero) is in the past relative
    // to Date.now()=123, so hasEnded is true and the hook auto-advances to the
    // live market returned by findLiveMarket (market-2 whose endDate 2026-04-09
    // is in the future relative to epoch 123).
    const expiredMarket = createMockMarket({
      id: 'expired-market',
      endDate: new Date(0).toISOString(), // epoch 0 is in the past vs Date.now()=123
    });

    try {
      render(
        <PredictCryptoUpDownDetails
          market={expiredMarket}
          onBack={mockOnBack}
        />,
      );

      // findLiveMarket picks market-1 (closest future endDate from epoch 123)
      await waitFor(() => expect(getChartMarketId()).toBe('market-1'));
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('hides expired slots from the time slot picker so they cannot be selected', () => {
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(123);
    const liveMarket = createMockMarket({ id: 'live-market' });
    const expiredMarket = createMockMarket({
      id: 'expired-market',
      endDate: new Date(0).toISOString(),
    });
    mockUsePredictSeries.mockReturnValue({
      data: [liveMarket, expiredMarket],
    });

    try {
      render(
        <PredictCryptoUpDownDetails market={liveMarket} onBack={mockOnBack} />,
      );

      expect(screen.queryByTestId('mock-time-slot-expired-market')).toBeNull();
      expect(
        screen.getByTestId('mock-time-slot-live-market'),
      ).toBeOnTheScreen();
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('keeps the current slot when an old rollover callback runs', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0, 0);
    const scheduledCallbacks: (() => void)[] = [];
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const setTimeoutSpy = jest
      .spyOn(global, 'setTimeout')
      .mockImplementation((callback: Parameters<typeof setTimeout>[0]) => {
        if (typeof callback === 'function') {
          scheduledCallbacks.push(() => callback());
        }

        return scheduledCallbacks.length as unknown as ReturnType<
          typeof setTimeout
        >;
      });
    const clearTimeoutSpy = jest
      .spyOn(global, 'clearTimeout')
      .mockImplementation(() => undefined);
    const expiringMarket = createMockMarket({
      id: 'expiring-market',
      endDate: new Date(now + 1000).toISOString(),
    });
    const liveMarket = createMockMarket({
      id: 'live-market',
      endDate: new Date(now + 2000).toISOString(),
    });
    const laterMarket = createMockMarket({
      id: 'later-market',
      endDate: new Date(now + 3000).toISOString(),
    });
    mockUsePredictSeries.mockReturnValue({
      data: [expiringMarket, liveMarket, laterMarket],
    });

    try {
      render(
        <PredictCryptoUpDownDetails
          market={expiringMarket}
          onBack={mockOnBack}
        />,
      );

      fireEvent.press(screen.getByTestId('mock-time-slot-later-market'));
      act(() => {
        scheduledCallbacks[0]();
      });

      expect(getSelectedTimeSlotMarketId()).toBe('later-market');
    } finally {
      clearTimeoutSpy.mockRestore();
      setTimeoutSpy.mockRestore();
      dateNowSpy.mockRestore();
    }
  });

  describe('positions section', () => {
    it('hides the positions section entirely when no positions exist in the series', () => {
      const market = createMockMarket();
      setSeriesPositionRows([]);

      render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );

      expect(
        screen.queryByTestId('mock-predict-crypto-up-down-positions'),
      ).toBeNull();
    });

    it('renders the positions section above the sticky action buttons when positions exist', () => {
      const market = createMockMarket();
      setSeriesPositionRows([
        {
          position: { id: 'pos-1', marketId: 'market-1' },
          market: { id: 'market-1' },
          marketStatus: 'open',
        },
      ]);

      render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );

      expect(
        screen.getByTestId('mock-predict-crypto-up-down-positions'),
      ).toBeOnTheScreen();
      expect(getPositionsRowIds()).toEqual(['pos-1']);
    });

    it('queries series positions using the selected series id (not the time-slot window)', () => {
      const market = createMockMarket({
        id: 'market-1',
        series: {
          id: 'btc-5m-series',
          slug: 'btc-up-or-down-5m',
          title: 'BTC Up or Down - 5 Minutes',
          recurrence: '5m',
        },
      });

      render(
        <PredictCryptoUpDownDetails market={market} onBack={mockOnBack} />,
      );

      expect(mockUsePredictSeriesPositions).toHaveBeenCalledWith(
        expect.objectContaining({ seriesId: 'btc-5m-series' }),
      );
    });

    it('refetches series positions when the selected time slot changes', () => {
      const fiveMinMarket = createMockMarket({
        id: 'market-1',
        series: {
          id: 'btc-5m',
          slug: 'btc-up-or-down-5m',
          title: 'BTC Up or Down - 5 Minutes',
          recurrence: '5m',
        },
      });
      const fifteenMinMarket = createMockMarket({
        id: 'market-2',
        endDate: '2026-04-09T19:50:00Z',
        series: {
          id: 'btc-15m',
          slug: 'btc-up-or-down-15m',
          title: 'BTC Up or Down - 15 Minutes',
          recurrence: '15m',
        },
      });
      mockUsePredictSeries.mockReturnValue({
        data: [fiveMinMarket, fifteenMinMarket],
      });

      render(
        <PredictCryptoUpDownDetails
          market={fiveMinMarket}
          onBack={mockOnBack}
        />,
      );

      fireEvent.press(screen.getByTestId('mock-time-slot-market-2'));

      const lastCall =
        mockUsePredictSeriesPositions.mock.calls[
          mockUsePredictSeriesPositions.mock.calls.length - 1
        ][0];
      expect(lastCall).toEqual(
        expect.objectContaining({ seriesId: 'btc-15m' }),
      );
    });

    it('keeps prior seedMarkets stable when usePredictSeries transiently returns undefined after a time slot change', () => {
      const liveMarket = createMockMarket({ id: 'market-1' });
      const nextMarket = createMockMarket({
        id: 'market-2',
        endDate: '2026-04-09T19:50:00Z',
      });
      mockUsePredictSeries.mockReturnValue({
        data: [liveMarket, nextMarket],
      });

      render(
        <PredictCryptoUpDownDetails market={liveMarket} onBack={mockOnBack} />,
      );

      const getLastSeedMarketIds = () =>
        (
          mockUsePredictSeriesPositions.mock.calls.at(-1)?.[0].seedMarkets as {
            id: string;
          }[]
        )
          .map((m) => m.id)
          .sort();

      expect(getLastSeedMarketIds()).toEqual(['market-1', 'market-2']);

      mockUsePredictSeries.mockReturnValue({ data: undefined });
      fireEvent.press(screen.getByTestId('mock-time-slot-market-2'));

      expect(getLastSeedMarketIds()).toEqual(['market-1', 'market-2']);
    });
  });
});
