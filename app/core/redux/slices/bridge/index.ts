import { PayloadAction, createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import type { RootState } from '../../../../reducers';
import {
  CaipChainId,
  parseCaipChainId,
  parseCaipAssetType,
  CaipAssetType,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { createSelector } from 'reselect';
import {
  selectChainId,
  selectNetworkConfigurations,
} from '../../../../selectors/networkController';
import { cloneDeep, uniqBy } from 'lodash';
import {
  ALLOWED_BRIDGE_CHAIN_IDS,
  AllowedBridgeChainIds,
  formatChainIdToCaip,
  isSolanaChainId,
  selectBridgeQuotes as selectBridgeQuotesBase,
  selectBatchSellQuotes as selectBatchSellQuotesBase,
  selectBatchSellTrades as selectBatchSellTradesBase,
  SortOrder,
  selectBridgeFeatureFlags as selectBridgeFeatureFlagsBase,
  DEFAULT_FEATURE_FLAG_CONFIG,
  isNonEvmChainId,
  formatAddressToAssetId,
  formatChainIdToHex,
  type QuoteStreamCompleteData,
  assetIdsMatch,
} from '@metamask/bridge-controller';
import {
  BridgeToken,
  BridgeViewMode,
} from '../../../../components/UI/Bridge/types';
import {
  HardwareWalletsSwapsEvent,
  HardwareWalletsSwapsState,
  hardwareWalletsSwapsReducer,
  initialHardwareWalletsSwapsState,
} from '../../../../components/UI/HardwareWallet/Swaps/HardwareWalletsSwaps.state';
import { selectRemoteFeatureFlags } from '../../../../selectors/featureFlagController';
import { getTokenExchangeRate } from '../../../../components/UI/Bridge/utils/exchange-rates';
import {
  getMultichainAssetsRatesControllerConversionRates,
  getTokenRatesControllerMarketData,
  getCurrencyRateControllerCurrencyRates,
  getCurrencyRateControllerCurrentCurrency,
} from '../../../../selectors/assets/assets-migration';
import { selectCanSignTransactions } from '../../../../selectors/accountsController';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import { hasMinimumRequiredVersion } from '../../../../util/remoteFeatureFlag';
import { Bip44TokensForDefaultPairs } from '../../../../components/UI/Bridge/constants/default-swap-dest-tokens';
import {
  isSameBridgeToken,
  normalizeTokenAddress,
} from '../../../../components/UI/Bridge/utils/tokenUtils';
import { isStockRwaBridgeToken } from '../../../../components/UI/Bridge/utils/isStockRwaBridgeToken';
import { selectRWAEnabledFlag } from '../../../../selectors/featureFlagController/rwa';
import {
  isTokenInOffHoursAt,
  isTokenTradableAt,
} from '../../../../components/UI/Bridge/hooks/useRWAToken';
import { BridgeTokenMetadata } from '../../../../components/UI/Bridge/constants/tokens';
import { selectAnalyticsEnabled } from '../../../../selectors/analyticsController';
import { BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE } from '../../../../constants/bridge';
import {
  DEFAULT_RECURRING_EVERY_VALUE,
  initialRecurringState,
  validateRecurringSchedule,
  type RecurringIntervalUnit,
  type RecurringPriceRange,
  type RecurringState,
} from '../../../../components/UI/Bridge/utils/recurringSchedule';
import type { LimitOrderConfirmationMarketComparison } from '../../../../components/UI/Bridge/components/LimitOrderConfirmationModal/types';
import type { SwapsLimitOrderExpirationMinutes } from '../../../../components/UI/Bridge/constants/limitOrders';

export const selectBridgeControllerState = (state: RootState) =>
  state.engine.backgroundState?.BridgeController;

export interface BridgeState {
  sourceAmount: string | undefined;
  destAmount: string | undefined;
  sourceToken: BridgeToken | undefined;
  destToken: BridgeToken | undefined;
  destAddress: string | undefined;
  selectedSourceChainIds: (Hex | CaipChainId)[] | undefined;
  selectedDestChainId: Hex | CaipChainId | undefined;
  slippage: string | undefined;
  isSlippageUserOverride?: boolean;
  isSubmittingTx: boolean;
  bridgeViewMode: BridgeViewMode | undefined;
  isMaxSourceAmount?: boolean;
  isSelectingRecipient: boolean;
  isSelectingToken: boolean;
  isGasIncludedSTXSendBundleSupported: boolean;
  isGasIncluded7702Supported: boolean;
  isNativeGasIncludedSupported: boolean;
  /**
   * Tracks whether the user has manually selected a destination token.
   * When true, changing the source token to a different network won't auto-update the dest token.
   * When false, changing source network will update dest to the default for that network.
   */
  isDestTokenManuallySet: boolean;
  /**
   * Network filter for the token selector screen.
   * When set, only tokens from this chain are shown.
   * When undefined, tokens from all chains are shown ("All" filter).
   */
  tokenSelectorNetworkFilter: CaipChainId | undefined;
  abTestContext?: Record<string, string>;
  /**
   * Ordered list of chain IDs shown as pills in the token selector.
   * Shared across source and dest pickers so pill order persists within a session.
   * When undefined, defaults to the first N entries from chainRanking.
   */
  visiblePillChainIds: CaipChainId[] | undefined;
  /**
   * The requestId of the quote manually selected by the user.
   * When set, this quote becomes the active quote across all components.
   * When undefined, the recommended quote (best quote) is used.
   */
  selectedQuoteRequestId: string | undefined;
  balanceRefreshKey: number;
  hardwareWalletsSwaps: HardwareWalletsSwapsState;

  // Batch Sell
  batchSellSourceTokens: BridgeToken[];
  batchSellSourceTokenAmounts: Partial<
    Record<CaipAssetType, string | undefined>
  >;
  batchSellDestToken: BridgeToken | undefined;
  batchSellSlippages: Partial<Record<CaipAssetType, string | undefined>>;

  // Recurring
  recurring: RecurringState;
  recurringPriceTolerance: string | undefined;

  // Limit orders
  /**
   * Cost tolerance in % applied to limit orders.
   * `undefined` means the Auto option is in effect.
   */
  limitOrderCostTolerance: string | undefined;
  /**
   * Expiration preset (in minutes) chosen for limit orders.
   * `undefined` means the default preset (1 hour) is in effect.
   */
  limitOrderExpirationMinutes: SwapsLimitOrderExpirationMinutes | undefined;
  /**
   * Live market-comparison label for the in-progress limit order (e.g.
   * "(-5% from market)"). `undefined` while at market or before a price is available.
   */
  limitOrderMarketComparison:
    | LimitOrderConfirmationMarketComparison
    | undefined;

  // Orders (Limit + Recurring, Open + History)
  ordersNetworkFilter: CaipChainId | undefined;
}

export const initialState: BridgeState = {
  sourceAmount: undefined,
  destAmount: undefined,
  sourceToken: undefined,
  destToken: undefined,
  destAddress: undefined,
  selectedSourceChainIds: undefined,
  selectedDestChainId: undefined,
  slippage: undefined,
  isSlippageUserOverride: false,
  isSubmittingTx: false,
  bridgeViewMode: undefined,
  isMaxSourceAmount: false,
  isSelectingRecipient: false,
  isSelectingToken: false,
  isGasIncludedSTXSendBundleSupported: false,
  isGasIncluded7702Supported: false,
  isNativeGasIncludedSupported: false,
  isDestTokenManuallySet: false,
  abTestContext: undefined,
  tokenSelectorNetworkFilter: undefined,
  visiblePillChainIds: undefined,
  selectedQuoteRequestId: undefined,
  balanceRefreshKey: 0,
  hardwareWalletsSwaps: initialHardwareWalletsSwapsState,

  // Batch Sell
  batchSellSourceTokens: [],
  batchSellSourceTokenAmounts: {},
  batchSellDestToken: undefined,
  batchSellSlippages: {},

  // Recurring
  recurring: initialRecurringState,
  recurringPriceTolerance: undefined,

  // Limit orders
  limitOrderCostTolerance: undefined,
  limitOrderExpirationMinutes: undefined,
  limitOrderMarketComparison: undefined,

  // Orders (Limit + Recurring, Open + History)
  ordersNetworkFilter: undefined,
};

const name = 'bridge';

const normalizeBridgeToken = <T extends BridgeToken | undefined>(
  token: T,
): T => {
  if (!token) {
    return token;
  }

  const normalizedAddress = normalizeTokenAddress(token.address, token.chainId);
  return normalizedAddress === token.address
    ? token
    : ({ ...token, address: normalizedAddress } as T);
};

const clearSlippageState = (state: BridgeState) => {
  state.slippage = undefined;
  state.isSlippageUserOverride = false;
};

const didTokenChange = (
  previous: BridgeToken | undefined,
  next: BridgeToken | undefined,
) => Boolean(previous || next) && !isSameBridgeToken(previous, next);

export const setSourceTokenExchangeRate = createAsyncThunk(
  'bridge/setSourceTokenExchangeRate',
  getTokenExchangeRate,
);

export const setDestTokenExchangeRate = createAsyncThunk(
  'bridge/setDestTokenExchangeRate',
  getTokenExchangeRate,
);

const slice = createSlice({
  name,
  initialState,
  reducers: {
    setBridgeViewMode: (state, action: PayloadAction<BridgeViewMode>) => {
      state.bridgeViewMode = action.payload;
    },
    setSourceAmount: (state, action: PayloadAction<string | undefined>) => {
      state.sourceAmount = action.payload;
      // Clears max flag when amount is set via keypad
      state.isMaxSourceAmount = false;
    },
    setSourceAmountAsMax: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      state.sourceAmount = action.payload;
      state.isMaxSourceAmount = true;
    },
    setDestAmount: (state, action: PayloadAction<string | undefined>) => {
      state.destAmount = action.payload;
    },
    setRecurringEveryValue: (state, action: PayloadAction<string>) => {
      state.recurring.everyValue = action.payload;
    },
    setRecurringRepeatCount: (state, action: PayloadAction<string>) => {
      state.recurring.repeatCount = action.payload;
    },
    setRecurringEveryUnit: (
      state,
      action: PayloadAction<RecurringIntervalUnit>,
    ) => {
      state.recurring.everyUnit = action.payload;
      state.recurring.everyValue = DEFAULT_RECURRING_EVERY_VALUE;
    },
    setRecurringPriceRange: (
      state,
      action: PayloadAction<RecurringPriceRange | undefined>,
    ) => {
      state.recurring.priceRange = action.payload;
    },
    setRecurringPriceTolerance: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      state.recurringPriceTolerance = action.payload;
    },
    setSelectedSourceChainIds: (
      state,
      action: PayloadAction<(Hex | CaipChainId)[]>,
    ) => {
      state.selectedSourceChainIds = action.payload;
    },
    setSelectedDestChainId: (
      state,
      action: PayloadAction<Hex | CaipChainId | undefined>,
    ) => {
      state.selectedDestChainId = action.payload;
    },
    // Advanced-order settings persist for the whole app session — they reset
    // only on a fresh launch, not when the user leaves and re-enters Bridge.
    resetBridgeState: (state) => ({
      ...initialState,
      limitOrderCostTolerance: state.limitOrderCostTolerance,
      limitOrderExpirationMinutes: state.limitOrderExpirationMinutes,
      recurringPriceTolerance: state.recurringPriceTolerance,
    }),
    resetBridgeTokenInputs: (state) => {
      state.sourceAmount = undefined;
      state.destAmount = undefined;
      state.isMaxSourceAmount = false;
      state.selectedQuoteRequestId = undefined;
    },
    resetBridgeDestToken: (state) => {
      state.destToken = undefined;
      state.selectedDestChainId = undefined;
      state.isDestTokenManuallySet = false;
      state.destAddress = undefined;
      clearSlippageState(state);
    },
    incrementBridgeBalanceRefreshKey: (state) => {
      state.balanceRefreshKey += 1;
    },
    setSourceToken: (state, action: PayloadAction<BridgeToken | undefined>) => {
      const sourceToken = normalizeBridgeToken(action.payload);
      if (didTokenChange(state.sourceToken, sourceToken)) {
        clearSlippageState(state);
        state.recurring.priceRange = undefined;
      }
      state.sourceToken = sourceToken;
    },
    setDestToken: (state, action: PayloadAction<BridgeToken>) => {
      const destToken = normalizeBridgeToken(action.payload);
      if (didTokenChange(state.destToken, destToken)) {
        clearSlippageState(state);
        state.recurring.priceRange = undefined;
      }
      // Update selectedDestChainId to match the destination token's chain ID
      state.destToken = destToken;
      state.selectedDestChainId = destToken.chainId;
    },
    /**
     * Sets whether the destination token was manually selected by the user.
     * When true, auto-updates to dest token are prevented when source chain changes.
     */
    setIsDestTokenManuallySet: (state, action: PayloadAction<boolean>) => {
      state.isDestTokenManuallySet = action.payload;
    },
    setDestAddress: (state, action: PayloadAction<string | undefined>) => {
      state.destAddress = action.payload;
    },
    setSlippage: (state, action: PayloadAction<string | undefined>) => {
      state.slippage = action.payload;
    },
    setSlippageUserOverride: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      state.slippage = action.payload;
      state.isSlippageUserOverride = true;
    },
    setLimitOrderCostTolerance: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      state.limitOrderCostTolerance = action.payload;
    },
    setLimitOrderExpirationMinutes: (
      state,
      action: PayloadAction<SwapsLimitOrderExpirationMinutes>,
    ) => {
      state.limitOrderExpirationMinutes = action.payload;
    },
    setLimitOrderMarketComparison: (
      state,
      action: PayloadAction<LimitOrderConfirmationMarketComparison | undefined>,
    ) => {
      const next = action.payload;
      const current = state.limitOrderMarketComparison;
      // The limit-order view computes a new object whenever live rates or the
      // limit price change. Skip writes that would not change the displayed
      // comparison so subscribers are only notified on visible changes.
      if (
        current?.label === next?.label &&
        current?.isNegative === next?.isNegative
      ) {
        return;
      }
      state.limitOrderMarketComparison = next;
    },
    setIsSubmittingTx: (state, action: PayloadAction<boolean>) => {
      state.isSubmittingTx = action.payload;
    },
    setIsSelectingRecipient: (state, action: PayloadAction<boolean>) => {
      state.isSelectingRecipient = action.payload;
    },
    setIsSelectingToken: (state, action: PayloadAction<boolean>) => {
      state.isSelectingToken = action.payload;
    },
    setIsGasIncludedSTXSendBundleSupported: (
      state,
      action: PayloadAction<boolean>,
    ) => {
      state.isGasIncludedSTXSendBundleSupported = action.payload;
    },
    setIsGasIncluded7702Supported: (state, action: PayloadAction<boolean>) => {
      state.isGasIncluded7702Supported = action.payload;
    },
    setIsNativeGasIncludedSupported: (
      state,
      action: PayloadAction<boolean>,
    ) => {
      state.isNativeGasIncludedSupported = action.payload;
    },
    setAbTestContext: (
      state,
      action: PayloadAction<BridgeState['abTestContext']>,
    ) => {
      state.abTestContext = action.payload;
    },
    setTokenSelectorNetworkFilter: (
      state,
      action: PayloadAction<CaipChainId | undefined>,
    ) => {
      state.tokenSelectorNetworkFilter = action.payload;
    },
    setOrdersNetworkFilter: (
      state,
      action: PayloadAction<CaipChainId | undefined>,
    ) => {
      state.ordersNetworkFilter = action.payload;
    },
    setVisiblePillChainIds: (
      state,
      action: PayloadAction<CaipChainId[] | undefined>,
    ) => {
      state.visiblePillChainIds = action.payload;
    },
    /**
     * Sets the requestId of the manually selected quote.
     * Pass undefined to reset to the recommended quote.
     */
    setSelectedQuoteRequestId: (
      state,
      action: PayloadAction<string | undefined>,
    ) => {
      state.selectedQuoteRequestId = action.payload;
    },
    updateHardwareWalletsSwaps: (
      state,
      action: PayloadAction<HardwareWalletsSwapsEvent>,
    ) => {
      state.hardwareWalletsSwaps = hardwareWalletsSwapsReducer(
        state.hardwareWalletsSwaps,
        action.payload,
      );
    },
    resetHardwareWalletsSwaps: (state) => {
      state.hardwareWalletsSwaps = initialHardwareWalletsSwapsState;
    },
    setBatchSellSourceTokens: (state, action: PayloadAction<BridgeToken[]>) => {
      state.batchSellSourceTokens = action.payload.map(normalizeBridgeToken);
    },
    setBatchSellSourceTokenAmount: (
      state,
      action: PayloadAction<{
        assetId: CaipAssetType;
        amount: string | undefined;
      }>,
    ) => {
      state.batchSellSourceTokenAmounts[action.payload.assetId] =
        action.payload.amount;
    },
    setBatchSellSourceTokenAmounts: (
      state,
      action: PayloadAction<BridgeState['batchSellSourceTokenAmounts']>,
    ) => {
      state.batchSellSourceTokenAmounts = action.payload;
    },
    setBatchSellDestToken: (
      state,
      action: PayloadAction<BridgeToken | undefined>,
    ) => {
      state.batchSellDestToken = normalizeBridgeToken(action.payload);
    },
    setBatchSellTokenSlippage: (
      state,
      action: PayloadAction<{
        assetId: CaipAssetType;
        slippage: string | undefined;
      }>,
    ) => {
      state.batchSellSlippages[action.payload.assetId] =
        action.payload.slippage;
    },
    setBatchSellTokenSlippages: (
      state,
      action: PayloadAction<BridgeState['batchSellSlippages']>,
    ) => {
      state.batchSellSlippages = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(setSourceTokenExchangeRate.pending, (state) => {
      if (state.sourceToken) {
        state.sourceToken.currencyExchangeRate = undefined;
      }
    });
    builder.addCase(setDestTokenExchangeRate.pending, (state) => {
      if (state.destToken) {
        state.destToken.currencyExchangeRate = undefined;
      }
    });
    builder.addCase(setSourceTokenExchangeRate.fulfilled, (state, action) => {
      if (
        state.sourceToken &&
        // Make sure the fetched exchange rate is for the correct token
        action.meta.arg.chainId === state.sourceToken.chainId &&
        action.meta.arg.tokenAddress === state.sourceToken.address
      ) {
        const rate = action.payload;
        state.sourceToken.currencyExchangeRate =
          typeof rate === 'number' ? rate : undefined;
      }
    });
    builder.addCase(setDestTokenExchangeRate.fulfilled, (state, action) => {
      if (
        state.destToken &&
        // Make sure the fetched exchange rate is for the correct token
        action.meta.arg.chainId === state.destToken.chainId &&
        action.meta.arg.tokenAddress === state.destToken.address
      ) {
        const rate = action.payload;
        state.destToken.currencyExchangeRate =
          typeof rate === 'number' ? rate : undefined;
      }
    });
  },
});

