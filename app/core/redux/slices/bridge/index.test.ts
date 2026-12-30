/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  bridgeTestState,
  initialState as mockRootState,
} from '../../../../components/UI/Bridge/_mocks_/initialState';
import reducer, {
  initialState,
  setSourceAmount,
  setDestAmount,
  resetBridgeState,
  resetBridgeDestToken,
  setSlippage,
  setSlippageUserOverride,
  setLimitOrderCostTolerance,
  selectLimitOrderCostTolerance,
  setLimitOrderExpirationMinutes,
  selectLimitOrderExpirationMinutes,
  setLimitOrderMarketComparison,
  setBridgeViewMode,
  selectBridgeViewMode,
  setSourceToken,
  setDestToken,
  setIsDestTokenManuallySet,
  selectIsDestTokenManuallySet,
  selectBip44DefaultPair,
  selectIsBridgeEnabledSource,
  selectAllowedChainRanking,
  setTokenSelectorNetworkFilter,
  selectTokenSelectorNetworkFilter,
  setOrdersNetworkFilter,
  selectOrdersNetworkFilter,
  setVisiblePillChainIds,
  selectVisiblePillChainIds,
  setSelectedQuoteRequestId,
  selectSelectedQuoteRequestId,
  selectIsRwaSwap,
  selectIsStockMarketClosed,
  selectIsInOffHoursTrading,
  setBatchSellSourceTokens,
  selectBatchSellSourceTokens,
  setBatchSellSourceTokenAmount,
  setBatchSellSourceTokenAmounts,
  selectBatchSellSourceTokenAmounts,
  setBatchSellDestToken,
  selectBatchSellDestToken,
  selectBatchSellDestStablecoins,
  selectBatchSellDestStablecoinsByChain,
  selectHardwareWalletsSwaps,
  updateHardwareWalletsSwaps,
  selectBridgeQuotes,
  selectBatchSellQuotes,
  selectBatchSellTrades,
  selectControllerFields,
  selectBatchSellSlippages,
  setBatchSellTokenSlippage,
  setBatchSellTokenSlippages,
  selectIsNonEvmSourced,
  setRecurringEveryValue,
  setRecurringRepeatCount,
  setRecurringEveryUnit,
  setRecurringPriceRange,
  setRecurringPriceTolerance,
  selectRecurring,
  selectRecurringPriceRange,
  selectRecurringPriceTolerance,
  selectRecurringScheduleValidation,
} from '.';
import { FEATURE_FLAG_NAME } from '../../../../selectors/featureFlagController/rwa';
import {
  BridgeToken,
  BridgeViewMode,
} from '../../../../components/UI/Bridge/types';
import {
  CaipAssetType,
  CaipChainId,
  parseCaipAssetType,
} from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { RootState } from '../../../../reducers';
import { cloneDeep } from 'lodash';
import { BridgeTokenMetadata } from '../../../../components/UI/Bridge/constants/tokens';
import { RecurringScheduleErrorCode } from '../../../../components/UI/Bridge/utils/recurringSchedule';
import type { SwapsLimitOrderExpirationMinutes } from '../../../../components/UI/Bridge/constants/limitOrders';
import {
  HardwareWalletsSwapsEventType,
  HardwareWalletsSwapsStatus,
  initialHardwareWalletsSwapsState,
} from '../../../../components/UI/HardwareWallet/Swaps/HardwareWalletsSwaps.state';
import { formatAddressToAssetId } from '@metamask/bridge-controller';

