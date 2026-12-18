import { renderHook, act } from '@testing-library/react-native';
import { useDispatch, useStore } from 'react-redux';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { QuickBuyEventProperties, QuickBuyEventValues } from '../analytics';
import { useQuickBuyAnalytics } from './useQuickBuyAnalytics';

const mockDispatch = jest.fn();
const mockTrack = jest.fn();
const mockResetBridgeState = jest.fn(() => ({ type: 'bridge/reset' }));
const mockBridgeControllerResetState = jest.fn();

jest.mock('react-redux', () => ({
  useDispatch: jest.fn(),
  useStore: jest.fn(),
}));

jest.mock('../analytics', () => {
  const actual = jest.requireActual('../analytics');
  return {
    ...actual,
    QuickBuyEventProperties: {
      ...actual.QuickBuyEventProperties,
      TRADER_ADDRESS: 'trader_address',
      CAIP19: 'caip19',
      DISMISS_STAGE: 'dismiss_stage',
      AMOUNT_USD: 'amount_usd',
      AMOUNT_SELECTION_METHOD: 'amount_selection_method',
      PAY_WITH_TOKEN: 'pay_with_token',
      PRESET_VALUE: 'preset_value',
      SLIDER_PERCENT: 'slider_percent',
      RECEIVE_TOKEN: 'receive_token',
      INTERACTION_TYPE: 'interaction_type',
      QUOTE_INDEX: 'quote_index',
      QUOTE_COUNT: 'quote_count',
      PREVIOUS_PAY_WITH_TOKEN: 'previous_pay_with_token',
      PREVIOUS_RECEIVE_TOKEN: 'previous_receive_token',
      SLIPPAGE: 'slippage',
      PREVIOUS_SLIPPAGE: 'previous_slippage',
    },
    QuickBuyEventValues: {
      DISMISS_STAGE: {
        TOKEN_DETAIL: 'token_detail',
        AMOUNT_SELECTION: 'amount_selection',
        CONFIRMATION: 'confirmation',
      },
      AMOUNT_SELECTION_METHOD: {
        CUSTOM_INPUT: 'custom_input',
        SLIDER: 'slider',
        PRESET: 'preset',
      },
      INTERACTION_TYPE: {
        QUOTE_SELECTED: 'quote_selected',
        PAY_WITH_SELECTED: 'pay_with_selected',
        RECEIVE_TOKEN_SELECTED: 'receive_token_selected',
        SLIPPAGE_CHANGED: 'slippage_changed',
      },
      TRADE_TYPE: {
        BUY: 'buy',
        SELL: 'sell',
      },
    },
  };
});

jest.mock('../../../Views/SocialLeaderboard/analytics', () => ({
  useSocialLeaderboardAnalytics: () => ({ track: mockTrack }),
}));

jest.mock('../../../../core/Analytics', () => ({
  MetaMetricsEvents: {
    SOCIAL_QUICK_BUY_DISMISSED: 'SOCIAL_QUICK_BUY_DISMISSED',
    SOCIAL_QUICK_BUY_AMOUNT_SELECTED: 'SOCIAL_QUICK_BUY_AMOUNT_SELECTED',
    SOCIAL_QUICK_BUY_INTERACTED: 'SOCIAL_QUICK_BUY_INTERACTED',
    SOCIAL_QUICK_BUY_TRADE_SUBMITTED: 'SOCIAL_QUICK_BUY_TRADE_SUBMITTED',
    SOCIAL_QUICK_BUY_TRADE_COMPLETED: 'SOCIAL_QUICK_BUY_TRADE_COMPLETED',
    SOCIAL_QUICK_TRADE_MODE_TOGGLED: 'SOCIAL_QUICK_TRADE_MODE_TOGGLED',
    SOCIAL_COPY_TRADE_SUBMITTED: 'SOCIAL_COPY_TRADE_SUBMITTED',
  },
}));