const { actions, reducer } = slice;

export default reducer;

// Base selectors
const selectBridgeState = (state: RootState) => state[name];

// Derived selectors using createSelector
/**
 * @deprecated Use BridgeSessionProvider.quoteParams instead
 */
export const selectSourceAmount = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.sourceAmount,
);

export const selectDestAmount = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.destAmount,
);

export const selectRecurring = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.recurring ?? initialRecurringState,
);

export const selectRecurringEveryValue = createSelector(
  selectRecurring,
  (recurring) => recurring.everyValue,
);

export const selectRecurringEveryUnit = createSelector(
  selectRecurring,
  (recurring) => recurring.everyUnit,
);

export const selectRecurringRepeatCount = createSelector(
  selectRecurring,
  (recurring) => recurring.repeatCount,
);

export const selectRecurringPriceRange = createSelector(
  selectRecurring,
  (recurring) => recurring.priceRange,
);

export const selectRecurringPriceTolerance = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.recurringPriceTolerance,
);

export const selectRecurringScheduleValidation = createSelector(
  selectRecurring,
  validateRecurringSchedule,
);

export const selectIsMaxSourceAmount = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isMaxSourceAmount ?? false,
);

export const selectBridgeViewMode = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.bridgeViewMode,
);

export const selectBridgeFeatureFlags = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const bridgeConfig = remoteFeatureFlags.bridgeConfigV2;

    const featureFlags = selectBridgeFeatureFlagsBase({
      remoteFeatureFlags: {
        bridgeConfig,
      },
    });

    if (hasMinimumRequiredVersion(featureFlags.minimumVersion)) {
      return featureFlags;
    }

    return selectBridgeFeatureFlagsBase({
      remoteFeatureFlags: {
        bridgeConfig: DEFAULT_FEATURE_FLAG_CONFIG,
      },
    });
  },
);

