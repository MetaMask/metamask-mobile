import {
  NavigationProp,
  ParamListBase,
  RouteProp,
  StackActions,
  StackNavigationState,
  StackRouter,
} from '@react-navigation/native';
import { act, fireEvent, screen } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
import { strings } from '../../../../../../locales/i18n';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import { mockTheme } from '../../../../../util/theme';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  PredictOutcome,
  PredictPosition,
  PredictPositionStatus,
} from '../../types';
import { PredictNavigationParamList } from '../../types/navigation';
import PredictSellPreview from './PredictSellPreview';

import { POLYMARKET_PROVIDER_ID } from '../../providers/polymarket/constants';

jest.mock('../../selectors/featureFlags', () => {
  const feeCollection = {
    enabled: true,
    metamaskFee: 0.02,
    providerFee: 0.02,
  };

  return {
    ...jest.requireActual('../../selectors/featureFlags'),
    selectPredictFeeCollectionFlag: jest.fn(() => feeCollection),
  };
});

// Mock Engine for analytics tracking
jest.mock('../../../../../core/Engine', () => ({
  context: {
    PredictController: {
      trackPredictOrderEvent: jest.fn(),
    },
  },
}));

// Mock React Native Alert API
const mockAlert = jest.fn();
jest.spyOn(Alert, 'alert').mockImplementation(mockAlert);

// Mock navigation hooks
const mockGoBack = jest.fn();
const mockGetState = jest.fn();
const mockDispatch = jest.fn();
const mockUseNavigation = jest.fn();
const mockUseRoute = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockUseNavigation(),
  useRoute: () => mockUseRoute(),
}));

// Mock usePredictPlaceOrder hook - external API dependency
const mockPlaceOrder = jest.fn();
const mockReset = jest.fn();
let mockLoadingState = false;
let mockPlaceOrderResult: { success: boolean; response?: unknown } | null =
  null;
let mockPlaceOrderError: string | undefined;

interface PlaceOrderResult {
  success: boolean;
  txMeta: { id: string };
}

jest.mock('../../hooks/usePredictPlaceOrder', () => ({
  usePredictPlaceOrder: (options?: {
    onError?: (error: string) => void;
    onComplete?: (result: PlaceOrderResult) => void;
  }) => {
    const { onError, onComplete } = options || {};
    return {
      placeOrder: async (...args: unknown[]) => {
        mockLoadingState = true;
        try {
          const result = mockPlaceOrder(...args);
          mockLoadingState = false;
          if (onComplete && result) onComplete(result);
          return result;
        } catch (error) {
          mockLoadingState = false;
          if (onError && error instanceof Error) {
            onError(error.message);
          }
          throw error;
        }
      },
      isLoading: mockLoadingState,
      loading: mockLoadingState,
      result: mockPlaceOrderResult,
      error: mockPlaceOrderError,
      reset: mockReset,
      isOrderNotFilled: false,
      resetOrderNotFilled: jest.fn(),
    };
  },
}));

jest.mock('../../hooks/usePredictOrderRetry', () => ({
  usePredictOrderRetry: () => ({
    retrySheetRef: { current: null },
    retrySheetVariant: 'busy' as const,
    retryQuote: null,
    isRetrying: false,
    handleRetry: jest.fn(),
    handleRetryConfirm: jest.fn(),
  }),
}));

jest.mock('../../../shared/MembershipVipBadge/MembershipVipBadge', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return ({ hasProEntitlement }: { hasProEntitlement?: boolean }) =>
    hasProEntitlement
      ? ReactActual.createElement(
          Text,
          { testID: 'rewards-member-badge' },
          'Member',
        )
      : null;
});

jest.mock('../../hooks/usePredictRewards', () => ({
  usePredictRewards: jest.fn(() => ({
    shouldShowRewardsRow: false,
    accountOptedIn: false,
    rewardsAccountScope: null,
    estimatedPoints: null,
    isLoading: false,
    hasError: false,
  })),
}));

