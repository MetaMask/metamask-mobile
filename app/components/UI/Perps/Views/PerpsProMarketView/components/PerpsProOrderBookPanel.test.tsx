import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { AnimationDuration } from '@metamask/design-tokens';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../../util/deviceCapability';
import { useReducedMotion, withTiming } from 'react-native-reanimated';
import { fireEvent, within } from '@testing-library/react-native';
import { strings } from '../../../../../../../locales/i18n';
import PerpsProOrderBookPanel from './PerpsProOrderBookPanel';
import renderWithProvider from '../../../../../../util/test/renderWithProvider';
import { backgroundState } from '../../../../../../util/test/initial-root-state';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import type { OrderBookData } from '../../../hooks/stream/usePerpsLiveOrderBook';
import { playSelection } from '../../../../../../util/haptics';

const mockUsePerpsLiveOrderBook = jest.fn();
const mockReconnect = jest.fn();
const mockSaveGrouping = jest.fn();
const mockSavedGroupingBySymbol: Record<string, number | undefined> = {};
const mockSetOrderBookPosition = jest.fn();
let mockOrderBookPosition: 'left' | 'right' = 'right';

jest.mock('../../../../../../util/haptics');

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    useReducedMotion: jest.fn(() => false),
    withTiming: jest.fn(actual.withTiming),
  };
});
const mockUseReducedMotion = jest.mocked(useReducedMotion);
const mockWithTiming = jest.mocked(withTiming);