function formatBatchSellStablecoinAssetId(
  assetId: CaipAssetType,
): CaipAssetType | undefined {
  try {
    const { assetNamespace, assetReference, chainId } =
      parseCaipAssetType(assetId);

    if (chainId.startsWith('eip155:') && assetNamespace === 'erc20') {
      return formatAddressToAssetId(assetReference, chainId);
    }

    return formatAddressToAssetId(assetId) ?? assetId;
  } catch {
    return undefined;
  }
}

function getBridgeTokenMetadata(
  assetId: CaipAssetType,
): BridgeToken | undefined {
  const formattedAssetId = formatBatchSellStablecoinAssetId(assetId);

  if (!formattedAssetId) {
    return undefined;
  }

  const metadataAssetIds = Object.keys(BridgeTokenMetadata) as CaipAssetType[];
  const metadataAssetId = metadataAssetIds.find((bridgeTokenMetadataAssetId) =>
    assetIdsMatch(
      formatBatchSellStablecoinAssetId(bridgeTokenMetadataAssetId),
      formattedAssetId,
    ),
  );
  const tokenMetadata = metadataAssetId
    ? BridgeTokenMetadata[metadataAssetId]
    : undefined;

  if (!tokenMetadata) {
    return undefined;
  }

  const { assetNamespace, assetReference, chainId } =
    parseCaipAssetType(formattedAssetId);

  if (chainId.startsWith('eip155:') && assetNamespace === 'erc20') {
    return {
      ...tokenMetadata,
      address: assetReference,
    };
  }

  return tokenMetadata;
}