interface MockFees {
  metamaskFee: number;
  providerFee: number;
  marketFee: number;
  totalFee: number;
  totalFeePercentage: number;
  collector: string;
  executors: string[];
  permit2Enabled: boolean;
}

interface MockPreview {
  marketId: string;
  outcomeId: string;
  outcomeTokenId: string;
  timestamp: number;
  side: string;
  sharePrice: number;
  worstFillPrice?: number;
  maxAmountSpent: number;
  minAmountReceived: number;
  slippage: number;
  tickSize: number;
  minOrderSize: number;
  negRisk: boolean;
  fees?: MockFees;
  originalFees?: MockFees;
  feePolicy?: {
    builderCode: string;
  };
}

const mockFees: MockFees = {
  metamaskFee: 1.8,
  providerFee: 0.6,
  marketFee: 0.3,
  totalFee: 2.4,
  totalFeePercentage: 4,
  collector: '0xCollector',
  executors: [],
  permit2Enabled: false,
};

// Mock usePredictOrderPreview hook - external API dependency
let mockPreview: MockPreview | null = {
  marketId: 'market-1',
  outcomeId: 'outcome-456',
  outcomeTokenId: 'outcome-token-789',
  timestamp: Date.now(),
  side: 'SELL',
  sharePrice: 0.5,
  maxAmountSpent: 100,
  minAmountReceived: 60,
  slippage: 0.005,
  tickSize: 0.01,
  minOrderSize: 1,
  negRisk: false,
  fees: mockFees,
};
let mockPreviewError: string | null = null;
let mockIsCalculating = false;
// Cash Out re-fetches the book before submitting; resolves with the fresh preview.
const mockRefetchPreview = jest.fn();
jest.mock('../../hooks/usePredictOrderPreview', () => ({
  usePredictOrderPreview: () => ({
    preview: mockPreview,
    isCalculating: mockIsCalculating,
    isLoading: mockPreview === null && !mockPreviewError && mockIsCalculating,
    error: mockPreviewError,
    refetchPreview: mockRefetchPreview,
  }),
}));

const mockPosition: PredictPosition = {
  id: 'position-1',
  providerId: POLYMARKET_PROVIDER_ID,
  marketId: 'market-1',
  outcomeId: 'outcome-456',
  outcome: 'Yes',
  outcomeTokenId: 'outcome-token-789',
  title: 'Will Bitcoin reach $150,000?',
  icon: 'https://example.com/bitcoin.png',
  amount: 100,
  price: 0.5,
  status: PredictPositionStatus.OPEN,
  size: 50,
  outcomeIndex: 0,
  realizedPnl: 10,
  percentPnl: 20,
  cashPnl: 5,
  claimable: true,
  initialValue: 50,
  avgPrice: 0.5,
  currentValue: 60,
  endDate: '2024-12-31',
};

const mockOutcome: PredictOutcome = {
  id: 'outcome-123',
  providerId: POLYMARKET_PROVIDER_ID,
  marketId: 'market-123',
  title: 'Bitcoin Price Outcome',
  description: 'Outcome description',
  image: 'https://example.com/outcome.png',
  status: 'open',
  tokens: [
    {
      id: 'outcome-token-123',
      title: 'Yes',
      price: 0.5,
    },
  ],
  volume: 1000000,
  groupItemTitle: 'Bitcoin Price',
};

const mockMarket = {
  id: 'market-123',
  providerId: POLYMARKET_PROVIDER_ID,
  slug: 'bitcoin-price',
  title: 'Will Bitcoin reach $150,000?',
  description: 'Market description',
  image: 'https://example.com/market.png',
  status: 'open' as const,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  recurrence: 'none' as any,
  category: 'crypto' as const,
  tags: ['blockchain', 'cryptocurrency'],
  outcomes: [mockOutcome],
  liquidity: 1000000,
  volume: 1000000,
};