describe('bridge slice', () => {
  function getChecksummedBridgeTokenMetadata(assetId: CaipAssetType) {
    const metadata = BridgeTokenMetadata[assetId];
    const formattedAssetId = formatAddressToAssetId(
      metadata.address,
      metadata.chainId,
    ) as CaipAssetType;
    const { assetReference } = parseCaipAssetType(formattedAssetId);

    return {
      ...metadata,
      address: assetReference,
    };
  }

  const mockToken: BridgeToken = {
    address: '0x123',
    symbol: 'ETH',
    decimals: 18,
    image: 'https://example.com/eth.png',
    chainId: '0x1' as Hex,
    name: 'Ethereum',
    balance: '100',
    balanceFiat: '100',
  };

  const mockDestToken: BridgeToken = {
    address: '0x456',
    symbol: 'USDC',
    decimals: 6,
    image: 'https://example.com/usdc.png',
    chainId: '0x2' as Hex,
    name: 'USDC',
    balance: '100',
    balanceFiat: '100',
  };

  const polygonNativeToken: BridgeToken = {
    address: '0x0000000000000000000000000000000000001010',
    symbol: 'POL',
    decimals: 18,
    image: '',
    chainId: '0x89' as Hex,
    name: 'POL',
  };

  describe('initial state', () => {
    it('has correct initial state', () => {
      expect(initialState).toEqual({
        bridgeViewMode: undefined,
        sourceAmount: undefined,
        destAmount: undefined,
        sourceToken: undefined,
        destToken: undefined,
        isGasIncludedSTXSendBundleSupported: false,
        isGasIncluded7702Supported: false,
        isNativeGasIncludedSupported: false,
        destAddress: undefined,
        selectedSourceChainIds: undefined,
        selectedDestChainId: undefined,
        slippage: undefined,
        isSlippageUserOverride: false,
        isSubmittingTx: false,
        isSelectingRecipient: false,
        isSelectingToken: false,
        isMaxSourceAmount: false,
        isDestTokenManuallySet: false,
        tokenSelectorNetworkFilter: undefined,
        visiblePillChainIds: undefined,
        selectedQuoteRequestId: undefined,
        balanceRefreshKey: 0,
        abTestContext: undefined,
        hardwareWalletsSwaps: initialHardwareWalletsSwapsState,
        batchSellSourceTokens: [],
        batchSellSourceTokenAmounts: {},
        batchSellDestToken: undefined,
        batchSellSlippages: {},
        recurring: {
          everyValue: '1',
          everyUnit: 'hour',
          repeatCount: '10',
          priceRange: undefined,
        },
        ordersNetworkFilter: undefined,
      });
    });
  });

  describe('setBridgeViewMode', () => {
    it('should set the bridge view mode to Bridge', () => {
      const viewMode = BridgeViewMode.Bridge;
      const action = setBridgeViewMode(viewMode);
      const state = reducer(initialState, action);

      expect(state.bridgeViewMode).toBe(viewMode);
    });

    it('should set the bridge view mode to Swap', () => {
      const viewMode = BridgeViewMode.Swap;
      const action = setBridgeViewMode(viewMode);
      const state = reducer(initialState, action);

      expect(state.bridgeViewMode).toBe(viewMode);
    });

    it('should set the bridge view mode to Unified', () => {
      const viewMode = BridgeViewMode.Unified;
      const action = setBridgeViewMode(viewMode);
      const state = reducer(initialState, action);

      expect(state.bridgeViewMode).toBe(viewMode);
    });

    it('should update bridge view mode from existing state', () => {
      const currentState = {
        ...initialState,
        bridgeViewMode: BridgeViewMode.Bridge,
      };
      const newViewMode = BridgeViewMode.Swap;
      const action = setBridgeViewMode(newViewMode);
      const state = reducer(currentState, action);

      expect(state.bridgeViewMode).toBe(newViewMode);
    });
  });

  describe('selectBridgeViewMode', () => {
    it('should select bridge view mode from state', () => {
      const mockState = {
        bridge: {
          ...initialState,
          bridgeViewMode: BridgeViewMode.Bridge,
        },
      } as RootState;

      const result = selectBridgeViewMode(mockState);
      expect(result).toBe(BridgeViewMode.Bridge);
    });

    it('should select undefined bridge view mode from initial state', () => {
      const mockState = {
        bridge: initialState,
      } as RootState;

      const result = selectBridgeViewMode(mockState);
      expect(result).toBeUndefined();
    });
  });

  describe('setSourceAmount', () => {
    it('should set the source amount', () => {
      const amount = '1.5';
      const action = setSourceAmount(amount);
      const state = reducer(initialState, action);

      expect(state.sourceAmount).toBe(amount);
    });

    it('should set source amount to undefined', () => {
      const action = setSourceAmount(undefined);
      const state = reducer(initialState, action);

      expect(state.sourceAmount).toBeUndefined();
    });
  });

  describe('setSlippage', () => {
    it('should set the slippage', () => {
      const slippage = '0.5';
      const action = setSlippage(slippage);
      const state = reducer(initialState, action);

      expect(state.slippage).toBe(slippage);
    });

    it('records an explicit Auto override', () => {
      const state = reducer(initialState, setSlippageUserOverride(undefined));

      expect(state.isSlippageUserOverride).toBe(true);
    });
  });

  describe('setLimitOrderCostTolerance', () => {
    it('defaults the limit order cost tolerance to undefined', () => {
      expect(initialState.limitOrderCostTolerance).toBeUndefined();
    });

    it('sets the limit order cost tolerance', () => {
      const state = reducer(initialState, setLimitOrderCostTolerance('0.5'));

      expect(state.limitOrderCostTolerance).toBe('0.5');
    });

    it('clears the limit order cost tolerance for the Auto option', () => {
      const stateWithCostTolerance = reducer(
        initialState,
        setLimitOrderCostTolerance('0.5'),
      );

      const state = reducer(
        stateWithCostTolerance,
        setLimitOrderCostTolerance(undefined),
      );

      expect(state.limitOrderCostTolerance).toBeUndefined();
    });

    it('leaves the swap slippage untouched', () => {
      const stateWithSlippage = reducer(initialState, setSlippage('2'));

      const state = reducer(
        stateWithSlippage,
        setLimitOrderCostTolerance('0.5'),
      );

      expect(state.slippage).toBe('2');
      expect(state.limitOrderCostTolerance).toBe('0.5');
    });
  });

  describe('selectLimitOrderCostTolerance', () => {
    it('returns the stored limit order cost tolerance', () => {
      const state = {
        ...mockRootState,
        bridge: {
          ...mockRootState.bridge,
          limitOrderCostTolerance: '0.5',
        },
      } as RootState;

      expect(selectLimitOrderCostTolerance(state)).toBe('0.5');
    });

    it('returns undefined when no cost tolerance is stored', () => {
      expect(selectLimitOrderCostTolerance(mockRootState)).toBeUndefined();
    });
  });

  describe('setLimitOrderExpirationMinutes', () => {
    it('sets the expiration preset without touching the cost tolerance', () => {
      const stateWithTolerance = reducer(
        initialState,
        setLimitOrderCostTolerance('0.5'),
      );

      const state = reducer(
        stateWithTolerance,
        setLimitOrderExpirationMinutes(10080),
      );

      expect(state.limitOrderCostTolerance).toBe('0.5');
      expect(state.limitOrderExpirationMinutes).toBe(10080);
    });
  });

  describe('selectLimitOrderExpirationMinutes', () => {
    it('returns the stored limit order expiration preset', () => {
      const state = {
        ...mockRootState,
        bridge: {
          ...mockRootState.bridge,
          limitOrderExpirationMinutes: 10080,
        },
      } as RootState;

      expect(selectLimitOrderExpirationMinutes(state)).toBe(10080);
    });

    it('returns undefined when no expiration preset is stored', () => {
      expect(selectLimitOrderExpirationMinutes(mockRootState)).toBeUndefined();
    });
  });

  describe('setLimitOrderMarketComparison', () => {
    it('keeps the stored comparison when the next object has the same values', () => {
      const first = reducer(
        initialState,
        setLimitOrderMarketComparison({
          label: '(-1.00% from market)',
          isNegative: true,
        }),
      );
      const second = reducer(
        first,
        setLimitOrderMarketComparison({
          label: '(-1.00% from market)',
          isNegative: true,
        }),
      );

      expect(second).toBe(first);
      expect(second.limitOrderMarketComparison).toBe(
        first.limitOrderMarketComparison,
      );
    });

    it('replaces the stored comparison when the displayed label changes', () => {
      const first = reducer(
        initialState,
        setLimitOrderMarketComparison({
          label: '(-1.00% from market)',
          isNegative: true,
        }),
      );
      const second = reducer(
        first,
        setLimitOrderMarketComparison({
          label: '(+2.00% from market)',
          isNegative: false,
        }),
      );

      expect(second.limitOrderMarketComparison).toEqual({
        label: '(+2.00% from market)',
        isNegative: false,
      });
    });

    it('clears the stored comparison when undefined is set', () => {
      const first = reducer(
        initialState,
        setLimitOrderMarketComparison({
          label: '(-1.00% from market)',
          isNegative: true,
        }),
      );
      const second = reducer(first, setLimitOrderMarketComparison(undefined));

      expect(second.limitOrderMarketComparison).toBeUndefined();
    });
  });

  describe('setDestAmount', () => {
    it('should set the destination amount', () => {
      const amount = '100';
      const action = setDestAmount(amount);
      const state = reducer(initialState, action);

      expect(state.destAmount).toBe(amount);
    });

    it('should set dest amount to undefined', () => {
      const action = setDestAmount(undefined);
      const state = reducer(initialState, action);

      expect(state.destAmount).toBeUndefined();
    });
  });

  describe('setDestToken', () => {
    it('normalizes Polygon native token address', () => {
      const state = reducer(initialState, setDestToken(polygonNativeToken));

      expect(state.destToken?.address).toBe(
        '0x0000000000000000000000000000000000000000',
      );
    });

    it('sets the destination token and updates selectedDestChainId', () => {
      const action = setDestToken(mockDestToken);
      const state = reducer(initialState, action);

      expect(state.destToken).toBe(mockDestToken);
      expect(state.selectedDestChainId).toBe(mockDestToken.chainId);
    });

    it('does not modify isDestTokenManuallySet flag', () => {
      const stateWithManualFlag = {
        ...initialState,
        isDestTokenManuallySet: true,
      };

      const action = setDestToken(mockDestToken);
      const state = reducer(stateWithManualFlag, action);

      expect(state.isDestTokenManuallySet).toBe(true);
    });

    it('clears slippage when the token changes', () => {
      const state = reducer(
        { ...initialState, slippage: '2', isSlippageUserOverride: true },
        setDestToken(mockDestToken),
      );

      expect(state.slippage).toBeUndefined();
      expect(state.isSlippageUserOverride).toBe(false);
    });
  });

  describe('setSourceToken', () => {
    it('normalizes Polygon native token address', () => {
      const state = reducer(initialState, setSourceToken(polygonNativeToken));

      expect(state.sourceToken?.address).toBe(
        '0x0000000000000000000000000000000000000000',
      );
    });

    it('clears slippage when the source token changes', () => {
      const state = reducer(
        { ...initialState, slippage: '2', isSlippageUserOverride: true },
        setSourceToken(mockToken),
      );

      expect(state.slippage).toBeUndefined();
      expect(state.isSlippageUserOverride).toBe(false);
    });

    it('keeps slippage when the source token identity is unchanged', () => {
      const state = reducer(
        {
          ...initialState,
          sourceToken: mockToken,
          slippage: '2',
          isSlippageUserOverride: true,
        },
        setSourceToken({ ...mockToken }),
      );

      expect(state.slippage).toBe('2');
      expect(state.isSlippageUserOverride).toBe(true);
    });

    it('clears slippage when the token address is unchanged on another network', () => {
      const state = reducer(
        {
          ...initialState,
          sourceToken: mockToken,
          slippage: '2',
          isSlippageUserOverride: true,
        },
        setSourceToken({
          ...mockToken,
          chainId: '0x89',
        }),
      );

      expect(state.slippage).toBeUndefined();
      expect(state.isSlippageUserOverride).toBe(false);
    });

    it('clears slippage when switching dest from wallet mUSD to Money account', () => {
      const walletMusd: BridgeToken = {
        ...mockToken,
        symbol: 'MUSD',
      };
      const moneyMusd: BridgeToken = {
        ...walletMusd,
        isMoneyToken: true,
      };
      const state = reducer(
        {
          ...initialState,
          destToken: walletMusd,
          slippage: '2',
          isSlippageUserOverride: true,
        },
        setDestToken(moneyMusd),
      );

      expect(state.slippage).toBeUndefined();
      expect(state.isSlippageUserOverride).toBe(false);
    });
  });

  describe('batch sell state', () => {
    it('sets final Batch Sell source tokens for handoff', () => {
      const state = reducer(
        initialState,
        setBatchSellSourceTokens([mockToken]),
      );

      expect(state.batchSellSourceTokens).toEqual([mockToken]);
    });

    it('normalizes Batch Sell source token addresses', () => {
      const state = reducer(
        initialState,
        setBatchSellSourceTokens([polygonNativeToken]),
      );

      expect(state.batchSellSourceTokens[0].address).toBe(
        '0x0000000000000000000000000000000000000000',
      );
    });

    it('selects final Batch Sell source tokens', () => {
      const mockState = {
        bridge: {
          ...initialState,
          batchSellSourceTokens: [mockToken],
        },
      } as RootState;

      expect(selectBatchSellSourceTokens(mockState)).toEqual([mockToken]);
    });

    it('sets Batch Sell source token amount by asset ID', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;

      const state = reducer(
        initialState,
        setBatchSellSourceTokenAmount({ assetId, amount: '1.5' }),
      );

      expect(state.batchSellSourceTokenAmounts[assetId]).toBe('1.5');
    });

    it('replaces Batch Sell source token amount map', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;

      const state = reducer(
        {
          ...initialState,
          batchSellSourceTokenAmounts: {
            'eip155:1/erc20:0xdac17f958d2ee523a2206206994597c13d831ec7': '0.5',
          },
        },
        setBatchSellSourceTokenAmounts({ [assetId]: '3' }),
      );

      expect(state.batchSellSourceTokenAmounts).toEqual({ [assetId]: '3' });
    });

    it('selects Batch Sell source token amount map', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;
      const mockState = {
        bridge: {
          ...initialState,
          batchSellSourceTokenAmounts: { [assetId]: '2' },
        },
      } as RootState;

      expect(selectBatchSellSourceTokenAmounts(mockState)).toEqual({
        [assetId]: '2',
      });
    });

    it('sets Batch Sell destination token metadata', () => {
      const state = reducer(initialState, setBatchSellDestToken(mockToken));

      expect(state.batchSellDestToken).toEqual(mockToken);
    });

    it('normalizes Batch Sell destination token addresses', () => {
      const state = reducer(
        initialState,
        setBatchSellDestToken(polygonNativeToken),
      );

      expect(state.batchSellDestToken?.address).toBe(
        '0x0000000000000000000000000000000000000000',
      );
    });

    it('selects Batch Sell destination token metadata', () => {
      const mockState = {
        bridge: {
          ...initialState,
          batchSellDestToken: mockToken,
        },
      } as RootState;

      expect(selectBatchSellDestToken(mockState)).toEqual(mockToken);
    });

    it('sets Batch Sell token slippage by asset ID', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;

      const state = reducer(
        initialState,
        setBatchSellTokenSlippage({ assetId, slippage: '2' }),
      );

      expect(state.batchSellSlippages[assetId]).toBe('2');
    });

    it('stores undefined Batch Sell token slippage for Auto', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;

      const state = reducer(
        initialState,
        setBatchSellTokenSlippage({ assetId, slippage: undefined }),
      );

      expect(state.batchSellSlippages).toHaveProperty(assetId, undefined);
    });

    it('replaces Batch Sell token slippage map', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;

      const state = reducer(
        {
          ...initialState,
          batchSellSlippages: {
            'eip155:1/erc20:0xdac17f958d2ee523a2206206994597c13d831ec7': '0.5',
          },
        },
        setBatchSellTokenSlippages({ [assetId]: '3' }),
      );

      expect(state.batchSellSlippages).toEqual({ [assetId]: '3' });
    });

    it('selects Batch Sell token slippage map', () => {
      const assetId =
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType;
      const mockState = {
        bridge: {
          ...initialState,
          batchSellSlippages: { [assetId]: '2' },
        },
      } as RootState;

      expect(selectBatchSellSlippages(mockState)).toEqual({ [assetId]: '2' });
    });
  });

  describe('setIsDestTokenManuallySet', () => {
    it('sets the flag to true', () => {
      const action = setIsDestTokenManuallySet(true);
      const state = reducer(initialState, action);

      expect(state.isDestTokenManuallySet).toBe(true);
    });

    it('sets the flag to false', () => {
      const stateWithManualFlag = {
        ...initialState,
        isDestTokenManuallySet: true,
      };

      const action = setIsDestTokenManuallySet(false);
      const state = reducer(stateWithManualFlag, action);

      expect(state.isDestTokenManuallySet).toBe(false);
    });
  });

  describe('selectIsDestTokenManuallySet', () => {
    it('returns false from initial state', () => {
      const mockState = {
        bridge: initialState,
      } as RootState;

      const result = selectIsDestTokenManuallySet(mockState);

      expect(result).toBe(false);
    });

    it('returns true when flag is set', () => {
      const mockState = {
        bridge: {
          ...initialState,
          isDestTokenManuallySet: true,
        },
      } as RootState;

      const result = selectIsDestTokenManuallySet(mockState);

      expect(result).toBe(true);
    });
  });

  describe('resetBridgeState', () => {
    it('should reset the state to initial state', () => {
      const state = {
        ...initialState,
        sourceAmount: '1.5',
        destAmount: '100',
        sourceToken: mockToken,
        destToken: mockDestToken,
        slippage: '3.5',
        isSlippageUserOverride: true,
        bridgeViewMode: BridgeViewMode.Bridge,
      };

      const action = resetBridgeState();
      const newState = reducer(state, action);

      expect(newState).toEqual(initialState);
    });

    it('resets visible pill chain IDs when bridge state resets', () => {
      const stateWithVisiblePills = {
        ...initialState,
        visiblePillChainIds: ['eip155:137', 'eip155:1'] as CaipChainId[],
      };

      const newState = reducer(stateWithVisiblePills, resetBridgeState());

      expect(newState.visiblePillChainIds).toBeUndefined();
    });

    it('keeps advanced order settings for the rest of the app session', () => {
      const stateWithAdvancedOrderSettings = {
        ...initialState,
        limitOrderCostTolerance: '3',
        limitOrderExpirationMinutes: 10080 as SwapsLimitOrderExpirationMinutes,
        recurringPriceTolerance: '2',
        sourceAmount: '1.5',
      };

      const newState = reducer(
        stateWithAdvancedOrderSettings,
        resetBridgeState(),
      );

      expect(newState.sourceAmount).toBeUndefined();
      expect(newState.limitOrderCostTolerance).toBe('3');
      expect(newState.limitOrderExpirationMinutes).toBe(10080);
      expect(newState.recurringPriceTolerance).toBe('2');
    });
  });

  describe('resetBridgeDestToken', () => {
    const stateWithDestSelection = {
      ...initialState,
      sourceToken: mockToken,
      sourceAmount: '1.5',
      destToken: mockDestToken,
      selectedDestChainId: '0x89' as Hex,
      isDestTokenManuallySet: true,
      destAddress: 'pXwSggYaFeUryz86UoCs9ugZ4VWoZ7R1U5CVhxYjL61',
      slippage: '3.5',
      isSlippageUserOverride: true,
    };

    it('clears the destination token, its chain and the manual selection flag', () => {
      const newState = reducer(stateWithDestSelection, resetBridgeDestToken());

      expect(newState.destToken).toBeUndefined();
      expect(newState.selectedDestChainId).toBeUndefined();
      expect(newState.isDestTokenManuallySet).toBe(false);
    });

    it('clears slippage since it belonged to the cleared token pair', () => {
      const newState = reducer(stateWithDestSelection, resetBridgeDestToken());

      expect(newState.slippage).toBeUndefined();
      expect(newState.isSlippageUserOverride).toBe(false);
    });

    it('clears the recipient since it was chosen for the cleared destination', () => {
      const newState = reducer(stateWithDestSelection, resetBridgeDestToken());

      expect(newState.destAddress).toBeUndefined();
    });

    it('leaves the source selection and amount untouched', () => {
      const newState = reducer(stateWithDestSelection, resetBridgeDestToken());

      expect(newState.sourceToken).toEqual(mockToken);
      expect(newState.sourceAmount).toBe('1.5');
    });
  });

  describe('selectBip44DefaultPair', () => {
    it('should return sourceAsset and destAsset when valid bip44DefaultPairs exist for eip155', () => {
      const result = selectBip44DefaultPair(
        mockRootState as unknown as RootState,
      );

      expect(result).toEqual({
        sourceAsset: {
          symbol: 'ETH',
          name: 'Ethereum',
          address: '0x0000000000000000000000000000000000000000',
          decimals: 18,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
          chainId: '0x1',
        },
        destAsset: {
          symbol: 'mUSD',
          name: 'MetaMask USD',
          address: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
          decimals: 6,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xaca92e438df0b2401ff60da7e4337b687a2435da.png',
          chainId: '0x1',
        },
      });
    });

    it('should return sourceAsset and destAsset for solana namespace', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.MultichainNetworkController.selectedMultichainNetworkChainId =
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as unknown as any;
      mockState.engine.backgroundState.MultichainNetworkController.isEvmSelected = false;
      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toEqual({
        sourceAsset: {
          address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
          symbol: 'SOL',
          decimals: 9,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44/501.png',
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          name: 'Solana',
        },
        destAsset: {
          address:
            'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          symbol: 'USDC',
          decimals: 6,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/solana/5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v.png',
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          name: 'USD Coin',
        },
      });
    });

    it('should return sourceAsset and destAsset for bip122 namespace', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.MultichainNetworkController.selectedMultichainNetworkChainId =
        'bip122:000000000019d6689c085ae165831e93' as unknown as any;
      mockState.engine.backgroundState.MultichainNetworkController.isEvmSelected = false;
      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toEqual({
        sourceAsset: {
          symbol: 'BTC',
          name: 'Bitcoin',
          address: '0x0000000000000000000000000000000000000000',
          decimals: 8,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/bip122/000000000019d6689c085ae165831e93/slip44/0.png',
          chainId: 'bip122:000000000019d6689c085ae165831e93',
        },
        destAsset: {
          symbol: 'ETH',
          name: 'Ethereum',
          address: '0x0000000000000000000000000000000000000000',
          decimals: 18,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/slip44/60.png',
          chainId: '0x1',
        },
      });
    });

    it('should return undefined when bip44DefaultPairs is undefined', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        undefined as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });

    it('should return undefined when namespace does not exist in bip44DefaultPairs', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.MultichainNetworkController.selectedMultichainNetworkChainId =
        'bip122:000000000019d6689c085ae165831e93' as unknown as any;
      mockState.engine.backgroundState.MultichainNetworkController.isEvmSelected = false;
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        {
          eip155: {
            other: {},
            standard: {
              'eip155:1/slip44:60':
                'eip155:1/erc20:0xaca92e438df0b2401ff60da7e4337b687a2435da',
            },
          },
          solana: {
            other: {},
            standard: {
              'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501':
                'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
            },
          },
        } as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });

    it('should return undefined when standard property does not exist for namespace', () => {
      const bip44DefaultPairs = {
        eip155: {
          // missing standard property
        },
      };
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        bip44DefaultPairs as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });

    it('should return undefined when standard object is empty', () => {
      const bip44DefaultPairs = {
        eip155: {
          standard: {},
        },
      };
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        bip44DefaultPairs as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });

    it('should return undefined when sourceAsset is not found in Bip44TokensForDefaultPairs', () => {
      const bip44DefaultPairs = {
        eip155: {
          standard: {
            'eip155:1/invalid:source':
              'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          },
        },
      };
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        bip44DefaultPairs as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });

    it('should return undefined when destAsset is not found in Bip44TokensForDefaultPairs', () => {
      const bip44DefaultPairs = {
        eip155: {
          standard: {
            'eip155:1/slip44:60': 'eip155:1/invalid:dest',
          },
        },
      };
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.bip44DefaultPairs =
        bip44DefaultPairs as unknown as any;

      const result = selectBip44DefaultPair(mockState as unknown as RootState);

      expect(result).toBeUndefined();
    });
  });

  describe('selectIsBridgeEnabledSource', () => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore - Mock state structure causes TypeScript warnings but tests are valid
    it('returns true when bridge is enabled as source for the chain', () => {
      const result = selectIsBridgeEnabledSource(
        mockRootState as unknown as RootState,
        '0x1',
      );

      expect(result).toBe(true);
    });

    it('returns false when bridge is not enabled as source for the chain', () => {
      const mockState = cloneDeep(bridgeTestState);
      // Remove chain from chainRanking to disable it (chainRanking presence = enabled)
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking =
        mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking.filter(
          (chain) => chain.chainId !== 'eip155:1',
        );

      const result = selectIsBridgeEnabledSource(
        mockState as unknown as RootState,
        '0x1',
      );

      expect(result).toBe(false);
    });

    it('returns false when chain is not in bridge config', () => {
      const result = selectIsBridgeEnabledSource(
        mockRootState as unknown as RootState,
        '0x999' as Hex,
      );

      expect(result).toBe(false);
    });
  });

  describe('selectAllowedChainRanking', () => {
    it('returns all supported chains from feature flags', () => {
      const result = selectAllowedChainRanking(
        mockRootState as unknown as RootState,
      );

      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);

      result.forEach((chain) => {
        expect(chain).toHaveProperty('chainId');
        expect(chain).toHaveProperty('name');
        expect(typeof chain.chainId).toBe('string');
        expect(typeof chain.name).toBe('string');
      });

      expect(
        result.some(
          (chain) => chain.chainId === 'eip155:1' && chain.name === 'Ethereum',
        ),
      ).toBe(true);
    });

    it('filters out unsupported EVM chains not in ALLOWED_BRIDGE_CHAIN_IDS', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking =
        [
          ...mockState.engine.backgroundState.RemoteFeatureFlagController
            .remoteFeatureFlags.bridgeConfigV2.chainRanking,
          { chainId: 'eip155:99999', name: 'Unsupported EVM Chain' },
        ];

      const result = selectAllowedChainRanking(
        mockState as unknown as RootState,
      );

      expect(result.some((chain) => chain.chainId === 'eip155:99999')).toBe(
        false,
      );
      expect(result.some((chain) => chain.chainId === 'eip155:1')).toBe(true);
    });

    it('filters out unsupported non-EVM chains not in ALLOWED_BRIDGE_CHAIN_IDS', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking =
        [
          ...mockState.engine.backgroundState.RemoteFeatureFlagController
            .remoteFeatureFlags.bridgeConfigV2.chainRanking,
          { chainId: 'cosmos:cosmoshub-4', name: 'Unsupported Cosmos Chain' },
        ];

      const result = selectAllowedChainRanking(
        mockState as unknown as RootState,
      );

      expect(
        result.some((chain) => chain.chainId === 'cosmos:cosmoshub-4'),
      ).toBe(false);
      expect(
        result.some(
          (chain) =>
            chain.chainId === 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        ),
      ).toBe(true);
    });

    it('restricts chainRanking to enabledChainIds when provided, ignoring ALLOWED_BRIDGE_CHAIN_IDS', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking =
        [
          { chainId: 'eip155:1', name: 'Ethereum' },
          { chainId: 'eip155:137', name: 'Polygon' },
          // Not in ALLOWED_BRIDGE_CHAIN_IDS, but included in enabledChainIds below.
          { chainId: 'eip155:99999', name: 'Unsupported Future Chain' },
        ];

      const result = selectAllowedChainRanking(
        mockState as unknown as RootState,
        ['eip155:1' as CaipChainId, 'eip155:99999' as CaipChainId],
      );

      expect(result).toEqual([
        { chainId: 'eip155:1', name: 'Ethereum' },
        { chainId: 'eip155:99999', name: 'Unsupported Future Chain' },
      ]);
    });

    it('returns an empty array when enabledChainIds is an empty array', () => {
      const result = selectAllowedChainRanking(
        mockRootState as unknown as RootState,
        [],
      );

      expect(result).toEqual([]);
    });

    it('falls back to the ALLOWED_BRIDGE_CHAIN_IDS filter when enabledChainIds is undefined', () => {
      const withoutOverride = selectAllowedChainRanking(
        mockRootState as unknown as RootState,
      );
      const withUndefinedOverride = selectAllowedChainRanking(
        mockRootState as unknown as RootState,
        undefined,
      );

      expect(withUndefinedOverride).toEqual(withoutOverride);
    });
  });

  describe('selectBatchSellDestStablecoins', () => {
    it('returns configured stablecoins with local metadata', () => {
      const mockState = cloneDeep(bridgeTestState);
      const ethUsdc =
        'eip155:1/erc20:0xA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48' as CaipAssetType;
      const unknownStablecoin =
        'eip155:1/erc20:0x0000000000000000000000000000000000000001' as CaipAssetType;

      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chains[
        'eip155:1'
      ] = {
        ...mockState.engine.backgroundState.RemoteFeatureFlagController
          .remoteFeatureFlags.bridgeConfigV2.chains['eip155:1'],
        batchSellDestStablecoins: [unknownStablecoin, ethUsdc],
      } as unknown as any;

      expect(
        selectBatchSellDestStablecoins(
          mockState as unknown as RootState,
          '0x1',
        ),
      ).toEqual([
        {
          symbol: 'USDC',
          name: 'USD Coin',
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          decimals: 6,
          image:
            'https://static.cx.metamask.io/api/v2/tokenIcons/assets/eip155/1/erc20/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
          chainId: '0x1',
        },
      ]);
    });

    it('returns configured stablecoins by chain with local metadata', () => {
      const mockState = cloneDeep(bridgeTestState);
      const ethUsdc =
        'eip155:1/erc20:0xA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48' as CaipAssetType;
      const baseUsdc =
        'eip155:8453/erc20:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as CaipAssetType;
      const unknownStablecoin =
        'eip155:1/erc20:0x0000000000000000000000000000000000000001' as CaipAssetType;

      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chains[
        'eip155:1'
      ] = {
        ...mockState.engine.backgroundState.RemoteFeatureFlagController
          .remoteFeatureFlags.bridgeConfigV2.chains['eip155:1'],
        batchSellDestStablecoins: [unknownStablecoin, ethUsdc],
      } as unknown as any;
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chains[
        'eip155:8453'
      ] = {
        ...mockState.engine.backgroundState.RemoteFeatureFlagController
          .remoteFeatureFlags.bridgeConfigV2.chains['eip155:8453'],
        isActiveSrc: true,
        isActiveDest: true,
        isGaslessSwapEnabled: false,
        batchSellDestStablecoins: [baseUsdc],
      } as unknown as any;

      const expectedEthUsdc = getChecksummedBridgeTokenMetadata(
        'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as CaipAssetType,
      );
      const expectedBaseUsdc = getChecksummedBridgeTokenMetadata(
        'eip155:8453/erc20:0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' as CaipAssetType,
      );

      const result = selectBatchSellDestStablecoinsByChain(
        mockState as unknown as RootState,
      );

      expect(result).toEqual(
        expect.objectContaining({
          'eip155:1': [expectedEthUsdc],
          'eip155:8453': [expectedBaseUsdc],
        }),
      );
    });

    it('returns an empty array when no chain is selected', () => {
      const result = selectBatchSellDestStablecoins(
        mockRootState as unknown as RootState,
        undefined,
      );

      expect(result).toEqual([]);
    });
  });

  describe('setTokenSelectorNetworkFilter', () => {
    it('should set the network filter to a chain ID', () => {
      const chainId = 'eip155:1';
      const action = setTokenSelectorNetworkFilter(chainId as CaipChainId);
      const state = reducer(initialState, action);

      expect(state.tokenSelectorNetworkFilter).toBe(chainId);
    });

    it('should clear the network filter when set to undefined', () => {
      const stateWithFilter = {
        ...initialState,
        tokenSelectorNetworkFilter: 'eip155:1' as CaipChainId,
      };
      const action = setTokenSelectorNetworkFilter(undefined);
      const state = reducer(stateWithFilter, action);

      expect(state.tokenSelectorNetworkFilter).toBeUndefined();
    });

    it('should update the network filter from one chain to another', () => {
      const stateWithFilter = {
        ...initialState,
        tokenSelectorNetworkFilter: 'eip155:1' as CaipChainId,
      };
      const action = setTokenSelectorNetworkFilter('eip155:137' as CaipChainId);
      const state = reducer(stateWithFilter, action);

      expect(state.tokenSelectorNetworkFilter).toBe('eip155:137');
    });
  });

  describe('setOrdersNetworkFilter', () => {
    it('sets the network filter to a chain ID', () => {
      const chainId = 'eip155:1';
      const action = setOrdersNetworkFilter(chainId as CaipChainId);
      const state = reducer(initialState, action);

      expect(state.ordersNetworkFilter).toBe(chainId);
    });

    it('clears the network filter when set to undefined', () => {
      const stateWithFilter = {
        ...initialState,
        ordersNetworkFilter: 'eip155:1' as CaipChainId,
      };
      const action = setOrdersNetworkFilter(undefined);
      const state = reducer(stateWithFilter, action);

      expect(state.ordersNetworkFilter).toBeUndefined();
    });

    it('updates the network filter from one chain to another', () => {
      const stateWithFilter = {
        ...initialState,
        ordersNetworkFilter: 'eip155:1' as CaipChainId,
      };
      const action = setOrdersNetworkFilter('eip155:137' as CaipChainId);
      const state = reducer(stateWithFilter, action);

      expect(state.ordersNetworkFilter).toBe('eip155:137');
    });
  });

  describe('selectBatchSellQuotes', () => {
    it('uses the BridgeController quote request count', () => {
      const mockState = cloneDeep(bridgeTestState);
      mockState.engine.backgroundState.BridgeController.quoteRequest = [
        { srcTokenAddress: '0x1111111111111111111111111111111111111111' },
        { srcTokenAddress: '0x2222222222222222222222222222222222222222' },
      ] as unknown as typeof mockState.engine.backgroundState.BridgeController.quoteRequest;

      const result = selectBatchSellQuotes(mockState as unknown as RootState);

      expect(result.recommendedQuotes).toHaveLength(2);
    });
  });

  describe('bridge controller quote selectors', () => {
    beforeEach(() => {
      selectControllerFields.resetRecomputations();
      selectBridgeQuotes.resetRecomputations();
      selectBatchSellQuotes.resetRecomputations();
      selectBatchSellTrades.resetRecomputations();
    });

    it('updates controller fields when analytics opt-in changes', () => {
      const mockState = cloneDeep(bridgeTestState) as unknown as RootState;
      mockState.engine.backgroundState.AnalyticsController = {
        ...mockState.engine.backgroundState.AnalyticsController,
        optedIn: false,
        analyticsId: 'test-analytics-id',
      };

      expect(selectControllerFields(mockState).participateInMetaMetrics).toBe(
        false,
      );

      const controllerFieldsRecomputations =
        selectControllerFields.recomputations();

      const optedInState = cloneDeep(mockState);
      optedInState.engine.backgroundState.AnalyticsController.optedIn = true;

      expect(
        selectControllerFields(optedInState).participateInMetaMetrics,
      ).toBe(true);
      expect(selectControllerFields.recomputations()).toBe(
        controllerFieldsRecomputations + 1,
      );
    });

    it('does not recompute when unrelated bridge UI state changes', () => {
      const mockState = cloneDeep(bridgeTestState) as unknown as RootState;

      selectBridgeQuotes(mockState);
      selectBatchSellQuotes(mockState);
      selectBatchSellTrades(mockState);

      const controllerFieldsRecomputations =
        selectControllerFields.recomputations();
      const bridgeQuotesRecomputations = selectBridgeQuotes.recomputations();
      const batchSellQuotesRecomputations =
        selectBatchSellQuotes.recomputations();
      const batchSellTradesRecomputations =
        selectBatchSellTrades.recomputations();

      const unrelatedState = {
        ...mockState,
        bridge: {
          ...mockState.bridge,
          sourceAmount: '1',
        },
      } as RootState;

      selectBridgeQuotes(unrelatedState);
      selectBatchSellQuotes(unrelatedState);
      selectBatchSellTrades(unrelatedState);

      expect(selectControllerFields.recomputations()).toBe(
        controllerFieldsRecomputations,
      );
      expect(selectBridgeQuotes.recomputations()).toBe(
        bridgeQuotesRecomputations,
      );
      expect(selectBatchSellQuotes.recomputations()).toBe(
        batchSellQuotesRecomputations,
      );
      expect(selectBatchSellTrades.recomputations()).toBe(
        batchSellTradesRecomputations,
      );
    });
  });

  describe('selectTokenSelectorNetworkFilter', () => {
    it('should return undefined when no filter is set', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = { ...initialState };

      const result = selectTokenSelectorNetworkFilter(
        mockState as unknown as RootState,
      );

      expect(result).toBeUndefined();
    });

    it('should return the set chain ID', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = {
        ...initialState,
        tokenSelectorNetworkFilter: 'eip155:10',
      };

      const result = selectTokenSelectorNetworkFilter(
        mockState as unknown as RootState,
      );

      expect(result).toBe('eip155:10');
    });
  });

  describe('selectOrdersNetworkFilter', () => {
    it('returns undefined when no filter is set', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = { ...initialState };

      const result = selectOrdersNetworkFilter(
        mockState as unknown as RootState,
      );

      expect(result).toBeUndefined();
    });

    it('returns the set chain ID', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = {
        ...initialState,
        ordersNetworkFilter: 'eip155:10',
      };

      const result = selectOrdersNetworkFilter(
        mockState as unknown as RootState,
      );

      expect(result).toBe('eip155:10');
    });
  });

  describe('setVisiblePillChainIds', () => {
    it('sets the visible pill chain IDs', () => {
      const chainIds = ['eip155:1', 'eip155:137'] as CaipChainId[];
      const action = setVisiblePillChainIds(chainIds);
      const state = reducer(initialState, action);

      expect(state.visiblePillChainIds).toEqual(chainIds);
    });

    it('clears visible pill chain IDs when set to undefined', () => {
      const stateWithPills = {
        ...initialState,
        visiblePillChainIds: ['eip155:1'] as CaipChainId[],
      };
      const action = setVisiblePillChainIds(undefined);
      const state = reducer(stateWithPills, action);

      expect(state.visiblePillChainIds).toBeUndefined();
    });
  });

  describe('selectVisiblePillChainIds', () => {
    it('returns undefined when no pills are set', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = { ...initialState };

      const result = selectVisiblePillChainIds(
        mockState as unknown as RootState,
      );

      expect(result).toBeUndefined();
    });

    it('returns the set chain IDs', () => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = {
        ...initialState,
        visiblePillChainIds: ['eip155:1', 'eip155:10'],
      };

      const result = selectVisiblePillChainIds(
        mockState as unknown as RootState,
      );

      expect(result).toEqual(['eip155:1', 'eip155:10']);
    });
  });

  describe('setSelectedQuoteRequestId', () => {
    it('sets the selected quote request ID', () => {
      const requestId = 'quote-request-123';
      const action = setSelectedQuoteRequestId(requestId);
      const state = reducer(initialState, action);

      expect(state.selectedQuoteRequestId).toBe(requestId);
    });

    it('clears the selected quote request ID when set to undefined', () => {
      const stateWithSelection = {
        ...initialState,
        selectedQuoteRequestId: 'quote-request-123',
      };
      const action = setSelectedQuoteRequestId(undefined);
      const state = reducer(stateWithSelection, action);

      expect(state.selectedQuoteRequestId).toBeUndefined();
    });

    it('updates the selected quote request ID from one to another', () => {
      const stateWithSelection = {
        ...initialState,
        selectedQuoteRequestId: 'quote-request-123',
      };
      const action = setSelectedQuoteRequestId('quote-request-456');
      const state = reducer(stateWithSelection, action);

      expect(state.selectedQuoteRequestId).toBe('quote-request-456');
    });
  });

  describe('selectSelectedQuoteRequestId', () => {
    it('returns undefined when no quote is selected', () => {
      const mockState = {
        bridge: initialState,
      } as RootState;

      const result = selectSelectedQuoteRequestId(mockState);

      expect(result).toBeUndefined();
    });

    it('returns the selected quote request ID', () => {
      const mockState = {
        bridge: {
          ...initialState,
          selectedQuoteRequestId: 'quote-request-789',
        },
      } as RootState;

      const result = selectSelectedQuoteRequestId(mockState);

      expect(result).toBe('quote-request-789');
    });
  });

  describe('selectHardwareWalletsSwaps', () => {
    it('returns initial hardware wallet swaps state from bridge state', () => {
      const mockState = {
        bridge: initialState,
      } as RootState;

      expect(selectHardwareWalletsSwaps(mockState)).toEqual(
        initialHardwareWalletsSwapsState,
      );
    });

    it('returns updated hardware wallet swaps state after reducer action', () => {
      const bridgeState = reducer(
        initialState,
        updateHardwareWalletsSwaps({
          type: HardwareWalletsSwapsEventType.Start,
          payload: { totalSteps: 1 },
        }),
      );
      const mockState = {
        bridge: bridgeState,
      } as RootState;

      expect(selectHardwareWalletsSwaps(mockState)).toEqual({
        ...initialHardwareWalletsSwapsState,
        status: HardwareWalletsSwapsStatus.Waiting,
        currentStep: 0,
        totalSteps: 1,
        steps: expect.any(Array),
      });
    });
  });

  describe('resetBridgeState with selectedQuoteRequestId', () => {
    it('resets selectedQuoteRequestId when bridge state resets', () => {
      const stateWithSelection = {
        ...initialState,
        selectedQuoteRequestId: 'quote-request-123',
        sourceAmount: '1.5',
      };

      const newState = reducer(stateWithSelection, resetBridgeState());

      expect(newState.selectedQuoteRequestId).toBeUndefined();
    });
  });

  describe('selectIsRwaSwap', () => {
    const stockToken: BridgeToken = {
      address: '0xstock',
      symbol: 'STOCK',
      decimals: 18,
      image: '',
      chainId: '0x1' as Hex,
      name: 'Stock Token',
      rwaData: { instrumentType: 'stock' } as BridgeToken['rwaData'],
    };

    const nonRwaToken: BridgeToken = {
      address: '0xusdc',
      symbol: 'USDC',
      decimals: 6,
      image: '',
      chainId: '0x1' as Hex,
      name: 'USDC',
    };

    const buildState = (
      sourceToken: BridgeToken | undefined,
      destToken: BridgeToken | undefined,
      rwaEnabled: boolean,
    ) => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = {
        ...initialState,
        sourceToken,
        destToken,
      };
      (
        mockState as any
      ).engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags[
        FEATURE_FLAG_NAME
      ] = rwaEnabled;
      return mockState as unknown as RootState;
    };

    it('returns false when source and dest chains differ (bridge, not a swap)', () => {
      const state = buildState(
        { ...stockToken, chainId: '0x1' as Hex },
        { ...nonRwaToken, chainId: '0xa' as Hex },
        true,
      );
      expect(selectIsRwaSwap(state)).toBe(false);
    });

    it('returns false when it is an EVM swap but no token has RWA data', () => {
      const state = buildState(nonRwaToken, nonRwaToken, true);
      expect(selectIsRwaSwap(state)).toBe(false);
    });

    it('returns false when source token is a stock RWA but the RWA flag is disabled', () => {
      const state = buildState(stockToken, nonRwaToken, false);
      expect(selectIsRwaSwap(state)).toBe(false);
    });

    it('returns true when source token is a stock RWA and the RWA flag is enabled', () => {
      const state = buildState(stockToken, nonRwaToken, true);
      expect(selectIsRwaSwap(state)).toBe(true);
    });

    it('returns true when dest token is a stock RWA and the RWA flag is enabled', () => {
      const state = buildState(nonRwaToken, stockToken, true);
      expect(selectIsRwaSwap(state)).toBe(true);
    });

    it('returns true when both tokens are stock RWA and the RWA flag is enabled', () => {
      const state = buildState(stockToken, stockToken, true);
      expect(selectIsRwaSwap(state)).toBe(true);
    });

    it('returns false when source token instrument type is not stock', () => {
      const bondToken: BridgeToken = {
        ...stockToken,
        rwaData: { instrumentType: 'bond' } as BridgeToken['rwaData'],
      };
      const state = buildState(bondToken, nonRwaToken, true);
      expect(selectIsRwaSwap(state)).toBe(false);
    });
  });

  describe('selectIsStockMarketClosed', () => {
    // Market: open 09:00–17:00 UTC on 2024-01-01
    const MARKET_OPEN_MS = new Date('2024-01-01T09:00:00Z').getTime();
    const MARKET_CLOSE_MS = new Date('2024-01-01T17:00:00Z').getTime();
    // Off-hours: open 17:30–20:00 UTC on 2024-01-01
    const OFF_OPEN_MS = new Date('2024-01-01T17:30:00Z').getTime();
    const OFF_CLOSE_MS = new Date('2024-01-01T20:00:00Z').getTime();

    const stockToken = (withOffhours = false): BridgeToken => ({
      address: '0xstock',
      symbol: 'STOCK',
      decimals: 18,
      chainId: '0x1' as Hex,
      rwaData: {
        instrumentType: 'stock',
        market: {
          nextOpen: new Date(MARKET_OPEN_MS).toISOString(),
          nextClose: new Date(MARKET_CLOSE_MS).toISOString(),
        },
        ...(withOffhours && {
          offhours: {
            nextOpen: new Date(OFF_OPEN_MS).toISOString(),
            nextClose: new Date(OFF_CLOSE_MS).toISOString(),
          },
        }),
      } as BridgeToken['rwaData'],
    });

    const nonRwaToken: BridgeToken = {
      address: '0xusdc',
      symbol: 'USDC',
      decimals: 6,
      chainId: '0x1' as Hex,
    };

    const buildState = (
      sourceToken: BridgeToken | undefined,
      destToken: BridgeToken | undefined,
      rwaEnabled = true,
    ) => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = { ...initialState, sourceToken, destToken };
      (
        mockState as any
      ).engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags[
        FEATURE_FLAG_NAME
      ] = rwaEnabled;
      return mockState as unknown as RootState;
    };

    it('returns false when neither token is a stock RWA', () => {
      const state = buildState(nonRwaToken, nonRwaToken);
      expect(selectIsStockMarketClosed(state, MARKET_OPEN_MS + 3600_000)).toBe(
        false,
      );
    });

    it('returns false when RWA flag is disabled', () => {
      const state = buildState(stockToken(), nonRwaToken, false);
      // 15:00 — inside market hours, but flag off → treated as non-RWA → not closed
      expect(selectIsStockMarketClosed(state, MARKET_OPEN_MS + 3600_000)).toBe(
        false,
      );
    });

    it('returns false when stock token is in regular market hours', () => {
      const state = buildState(stockToken(), nonRwaToken);
      const insideMarket = MARKET_OPEN_MS + 3600_000; // 10:00
      expect(selectIsStockMarketClosed(state, insideMarket)).toBe(false);
    });

    it('returns true when stock token is outside both regular and off-hours windows', () => {
      const state = buildState(stockToken(), nonRwaToken);
      const afterClose = MARKET_CLOSE_MS + 3600_000; // 18:00 — after regular, no off-hours
      expect(selectIsStockMarketClosed(state, afterClose)).toBe(true);
    });

    it('returns false when stock token is in off-hours window', () => {
      const state = buildState(stockToken(true), nonRwaToken);
      const insideOffHours = OFF_OPEN_MS + 1800_000; // 17:30+30min = 18:00
      expect(selectIsStockMarketClosed(state, insideOffHours)).toBe(false);
    });

    it('returns true even when dest has off-hours but source is fully closed', () => {
      // Source has no offhours and market is closed; dest has offhours and is open
      const closedStock = stockToken(false);
      const offHoursStock = stockToken(true);
      const state = buildState(closedStock, offHoursStock);
      const insideOffHours = OFF_OPEN_MS + 1800_000;
      // Source is closed (no offhours) → at least one leg closed → returns true
      expect(selectIsStockMarketClosed(state, insideOffHours)).toBe(true);
    });
  });

  describe('selectIsInOffHoursTrading', () => {
    const MARKET_OPEN_MS = new Date('2024-01-02T09:00:00Z').getTime();
    const MARKET_CLOSE_MS = new Date('2024-01-02T17:00:00Z').getTime();
    const OFF_OPEN_MS = new Date('2024-01-01T17:30:00Z').getTime();
    const OFF_CLOSE_MS = new Date('2024-01-01T20:00:00Z').getTime();

    const stockTokenWithOffhours = (): BridgeToken => ({
      address: '0xstock',
      symbol: 'STOCK',
      decimals: 18,
      chainId: '0x1' as Hex,
      rwaData: {
        instrumentType: 'stock',
        market: {
          nextOpen: new Date(MARKET_OPEN_MS).toISOString(),
          nextClose: new Date(MARKET_CLOSE_MS).toISOString(),
        },
        offhours: {
          nextOpen: new Date(OFF_OPEN_MS).toISOString(),
          nextClose: new Date(OFF_CLOSE_MS).toISOString(),
        },
      } as BridgeToken['rwaData'],
    });

    const fullyClosedStock = (): BridgeToken => ({
      address: '0xclosed',
      symbol: 'CLOSED',
      decimals: 18,
      chainId: '0x1' as Hex,
      rwaData: {
        instrumentType: 'stock',
        market: {
          nextOpen: new Date(MARKET_OPEN_MS).toISOString(),
          nextClose: new Date(MARKET_CLOSE_MS).toISOString(),
        },
        // no offhours
      } as BridgeToken['rwaData'],
    });

    const nonRwaToken: BridgeToken = {
      address: '0xusdc',
      symbol: 'USDC',
      decimals: 6,
      chainId: '0x1' as Hex,
    };

    const buildState = (
      sourceToken: BridgeToken | undefined,
      destToken: BridgeToken | undefined,
      rwaEnabled = true,
    ) => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = { ...initialState, sourceToken, destToken };
      (
        mockState as any
      ).engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags[
        FEATURE_FLAG_NAME
      ] = rwaEnabled;
      return mockState as unknown as RootState;
    };

    const insideOffHours = OFF_OPEN_MS + 1800_000; // 18:00

    it('returns false when no token is a stock RWA', () => {
      const state = buildState(nonRwaToken, nonRwaToken);
      expect(selectIsInOffHoursTrading(state, insideOffHours)).toBe(false);
    });

    it('returns false when any stock leg is fully closed (off-hours and closed are mutually exclusive)', () => {
      const state = buildState(fullyClosedStock(), stockTokenWithOffhours());
      expect(selectIsInOffHoursTrading(state, insideOffHours)).toBe(false);
    });

    it('returns true when source token is in off-hours and no leg is fully closed', () => {
      const state = buildState(stockTokenWithOffhours(), nonRwaToken);
      expect(selectIsInOffHoursTrading(state, insideOffHours)).toBe(true);
    });

    it('returns true when dest token is in off-hours and no leg is fully closed', () => {
      const state = buildState(nonRwaToken, stockTokenWithOffhours());
      expect(selectIsInOffHoursTrading(state, insideOffHours)).toBe(true);
    });

    it('returns false outside off-hours window', () => {
      const outsideOffHours = OFF_CLOSE_MS + 3600_000; // after off-hours end, before next market open
      const state = buildState(stockTokenWithOffhours(), nonRwaToken);
      expect(selectIsInOffHoursTrading(state, outsideOffHours)).toBe(false);
    });

    it('returns false when RWA flag is disabled', () => {
      const state = buildState(stockTokenWithOffhours(), nonRwaToken, false);
      expect(selectIsInOffHoursTrading(state, insideOffHours)).toBe(false);
    });
  });

  describe('selectIsBridgeEnabledSource - ALLOWED_BRIDGE_CHAIN_IDS filtering', () => {
    it('returns false for a chain in chainRanking but not in ALLOWED_BRIDGE_CHAIN_IDS', () => {
      const mockState = cloneDeep(bridgeTestState);
      // Add an unsupported chain to chainRanking
      mockState.engine.backgroundState.RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2.chainRanking =
        [
          ...mockState.engine.backgroundState.RemoteFeatureFlagController
            .remoteFeatureFlags.bridgeConfigV2.chainRanking,
          { chainId: 'eip155:99999', name: 'Unsupported Future Chain' },
        ];

      const result = selectIsBridgeEnabledSource(
        mockState as unknown as RootState,
        '0x1869F' as Hex, // hex for 99999
      );

      expect(result).toBe(false);
    });
  });

  describe('selectIsNonEvmSourced', () => {
    const buildState = (sourceToken: BridgeToken | undefined) => {
      const mockState = cloneDeep(bridgeTestState);
      (mockState as any).bridge = {
        ...initialState,
        sourceToken,
      };
      return mockState as unknown as RootState;
    };

    const tokenOn = (chainId: string): BridgeToken =>
      ({
        address: '0xsource',
        symbol: 'SRC',
        decimals: 18,
        image: '',
        chainId: chainId as BridgeToken['chainId'],
        name: 'Source',
      }) as BridgeToken;

    it('returns true for a Solana source token', () => {
      const state = buildState(
        tokenOn('solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'),
      );
      expect(selectIsNonEvmSourced(state)).toBe(true);
    });

    it('returns true for a Tron source token', () => {
      const state = buildState(tokenOn('tron:728126428'));
      expect(selectIsNonEvmSourced(state)).toBe(true);
    });

    it('returns true for a Bitcoin source token', () => {
      const state = buildState(
        tokenOn('bip122:000000000019d6689c085ae165831e93'),
      );
      expect(selectIsNonEvmSourced(state)).toBe(true);
    });

    it('returns false for an EVM source token', () => {
      const state = buildState(tokenOn('0x1'));
      expect(selectIsNonEvmSourced(state)).toBe(false);
    });

    it('returns a falsy value when there is no source token', () => {
      const state = buildState(undefined);
      expect(selectIsNonEvmSourced(state)).toBeFalsy();
    });
  });

  describe('recurring', () => {
    it('stores a recurring price tolerance override independently', () => {
      const state = reducer(
        {
          ...initialState,
          slippage: '1',
          limitOrderCostTolerance: '2',
        },
        setRecurringPriceTolerance('0.5'),
      );

      expect(state.recurringPriceTolerance).toBe('0.5');
      expect(state.slippage).toBe('1');
      expect(state.limitOrderCostTolerance).toBe('2');
    });

    it('selects the recurring price tolerance override', () => {
      const state = {
        ...mockRootState,
        bridge: {
          ...initialState,
          recurringPriceTolerance: '2.5',
        },
      } as RootState;

      const result = selectRecurringPriceTolerance(state);

      expect(result).toBe('2.5');
    });

    it('sets the every value', () => {
      const action = setRecurringEveryValue('6');

      const newState = reducer(initialState, action);

      expect(newState.recurring.everyValue).toBe('6');
    });

    it('sets the repeat count', () => {
      const action = setRecurringRepeatCount('20');

      const newState = reducer(initialState, action);

      expect(newState.recurring.repeatCount).toBe('20');
    });

    it('sets the price range', () => {
      const priceRange = {
        tokenSide: 'dest' as const,
        currency: 'USD' as const,
        min: '1800',
        max: '2200',
      };

      const newState = reducer(
        initialState,
        setRecurringPriceRange(priceRange),
      );

      expect(newState.recurring.priceRange).toEqual(priceRange);
    });

    it('selects the price range from state', () => {
      const priceRange = {
        tokenSide: 'source' as const,
        currency: 'USD' as const,
        min: '0.9',
        max: '1.1',
      };
      const mockState = {
        ...mockRootState,
        bridge: {
          ...initialState,
          recurring: {
            ...initialState.recurring,
            priceRange,
          },
        },
      } as unknown as RootState;

      const result = selectRecurringPriceRange(mockState);

      expect(result).toEqual(priceRange);
    });

    it('clears the price range when the source token identity changes', () => {
      const state = reducer(
        {
          ...initialState,
          sourceToken: mockToken,
          recurring: {
            ...initialState.recurring,
            priceRange: {
              tokenSide: 'dest',
              currency: 'USD',
              min: '1800',
              max: '2200',
            },
          },
        },
        setSourceToken(mockDestToken),
      );

      expect(state.recurring.priceRange).toBeUndefined();
    });

    it('keeps the price range when the source token identity is unchanged', () => {
      const priceRange = {
        tokenSide: 'dest' as const,
        currency: 'USD' as const,
        min: '1800',
        max: '2200',
      };
      const state = reducer(
        {
          ...initialState,
          sourceToken: mockToken,
          recurring: {
            ...initialState.recurring,
            priceRange,
          },
        },
        setSourceToken({ ...mockToken }),
      );

      expect(state.recurring.priceRange).toEqual(priceRange);
    });

    it('clears the price range when the dest token identity changes', () => {
      const state = reducer(
        {
          ...initialState,
          destToken: mockDestToken,
          recurring: {
            ...initialState.recurring,
            priceRange: {
              tokenSide: 'dest',
              currency: 'USD',
              min: '1800',
              max: '2200',
            },
          },
        },
        setDestToken(mockToken),
      );

      expect(state.recurring.priceRange).toBeUndefined();
    });

    it('resets the every value to 1 when the unit changes', () => {
      const state = reducer(initialState, setRecurringEveryValue('2'));

      const newState = reducer(state, setRecurringEveryUnit('day'));

      expect(newState.recurring).toEqual({
        everyValue: '1',
        everyUnit: 'day',
        repeatCount: '10',
        priceRange: undefined,
      });
    });

    it('resets recurring fields when bridge state resets', () => {
      const withValue = reducer(initialState, setRecurringEveryValue('8'));

      const newState = reducer(withValue, resetBridgeState());

      expect(newState.recurring).toEqual(initialState.recurring);
    });

    it('defaults to the initial recurring state when it is missing', () => {
      const mockState = {
        ...mockRootState,
        bridge: {
          ...initialState,
          recurring: undefined,
        },
      } as unknown as RootState;

      const result = selectRecurring(mockState);

      expect(result).toEqual(initialState.recurring);
    });

    it('selects the recurring object from state', () => {
      const mockState = {
        ...mockRootState,
        bridge: {
          ...initialState,
          recurring: {
            everyValue: '3',
            everyUnit: 'day' as const,
            repeatCount: '4',
          },
        },
      } as unknown as RootState;

      const result = selectRecurring(mockState);

      expect(result).toEqual({
        everyValue: '3',
        everyUnit: 'day',
        repeatCount: '4',
      });
    });

    it('selects duration_exceeds_max when every times repeat is over 180 days', () => {
      const mockState = {
        ...mockRootState,
        bridge: {
          ...initialState,
          recurring: {
            everyValue: '1',
            everyUnit: 'day' as const,
            repeatCount: '181',
          },
        },
      } as unknown as RootState;

      const result = selectRecurringScheduleValidation(mockState);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(
        RecurringScheduleErrorCode.DurationExceedsMax,
      );
    });
  });
});