function getBatchSellDestStablecoinMetadata(
  stablecoinAssetIds: CaipAssetType[],
): BridgeToken[] {
  return stablecoinAssetIds.reduce<BridgeToken[]>(
    (stablecoins, stablecoinAssetId) => {
      const tokenMetadata = getBridgeTokenMetadata(stablecoinAssetId);

      if (tokenMetadata) {
        stablecoins.push(tokenMetadata);
      }

      return stablecoins;
    },
    [],
  );
}

export const selectBatchSellDestStablecoinsByChain = createSelector(
  selectBridgeFeatureFlags,
  (bridgeFeatureFlags): Partial<Record<CaipChainId, BridgeToken[]>> =>
    Object.entries(bridgeFeatureFlags.chains ?? {}).reduce<
      Partial<Record<CaipChainId, BridgeToken[]>>
    >((stablecoinsByChain, [chainId, chainConfig]) => {
      const stablecoins = getBatchSellDestStablecoinMetadata(
        chainConfig.batchSellDestStablecoins ?? [],
      );

      if (stablecoins.length > 0) {
        stablecoinsByChain[chainId as CaipChainId] = stablecoins;
      }

      return stablecoinsByChain;
    }, {}),
);

export const selectBatchSellDestStablecoins = createSelector(
  selectBridgeFeatureFlags,
  (_state: RootState, chainId?: BridgeToken['chainId']) =>
    chainId ? formatChainIdToCaip(chainId) : undefined,
  (bridgeFeatureFlags, chainId): BridgeToken[] => {
    if (!chainId) {
      return [];
    }

    const batchSellDestStablecoins =
      bridgeFeatureFlags.chains?.[chainId]?.batchSellDestStablecoins ?? [];

    return getBatchSellDestStablecoinMetadata(batchSellDestStablecoins);
  },
);