jest.mock('../../../../core/redux/slices/bridge', () => ({
  resetBridgeState: () => mockResetBridgeState(),
  setSourceToken: (payload: unknown) => ({
    type: 'bridge/setSourceToken',
    payload,
  }),
  setDestToken: (payload: unknown) => ({
    type: 'bridge/setDestToken',
    payload,
  }),
  setSourceAmount: (payload: unknown) => ({
    type: 'bridge/setSourceAmount',
    payload,
  }),
  setSourceAmountAsMax: (payload: unknown) => ({
    type: 'bridge/setSourceAmountAsMax',
    payload,
  }),
  setIsDestTokenManuallySet: (payload: unknown) => ({
    type: 'bridge/setIsDestTokenManuallySet',
    payload,
  }),
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      BridgeController: {
        resetState: () => mockBridgeControllerResetState(),
      },
    },
  },
}));

const TRADER = '0xTrader';
const CAIP19 = 'eip155:1/erc20:0xtoken';
const ANALYTICS_CONTEXT = { source: 'profile_position' as const };
const COPY_TRADE_ORIGIN = { commentId: 'comment-1', authorId: 'author-1' };
const COPY_TRADE_PROPERTIES = {
  [QuickBuyEventProperties.POST_ID]: COPY_TRADE_ORIGIN.commentId,
  [QuickBuyEventProperties.AUTHOR_TRADER_ID]: COPY_TRADE_ORIGIN.authorId,
  [QuickBuyEventProperties.IS_COPY_TRADE]: true,
};

