import { renderHookWithProvider } from '../../../../../util/test/renderWithProvider';
import { useBridgeQuoteEvents } from '.';
import Engine from '../../../../../core/Engine';
import { createBridgeTestState } from '../../testUtils';
import { mockQuoteWithMetadata } from '../../_mocks_/bridgeQuoteWithMetadata';
import {
  MoneyAccountAction,
  AdvancedOrderMetricsEventName,
  FeatureId,
  QuoteStreamCompleteReason,
  RequestStatus,
  toQuoteResponseV2,
  UnifiedSwapBridgeEventName,
} from '@metamask/bridge-controller';
import {
  selectBridgeQuotes,
  selectControllerFields,
} from '../../../../../core/redux/slices/bridge';
import { updateBgState } from '../../../../../core/redux/slices/engine';
import { swapQuoteFetchTrace } from '../../utils/swapQuoteFetchTrace';
import { act } from '@testing-library/react-native';

jest.mock('../../../../../core/Engine', () => ({
  state: {},
  context: {
    BridgeController: {
      trackUnifiedSwapBridgeEvent: jest.fn(),
    },
  },
}));

jest.mock('../useHasSufficientGasEvenIfGasIncludedOrSponsored', () => ({
  useHasSufficientGasEvenIfGasIncludedOrSponsored: jest.fn(() => null),
}));

jest.mock('../../../../../util/remoteFeatureFlag', () => ({
  hasMinimumRequiredVersion: jest.fn().mockReturnValue(true),
}));

jest.mock('../../utils/swapQuoteFetchTrace', () => ({
  swapQuoteFetchTrace: {
    finish: jest.fn(),
  },
}));

const mockFinishQuoteTrace = swapQuoteFetchTrace.finish as jest.MockedFunction<
  typeof swapQuoteFetchTrace.finish
>;