/**
 * Checks whether a CAIP chain ID from chainRanking is supported by this version of the client.
 * This ensures that chains added to the remote chainRanking flag in the future
 * won't be surfaced by older app versions that lack support for them.
 */
const isAllowedBridgeChainId = (caipChainId: string): boolean => {
  if (caipChainId.startsWith('eip155:')) {
    const hexChainId = formatChainIdToHex(caipChainId);
    return ALLOWED_BRIDGE_CHAIN_IDS.includes(
      hexChainId as AllowedBridgeChainIds,
    );
  }
  return ALLOWED_BRIDGE_CHAIN_IDS.includes(
    caipChainId as AllowedBridgeChainIds,
  );
};

/**
 * Selector that returns chainRanking from feature flags filtered by
 * ALLOWED_BRIDGE_CHAIN_IDS. This ensures chains added to the remote flag
 * in the future won't be surfaced by older app versions that lack support.
 *
 * When `enabledChainIds` is provided, it fully replaces the
 * ALLOWED_BRIDGE_CHAIN_IDS filter: only chains present in `enabledChainIds`
 * are returned. Callers that pass this argument must pass a stable
 * (e.g. module-level) array reference to avoid busting memoization.
 */
export const selectAllowedChainRanking = createSelector(
  selectBridgeFeatureFlags,
  (_state: RootState, enabledChainIds?: CaipChainId[]) => enabledChainIds,
  (bridgeFeatureFlags, enabledChainIds) => {
    const chainRanking = bridgeFeatureFlags.chainRanking ?? [];

    if (enabledChainIds) {
      const enabledChainIdsSet = new Set(enabledChainIds);
      return chainRanking.filter((chain) =>
        enabledChainIdsSet.has(chain.chainId),
      );
    }

    return chainRanking.filter((chain) =>
      isAllowedBridgeChainId(chain.chainId),
    );
  },
);

/**
 * Factory selector that returns a function to check if bridge is enabled for a source chain.
 * Use this when you need to check multiple chain IDs or when the chain ID is determined after render.
 * @example
 * const getIsBridgeEnabledSource = useSelector(selectIsBridgeEnabledSourceFactory);
 * const isBridgeEnabledSource = getIsBridgeEnabledSource(chainId);
 */
export const selectIsBridgeEnabledSourceFactory = createSelector(
  // Called with only `state`: selectIsBridgeEnabledSourceFactory is itself
  // used as an input selector to selectIsBridgeEnabledSource, which is
  // invoked with a `chainId` second argument. Reselect forwards outer
  // arguments to input selectors, so without this wrapper that chainId
  // would leak into selectAllowedChainRanking's `enabledChainIds` param.
  (state: RootState) => selectAllowedChainRanking(state),
  (allowedChains) => (chainId: Hex | CaipChainId) => {
    const caipChainId = formatChainIdToCaip(chainId);
    return allowedChains.some((chain) => chain.chainId === caipChainId);
  },
);

/**
 * Selector that determines if swap functionality is enabled
 * Combines all the conditions needed for swap functionality to be available
 */
export const selectIsSwapsEnabled = createSelector(
  [selectCanSignTransactions, selectBasicFunctionalityEnabled],
  (canSignTransactions, basicFunctionalityEnabled) =>
    canSignTransactions && basicFunctionalityEnabled,
);

export const selectTopAssetsFromFeatureFlags = createSelector(
  selectBridgeFeatureFlags,
  (_: RootState, chainId: Hex | CaipChainId | undefined) => chainId,
  (bridgeFeatureFlags, chainId) =>
    chainId
      ? bridgeFeatureFlags.chains[formatChainIdToCaip(chainId)]?.topAssets
      : undefined,
);