describe('useQuickBuyAnalytics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useDispatch as jest.Mock).mockReturnValue(mockDispatch);
    (useStore as jest.Mock).mockReturnValue({
      getState: () => ({ bridge: {} }),
    });
  });

  describe('trackAmountSelected', () => {
    it('fires AMOUNT_SELECTED with correct properties', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          25,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
          'ETH',
        );
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_AMOUNT_SELECTED,
        expect.objectContaining({
          [QuickBuyEventProperties.TRADER_ADDRESS]: TRADER,
          [QuickBuyEventProperties.CAIP19]: CAIP19,
          [QuickBuyEventProperties.AMOUNT_USD]: 25,
          [QuickBuyEventProperties.AMOUNT_SELECTION_METHOD]:
            QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
          [QuickBuyEventProperties.PAY_WITH_TOKEN]: 'ETH',
        }),
      );
    });

    it('includes slider_percent when provided', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          50,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.SLIDER,
          undefined,
          25,
        );
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_AMOUNT_SELECTED,
        expect.objectContaining({
          [QuickBuyEventProperties.SLIDER_PERCENT]: 25,
        }),
      );
    });

    it('includes preset_value when provided', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          50,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.PRESET,
          'USDC',
          undefined,
          undefined,
          50,
        );
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_AMOUNT_SELECTED,
        expect.objectContaining({
          [QuickBuyEventProperties.PRESET_VALUE]: 50,
        }),
      );
    });

    it('does not include slider_percent when not provided', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          50,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
        );
      });

      const call = mockTrack.mock.calls[0][1];
      expect(call).not.toHaveProperty(QuickBuyEventProperties.SLIDER_PERCENT);
    });

    it('is a no-op when traderAddress is empty', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics('', CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          25,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
        );
      });

      expect(mockTrack).not.toHaveBeenCalled();
    });

    it('is a no-op when caip19 is empty', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, '', ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          25,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
        );
      });

      expect(mockTrack).not.toHaveBeenCalled();
    });

    it('prefers analyticsContext.traderAddress over the hook arg', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, {
          ...ANALYTICS_CONTEXT,
          traderAddress: '0xOverride',
        }),
      );

      act(() => {
        result.current.trackAmountSelected(
          10,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
        );
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_AMOUNT_SELECTED,
        expect.objectContaining({
          [QuickBuyEventProperties.TRADER_ADDRESS]: '0xOverride',
        }),
      );
    });
  });

  describe('trackQuickBuyInteracted', () => {
    it('fires QUOTE_SELECTED with quote index and count', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackQuoteSelected(1, 3);
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.INTERACTION_TYPE]:
            QuickBuyEventValues.INTERACTION_TYPE.QUOTE_SELECTED,
          [QuickBuyEventProperties.QUOTE_INDEX]: 1,
          [QuickBuyEventProperties.QUOTE_COUNT]: 3,
        }),
      );
    });

    it('fires PAY_WITH_SELECTED with token and previous token', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackPayWithSelected('USDC', 'ETH');
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.INTERACTION_TYPE]:
            QuickBuyEventValues.INTERACTION_TYPE.PAY_WITH_SELECTED,
          [QuickBuyEventProperties.PAY_WITH_TOKEN]: 'USDC',
          [QuickBuyEventProperties.PREVIOUS_PAY_WITH_TOKEN]: 'ETH',
        }),
      );
    });

    it('fires RECEIVE_TOKEN_SELECTED with token and previous token', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackReceiveTokenSelected('USDC', 'ETH');
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.INTERACTION_TYPE]:
            QuickBuyEventValues.INTERACTION_TYPE.RECEIVE_TOKEN_SELECTED,
          [QuickBuyEventProperties.RECEIVE_TOKEN]: 'USDC',
          [QuickBuyEventProperties.PREVIOUS_RECEIVE_TOKEN]: 'ETH',
        }),
      );
    });

    it('fires SLIPPAGE_CHANGED with new and previous slippage', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackSlippageChanged('2', '0.5');
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.INTERACTION_TYPE]:
            QuickBuyEventValues.INTERACTION_TYPE.SLIPPAGE_CHANGED,
          [QuickBuyEventProperties.SLIPPAGE]: '2',
          [QuickBuyEventProperties.PREVIOUS_SLIPPAGE]: '0.5',
        }),
      );
    });

    it('includes trade_type when tradeMode is provided', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT, 'buy'),
      );

      act(() => {
        result.current.trackQuoteSelected(0, 1);
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.TRADE_TYPE]:
            QuickBuyEventValues.TRADE_TYPE.BUY,
        }),
      );
    });

    it('includes trade_type as sell when tradeMode is sell', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT, 'sell'),
      );

      act(() => {
        result.current.trackPayWithSelected('USDC', 'ETH');
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.TRADE_TYPE]:
            QuickBuyEventValues.TRADE_TYPE.SELL,
        }),
      );
    });

    it('marks shared events as copy trades when only a copy-trade origin is set', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT, undefined, {
          commentId: 'comment-1',
        }),
      );

      act(() => {
        result.current.trackQuoteSelected(0, 1);
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_INTERACTED,
        expect.objectContaining({
          [QuickBuyEventProperties.IS_COPY_TRADE]: true,
        }),
      );
    });

    it('does not include trade_type when tradeMode is not provided', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackQuoteSelected(0, 1);
      });

      const call = mockTrack.mock.calls[0][1];
      expect(call).not.toHaveProperty(QuickBuyEventProperties.TRADE_TYPE);
    });

    it('is a no-op when traderAddress is empty', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics('', CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackQuoteSelected(0, 1);
      });

      expect(mockTrack).not.toHaveBeenCalled();
    });
  });

  describe('trackTradeSubmitted / trackTradeCompleted', () => {
    it('fires TRADE_SUBMITTED with provided props', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackTradeSubmitted({ foo: 'bar' });
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_TRADE_SUBMITTED,
        {
          foo: 'bar',
          [QuickBuyEventProperties.SOURCE]: ANALYTICS_CONTEXT.source,
          [QuickBuyEventProperties.IS_COPY_TRADE]: false,
        },
      );
    });

    it('fires TRADE_COMPLETED with provided props', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackTradeCompleted({ tx: '0xhash' });
      });

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_TRADE_COMPLETED,
        {
          tx: '0xhash',
          [QuickBuyEventProperties.SOURCE]: ANALYTICS_CONTEXT.source,
          [QuickBuyEventProperties.IS_COPY_TRADE]: false,
        },
      );
    });

    it.each([false, true])(
      'sets execution attribution from is_copy_trade=%s instead of the sheet entry',
      (isCopyTrade) => {
        const { result } = renderHook(() =>
          useQuickBuyAnalytics(
            TRADER,
            CAIP19,
            ANALYTICS_CONTEXT,
            isCopyTrade ? 'buy' : 'sell',
            COPY_TRADE_ORIGIN,
          ),
        );
        const tradeProperties = {
          [QuickBuyEventProperties.TRADE_TYPE]: isCopyTrade ? 'buy' : 'sell',
          [QuickBuyEventProperties.IS_COPY_TRADE]: isCopyTrade,
        };

        act(() => {
          result.current.trackTradeSubmitted(tradeProperties);
          result.current.trackTradeCompleted(tradeProperties);
        });

        const expected = {
          [QuickBuyEventProperties.SOURCE]: ANALYTICS_CONTEXT.source,
          ...(isCopyTrade ? COPY_TRADE_PROPERTIES : {}),
          ...tradeProperties,
        };
        expect(mockTrack).toHaveBeenCalledWith(
          MetaMetricsEvents.SOCIAL_QUICK_BUY_TRADE_SUBMITTED,
          expected,
        );
        expect(mockTrack).toHaveBeenCalledWith(
          MetaMetricsEvents.SOCIAL_QUICK_BUY_TRADE_COMPLETED,
          expected,
        );
        if (isCopyTrade) {
          expect(mockTrack).toHaveBeenCalledWith(
            MetaMetricsEvents.SOCIAL_COPY_TRADE_SUBMITTED,
            expect.objectContaining({ side: 'buy' }),
          );
        } else {
          expect(mockTrack).not.toHaveBeenCalledWith(
            MetaMetricsEvents.SOCIAL_COPY_TRADE_SUBMITTED,
            expect.anything(),
          );
        }
      },
    );
  });

  describe('markTradeSubmitted', () => {
    it('updates dismissStageRef to CONFIRMATION and sets tradeSubmittedRef', () => {
      const { result } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.markTradeSubmitted();
      });

      expect(result.current.refs.tradeSubmittedRef.current).toBe(true);
      expect(result.current.refs.dismissStageRef.current).toBe(
        QuickBuyEventValues.DISMISS_STAGE.CONFIRMATION,
      );
    });
  });

  describe('unmount — DISMISSED event', () => {
    it('retains the source post on toggle and dismissal after switching to Sell', () => {
      const { result, unmount } = renderHook(() =>
        useQuickBuyAnalytics(
          TRADER,
          CAIP19,
          ANALYTICS_CONTEXT,
          'sell',
          COPY_TRADE_ORIGIN,
        ),
      );

      act(() => result.current.trackTradeModeToggled('sell'));
      unmount();

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_TRADE_MODE_TOGGLED,
        expect.objectContaining({
          ...COPY_TRADE_PROPERTIES,
          [QuickBuyEventProperties.TRADE_TYPE]: 'sell',
        }),
      );
      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.objectContaining(COPY_TRADE_PROPERTIES),
      );
    });

    it('fires DISMISSED on unmount when trade was not submitted', () => {
      const { unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      unmount();

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.objectContaining({
          [QuickBuyEventProperties.TRADER_ADDRESS]: TRADER,
          [QuickBuyEventProperties.CAIP19]: CAIP19,
          [QuickBuyEventProperties.DISMISS_STAGE]:
            QuickBuyEventValues.DISMISS_STAGE.TOKEN_DETAIL,
        }),
      );
    });

    it('includes amount_usd in DISMISSED event when an amount was selected', () => {
      const { result, unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.trackAmountSelected(
          42,
          QuickBuyEventValues.AMOUNT_SELECTION_METHOD.CUSTOM_INPUT,
        );
      });

      mockTrack.mockClear();
      unmount();

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.objectContaining({
          [QuickBuyEventProperties.AMOUNT_USD]: 42,
        }),
      );
    });

    it('does NOT fire DISMISSED when trade was submitted', () => {
      const { result, unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.markTradeSubmitted();
      });

      mockTrack.mockClear();
      unmount();

      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.anything(),
      );
    });

    it('dispatches resetBridgeState on unmount', () => {
      const { unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      unmount();

      expect(mockDispatch).toHaveBeenCalled();
      expect(mockResetBridgeState).toHaveBeenCalled();
    });

    const mockPriorBridgeInputs = (inputs: Record<string, unknown>) =>
      (useStore as jest.Mock).mockReturnValue({
        getState: () => ({ bridge: inputs }),
      });

    it('restores pre-existing bridge inputs after the reset on unmount', () => {
      const sourceToken = { address: '0xsrc', chainId: '0x1' };
      const destToken = { address: '0xdest', chainId: '0x1' };
      mockPriorBridgeInputs({
        sourceToken,
        destToken,
        sourceAmount: '1.5',
        isMaxSourceAmount: false,
        isDestTokenManuallySet: true,
      });
      const { unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      unmount();

      expect(mockDispatch.mock.calls.map(([action]) => action)).toEqual([
        { type: 'bridge/reset' },
        { type: 'bridge/setSourceToken', payload: sourceToken },
        { type: 'bridge/setDestToken', payload: destToken },
        { type: 'bridge/setSourceAmount', payload: '1.5' },
        { type: 'bridge/setIsDestTokenManuallySet', payload: true },
      ]);
    });

    it('restores a max source amount as max on unmount', () => {
      mockPriorBridgeInputs({
        sourceAmount: '2',
        isMaxSourceAmount: true,
      });
      const { unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      unmount();

      expect(mockDispatch).toHaveBeenCalledWith({
        type: 'bridge/setSourceAmountAsMax',
        payload: '2',
      });
      expect(mockDispatch).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: 'bridge/setSourceAmount' }),
      );
    });

    it('calls BridgeController.resetState on unmount', () => {
      const { unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      unmount();

      expect(mockBridgeControllerResetState).toHaveBeenCalled();
    });

    it('skips the bridge reset on unmount after preserveBridgeStateOnUnmount', () => {
      const { result, unmount } = renderHook(() =>
        useQuickBuyAnalytics(TRADER, CAIP19, ANALYTICS_CONTEXT),
      );

      act(() => {
        result.current.preserveBridgeStateOnUnmount();
      });
      unmount();

      expect(mockResetBridgeState).not.toHaveBeenCalled();
      expect(mockBridgeControllerResetState).not.toHaveBeenCalled();
    });

    it('does not fire DISMISSED or reset bridge when shared analytics props update', () => {
      const { rerender } = renderHook(
        ({ context }) => useQuickBuyAnalytics(TRADER, CAIP19, context),
        {
          initialProps: {
            context: {
              source: 'profile_position' as const,
              marketCap: 1_000_000,
              tokenPriceFiat: 1.5,
            },
          },
        },
      );

      mockTrack.mockClear();
      mockDispatch.mockClear();
      mockResetBridgeState.mockClear();
      mockBridgeControllerResetState.mockClear();

      rerender({
        context: {
          source: 'profile_position',
          marketCap: 2_000_000,
          tokenPriceFiat: 1.75,
        },
      });

      expect(mockTrack).not.toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.anything(),
      );
      expect(mockResetBridgeState).not.toHaveBeenCalled();
      expect(mockBridgeControllerResetState).not.toHaveBeenCalled();
    });

    it('includes latest shared analytics props in DISMISSED on unmount after context updates', () => {
      const { rerender, unmount } = renderHook(
        ({ context }) => useQuickBuyAnalytics(TRADER, CAIP19, context),
        {
          initialProps: {
            context: {
              source: 'profile_position' as const,
              marketCap: 1_000_000,
              originalEntryPoint: 'leaderboard' as const,
            },
          },
        },
      );

      rerender({
        context: {
          source: 'profile_position',
          marketCap: 2_000_000,
          originalEntryPoint: 'leaderboard',
        },
      });

      mockTrack.mockClear();
      unmount();

      expect(mockTrack).toHaveBeenCalledWith(
        MetaMetricsEvents.SOCIAL_QUICK_BUY_DISMISSED,
        expect.objectContaining({
          market_cap: 2_000_000,
          original_entry_point: 'leaderboard',
        }),
      );
    });
  });
});