describe('useBridgeQuoteEvents', () => {
  const expectedQuotesReceivedProperties = {
    best_quote_provider: 'lifi_jupiter',
    can_submit: true,
    feature_id: 'unified_swap_bridge',
    gas_included: false,
    gas_included_7702: false,
    has_sufficient_gas_for_quote: null,
    custom_slippage: false,
    price_impact: -0.001991570073761955,
    provider: 'lifi_jupiter',
    quoted_time_minutes: 0.08333333333333333,
    slippage_limit: 0,
    token_symbol_destination: 'USDC',
    token_symbol_source: 'SOL',
    usd_amount_source: 2e21,
    usd_balance_source: 6000,
    usd_quoted_gas: 0,
    usd_quoted_return: 57.056221,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    selectControllerFields.clearCache();
    selectControllerFields.memoizedResultFunc.clearCache();
    selectBridgeQuotes.clearCache();
    selectBridgeQuotes.memoizedResultFunc.clearCache();
  });

  it.each([
    [{ quotesLoadingStatus: RequestStatus.LOADING }],
    [{ quotesRefreshCount: 0 }],
    [{ quoteFetchError: 'Error fetching quotes' }],
  ])(
    'does not publish QuotesReceived event when bridge-controller state has %s',
    async (stateOverrides) => {
      const bridgeControllerOverrides = {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [toQuoteResponseV2(mockQuoteWithMetadata)],
        quotesRefreshCount: 1,
        ...stateOverrides,
      };
      const testState = createBridgeTestState({
        bridgeControllerOverrides,
      });
      renderHookWithProvider(
        () =>
          useBridgeQuoteEvents({
            enabled: true,
            eventName: UnifiedSwapBridgeEventName.QuotesReceived,
            hasNoQuotesAvailable: false,
            hasInsufficientBalance: false,
            hasInsufficientGas: false,
            isNetworkFeeUnavailable: false,
            hasTxAlert: false,
            isSubmitDisabled: false,
            isPriceImpactWarningVisible: false,
            hasInsufficientNativeReserveError: false,
            hasDestAssetRequireActivate: false,
          }),
        { state: testState },
      );
      expect(
        Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
      ).not.toHaveBeenCalled();
    },
  );

  it('ends the quote trace when the first quote arrives during streaming', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: RequestStatus.LOADING,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 0,
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(mockFinishQuoteTrace).toHaveBeenCalledWith('success');
    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).not.toHaveBeenCalled();
  });

  it.each([
    [{ hasNoQuotesAvailable: true }, ['no_quotes']],
    [{ hasInsufficientGas: true }, ['insufficient_gas_for_selected_quote']],
    [{ isNetworkFeeUnavailable: true }, ['network_fee_unavailable']],
    [
      { hasInsufficientGas: true, isNetworkFeeUnavailable: true },
      ['network_fee_unavailable'],
    ],
    [{ hasInsufficientBalance: true }, ['insufficient_balance']],
    [{ hasTxAlert: true }, ['tx_alert']],
    [{ isPriceImpactWarningVisible: true }, ['price_impact']],
    [
      { hasTxAlert: true, isPriceImpactWarningVisible: true },
      ['tx_alert', 'price_impact'],
    ],
    [{ hasDestAssetRequireActivate: true }, ['dest_asset_require_activate']],
    [{}, []],
  ])(
    'publishes QuotesReceived event with warnings: %s',
    async (hookArgs, warnings) => {
      const bridgeControllerOverrides = {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      };
      const testState = createBridgeTestState({
        bridgeControllerOverrides,
      });
      renderHookWithProvider(
        () =>
          useBridgeQuoteEvents({
            enabled: true,
            eventName: UnifiedSwapBridgeEventName.QuotesReceived,
            hasNoQuotesAvailable: false,
            hasInsufficientBalance: false,
            hasInsufficientGas: false,
            isNetworkFeeUnavailable: false,
            hasTxAlert: false,
            isSubmitDisabled: false,
            isPriceImpactWarningVisible: false,
            hasInsufficientNativeReserveError: false,
            hasDestAssetRequireActivate: false,
            ...hookArgs,
          }),
        { state: testState },
      );

      expect(
        Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
      ).toHaveBeenCalledTimes(1);
      expect(
        Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
      ).toHaveBeenCalledWith('Unified SwapBridge Quotes Received', {
        ...expectedQuotesReceivedProperties,
        warnings,
      });
      expect(mockFinishQuoteTrace).toHaveBeenCalledWith('success');
    },
  );

  it('waits for deferred quote details before publishing QuotesReceived, without delaying the trace', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      },
    });
    let isQuoteDetailsDeferred = true;
    const { rerender } = renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: isQuoteDetailsDeferred,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: isQuoteDetailsDeferred,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
          isQuoteDetailsDeferred,
        }),
      { state: testState },
    );

    expect(mockFinishQuoteTrace).toHaveBeenCalledWith('success');
    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).not.toHaveBeenCalled();

    isQuoteDetailsDeferred = false;
    rerender(undefined);

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledWith('Unified SwapBridge Quotes Received', {
      ...expectedQuotesReceivedProperties,
      warnings: [],
    });
  });

  it('includes a money deposit action on QuotesReceived', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      },
      bridgeReducerOverrides: {
        destToken: {
          address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
          decimals: 6,
          image: '',
          name: 'Money',
          symbol: 'MUSD',
          chainId: '0x1',
          isMoneyToken: true,
        },
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledWith(
      'Unified SwapBridge Quotes Received',
      expect.objectContaining({
        money_account_action: MoneyAccountAction.Deposit,
      }),
    );
  });

  it('publishes the explicit slippage context', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      },
      bridgeReducerOverrides: {
        slippage: '3.5',
        isSlippageUserOverride: true,
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledWith(
      'Unified SwapBridge Quotes Received',
      expect.objectContaining({
        custom_slippage: true,
        slippage_limit: 3.5,
      }),
    );
  });

  it.each([
    { quotesLoadingStatus: null, quotesRefreshCount: 1 },
    { quotesLoadingStatus: RequestStatus.LOADING, quotesRefreshCount: 0 },
    { quotesLoadingStatus: RequestStatus.FETCHED, quotesRefreshCount: 0 },
  ])('ends the empty-stream trace with controller state %s', (fetchState) => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        ...fetchState,
        quoteFetchError: null,
        quotes: [],
        quoteStreamComplete: {
          quoteCount: 0,
          hasQuotes: false,
          reason: QuoteStreamCompleteReason.AMOUNT_TOO_LOW,
        },
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: true,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(mockFinishQuoteTrace).toHaveBeenCalledWith(
      'no_quotes',
      undefined,
      QuoteStreamCompleteReason.AMOUNT_TOO_LOW,
    );
  });

  it('ends the quote trace when quote fetching fails', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: 'Error fetching quotes',
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: UnifiedSwapBridgeEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(mockFinishQuoteTrace).toHaveBeenCalledWith('error');
  });

  it('publishes Advanced QuotesReceived for a successful recurring quote refresh', () => {
    const recurringQuote = {
      ...mockQuoteWithMetadata,
      featureId: FeatureId.RECURRING_ORDER,
    };
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [recurringQuote],
        quotesRefreshCount: 1,
      },
    });

    renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled: true,
          eventName: AdvancedOrderMetricsEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledWith(
      AdvancedOrderMetricsEventName.QuotesReceived,
      expect.objectContaining({
        feature_id: FeatureId.RECURRING_ORDER,
      }),
    );
  });

  it('does not replay on enable and emits the next successful refresh once', () => {
    const testState = createBridgeTestState({
      bridgeControllerOverrides: {
        quotesLoadingStatus: null,
        quoteFetchError: null,
        quotes: [mockQuoteWithMetadata],
        quotesRefreshCount: 1,
      },
    });
    let enabled = false;
    const { rerender, store } = renderHookWithProvider(
      () =>
        useBridgeQuoteEvents({
          enabled,
          eventName: AdvancedOrderMetricsEventName.QuotesReceived,
          hasNoQuotesAvailable: false,
          hasInsufficientBalance: false,
          hasInsufficientGas: false,
          isNetworkFeeUnavailable: false,
          hasTxAlert: false,
          isSubmitDisabled: false,
          isPriceImpactWarningVisible: false,
          hasInsufficientNativeReserveError: false,
          hasDestAssetRequireActivate: false,
        }),
      { state: testState },
    );

    enabled = true;
    rerender(undefined);

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).not.toHaveBeenCalled();

    Object.assign(Engine.state, {
      BridgeController: {
        ...testState.engine?.backgroundState?.BridgeController,
        quotesRefreshCount: 2,
      },
    });
    act(() => {
      store.dispatch(updateBgState({ key: 'BridgeController' }));
    });

    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledTimes(1);
    expect(
      Engine.context.BridgeController.trackUnifiedSwapBridgeEvent,
    ).toHaveBeenCalledWith(
      AdvancedOrderMetricsEventName.QuotesReceived,
      expect.any(Object),
    );
  });
});