/**
 * Returns full MultichainNetworkConfiguration objects for networks that are both:
 * 1. In the allowed chainRanking (supported by this client version + enabled via feature flags)
 * 2. Configured by the user
 * TODO The MultichainNetworkConfiguration.chainId type is wrong. It can be both Hex or CaipChainId.
 */
export const selectEnabledSourceChains = createSelector(
  // Called with only `state` for the same reason as
  // selectIsBridgeEnabledSourceFactory above: guards against any outer
  // selector args leaking into selectAllowedChainRanking's `enabledChainIds`.
  (state: RootState) => selectAllowedChainRanking(state),
  selectNetworkConfigurations,
  (allowedChainRanking, networkConfigurations) => {
    const allowedCaipIds = new Set(allowedChainRanking.map((c) => c.chainId));
    return uniqBy(Object.values(networkConfigurations), 'chainId').filter(
      ({ chainId }) => allowedCaipIds.has(formatChainIdToCaip(chainId)),
    );
  },
);

// Combined selectors for related state

/**
 * @deprecated Use BridgeSessionProvider.quoteParams instead
 */
export const selectSourceToken = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.sourceToken,
);

/**
 * @deprecated Use BridgeSessionProvider.quoteParams instead
 */
export const selectDestToken = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.destToken,
);

export const selectSelectedSourceChainIds = createSelector(
  selectBridgeState,
  selectEnabledSourceChains,
  (bridgeState, enabledSourceChains) => {
    // If selectedSourceChainIds is undefined, use the chainIds from enabledSourceChains
    if (bridgeState.selectedSourceChainIds === undefined) {
      return enabledSourceChains.map((chain) => chain.chainId);
    }
    return bridgeState.selectedSourceChainIds;
  },
);

export const selectSelectedDestChainId = createSelector(
  selectBridgeState,
  selectSourceToken,
  (bridgeState, sourceToken) => {
    // If selectedDestChainIds is undefined, use the same chain as the source token
    if (bridgeState.selectedDestChainId === undefined) {
      return sourceToken?.chainId;
    }
    return bridgeState.selectedDestChainId;
  },
);

/**
 * @deprecated Use BridgeSessionProvider.quoteParams instead
 */
export const selectSlippage = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.slippage,
);

export const selectIsSlippageUserOverride = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isSlippageUserOverride,
);

export const selectLimitOrderCostTolerance = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.limitOrderCostTolerance,
);

export const selectLimitOrderExpirationMinutes = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.limitOrderExpirationMinutes,
);

export const selectLimitOrderMarketComparison = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.limitOrderMarketComparison,
);

/**
 * @deprecated Use BridgeSessionProvider.quoteParams instead
 */
export const selectDestAddress = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.destAddress,
);

export const selectSelectedQuoteRequestId = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.selectedQuoteRequestId,
);

export const selectBridgeBalanceRefreshKey = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.balanceRefreshKey,
);

export const selectBatchSellSourceTokens = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.batchSellSourceTokens,
);

export const selectBatchSellSourceTokenAmounts = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.batchSellSourceTokenAmounts ?? {},
);

export const selectBatchSellDestToken = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.batchSellDestToken,
);

export const selectBatchSellSlippages = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.batchSellSlippages ?? {},
);

// Selectors for gas included STX/SendBundle support
export const selectIsGasIncludedSTXSendBundleSupported = (state: RootState) =>
  state.bridge.isGasIncludedSTXSendBundleSupported;

// Selector for 7702 gas included support
export const selectIsGasIncluded7702Supported = (state: RootState) =>
  state.bridge.isGasIncluded7702Supported;

export const selectIsNativeGasIncludedSupported = (state: RootState) =>
  state.bridge.isNativeGasIncludedSupported;

const EMPTY_GAS_FEE_ESTIMATES_BY_CHAIN_ID = {};
const EMPTY_HISTORICAL_PRICES = {};

const selectGasFeeEstimatesByChainIdForBridge = (state: RootState) =>
  state.engine.backgroundState.GasFeeController.gasFeeEstimatesByChainId ??
  EMPTY_GAS_FEE_ESTIMATES_BY_CHAIN_ID;

const selectBridgeConfig = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => remoteFeatureFlags.bridgeConfig,
);

export const selectControllerFields = createSelector(
  selectBridgeControllerState,
  selectGasFeeEstimatesByChainIdForBridge,
  getMultichainAssetsRatesControllerConversionRates,
  getTokenRatesControllerMarketData,
  getCurrencyRateControllerCurrencyRates,
  getCurrencyRateControllerCurrentCurrency,
  selectBridgeConfig,
  selectAnalyticsEnabled,
  (
    bridgeControllerState,
    gasFeeEstimatesByChainId,
    conversionRates,
    marketData,
    currencyRates,
    currentCurrency,
    bridgeConfig,
    isAnalyticsEnabled,
  ) => ({
    ...bridgeControllerState,
    gasFeeEstimatesByChainId,
    conversionRates,
    historicalPrices: EMPTY_HISTORICAL_PRICES,
    marketData,
    currencyRates,
    currentCurrency,
    participateInMetaMetrics: Boolean(isAnalyticsEnabled),
    remoteFeatureFlags: {
      bridgeConfig,
    },
  }),
);