jest.mock('../../../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
const mockUseNetworkTier = jest.mocked(useNetworkTier);

jest.mock('../../../../../../util/deviceCapability', () => ({
  ...jest.requireActual('../../../../../../util/deviceCapability'),
  getHardwareTier: jest.fn(),
}));
const mockGetHardwareTier = jest.mocked(getHardwareTier);

jest.mock('../../../hooks/stream/usePerpsLiveOrderBook', () => ({
  usePerpsLiveOrderBook: (params: { symbol: string }) => {
    const result = mockUsePerpsLiveOrderBook(params);
    return {
      ...result,
      dataSymbol: result.dataSymbol ?? params.symbol,
    };
  },
}));

jest.mock('../../../hooks/usePerpsOrderBookGrouping', () => ({
  usePerpsOrderBookGrouping: (symbol: string) => ({
    savedGrouping: mockSavedGroupingBySymbol[symbol],
    saveGrouping: mockSaveGrouping,
  }),
}));

// Persistence through to `setProLayoutPreferences` is covered by
// usePerpsProOrderBookPosition.test.ts; here only the panel wiring matters.
jest.mock('../../../hooks/usePerpsProOrderBookPosition', () => ({
  usePerpsProOrderBookPosition: () => ({
    orderBookPosition: mockOrderBookPosition,
    setOrderBookPosition: mockSetOrderBookPosition,
  }),
}));

const mockSetOrderBookPreferences = jest.fn();
let mockOrderBookMetric: 'size' | 'total' = 'total';
jest.mock('../../../hooks/usePerpsOrderBookPreferences', () => ({
  usePerpsOrderBookPreferences: () => ({
    preferences: { currency: 'usd', metric: mockOrderBookMetric },
    setOrderBookPreferences: mockSetOrderBookPreferences,
  }),
}));

const mockSetSizeOnClickPreference = jest.fn();
let mockSizeOnClickPreference = false;
jest.mock('../../../utils/perpsOrderBookSizeOnClickStorage', () => ({
  getPerpsOrderBookSizeOnClickPreference: () => mockSizeOnClickPreference,
  setPerpsOrderBookSizeOnClickPreference: (sizeOnClick: boolean) =>
    mockSetSizeOnClickPreference(sizeOnClick),
}));

const mockOrderBook: OrderBookData = {
  bids: [
    {
      price: '50000',
      size: '1.5',
      total: '1.5',
      notional: '75000',
      totalNotional: '75000',
    },
    {
      price: '49900',
      size: '2.0',
      total: '3.5',
      notional: '99800',
      totalNotional: '174800',
    },
  ],
  asks: [
    {
      price: '50100',
      size: '1.2',
      total: '1.2',
      notional: '60120',
      totalNotional: '60120',
    },
    {
      price: '50200',
      size: '1.8',
      total: '3.0',
      notional: '90360',
      totalNotional: '150480',
    },
  ],
  spread: '100',
  spreadPercentage: '0.2',
  midPrice: '50050',
  // Fixed epoch (2023-11-14T22:13:20.000Z) — no test asserts on this value,
  // but a pinned constant keeps the fixture deterministic across runs.
  lastUpdated: 1700000000000,
  maxTotal: '3.5',
};

/**
 * kPEPE-shaped book (TAT-3713): a sub-cent mid whose ladder prices need all six
 * decimals to stay distinguishable at the 1e-6 grouping step.
 */
const subCentOrderBook: OrderBookData = {
  bids: [
    {
      price: '0.002651',
      size: '1500000',
      total: '1500000',
      notional: '3976.5',
      totalNotional: '3976.5',
    },
    {
      price: '0.002650',
      size: '2000000',
      total: '3500000',
      notional: '5300',
      totalNotional: '9276.5',
    },
  ],
  asks: [
    {
      price: '0.002653',
      size: '1200000',
      total: '1200000',
      notional: '3183.6',
      totalNotional: '3183.6',
    },
    {
      price: '0.002654',
      size: '1800000',
      total: '3000000',
      notional: '4777.2',
      totalNotional: '7960.8',
    },
  ],
  spread: '0.000002',
  spreadPercentage: '0.075',
  midPrice: '0.002652',
  lastUpdated: 1700000000000,
  maxTotal: '3500000',
};

describe('PerpsProOrderBookPanel', () => {
  const testID = PerpsProMarketViewSelectorsIDs.ORDER_BOOK_PANEL;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseReducedMotion.mockReturnValue(false);
    mockUseNetworkTier.mockReturnValue('WIFI');
    mockGetHardwareTier.mockReturnValue(null);
    mockOrderBookPosition = 'right';
    mockOrderBookMetric = 'total';
    mockSizeOnClickPreference = false;
    Object.keys(mockSavedGroupingBySymbol).forEach((key) => {
      delete mockSavedGroupingBySymbol[key];
    });
    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => {
        if (params.channel === 'orderBookAggregated') {
          return {
            orderBook: mockOrderBook,
            isLoading: false,
            error: null,
            connectionStatus: 'connected',
            reconnect: mockReconnect,
          };
        }
        return {
          orderBook: mockOrderBook,
          isLoading: false,
          error: null,
          connectionStatus: 'connected',
          reconnect: mockReconnect,
        };
      },
    );
  });

  it('subscribes to both raw and aggregated order-book channels', () => {
    renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    const channels = mockUsePerpsLiveOrderBook.mock.calls.map(
      (call) => call[0].channel ?? 'orderBook',
    );
    expect(channels).toContain('orderBook');
    expect(channels).toContain('orderBookAggregated');
  });

  it('subscribes both order-book channels to the market venue', () => {
    renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        providerId="lighter"
        marketPrice={50000}
      />,
      { state: { engine: { backgroundState } } },
    );

    const venues = mockUsePerpsLiveOrderBook.mock.calls.map(
      (call) => call[0].providerId,
    );
    expect(venues.length).toBeGreaterThan(0);
    expect(venues.every((venue) => venue === 'lighter')).toBe(true);
  });

  it('renders ask and bid ladder rows with a spread', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(testID)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-ask-row-0`)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-bid-row-0`)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-spread`)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-ratio`)).toBeOnTheScreen();
  });

  describe('ladder depth', () => {
    const buildDeepLevels = (
      side: 'bid' | 'ask',
      count: number,
    ): OrderBookData['bids'] => {
      const step = side === 'bid' ? -1 : 1;
      return Array.from({ length: count }, (_, index) => ({
        price: String(50000 + step * (index + 1)),
        size: '1',
        total: String(index + 1),
        notional: '50000',
        totalNotional: String(50000 * (index + 1)),
      }));
    };

    // Raw levels one tick (1) apart; Lighter serves as many as `levels` asks
    // for, then the panel groups them client-side.
    const deepOrderBook: OrderBookData = {
      ...mockOrderBook,
      bids: buildDeepLevels('bid', 20),
      asks: buildDeepLevels('ask', 20),
      midPrice: '50000',
    };

    beforeEach(() => {
      mockUsePerpsLiveOrderBook.mockImplementation(
        (params: { levels?: number }) => ({
          orderBook: {
            ...deepOrderBook,
            bids: deepOrderBook.bids.slice(0, params.levels),
            asks: deepOrderBook.asks.slice(0, params.levels),
          },
          isLoading: false,
          error: null,
          connectionStatus: 'connected',
          reconnect: mockReconnect,
        }),
      );
    });

    it('renders at most five rows per side for a deep venue book', () => {
      mockSavedGroupingBySymbol.BTC = 1;

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          providerId="lighter"
          marketPrice={50000}
        />,
        { state: { engine: { backgroundState } } },
      );

      expect(getByTestId(`${testID}-ask-row-4`)).toBeOnTheScreen();
      expect(getByTestId(`${testID}-bid-row-4`)).toBeOnTheScreen();
      expect(queryByTestId(`${testID}-ask-row-5`)).not.toBeOnTheScreen();
      expect(queryByTestId(`${testID}-bid-row-5`)).not.toBeOnTheScreen();
    });

    it('still fills five rows per side when grouping merges raw levels', () => {
      // Grouping by 2 merges every two raw levels, so filling five rows
      // needs more than five raw levels from the venue.
      mockSavedGroupingBySymbol.BTC = 2;

      const { getByTestId, queryByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          providerId="lighter"
          marketPrice={50000}
        />,
        { state: { engine: { backgroundState } } },
      );

      expect(getByTestId(`${testID}-ask-row-4`)).toBeOnTheScreen();
      expect(getByTestId(`${testID}-bid-row-4`)).toBeOnTheScreen();
      expect(queryByTestId(`${testID}-ask-row-5`)).not.toBeOnTheScreen();
      expect(queryByTestId(`${testID}-bid-row-5`)).not.toBeOnTheScreen();
    });
  });

  it('hides a prior-symbol raw spread beside the current ladder', () => {
    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => ({
        orderBook: mockOrderBook,
        dataSymbol: params.channel === 'orderBookAggregated' ? 'BTC' : 'ETH',
        isLoading: false,
        error: null,
        connectionStatus: 'connected',
        reconnect: mockReconnect,
      }),
    );

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-ask-row-0`)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-bid-row-0`)).toBeOnTheScreen();
    expect(
      within(getByTestId(`${testID}-spread`)).queryByText('$100 (0.2%)'),
    ).not.toBeOnTheScreen();
  });

  it('shows a reconnect affordance when the aggregated stream errors', () => {
    const onResolvedStateChange = jest.fn();
    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => {
        if (params.channel === 'orderBookAggregated') {
          return {
            orderBook: null,
            isLoading: false,
            error: null,
            connectionStatus: 'error',
            reconnect: mockReconnect,
          };
        }
        return {
          orderBook: mockOrderBook,
          isLoading: false,
          error: null,
          connectionStatus: 'connected',
          reconnect: mockReconnect,
        };
      },
    );

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        onResolvedStateChange={onResolvedStateChange}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-connection-error`)).toBeOnTheScreen();
    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'error');
    fireEvent.press(getByTestId(`${testID}-reconnect`));
    expect(mockReconnect).toHaveBeenCalledTimes(1);
  });

  it('hides the buy/sell view-toggle button (ladder only shows ~5 rows/side today)', () => {
    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    expect(queryByTestId(`${testID}-view-toggle`)).not.toBeOnTheScreen();
    // Both sides still render by default with the toggle hidden.
    expect(getByTestId(`${testID}-ask-row-0`)).toBeOnTheScreen();
    expect(getByTestId(`${testID}-bid-row-0`)).toBeOnTheScreen();
  });

  it('shows a ladder skeleton while the aggregated book is loading', () => {
    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => {
        if (params.channel === 'orderBookAggregated') {
          return {
            orderBook: null,
            isLoading: true,
            error: null,
            connectionStatus: 'connecting',
            reconnect: mockReconnect,
          };
        }
        return {
          orderBook: null,
          isLoading: true,
          error: null,
          connectionStatus: 'connected',
          reconnect: mockReconnect,
        };
      },
    );

    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-skeleton`)).toBeOnTheScreen();
    expect(queryByTestId(`${testID}-ask-row-0`)).not.toBeOnTheScreen();
    expect(queryByTestId(`${testID}-reconnect`)).not.toBeOnTheScreen();
  });

  it('keeps readiness loading while the book belongs to the prior symbol', () => {
    const onResolvedStateChange = jest.fn();
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: mockOrderBook,
      dataSymbol: 'ETH',
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        onResolvedStateChange={onResolvedStateChange}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-skeleton`)).toBeOnTheScreen();
    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'loading');
  });

  it('waits for a new aggregated delivery after the market context changes', () => {
    const onResolvedStateChange = jest.fn();
    let aggregatedOrderBook = mockOrderBook;
    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => ({
        orderBook:
          params.channel === 'orderBookAggregated'
            ? aggregatedOrderBook
            : mockOrderBook,
        dataSymbol: 'BTC',
        isLoading: false,
        error: null,
        connectionStatus: 'connected',
        reconnect: mockReconnect,
      }),
    );

    const view = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        marketContextKey="generation-1"
        onResolvedStateChange={onResolvedStateChange}
      />,
      { state: { engine: { backgroundState } } },
    );
    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'content');

    view.rerender(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        marketContextKey="generation-2"
        onResolvedStateChange={onResolvedStateChange}
      />,
    );
    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'loading');

    aggregatedOrderBook = { ...mockOrderBook, lastUpdated: 1700000000001 };
    view.rerender(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        marketContextKey="generation-2"
        onResolvedStateChange={onResolvedStateChange}
      />,
    );
    expect(onResolvedStateChange).toHaveBeenLastCalledWith('BTC', 'content');
  });

  it('disables both order-book sockets until the market context is ready', () => {
    const view = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        isMarketContextReady={false}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(mockUsePerpsLiveOrderBook).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ enabled: false }),
    );
    expect(mockUsePerpsLiveOrderBook).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ enabled: false }),
    );
    expect(view.getByTestId(`${testID}-skeleton`)).toBeOnTheScreen();

    mockUsePerpsLiveOrderBook.mockClear();
    view.rerender(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        isMarketContextReady
      />,
    );

    expect(mockUsePerpsLiveOrderBook).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ enabled: true }),
    );
    expect(mockUsePerpsLiveOrderBook).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ enabled: true }),
    );
  });

  it('makes ladder rows interactive and reports the tapped price via onSelectPrice', () => {
    const onSelectPrice = jest.fn();
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        onSelectPrice={onSelectPrice}
      />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-bid-row-0`));
    expect(onSelectPrice).toHaveBeenCalledWith('50000');
    expect(playSelection).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId(`${testID}-ask-row-0`));
    // Asks render farthest-to-closest, so ask-row-0 is the deepest ask (50200).
    expect(onSelectPrice).toHaveBeenLastCalledWith('50200');
    expect(playSelection).toHaveBeenCalledTimes(2);
  });

  it('reports the price the tapped row displays, not the venue level behind it', () => {
    // Hyperliquid returns BTC levels as "64120.0". The ladder renders them
    // without that decimal — and so does the market price — so tapping
    // "$64,120" must not fill a price the user never saw.
    const trailingDecimalBook: OrderBookData = {
      ...mockOrderBook,
      bids: [{ ...mockOrderBook.bids[0], price: '64120.0' }],
      asks: [{ ...mockOrderBook.asks[0], price: '64130.0' }],
      midPrice: '64125.0',
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: trailingDecimalBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));
    const onSelectPrice = jest.fn();
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={64125}
        szDecimals={5}
        onSelectPrice={onSelectPrice}
      />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-bid-row-0`));
    expect(onSelectPrice).toHaveBeenCalledWith('64120');

    fireEvent.press(getByTestId(`${testID}-ask-row-0`));
    expect(onSelectPrice).toHaveBeenLastCalledWith('64130');
  });

  describe('size on click', () => {
    it('reports only the price while the setting is off', () => {
      const onSelectPrice = jest.fn();
      const { getByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          marketPrice={50000}
          onSelectPrice={onSelectPrice}
        />,
        { state: { engine: { backgroundState } } },
      );

      fireEvent.press(getByTestId(`${testID}-bid-row-0`));

      expect(onSelectPrice.mock.calls).toEqual([['50000']]);
    });

    it('reports the tapped row size when the setting was saved on', () => {
      mockSizeOnClickPreference = true;
      const onSelectPrice = jest.fn();
      const { getByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          marketPrice={50000}
          onSelectPrice={onSelectPrice}
        />,
        { state: { engine: { backgroundState } } },
      );

      fireEvent.press(getByTestId(`${testID}-bid-row-0`));

      expect(onSelectPrice).toHaveBeenCalledWith('50000', '1.5');

      fireEvent.press(getByTestId(`${testID}-ask-row-0`));

      expect(onSelectPrice).toHaveBeenLastCalledWith('50200', '1.8');
    });

    it('seeds the settings switch with the saved setting', () => {
      mockSizeOnClickPreference = true;
      const { getByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
        { state: { engine: { backgroundState } } },
      );

      fireEvent.press(getByTestId(`${testID}-grouping-trigger`));

      expect(
        within(
          getByTestId(
            PerpsProMarketViewSelectorsIDs.ORDER_BOOK_SIZE_ON_CLICK_SWITCH,
          ),
        ).getByRole('switch'),
      ).toHaveProp('value', true);
    });

    it('persists the setting on save and fills size on the next tap', () => {
      const onSelectPrice = jest.fn();
      const { getByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          marketPrice={50000}
          onSelectPrice={onSelectPrice}
        />,
        { state: { engine: { backgroundState } } },
      );

      fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
      fireEvent(
        getByTestId(
          PerpsProMarketViewSelectorsIDs.ORDER_BOOK_SIZE_ON_CLICK_SWITCH,
        ),
        'valueChange',
        true,
      );
      fireEvent.press(getByTestId(`${testID}-config-sheet-apply`));
      fireEvent.press(getByTestId(`${testID}-bid-row-0`));

      expect(mockSetSizeOnClickPreference).toHaveBeenCalledWith(true);
      expect(onSelectPrice).toHaveBeenCalledWith('50000', '1.5');
    });

    it('leaves the setting untouched when the sheet is dismissed', () => {
      const onSelectPrice = jest.fn();
      const { getByTestId } = renderWithProvider(
        <PerpsProOrderBookPanel
          symbol="BTC"
          marketPrice={50000}
          onSelectPrice={onSelectPrice}
        />,
        { state: { engine: { backgroundState } } },
      );

      fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
      fireEvent(
        getByTestId(
          PerpsProMarketViewSelectorsIDs.ORDER_BOOK_SIZE_ON_CLICK_SWITCH,
        ),
        'valueChange',
        true,
      );
      fireEvent.press(getByTestId(`${testID}-config-sheet-close`));
      fireEvent.press(getByTestId(`${testID}-bid-row-0`));

      expect(mockSetSizeOnClickPreference).not.toHaveBeenCalled();
      expect(onSelectPrice.mock.calls).toEqual([['50000']]);
    });
  });

  it('renders static, non-interactive rows when onSelectPrice is omitted', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-bid-row-0`)).not.toHaveProp(
      'accessibilityRole',
      'button',
    );
  });

  it('invokes onCollapse when the collapse button is pressed', () => {
    const onCollapse = jest.fn();
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        onCollapse={onCollapse}
      />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(
      getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLLAPSE_BUTTON),
    );
    expect(onCollapse).toHaveBeenCalledTimes(1);
    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('plays selection when the settings icon opens the config sheet', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));

    expect(playSelection).toHaveBeenCalledTimes(1);
  });

  it('positions collapse at the leading edge and settings at the trailing edge', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={50000}
        onCollapse={jest.fn()}
      />,
      { state: { engine: { backgroundState } } },
    );

    const header = getByTestId(`${testID}-header`);
    const leading = getByTestId(`${testID}-header-leading`);
    const trailing = getByTestId(`${testID}-header-trailing`);

    expect(header).toHaveStyle({
      flexDirection: 'row',
      justifyContent: 'space-between',
    });
    expect(
      within(leading).getByTestId(
        PerpsProMarketViewSelectorsIDs.ORDER_BOOK_COLLAPSE_BUTTON,
      ),
    ).toBeOnTheScreen();
    expect(
      within(trailing).getByTestId(`${testID}-grouping-trigger`),
    ).toBeOnTheScreen();
  });

  it('opens settings and saves currency, metric, and grouping', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-currency-base`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-metric-size`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-grouping-100`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-apply`));

    expect(mockSaveGrouping).toHaveBeenCalledWith(100);
  });

  it('offers no grouping ladder while the mid price is unknown', () => {
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: { ...mockOrderBook, midPrice: '' },
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));
    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));

    // No ladder derived from a 0 mid (the 0.01 / 0.1 / 1 fallback).
    expect(
      queryByTestId(`${testID}-config-sheet-grouping-0.01`),
    ).not.toBeOnTheScreen();
    expect(
      queryByTestId(`${testID}-config-sheet-grouping-1`),
    ).not.toBeOnTheScreen();
  });

  it('persists the chosen order book side on save', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-layout-right`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-apply`));

    expect(mockSetOrderBookPosition).toHaveBeenCalledWith('right');
  });

  it('leaves the order book side untouched when the sheet is dismissed', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-layout-right`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-close`));

    expect(mockSetOrderBookPosition).not.toHaveBeenCalled();
  });

  it('seeds the sheet with the persisted order book side', () => {
    mockOrderBookPosition = 'right';
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));

    expect(getByTestId(`${testID}-config-sheet-layout-right`)).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(getByTestId(`${testID}-config-sheet-layout-left`)).toHaveProp(
      'accessibilityState',
      { selected: false },
    );
  });

  it('mirrors the column headers when the book is pinned left', () => {
    mockOrderBookPosition = 'left';
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    // Value leads and price trails, mirroring the ladder rows below.
    const headerOrder = getByTestId(`${testID}-column-headers`).children.map(
      (child) => (typeof child === 'string' ? child : child.props.testID),
    );

    expect(headerOrder).toEqual([
      `${testID}-column-header-value`,
      `${testID}-column-header-price`,
    ]);
  });

  it('keeps the default column header order when the book is pinned right', () => {
    mockOrderBookPosition = 'right';
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    const headerOrder = getByTestId(`${testID}-column-headers`).children.map(
      (child) => (typeof child === 'string' ? child : child.props.testID),
    );

    expect(headerOrder).toEqual([
      `${testID}-column-header-price`,
      `${testID}-column-header-value`,
    ]);
  });

  // Header order and row order come from separate derivations of the same
  // condition, so the ladder itself needs its own assertions.
  const getLadderRowOrder = (
    view: ReturnType<typeof renderWithProvider>,
    rowTestID: string,
  ) =>
    within(view.getByTestId(rowTestID))
      .getAllByTestId(/-(price|value)$/)
      .map((cell) => cell.props.testID);

  const getDepthBarAnchor = (
    view: ReturnType<typeof renderWithProvider>,
    rowTestID: string,
  ) => {
    // Bars span the row and scale from the pinned edge.
    const { transformOrigin } = StyleSheet.flatten(
      view.getByTestId(`${rowTestID}-depth-bar`).props.style,
    );

    return transformOrigin;
  };

  const renderLadder = (position: 'left' | 'right') => {
    mockOrderBookPosition = position;

    return renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );
  };

  // Row order and depth-bar anchor are separate expressions, so they get
  // separate cases — one regressing must not hide behind the other passing.
  it('mirrors the ladder row columns when the book is pinned left', () => {
    const view = renderLadder('left');

    // Value leads and price trails on both halves of the ladder.
    expect(getLadderRowOrder(view, `${testID}-ask-row-0`)).toEqual([
      `${testID}-ask-row-0-value`,
      `${testID}-ask-row-0-price`,
    ]);
    expect(getLadderRowOrder(view, `${testID}-bid-row-0`)).toEqual([
      `${testID}-bid-row-0-value`,
      `${testID}-bid-row-0-price`,
    ]);
  });

  it('keeps the default ladder row columns when the book is pinned right', () => {
    const view = renderLadder('right');

    expect(getLadderRowOrder(view, `${testID}-ask-row-0`)).toEqual([
      `${testID}-ask-row-0-price`,
      `${testID}-ask-row-0-value`,
    ]);
    expect(getLadderRowOrder(view, `${testID}-bid-row-0`)).toEqual([
      `${testID}-bid-row-0-price`,
      `${testID}-bid-row-0-value`,
    ]);
  });

  it('grows the depth bars from the left edge when the book is pinned left', () => {
    const view = renderLadder('left');

    expect(getDepthBarAnchor(view, `${testID}-ask-row-0`)).toBe('left');
    expect(getDepthBarAnchor(view, `${testID}-bid-row-0`)).toBe('left');
  });

  it('grows the depth bars from the right edge when the book is pinned right', () => {
    const view = renderLadder('right');

    expect(getDepthBarAnchor(view, `${testID}-ask-row-0`)).toBe('right');
    expect(getDepthBarAnchor(view, `${testID}-bid-row-0`)).toBe('right');
  });

  // The bar's share of the row: its horizontal scale.
  const getDepthBarWidth = (
    view: ReturnType<typeof renderWithProvider>,
    rowTestID: string,
  ): number | undefined => {
    const { transform } = StyleSheet.flatten(
      view.getByTestId(`${rowTestID}-depth-bar`).props.style,
    );
    const scale = Array.isArray(transform)
      ? transform.find(
          (entry): entry is { scaleX: number } =>
            typeof entry === 'object' && entry !== null && 'scaleX' in entry,
        )
      : undefined;
    return scale?.scaleX;
  };

  // TAT-3966: the bar has to measure whatever the value column is showing.
  // The ask rows are the ones that can tell the two apart. Asks render
  // reversed, so ask-row-0 is the fixture's deeper ask (size 1.8, total 3.0)
  // and ask-row-1 the shallower one (size 1.2, total 1.2). Both differ under
  // the two numerators, so swapping either the numerator or the denominator
  // moves these numbers. The bid rows cannot: bid-0 has size === total, and
  // bid-1 is 100% either way.
  it('sizes the depth bar from the cumulative total when listing by total', () => {
    mockOrderBookMetric = 'total';
    const view = renderLadder('right');

    // Cumulative totals 3.0 and 1.2 against the ladder's 3.5 maximum total.
    expect(getDepthBarWidth(view, `${testID}-ask-row-0`)).toBeCloseTo(
      3.0 / 3.5,
    );
    expect(getDepthBarWidth(view, `${testID}-ask-row-1`)).toBeCloseTo(
      1.2 / 3.5,
    );
  });

  it('sizes the depth bar from the level size when listing by size', () => {
    mockOrderBookMetric = 'size';
    const view = renderLadder('right');

    // Own sizes 1.8 and 1.2 against the largest single size, 2.0 — not the
    // 3.0/3.5 and 1.2/3.5 their cumulative totals would give.
    expect(getDepthBarWidth(view, `${testID}-ask-row-0`)).toBeCloseTo(
      1.8 / 2.0,
    );
    expect(getDepthBarWidth(view, `${testID}-ask-row-1`)).toBeCloseTo(
      1.2 / 2.0,
    );
  });

  it('draws different bars for the same level in each listing mode', () => {
    mockOrderBookMetric = 'total';
    const byTotal = getDepthBarWidth(
      renderLadder('right'),
      `${testID}-ask-row-0`,
    );

    mockOrderBookMetric = 'size';
    const bySize = getDepthBarWidth(
      renderLadder('right'),
      `${testID}-ask-row-0`,
    );

    expect(bySize).not.toBe(byTotal);
  });

  it('animates depth bar changes when Reduce Motion is off', () => {
    const timing = jest.spyOn(Animated, 'timing');

    renderLadder('right');

    expect(timing).toHaveBeenCalled();
    expect(
      timing.mock.calls.every(([, config]) => (config.duration ?? 0) > 0),
    ).toBe(true);
    timing.mockRestore();
  });

  it('animates depth bars on the native driver and stops each animation on cleanup', () => {
    const stop = jest.fn();
    const timing = jest.spyOn(Animated, 'timing').mockImplementation(() => ({
      start: jest.fn(),
      stop,
      reset: jest.fn(),
    }));

    const view = renderLadder('right');
    const started = timing.mock.calls.length;

    expect(started).toBeGreaterThan(0);
    expect(
      timing.mock.calls.every(([, config]) => config.useNativeDriver),
    ).toBe(true);
    expect(stop).not.toHaveBeenCalled();

    // A new depth target stops the running animation before starting the next.
    const deeperBook: OrderBookData = {
      ...mockOrderBook,
      bids: [{ ...mockOrderBook.bids[0], total: '0.5' }, mockOrderBook.bids[1]],
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: deeperBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));
    view.rerender(<PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />);
    const retargeted = timing.mock.calls.length - started;

    expect(retargeted).toBeGreaterThan(0);
    expect(stop).toHaveBeenCalledTimes(retargeted);

    view.unmount();

    expect(stop).toHaveBeenCalledTimes(timing.mock.calls.length);
    timing.mockRestore();
  });

  it('creates each depth bar animated value once across live ticks', () => {
    const OriginalValue = Animated.Value;
    const created = jest
      .spyOn(Animated, 'Value')
      .mockImplementation((value: number) => new OriginalValue(value));

    const view = renderLadder('right');
    const initial = created.mock.calls.length;
    const deeperBook: OrderBookData = {
      ...mockOrderBook,
      bids: [{ ...mockOrderBook.bids[0], total: '0.5' }, mockOrderBook.bids[1]],
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: deeperBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));
    view.rerender(<PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />);

    expect(initial).toBeGreaterThan(0);
    expect(created).toHaveBeenCalledTimes(initial);
    created.mockRestore();
  });

  it('snaps depth bars while the device is offline', () => {
    mockUseNetworkTier.mockReturnValue('NONE');
    const timing = jest.spyOn(Animated, 'timing');

    renderLadder('right');

    expect(timing).toHaveBeenCalled();
    expect(timing.mock.calls.every(([, config]) => config.duration === 0)).toBe(
      true,
    );
    timing.mockRestore();
  });

  it.each([
    ['snaps', 'LOW', 'SLOW_CELLULAR', 0],
    ['animates', 'LOW', 'WIFI', AnimationDuration.Fast],
    ['animates', 'HIGH', 'SLOW_CELLULAR', AnimationDuration.Fast],
    ['snaps', 'HIGH', 'NONE', 0],
  ] as const)(
    '%s the depth ratio bars on %s hardware with a %s network',
    (_, hardwareTier, networkTier, duration) => {
      mockGetHardwareTier.mockReturnValue(hardwareTier);
      mockUseNetworkTier.mockReturnValue(networkTier);

      renderLadder('right');

      expect(mockWithTiming.mock.calls).toEqual([
        [54, { duration }],
        [46, { duration }],
      ]);
    },
  );

  it('snaps depth bars when Reduce Motion is on', () => {
    mockUseReducedMotion.mockReturnValue(true);
    const timing = jest.spyOn(Animated, 'timing');

    renderLadder('right');

    expect(timing).toHaveBeenCalled();
    expect(timing.mock.calls.every(([, config]) => config.duration === 0)).toBe(
      true,
    );
    timing.mockRestore();
  });

  it('shows the spread value alone, keeping the label for screen readers', () => {
    const { getByTestId, queryByText } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    const spreadRow = getByTestId(`${testID}-spread`);

    expect(spreadRow).toHaveTextContent('$100 (0.2%)');
    expect(queryByText('Spread')).not.toBeOnTheScreen();
    expect(
      within(spreadRow).getByLabelText('Spread $100 (0.2%)'),
    ).toBeOnTheScreen();
  });

  it('shows the depth ratio as +/- percentages, keeping buy/sell for screen readers', () => {
    const { getByTestId, queryByText } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    const buySide = getByTestId(`${testID}-buy-percent`);
    const sellSide = getByTestId(`${testID}-sell-percent`);

    expect(buySide).toHaveTextContent('54%');
    expect(sellSide).toHaveTextContent('46%');
    expect(queryByText(/Buy: /u)).not.toBeOnTheScreen();
    expect(queryByText(/Sell: /u)).not.toBeOnTheScreen();
    expect(buySide).toHaveProp('accessibilityLabel', 'Buy: 54%');
    expect(sellSide).toHaveProp('accessibilityLabel', 'Sell: 46%');
  });

  it('abbreviates large size values instead of printing every digit', () => {
    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    // totalNotional 174800 for the deepest bid.
    expect(getByTestId(`${testID}-bid-row-1-value`)).toHaveTextContent(
      '$174.8K',
    );
  });

  it('abbreviates ladder prices to the scale the grouping makes redundant', () => {
    // Grouping by 1,000 fixes the last three digits, so "$69,000" spent three
    // characters per row on padding that never changes.
    mockSavedGroupingBySymbol.BTC = 1000;

    const btcOrderBook: OrderBookData = {
      ...mockOrderBook,
      midPrice: '64500',
      bids: [
        { ...mockOrderBook.bids[0], price: '64000' },
        { ...mockOrderBook.bids[1], price: '63000' },
      ],
      asks: [
        { ...mockOrderBook.asks[0], price: '65000' },
        { ...mockOrderBook.asks[1], price: '66000' },
      ],
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: btcOrderBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={64500}
        szDecimals={5}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-bid-row-0-price`)).toHaveTextContent('$64K');
    expect(getByTestId(`${testID}-bid-row-1-price`)).toHaveTextContent('$63K');
    expect(getByTestId(`${testID}-ask-row-0-price`)).toHaveTextContent('$66K');
  });

  it('keeps the grouping step visible when it needs decimals to survive', () => {
    // BTC's default grouping of 10 is the Figma reference ladder: "$61.47K".
    const btcOrderBook: OrderBookData = {
      ...mockOrderBook,
      midPrice: '61470',
      bids: [
        { ...mockOrderBook.bids[0], price: '61470' },
        { ...mockOrderBook.bids[1], price: '61460' },
      ],
      asks: [
        { ...mockOrderBook.asks[0], price: '61480' },
        { ...mockOrderBook.asks[1], price: '61490' },
      ],
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: btcOrderBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="BTC"
        marketPrice={61470}
        szDecimals={5}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-bid-row-0-price`)).toHaveTextContent(
      '$61.47K',
    );
    expect(getByTestId(`${testID}-bid-row-1-price`)).toHaveTextContent(
      '$61.46K',
    );
  });

  it('renders every low-priced level at one precision so none collapse', () => {
    // PUMP-style ladder: magnitude formatting stripped trailing zeros, so
    // "0.0021" rendered two digits shorter than its neighbours.
    const pumpOrderBook: OrderBookData = {
      ...mockOrderBook,
      midPrice: '0.0021',
      bids: [
        { ...mockOrderBook.bids[0], price: '0.002099' },
        { ...mockOrderBook.bids[1], price: '0.0021' },
      ],
      asks: [
        { ...mockOrderBook.asks[0], price: '0.002101' },
        { ...mockOrderBook.asks[1], price: '0.002102' },
      ],
    };
    mockUsePerpsLiveOrderBook.mockImplementation(() => ({
      orderBook: pumpOrderBook,
      isLoading: false,
      error: null,
      connectionStatus: 'connected',
      reconnect: mockReconnect,
    }));

    const { getByTestId } = renderWithProvider(
      <PerpsProOrderBookPanel
        symbol="PUMP"
        marketPrice={0.0021}
        szDecimals={0}
      />,
      { state: { engine: { backgroundState } } },
    );

    expect(getByTestId(`${testID}-bid-row-0-price`)).toHaveTextContent(
      '$0.002099',
    );
    expect(getByTestId(`${testID}-bid-row-1-price`)).toHaveTextContent(
      '$0.002100',
    );
  });

  it('resets grouping to the new market preference when symbol changes', () => {
    mockSavedGroupingBySymbol.ETH = 1;

    const ethOrderBook: OrderBookData = {
      ...mockOrderBook,
      midPrice: '3000',
      bids: [{ ...mockOrderBook.bids[0], price: '2990' }],
      asks: [{ ...mockOrderBook.asks[0], price: '3010' }],
      spread: '20',
      spreadPercentage: '0.67',
    };

    const { getByTestId, rerender } = renderWithProvider(
      <PerpsProOrderBookPanel symbol="BTC" marketPrice={50000} />,
      { state: { engine: { backgroundState } } },
    );

    fireEvent.press(getByTestId(`${testID}-grouping-trigger`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-grouping-100`));
    fireEvent.press(getByTestId(`${testID}-config-sheet-apply`));

    mockUsePerpsLiveOrderBook.mockImplementation(
      (params: { channel?: string }) => {
        if (params.channel === 'orderBookAggregated') {
          return {
            orderBook: ethOrderBook,
            isLoading: false,
            error: null,
            connectionStatus: 'connected',
            reconnect: mockReconnect,
          };
        }
        return {
          orderBook: ethOrderBook,
          isLoading: false,
          error: null,
          connectionStatus: 'connected',
          reconnect: mockReconnect,
        };
      },
    );

    rerender(<PerpsProOrderBookPanel symbol="ETH" marketPrice={3000} />);

    const aggregatedCalls = mockUsePerpsLiveOrderBook.mock.calls.filter(
      (call) => call[0].channel === 'orderBookAggregated',
    );
    const lastAggregatedCall = aggregatedCalls[aggregatedCalls.length - 1][0];

    // ETH @ $3k with saved grouping 1 → nSigFigs 4. Stale BTC 100 would be 2.
    expect(lastAggregatedCall).toMatchObject({
      symbol: 'ETH',
      nSigFigs: 4,
    });
  });

  describe('sub-cent ladder prices (TAT-3713)', () => {
    const renderSubCentLadder = () => {
      mockUsePerpsLiveOrderBook.mockImplementation(() => ({
        orderBook: subCentOrderBook,
        isLoading: false,
        error: null,
        connectionStatus: 'connected',
        reconnect: mockReconnect,
      }));

      return renderWithProvider(
        <PerpsProOrderBookPanel symbol="kPEPE" marketPrice={0.002652} />,
        { state: { engine: { backgroundState } } },
      );
    };

    it('renders all six decimals of a ladder price on one line', () => {
      const { getByTestId } = renderSubCentLadder();

      const priceCell = getByTestId(`${testID}-bid-row-0-price`);

      expect(priceCell).toHaveTextContent('$0.002651');
      expect(priceCell).toHaveProp('numberOfLines', 1);
    });

    it('gives the price cell the width the value cell does not need', () => {
      const { getByTestId } = renderSubCentLadder();

      const priceStyle = StyleSheet.flatten(
        getByTestId(`${testID}-bid-row-0-price`).props.style,
      );
      const valueStyle = StyleSheet.flatten(
        getByTestId(`${testID}-bid-row-0-value`).props.style,
      );

      // An even split leaves each side 62px of the 132px order-book column,
      // which cuts a nine-character price down to "$0.0026…".
      expect(priceStyle).toMatchObject({ flexGrow: 1, flexBasis: '0%' });
      expect(valueStyle).toMatchObject({ flexShrink: 0 });
      expect(valueStyle.flexGrow).toBeUndefined();
    });

    it('gives the column headers the same width split as the rows', () => {
      const { getByTestId } = renderSubCentLadder();

      const headerValue = getByTestId(`${testID}-column-header-value`);
      const headerValueStyle = StyleSheet.flatten(headerValue.props.style);

      // Shorter "$" unit keeps "Total ($)" readable in the 132px column (TAT-3774).
      expect(headerValue).toHaveTextContent(
        `${strings('perps.order_book.total')} ($)`,
      );
      expect(headerValueStyle).toMatchObject({ flexShrink: 0 });
      expect(headerValueStyle.flexGrow).toBeUndefined();
    });
  });
});