const mockRoute: RouteProp<PredictNavigationParamList, 'PredictSellPreview'> = {
  key: 'PredictSellPreview-key',
  name: 'PredictSellPreview',
  params: {
    market: mockMarket,
    position: mockPosition,
    outcome: mockOutcome,
  },
};

const mockNavigation: NavigationProp<PredictNavigationParamList> = {
  goBack: mockGoBack,
  dispatch: mockDispatch,
  navigate: jest.fn(),
  navigateDeprecated: jest.fn(),
  preload: jest.fn(),
  reset: jest.fn(),
  setParams: jest.fn(),
  replaceParams: jest.fn(),
  setOptions: jest.fn(),
  addListener: jest.fn(),
  removeListener: jest.fn(),
  canGoBack: jest.fn(),
  isFocused: jest.fn(),
  getParent: jest.fn(),
  getState: mockGetState,
  getId: jest.fn(),
};

const STACK_KEY = 'stack-key';

// The pop must target this route inside its own stack.
const expectedPop = {
  ...StackActions.pop(),
  source: mockRoute.key,
  target: STACK_KEY,
};

const initialState = {
  engine: {
    backgroundState,
  },
};

describe('PredictSellPreview', () => {
  beforeAll(() => {
    jest.useFakeTimers();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();

    // Reset mock values to defaults
    mockPreview = {
      marketId: 'market-1',
      outcomeId: 'outcome-456',
      outcomeTokenId: 'outcome-token-789',
      timestamp: Date.now(),
      side: 'SELL',
      sharePrice: 0.5,
      maxAmountSpent: 100,
      minAmountReceived: 60,
      slippage: 0.005,
      tickSize: 0.01,
      minOrderSize: 1,
      negRisk: false,
      fees: mockFees,
    };
    mockPreviewError = null;
    mockIsCalculating = false;
    mockLoadingState = false;
    mockPlaceOrderResult = null;
    mockPlaceOrderError = undefined;

    // Setup default navigation mocks
    mockUseNavigation.mockReturnValue(mockNavigation);
    mockGetState.mockReturnValue({ key: STACK_KEY });
    mockUseRoute.mockReturnValue(mockRoute);

    // Reset mock functions
    mockPlaceOrder.mockReset();
    mockReset.mockReset();
    mockRefetchPreview.mockImplementation(async () => ({
      status: 'ok',
      preview: { ...mockPreview, worstFillPrice: mockPreview?.sharePrice },
    }));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('rendering', () => {
    it('shows cash out heading with market title and share details', () => {
      const { getAllByText, getByText, queryByText } = renderWithProvider(
        <PredictSellPreview />,
        {
          state: initialState,
        },
      );

      expect(getAllByText('Cash out').length).toBeGreaterThan(0);
      expect(getByText('Will Bitcoin reach $150,000?')).toBeOnTheScreen();
      expect(getByText('$50 on Bitcoin Price • Yes at 50¢')).toBeOnTheScreen();
      expect(
        queryByText('Funds will be added to your available balance'),
      ).toBeOnTheScreen();
    });

    it('shows estimated net proceeds from the preview', () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getAllByText('$57.30')).toHaveLength(2);
    });

    it('shows P&L percentage calculated from net proceeds after fees', () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getByText('+$7.30 (14.6%)')).toBeOnTheScreen();
    });

    it('shows negative P&L when minAmountReceived is less than initial value', () => {
      mockPreview = {
        marketId: 'market-1',
        outcomeId: 'outcome-456',
        outcomeTokenId: 'outcome-token-789',
        timestamp: Date.now(),
        side: 'SELL',
        sharePrice: 0.5,
        maxAmountSpent: 100,
        minAmountReceived: 40,
        slippage: 0.005,
        tickSize: 0.01,
        minOrderSize: 1,
        negRisk: false,
      };
      const negativePnLPosition = {
        ...mockPosition,
        percentPnl: -20,
      };
      mockUseRoute.mockReturnValue({
        ...mockRoute,
        params: {
          position: negativePnLPosition,
        },
      });

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getByText('-$10 (-20%)')).toBeOnTheScreen();
    });

    it('colours a break-even cash-out as non-negative', () => {
      mockPreview = {
        marketId: 'market-1',
        outcomeId: 'outcome-456',
        outcomeTokenId: 'outcome-token-789',
        timestamp: Date.now(),
        side: 'SELL',
        sharePrice: 0.5,
        maxAmountSpent: 100,
        minAmountReceived: 50,
        slippage: 0.005,
        tickSize: 0.01,
        minOrderSize: 1,
        negRisk: false,
      };

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getByText('$0 (0%)')).toHaveStyle({
        color: mockTheme.colors.success.default,
      });
    });

    it('shows zero cents when preview sharePrice is zero', () => {
      mockPreview = {
        marketId: 'market-1',
        outcomeId: 'outcome-456',
        outcomeTokenId: 'outcome-token-789',
        timestamp: Date.now(),
        side: 'SELL',
        sharePrice: 0,
        maxAmountSpent: 100,
        minAmountReceived: 60,
        slippage: 0.005,
        tickSize: 0.01,
        minOrderSize: 1,
        negRisk: false,
      };

      const { getByText } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(getByText('Selling 50 shares at 0¢')).toBeOnTheScreen();
    });
  });

  describe('user interactions', () => {
    it('re-fetches the order book and invokes placeOrder with the fresh preview when cash out button pressed', async () => {
      const { getByTestId, rerender } = renderWithProvider(
        <PredictSellPreview />,
        {
          state: initialState,
        },
      );
      const cashOutButton = getByTestId('predict-sell-preview-cash-out-button');

      await act(async () => {
        fireEvent.press(cashOutButton);
      });

      expect(mockRefetchPreview).toHaveBeenCalledTimes(1);
      expect(mockPlaceOrder).toHaveBeenCalledWith({
        analyticsProperties: expect.objectContaining({
          marketId: 'market-123',
          marketTitle: 'Will Bitcoin reach $150,000?',
          marketCategory: 'crypto',
          marketTags: expect.any(Array),
          entryPoint: 'predict_market_details',
          transactionType: 'mm_predict_sell',
          liquidity: 1000000,
          volume: 1000000,
          sharePrice: 0.5,
        }),
        preview: expect.objectContaining({
          marketId: 'market-1',
          outcomeId: 'outcome-456',
          outcomeTokenId: 'outcome-token-789',
          side: 'SELL',
          minAmountReceived: 60,
          worstFillPrice: 0.5,
        }),
      });
      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };
      rerender(<PredictSellPreview />);
      act(() => {
        jest.advanceTimersByTime(0);
      });

      expect(mockDispatch).toHaveBeenCalledWith(expectedPop);
    });

    it('asks to confirm the new price instead of submitting when the price moved more than one tick', async () => {
      mockRefetchPreview.mockResolvedValue({
        status: 'ok',
        preview: { ...mockPreview, sharePrice: 0.45, worstFillPrice: 0.45 },
      });
      const { getByTestId, findByText } = renderWithProvider(
        <PredictSellPreview />,
        { state: initialState },
      );

      await act(async () => {
        fireEvent.press(getByTestId('predict-sell-preview-cash-out-button'));
      });

      expect(
        await findByText(strings('predict.order.price_moved_title')),
      ).toBeOnTheScreen();
      expect(mockPlaceOrder).not.toHaveBeenCalled();
    });

    it('shows no match without submitting when the order book cannot fill the position', async () => {
      mockRefetchPreview.mockResolvedValue({ status: 'no_match' });
      const { getByTestId, findByText } = renderWithProvider(
        <PredictSellPreview />,
        { state: initialState },
      );

      await act(async () => {
        fireEvent.press(getByTestId('predict-sell-preview-cash-out-button'));
      });

      expect(
        await findByText(strings('predict.order.no_match_title')),
      ).toBeOnTheScreen();
      expect(mockPlaceOrder).not.toHaveBeenCalled();
    });

    it('sends outcome version v2 with the cash out order of a Protocol V2 outcome', async () => {
      mockUseRoute.mockReturnValue({
        ...mockRoute,
        params: {
          ...mockRoute.params,
          outcome: { ...mockOutcome, version: 'v2' },
        },
      });
      const { getByTestId } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      await act(async () => {
        fireEvent.press(getByTestId('predict-sell-preview-cash-out-button'));
      });

      expect(mockPlaceOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          analyticsProperties: expect.objectContaining({
            transactionType: 'mm_predict_sell',
            outcomeVersion: 'v2',
          }),
        }),
      );
    });

    it('shows loading text when order executes', () => {
      mockLoadingState = true;
      const { getByText } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(getByText('Cashing out...')).toBeOnTheScreen();
      mockLoadingState = false;
    });
  });

  describe('preview loading and error states', () => {
    it('shows skeleton when preview is null', () => {
      mockPreview = null;
      mockIsCalculating = true;
      mockPreviewError = null;

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.queryByText('$60')).toBeNull();
    });

    it('falls back to estimated net value when preview has error', () => {
      mockPreview = null;
      mockPreviewError = 'Failed to fetch preview';
      mockIsCalculating = false;

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getByText('$57.60')).toBeOnTheScreen();
      expect(screen.getByText('+$7.60 (15.2%)')).toBeOnTheScreen();
    });

    it('displays preview error message when preview fails', () => {
      mockPreview = null;
      mockPreviewError = 'Network error: Unable to fetch preview data';
      mockIsCalculating = false;

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(
        screen.getByText('Network error: Unable to fetch preview data'),
      ).toBeOnTheScreen();
    });

    it('calculates PnL from estimated net value when preview has error', () => {
      mockPreview = null;
      mockPreviewError = 'Preview unavailable';
      mockIsCalculating = false;

      const positionWithDifferentValue = {
        ...mockPosition,
        initialValue: 100,
        currentValue: 150,
        percentPnl: 50,
        cashPnl: 50,
      };

      mockUseRoute.mockReturnValue({
        ...mockRoute,
        params: {
          ...mockRoute.params,
          position: positionWithDifferentValue,
        },
      });

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getByText('$144')).toBeOnTheScreen();
      expect(screen.getByText('+$44 (44%)')).toBeOnTheScreen();
    });
  });

  describe('navigation after successful order', () => {
    it('dispatches navigation pop action when placeOrder succeeds', async () => {
      const { getByTestId, rerender } = renderWithProvider(
        <PredictSellPreview />,
        {
          state: initialState,
        },
      );
      const cashOutButton = getByTestId('predict-sell-preview-cash-out-button');

      await act(async () => {
        fireEvent.press(cashOutButton);
      });

      expect(mockPlaceOrder).toHaveBeenCalled();
      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };
      rerender(<PredictSellPreview />);
      act(() => {
        jest.advanceTimersByTime(0);
      });

      expect(mockDispatch).toHaveBeenCalledWith(expectedPop);
    });

    it('pops exactly once, after the timer, when a successful result arrives on a rerender', () => {
      const { rerender } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });
      expect(mockDispatch).not.toHaveBeenCalled();

      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };
      rerender(<PredictSellPreview />);

      // Popping inside the result commit makes Fabric mount both the removal of
      // this screen and its re-render in one batch, which crashes on Android.
      expect(mockDispatch).not.toHaveBeenCalled();

      act(() => {
        jest.advanceTimersByTime(0);
      });
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch).toHaveBeenCalledWith(expectedPop);

      rerender(<PredictSellPreview />);
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expect(mockDispatch).toHaveBeenCalledTimes(1);
    });

    it('does not pop when unmounted before the deferred pop runs', () => {
      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };
      const { unmount } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      unmount();
      act(() => {
        jest.advanceTimersByTime(0);
      });

      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('disables the cash-out button once the sell succeeded and starts no new check on a tap', async () => {
      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };
      renderWithProvider(<PredictSellPreview />, { state: initialState });
      mockRefetchPreview.mockClear();

      await act(async () => {
        fireEvent.press(
          screen.getByTestId('predict-sell-preview-cash-out-button'),
        );
      });

      expect(
        screen.getByTestId('predict-sell-preview-cash-out-button'),
      ).toBeDisabled();
      expect(mockRefetchPreview).not.toHaveBeenCalled();
      expect(mockPlaceOrder).not.toHaveBeenCalled();
    });

    describe('pop target in navigation state', () => {
      const router = StackRouter({});
      const buildStack = (
        routeNames: string[],
      ): StackNavigationState<ParamListBase> => ({
        stale: false,
        type: 'stack',
        key: STACK_KEY,
        index: routeNames.length - 1,
        routeNames,
        preloadedRoutes: [],
        routes: routeNames.map((name) => ({
          key: name === 'Sell' ? mockRoute.key : `${name}-key`,
          name,
        })),
      });
      const applyDispatchedPop = (
        state: StackNavigationState<ParamListBase>,
      ) => {
        const action = mockDispatch.mock.calls[0][0];
        return router.getStateForAction(state, action, {
          routeNames: state.routeNames,
          routeParamList: {},
          routeGetIdList: {},
        });
      };

      beforeEach(() => {
        mockPlaceOrderResult = {
          success: true,
          response: { transactionHash: '0xabc123' },
        };
        renderWithProvider(<PredictSellPreview />, { state: initialState });
        act(() => {
          jest.advanceTimersByTime(0);
        });
      });

      it('removes only the sell preview when it is on top', () => {
        const next = applyDispatchedPop(buildStack(['Home', 'Sell']));

        expect(next?.routes.map((r) => r.name)).toEqual(['Home']);
      });

      it('pops nothing when Back already removed the sell preview', () => {
        const next = applyDispatchedPop(buildStack(['Home', 'Details']));

        expect(next).toBeNull();
      });

      it('removes the sell preview, not the route pushed on top of it', () => {
        const next = applyDispatchedPop(buildStack(['Home', 'Sell', 'Modal']));

        expect(next?.routes.map((r) => r.name)).toEqual(['Home', 'Modal']);
      });
    });

    it('reads market and position data from route params', () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(mockUseRoute).toHaveBeenCalled();
      expect(
        screen.getByText('Will Bitcoin reach $150,000?'),
      ).toBeOnTheScreen();
    });
  });

  describe('sheet mode', () => {
    const sheetContentProps = {
      mode: 'sheet' as const,
      market: mockMarket,
      position: mockPosition,
      outcome: mockOutcome,
      onClose: jest.fn(),
    };

    beforeEach(() => {
      sheetContentProps.onClose = jest.fn();
    });

    it('hides BottomSheetHeader in sheet mode', () => {
      renderWithProvider(<PredictSellPreview {...sheetContentProps} />, {
        state: initialState,
      });

      const cashOutTexts = screen.getAllByText('Cash out');
      expect(cashOutTexts.length).toBe(1);
    });

    it('hides position icon row in sheet mode', () => {
      renderWithProvider(<PredictSellPreview {...sheetContentProps} />, {
        state: initialState,
      });

      expect(
        screen.queryByText('Will Bitcoin reach $150,000?'),
      ).not.toBeOnTheScreen();
    });

    it('calls onClose on successful result in sheet mode', () => {
      mockPlaceOrderResult = {
        success: true,
        response: { transactionHash: '0xabc123' },
      };

      renderWithProvider(<PredictSellPreview {...sheetContentProps} />, {
        state: initialState,
      });

      expect(sheetContentProps.onClose).toHaveBeenCalledTimes(1);

      act(() => {
        jest.runOnlyPendingTimers();
      });

      expect(sheetContentProps.onClose).toHaveBeenCalledTimes(1);
      expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('shows skeleton in sheet mode when preview is loading', () => {
      mockPreview = null;
      mockIsCalculating = true;
      mockPreviewError = null;

      renderWithProvider(<PredictSellPreview {...sheetContentProps} />, {
        state: initialState,
      });

      expect(screen.queryByText('$60')).toBeNull();
    });

    it('reads params from contentProps instead of route in sheet mode', () => {
      renderWithProvider(<PredictSellPreview {...sheetContentProps} />, {
        state: initialState,
      });

      expect(screen.getAllByText('$57.30')).toHaveLength(2);
    });
  });

  describe('fee disclosure', () => {
    it('renders Total row when preview has fees', () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(
        screen.getByText(strings('predict.fee_summary.total')),
      ).toBeOnTheScreen();
    });

    it('renders net proceeds as Total amount after deducting fees', () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getAllByText('$57.30')).toHaveLength(2);
    });

    it('shows the original total and member badge for a membership fee waiver', () => {
      mockPreview = {
        marketId: 'market-1',
        outcomeId: 'outcome-456',
        outcomeTokenId: 'outcome-token-789',
        timestamp: Date.now(),
        side: 'SELL',
        sharePrice: 0.5,
        maxAmountSpent: 100,
        minAmountReceived: 60,
        slippage: 0.005,
        tickSize: 0.01,
        minOrderSize: 1,
        negRisk: false,
        fees: {
          ...mockFees,
          metamaskFee: 0,
          totalFee: mockFees.providerFee,
          totalFeePercentage: 1,
        },
        originalFees: mockFees,
        feePolicy: {
          builderCode: 'predict-pro-builder',
        },
      };

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(screen.getAllByText('$59.10')).toHaveLength(2);
      expect(screen.getByText('$57.30')).toBeOnTheScreen();
      expect(screen.getByTestId('rewards-member-badge')).toBeOnTheScreen();
    });

    it('hides Total row when preview is unavailable', () => {
      mockPreview = null;
      mockIsCalculating = true;
      mockPreviewError = null;

      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      expect(
        screen.queryByText(strings('predict.fee_summary.total')),
      ).not.toBeOnTheScreen();
    });

    it('closes Price details sheet when preview refreshes to null', async () => {
      const { rerender } = renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      const totalRow = screen.getByText(strings('predict.fee_summary.total'));

      await act(async () => {
        fireEvent.press(totalRow);
      });

      expect(
        screen.getByText(strings('predict.fee_summary.price_details')),
      ).toBeOnTheScreen();

      mockPreview = null;
      mockIsCalculating = true;

      await act(async () => {
        rerender(<PredictSellPreview />);
      });

      expect(
        screen.queryByText(strings('predict.fee_summary.price_details')),
      ).not.toBeOnTheScreen();
    });

    it('opens Price details sheet when Total row is pressed', async () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      const totalRow = screen.getByText(strings('predict.fee_summary.total'));

      await act(async () => {
        fireEvent.press(totalRow);
      });

      expect(
        screen.getByText(strings('predict.fee_summary.price_details')),
      ).toBeOnTheScreen();
    });

    it('shows MetaMask fee and exchange fee in Price details sheet', async () => {
      renderWithProvider(<PredictSellPreview />, {
        state: initialState,
      });

      const totalRow = screen.getByText(strings('predict.fee_summary.total'));

      await act(async () => {
        fireEvent.press(totalRow);
      });

      expect(
        screen.getByText(strings('predict.fee_summary.metamask_fee')),
      ).toBeOnTheScreen();
      expect(
        screen.getByText(strings('predict.fee_summary.exchange_fee')),
      ).toBeOnTheScreen();
    });
  });
});