export const selectBridgeQuotes = createSelector(
  selectControllerFields,
  selectSelectedQuoteRequestId,
  (readOnlyRequiredControllerFields, selectedQuoteRequestId) => {
    // This is a workaround to enable adding metadata to intent
    // quotes during QuoteResponse migration.
    const clonedQuotes = cloneDeep(readOnlyRequiredControllerFields.quotes);
    const requiredControllerFields = {
      ...readOnlyRequiredControllerFields,
      quotes: clonedQuotes,
    };
    // First get all quotes
    const allQuotesResult = selectBridgeQuotesBase(requiredControllerFields, {
      sortOrder: SortOrder.COST_ASC,
      selectedQuote: null,
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
    });

    // If no selectedQuoteRequestId, return the default result
    if (!selectedQuoteRequestId) {
      return allQuotesResult;
    }

    // Find the quote with the matching requestId
    const selectedQuote = allQuotesResult.sortedQuotes?.find(
      (quote) => quote.quote.requestId === selectedQuoteRequestId,
    );

    // If found, recalculate with the selected quote
    if (selectedQuote) {
      return selectBridgeQuotesBase(requiredControllerFields, {
        sortOrder: SortOrder.COST_ASC,
        selectedQuote,
        migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
      });
    }

    // If not found, return default result
    return allQuotesResult;
  },
);

export const selectBatchSellQuotes = createSelector(
  selectControllerFields,
  (requiredControllerFields) =>
    selectBatchSellQuotesBase(requiredControllerFields, {
      sortOrder: SortOrder.COST_ASC,
      requestCount: requiredControllerFields.quoteRequest.length,
      selectedQuote: null,
      migrationPhase: BRIDGE_QUOTE_RESPONSE_MIGRATION_PHASE,
    }),
);

export const selectBatchSellTrades = createSelector(
  selectControllerFields,
  (requiredControllerFields) =>
    selectBatchSellTradesBase(requiredControllerFields),
);

export const selectIsSolanaSourced = createSelector(
  selectSourceToken,
  (sourceToken) => sourceToken?.chainId && isSolanaChainId(sourceToken.chainId),
);

export const selectIsNonEvmSourced = createSelector(
  selectSourceToken,
  (sourceToken) => sourceToken?.chainId && isNonEvmChainId(sourceToken.chainId),
);

export const selectIsSolanaToNonSolana = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    isSolanaChainId(sourceToken.chainId) &&
    destToken?.chainId &&
    !isSolanaChainId(destToken.chainId),
);

export const selectIsEvmToNonEvm = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    !isNonEvmChainId(sourceToken.chainId) &&
    destToken?.chainId &&
    isNonEvmChainId(destToken.chainId),
);

export const selectIsNonEvmToEvm = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    isNonEvmChainId(sourceToken.chainId) &&
    destToken?.chainId &&
    !isNonEvmChainId(destToken.chainId),
);

export const selectIsNonEvmNonEvmBridge = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    isNonEvmChainId(sourceToken.chainId) &&
    destToken?.chainId &&
    isNonEvmChainId(destToken.chainId) &&
    sourceToken.chainId !== destToken.chainId,
);

export const selectIsSolanaSwap = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    isSolanaChainId(sourceToken.chainId) &&
    destToken?.chainId &&
    isSolanaChainId(destToken.chainId),
);

export const selectIsEvmNonEvmBridge = createSelector(
  selectIsEvmToNonEvm,
  selectIsNonEvmToEvm,
  (isEvmToNonEvm, isNonEvmToEvm) => isEvmToNonEvm || isNonEvmToEvm,
);

export const selectIsBridge = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    destToken?.chainId &&
    sourceToken.chainId !== destToken.chainId,
);

export const selectIsSwap = createSelector(
  selectSourceToken,
  selectDestToken,
  (sourceToken, destToken) =>
    sourceToken?.chainId &&
    destToken?.chainId &&
    sourceToken.chainId === destToken.chainId,
);

export const selectIsEvmSwap = createSelector(
  selectIsSwap,
  selectIsSolanaSwap,
  (isSwap, isSolanaSwap) => isSwap && !isSolanaSwap,
);

/**
 * Same-chain EVM swap involving a stock RWA token while `selectRWAEnabledFlag` is true.
 * Composes existing selectors; used for auto slippage (same idea as Solana same-chain).
 */
export const selectIsRwaSwap = createSelector(
  selectIsEvmSwap,
  selectSourceToken,
  selectDestToken,
  selectRWAEnabledFlag,
  (isEvmSwap, sourceToken, destToken, isRwaEnabled) =>
    isEvmSwap &&
    (isStockRwaBridgeToken(sourceToken, isRwaEnabled) ||
      isStockRwaBridgeToken(destToken, isRwaEnabled)),
);

/**
 * True when at least one stock-RWA leg is fully closed — i.e. neither in regular market
 * hours nor in an off-hours window — at the given timestamp.
 *
 * Accepts an optional `nowMs` parameter so callers can inject the current time
 * (useful for testing without mocking `Date`). Defaults to `Date.now()`.
 *
 * NOTE: Because this selector calls `nowMs` at evaluation time it is NOT memoised
 * via `createSelector` — market status changes continuously and must be re-checked
 * on each render cycle that cares about it.
 */
export const selectIsStockMarketClosed = (
  state: RootState,
  nowMs: number = Date.now(),
): boolean => {
  const sourceToken = selectSourceToken(state);
  const destToken = selectDestToken(state);
  const isRwaEnabled = selectRWAEnabledFlag(state);

  const isFullyClosed = (token: ReturnType<typeof selectSourceToken>) =>
    isStockRwaBridgeToken(token, isRwaEnabled) &&
    !isTokenTradableAt(token, isRwaEnabled, nowMs);

  return isFullyClosed(sourceToken) || isFullyClosed(destToken);
};

/**
 * True when the current swap is tradable only via an off-hours window — meaning at least
 * one leg is a stock RWA token that is in off-hours but NOT in regular market hours, AND
 * no leg is fully closed.
 *
 * Off-hours and market-closed are mutually exclusive: if any leg is fully closed this
 * returns `false`.
 *
 * Accepts an optional `nowMs` parameter (same rationale as `selectIsStockMarketClosed`).
 */
export const selectIsInOffHoursTrading = (
  state: RootState,
  nowMs: number = Date.now(),
): boolean => {
  if (selectIsStockMarketClosed(state, nowMs)) return false;

  const sourceToken = selectSourceToken(state);
  const destToken = selectDestToken(state);
  const isRwaEnabled = selectRWAEnabledFlag(state);

  const inOffHours = (token: ReturnType<typeof selectSourceToken>) =>
    isStockRwaBridgeToken(token, isRwaEnabled) &&
    isTokenInOffHoursAt(token, isRwaEnabled, nowMs);

  return inOffHours(sourceToken) || inOffHours(destToken);
};

export const selectIsSubmittingTx = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isSubmittingTx,
);

export const selectHardwareWalletsSwaps = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.hardwareWalletsSwaps,
);

export const selectIsSelectingRecipient = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isSelectingRecipient,
);

export const selectIsSelectingToken = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isSelectingToken,
);

export const selectTokenSelectorNetworkFilter = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.tokenSelectorNetworkFilter,
);

export const selectOrdersNetworkFilter = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.ordersNetworkFilter,
);

export const selectVisiblePillChainIds = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.visiblePillChainIds,
);

export const selectIsDestTokenManuallySet = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.isDestTokenManuallySet,
);

export const selectAbTestContext = createSelector(
  selectBridgeState,
  (bridgeState) => bridgeState.abTestContext,
);

export const selectIsGaslessSwapEnabled = createSelector(
  selectIsSwap,
  selectBridgeFeatureFlags,
  (_: RootState, chainId: Hex | CaipChainId) => chainId,
  (isSwap, bridgeFeatureFlags, chainId) => {
    const caipChainId = formatChainIdToCaip(chainId);
    const chainConfig = bridgeFeatureFlags.chains[caipChainId];
    return isSwap && chainConfig?.isGaslessSwapEnabled === true;
  },
);

export const selectNoFeeAssets = createSelector(
  selectBridgeFeatureFlags,
  (_: RootState, chainId: Hex | CaipChainId | undefined) => chainId,
  (bridgeFeatureFlags, chainId) => {
    if (!chainId) {
      return [];
    }
    const caipChainId = formatChainIdToCaip(chainId);
    return bridgeFeatureFlags.chains[caipChainId]?.noFeeAssets;
  },
);

export const selectBip44DefaultPair = createSelector(
  selectBridgeFeatureFlags,
  selectChainId,
  (bridgeFeatureFlags, chainId) => {
    const caipChainId = formatChainIdToCaip(chainId);
    const { namespace } = parseCaipChainId(caipChainId);
    const bip44DefaultPair =
      bridgeFeatureFlags.bip44DefaultPairs?.[namespace]?.standard;

    if (!bip44DefaultPair) {
      return undefined;
    }

    // If 0th entry doesn't exist, error thrown and we return undefined
    const pairs = Object.entries(bip44DefaultPair);
    const sourceAssetId = pairs[0]?.[0];
    const destAssetId = pairs[0]?.[1];
    const sourceAsset =
      Bip44TokensForDefaultPairs[sourceAssetId as CaipAssetType];
    const destAsset = Bip44TokensForDefaultPairs[destAssetId as CaipAssetType];

    if (!sourceAsset || !destAsset) {
      return undefined;
    }

    return { sourceAsset, destAsset };
  },
);

export const selectIsBridgeEnabledSource = createSelector(
  selectIsBridgeEnabledSourceFactory,
  (_: RootState, chainId: Hex | CaipChainId) => chainId,
  (getIsBridgeEnabledSource, chainId) => getIsBridgeEnabledSource(chainId),
);

export const selectQuoteStreamComplete = (
  state: RootState,
): QuoteStreamCompleteData | null =>
  state.engine.backgroundState.BridgeController.quoteStreamComplete ?? null;

// Actions
export const {
  setSourceAmount,
  setSourceAmountAsMax,
  setDestAmount,
  setRecurringEveryValue,
  setRecurringRepeatCount,
  setRecurringEveryUnit,
  setRecurringPriceRange,
  setRecurringPriceTolerance,
  resetBridgeState,
  resetBridgeTokenInputs,
  resetBridgeDestToken,
  incrementBridgeBalanceRefreshKey,
  setSourceToken,
  setDestToken,
  setIsDestTokenManuallySet,
  setSelectedSourceChainIds,
  setSelectedDestChainId,
  setSlippage,
  setSlippageUserOverride,
  setLimitOrderCostTolerance,
  setLimitOrderExpirationMinutes,
  setLimitOrderMarketComparison,
  setDestAddress,
  setIsSubmittingTx,
  setBridgeViewMode,
  setIsSelectingRecipient,
  setIsSelectingToken,
  setIsGasIncludedSTXSendBundleSupported,
  setIsGasIncluded7702Supported,
  setIsNativeGasIncludedSupported,
  setAbTestContext,
  setTokenSelectorNetworkFilter,
  setOrdersNetworkFilter,
  setVisiblePillChainIds,
  setSelectedQuoteRequestId,
  updateHardwareWalletsSwaps,
  resetHardwareWalletsSwaps,
  setBatchSellSourceTokens,
  setBatchSellSourceTokenAmount,
  setBatchSellSourceTokenAmounts,
  setBatchSellDestToken,
  setBatchSellTokenSlippage,
  setBatchSellTokenSlippages,
} = actions;
