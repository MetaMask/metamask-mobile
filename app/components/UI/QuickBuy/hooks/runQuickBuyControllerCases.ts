import { ChainId, formatChainIdToCaip } from '@metamask/bridge-controller';
import { TextColor } from '@metamask/design-system-react-native';
import type { Position } from '@metamask/social-controllers';
import { act } from '@testing-library/react-native';
import { BigNumber } from 'ethers';
import { useDispatch, useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import Routes from '../../../../constants/navigation/Routes';
import { BridgeEntryPoint } from '../../HardwareWallet/Swaps/flowStrategy';
import { notifyHwSubmissionOutcome } from '../../HardwareWallet/Swaps/hwSubmissionOutcome';
import type { TransactionMeta } from '@metamask/transaction-controller';
import { useDisplayCurrencyValue } from '../../Bridge/hooks/useDisplayCurrencyValue';
import { useFormattedNetworkFee } from '../../Bridge/hooks/useFormattedNetworkFee';
import {
  selectBridgeFeatureFlags,
  selectDestAddress,
  selectIsEvmNonEvmBridge,
  selectIsGasIncludedSTXSendBundleSupported,
  selectIsNonEvmNonEvmBridge,
  selectIsNonEvmSourced,
  selectIsSolanaSourced,
  selectIsSlippageUserOverride,
  selectIsSubmittingTx,
  selectSlippage,
  resetHardwareWalletsSwaps,
  updateHardwareWalletsSwaps,
} from '../../../../core/redux/slices/bridge';
import { selectSelectedInternalAccountFormattedAddress } from '../../../../selectors/accountsController';
import { selectSourceWalletAddress } from '../../../../selectors/bridge';
import {
  selectCurrentCurrency,
  selectCurrencyRates,
} from '../../../../selectors/currencyRateController';
import { selectNetworkConfigurations } from '../../../../selectors/networkController';
import {
  ImpactMoment,
  playErrorNotification,
  playImpact,
} from '../../../../util/haptics';
import Logger from '../../../../util/Logger';
import { useHasSufficientGas } from '../../Bridge/hooks/useHasSufficientGas';
import { useIsGasIncluded7702Supported } from '../../Bridge/hooks/useIsGasIncluded7702Supported';
import { useIsGasIncludedSTXSendBundleSupported } from '../../Bridge/hooks/useIsGasIncludedSTXSendBundleSupported';
import useIsInsufficientBalance from '../../Bridge/hooks/useInsufficientBalance';
import { useInsufficientNativeReserveError } from '../../Bridge/hooks/useInsufficientNativeReserveError';
import { useLatestBalance } from '../../Bridge/hooks/useLatestBalance';
import { toAssetId } from '../../Bridge/hooks/useAssetMetadata/utils';
import { usePriceImpactViewData } from '../../Bridge/hooks/usePriceImpactViewData';
import type { BridgeToken } from '../../Bridge/types';
import { isSameAsset, selectDefaultSourceToken } from '../tokenSelection';
import { useDestTokenExchangeRate } from './useDestTokenExchangeRate';
import { usePayWithTokens } from './usePayWithTokens';
import { usePositionTokenBalance } from './usePositionTokenBalance';
import { type UseQuickBuyControllerResult } from './useQuickBuyController';
import {
  type useQuickBuyQuotes,
  type EnrichedQuickBuyQuote,
  type UseQuickBuyQuotesResult,
} from './useQuickBuyQuotes';
import { useQuickBuySetup } from './useQuickBuySetup';
import { useReceiveTokens } from './useReceiveTokens';
import { buildQuickBuyToastOptions } from '../quickBuyToastOptions';
import {
  trackQuickBuyTrade,
  beginQuickBuySubmission,
  endQuickBuySubmission,
} from '../quickBuyTradeTracker';
import { merge } from 'lodash';
import { resolveQuickBuyTerminalToast } from '../resolveQuickBuyTerminalToast';
import {
  positionToQuickBuyTarget,
  type QuickBuyAnalyticsContext,
  type QuickBuyTarget,
} from '../types';
import { useRampNavigation } from '../../Ramp/hooks/useRampNavigation';
import { useQuickBuyAnalytics } from './useQuickBuyAnalytics';
import {
  clearPostTradeShareSession,
  getPostTradeShareSession,
} from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet';
import {
  useCanShareCopyTrade,
  usePostTradePromptResolver,
} from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/usePostTradePromptResolver';
import { isUnsupportedPostTradeAsset } from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/quoteTokens';
import { useAddPopularNetwork } from '../../../hooks/useAddPopularNetwork';
import { PopularList } from '../../../../util/networks/customNetworks';
import { getTokenExchangeRate } from '../../Bridge/utils/exchange-rates';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';
import { recordSocialTrade } from '../../../../util/social/socialActivityStorage';

const mockUseQuickBuyAnalytics = useQuickBuyAnalytics as jest.MockedFunction<
  typeof useQuickBuyAnalytics
>;
const mockUseRampNavigation = useRampNavigation as jest.MockedFunction<
  typeof useRampNavigation
>;
const mockUseLatestBalance = useLatestBalance as jest.MockedFunction<
  typeof useLatestBalance
>;
const mockUseIsInsufficientBalance =
  useIsInsufficientBalance as jest.MockedFunction<
    typeof useIsInsufficientBalance
  >;
const mockUseHasSufficientGas = useHasSufficientGas as jest.MockedFunction<
  typeof useHasSufficientGas
>;
const mockUseQuickBuySetup = useQuickBuySetup as jest.MockedFunction<
  typeof useQuickBuySetup
>;
const mockUsePayWithTokens = usePayWithTokens as jest.MockedFunction<
  typeof usePayWithTokens
>;
const mockUseReceiveTokens = useReceiveTokens as jest.MockedFunction<
  typeof useReceiveTokens
>;
const mockUsePositionTokenBalance =
  usePositionTokenBalance as jest.MockedFunction<
    typeof usePositionTokenBalance
  >;
const mockUseDestTokenExchangeRate =
  useDestTokenExchangeRate as jest.MockedFunction<
    typeof useDestTokenExchangeRate
  >;
const mockUsePriceImpactViewData =
  usePriceImpactViewData as jest.MockedFunction<typeof usePriceImpactViewData>;
const mockToAssetId = toAssetId as jest.MockedFunction<typeof toAssetId>;
const mockRecordSocialTrade = recordSocialTrade as jest.MockedFunction<
  typeof recordSocialTrade
>;
const mockResolvePostTradePrompt = jest.fn();
const mockCanShareCopyTrade = jest.fn();
const mockIsUnsupportedPostTradeAsset = jest.mocked(
  isUnsupportedPostTradeAsset,
);

const mockAddPopularNetwork = jest.fn();
const mockTrackAmountSelected = jest.fn();
const mockGoToBuy = jest.fn().mockResolvedValue(undefined);
const mockTrackTradeSubmitted = jest.fn();
const mockTrackTradeCompleted = jest.fn();
const mockPreserveBridgeStateOnUnmount = jest.fn();
const mockNavigate = (
  jest.requireMock('@react-navigation/native') as {
    useNavigation: () => { navigate: jest.Mock };
  }
).useNavigation().navigate;
const mockTrackQuoteSelected = jest.fn();
const mockTrackPayWithSelected = jest.fn();
const mockTrackReceiveTokenSelected = jest.fn();
const mockTrackSlippageChanged = jest.fn();
const mockDispatch = jest.fn();
const { toast: mockToast } = jest.requireMock(
  '@metamask/design-system-react-native',
) as {
  toast: jest.Mock;
};

const createPosition = (overrides: Partial<Position> = {}): Position =>
  ({
    chain: 'base',
    tokenAddress: '0x1234567890123456789012345678901234567890',
    tokenSymbol: 'TEST',
    tokenName: 'Test Token',
    positionAmount: 1000,
    boughtUsd: 500,
    soldUsd: 0,
    realizedPnl: 0,
    costBasis: 500,
    trades: [],
    lastTradeAt: 0,
    currentValueUSD: 900,
    pnlValueUsd: 400,
    pnlPercent: 80,
    ...overrides,
  }) as Position;

const createTarget = (overrides: Partial<Position> = {}) => {
  const target = positionToQuickBuyTarget(createPosition(overrides));
  if (!target) throw new Error('createTarget: position chain is not mapped');
  return target;
};

const createSourceToken = (overrides: Partial<BridgeToken> = {}): BridgeToken =>
  ({
    address: '0x0000000000000000000000000000000000000000',
    chainId: '0x1',
    decimals: 18,
    symbol: 'ETH',
    name: 'Ethereum',
    currencyExchangeRate: 2000,
    balance: '1.0',
    balanceFiat: '$2000.00',
    tokenFiatAmount: 2000,
    ...overrides,
  }) as BridgeToken;

const createActiveQuote = (
  overrides: Record<string, unknown> = {},
): EnrichedQuickBuyQuote =>
  merge(
    {},
    {
      ...overrides,
      quote: {
        // The full wallet deduction (routing amount + src-token fees), in decimal
        // token units. 0.01 ETH matches the $20 / $2000 amount the disabled-state
        // tests enter, and is what `isActiveQuoteForCurrentAmount` compares against
        // (not the post-fee `quote.srcTokenAmount`, which lags for gas-included
        // quotes).
        src: { amount: '10000000000000000', normalizedAmount: '0.01' },
        feeData: {
          network: [{ normalizedAmount: '0.0001' }],
        },
      },
    },
    overrides,
  ) as EnrichedQuickBuyQuote;

const createQuoteState = (
  overrides: Partial<UseQuickBuyQuotesResult> = {},
): UseQuickBuyQuotesResult => ({
  activeQuote: undefined,
  sortedQuotes: [],
  destTokenAmount: undefined,
  isQuoteLoading: false,
  isNoQuotesAvailable: false,
  quoteFetchError: null,
  isActiveQuoteForCurrentTokenPair: true,
  isQuoteRequestStale: false,
  quoteCount: 0,
  quotesLastFetchedAt: null,
  refreshCount: 0,
  quoteRefreshRateMs: 30000,
  maxRefreshCount: 5,
  refetchQuotes: jest.fn(),
  ...overrides,
});

export const setupDefaultMocks = () => {
  (useDispatch as jest.Mock).mockReturnValue(mockDispatch);
  mockUseRampNavigation.mockReturnValue({
    goToBuy: mockGoToBuy,
  } as unknown as ReturnType<typeof useRampNavigation>);
  mockUseQuickBuyAnalytics.mockReturnValue({
    refs: {
      dismissStageRef: { current: 'amount_selection' },
      tradeSubmittedRef: { current: false },
      lastTrackedAmountRef: { current: '' },
      lastInputMethodRef: { current: 'custom_input' },
      submitStartedAtRef: { current: null },
    },
    trackAmountSelected: mockTrackAmountSelected,
    trackTradeModeToggled: jest.fn(),
    trackQuoteSelected: mockTrackQuoteSelected,
    trackPayWithSelected: mockTrackPayWithSelected,
    trackReceiveTokenSelected: mockTrackReceiveTokenSelected,
    trackSlippageChanged: mockTrackSlippageChanged,
    trackTradeSubmitted: mockTrackTradeSubmitted,
    trackTradeCompleted: mockTrackTradeCompleted,
    markTradeSubmitted: jest.fn(),
    preserveBridgeStateOnUnmount: mockPreserveBridgeStateOnUnmount,
  } as ReturnType<typeof useQuickBuyAnalytics>);

  // Each useSelector call is dispatched to the corresponding mocked selector.
  // Selectors are jest.fn() so we set their return values.
  (useSelector as jest.Mock).mockImplementation(
    (selector: (state: unknown) => unknown) => selector({}),
  );
  (selectIsSubmittingTx as unknown as jest.Mock).mockReturnValue(false);
  (selectSourceWalletAddress as unknown as jest.Mock).mockReturnValue(
    '0xWALLET',
  );
  (selectDestAddress as unknown as jest.Mock).mockReturnValue(null);
  (selectIsSlippageUserOverride as unknown as jest.Mock).mockReturnValue(true);
  (selectSlippage as unknown as jest.Mock).mockReturnValue('0.5');
  (selectIsEvmNonEvmBridge as unknown as jest.Mock).mockReturnValue(false);
  (selectIsNonEvmNonEvmBridge as unknown as jest.Mock).mockReturnValue(false);
  (selectIsSolanaSourced as unknown as jest.Mock).mockReturnValue(false);
  (selectIsNonEvmSourced as unknown as jest.Mock).mockReturnValue(false);
  (selectBridgeFeatureFlags as unknown as jest.Mock).mockReturnValue({
    priceImpactThreshold: { warning: 0.05, error: 0.25 },
  });
  (
    selectSelectedInternalAccountFormattedAddress as unknown as jest.Mock
  ).mockReturnValue('0xWALLET');
  (selectCurrentCurrency as unknown as jest.Mock).mockReturnValue('USD');
  // Native-currency rates + network configs power the fiat->USD conversion for
  // `amount_usd` analytics. conversionRate === usdConversionRate keeps the USD
  // case a 1:1 conversion (entered USD amount == amount_usd).
  (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
    ETH: { conversionRate: 2000, usdConversionRate: 2000 },
  });
  (selectNetworkConfigurations as unknown as jest.Mock).mockReturnValue({
    '0x1': { nativeCurrency: 'ETH' },
  });
  mockUsePriceImpactViewData.mockReturnValue({
    textColor: TextColor.TextDefault,
    icon: undefined,
    title: 'bridge.price_impact_info_title',
    description: 'bridge.price_impact_info_description',
  });

  mockUseQuickBuySetup.mockReturnValue({
    chainId: '0x1',
    destToken: {
      address: '0xDEST',
      chainId: '0x1',
      decimals: 18,
      symbol: 'TARGET',
      name: 'Target Token',
    },
    isLoading: false,
    isUnsupportedChain: false,
  });

  mockUseReceiveTokens.mockReturnValue([]);
  mockUsePositionTokenBalance.mockReturnValue(undefined);
  mockUseDestTokenExchangeRate.mockReturnValue(undefined);
  mockUsePayWithTokens.mockReturnValue({
    options: [createSourceToken()],
    isLoading: false,
  });

  mockUseLatestBalance.mockReturnValue({
    atomicBalance: undefined,
    displayBalance: undefined,
  });

  mockUseIsInsufficientBalance.mockReturnValue(false);
  (useInsufficientNativeReserveError as jest.Mock).mockReturnValue(undefined);
  mockUseHasSufficientGas.mockReturnValue(true);
  (
    selectIsGasIncludedSTXSendBundleSupported as unknown as jest.Mock
  ).mockReturnValue(false);
  (
    Engine.context.BridgeStatusController.submitTx as jest.Mock
  ).mockResolvedValue(undefined);
  (
    Engine.context.BridgeStatusController.submitIntent as jest.Mock
  ).mockResolvedValue(undefined);
  (Engine.controllerMessenger.call as jest.Mock).mockResolvedValue({});
  (buildQuickBuyToastOptions as jest.Mock).mockImplementation(
    (kind: string) => ({ kind }),
  );
  mockToAssetId.mockReturnValue(
    'eip155:1/erc20:0x0000000000000000000000000000000000000000',
  );
  mockGoToBuy.mockResolvedValue(undefined);
  mockAddPopularNetwork.mockResolvedValue(undefined);
  (useAddPopularNetwork as jest.Mock).mockReturnValue({
    addPopularNetwork: mockAddPopularNetwork,
  });
  (getTokenExchangeRate as jest.Mock).mockResolvedValue(undefined);
  mockResolvePostTradePrompt.mockReturnValue({ kind: 'none' });
  mockIsUnsupportedPostTradeAsset.mockReturnValue(false);
  (usePostTradePromptResolver as jest.Mock).mockReturnValue(
    mockResolvePostTradePrompt,
  );
  mockCanShareCopyTrade.mockReturnValue(true);
  (useCanShareCopyTrade as jest.Mock).mockReturnValue(mockCanShareCopyTrade);
};

export const runQuickBuyControllerCases = ({
  renderHook,
  name,
  setupQuoteSourceMock,
  mockQuoteSource,
}: {
  renderHook: (
    target?: QuickBuyTarget,
    onClose?: () => void,
    analyticsContext?: QuickBuyAnalyticsContext,
    initialProps?: { target: QuickBuyTarget; onClose: () => void },
    initialTradeMode?: 'buy' | 'sell',
    postTradeShare?: boolean,
    copyTradeOrigin?: CopyTradeOrigin,
    postTradeShareOwner?: string,
    copyTradeMode?: 'buy' | 'sell',
  ) => {
    result: {
      current: UseQuickBuyControllerResult;
    };
    rerender: (props?: { target: QuickBuyTarget; onClose: () => void }) => void;
    unmount: () => void;
  };
  name: string;
  setupQuoteSourceMock: (
    mockResult: ReturnType<typeof useQuickBuyQuotes>,
  ) => void;
  mockQuoteSource: jest.MockedFunction<typeof useQuickBuyQuotes>;
}) => {
  describe(name, () => {
    beforeEach(() => {
      jest.clearAllMocks();
      clearPostTradeShareSession();
      setupDefaultMocks();
      setupQuoteSourceMock(createQuoteState());
    });

    afterEach(() => {
      jest.resetAllMocks();
    });

    const renderWithAmount = () => {
      const quoteState = createQuoteState();
      setupQuoteSourceMock(quoteState);

      const props = {
        target: createTarget(),
        onClose: jest.fn(),
      };
      const { result, rerender } = renderHook(
        undefined,
        undefined,
        undefined,
        props,
      );

      act(() => {
        result.current.handleAmountChange('20');
      });

      return { result, rerender, props, quoteState };
    };

    const settleQuote = () => {
      const state = renderWithAmount();
      state.quoteState.isQuoteLoading = true;
      state.rerender(state.props);
      state.quoteState.isQuoteLoading = false;
      state.quoteState.activeQuote = createActiveQuote();
      state.rerender(state.props);
      state.rerender(state.props);
      return state;
    };

    const renderWithSource = ({
      source = {},
      balance = {
        displayBalance: '100',
        atomicBalance: '100000000',
      },
      onClose = jest.fn(),
    }: {
      source?: Partial<BridgeToken>;
      balance?: {
        displayBalance?: string;
        atomicBalance?: string;
      };
      onClose?: () => void;
    } = {}) => {
      const sourceToken = createSourceToken(source);
      mockUseLatestBalance.mockReturnValue({
        displayBalance: balance.displayBalance,
        atomicBalance:
          balance.atomicBalance === undefined
            ? undefined
            : BigNumber.from(balance.atomicBalance),
      });
      mockUsePayWithTokens.mockReturnValue({
        options: [sourceToken],
        isLoading: false,
      });

      return {
        ...renderHook(createTarget(), onClose),
        sourceToken,
      };
    };

    describe('handleAmountChange', () => {
      it('ignores input with more than one decimal point', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('1.2.3');
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('ignores fiat input past two decimal places', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20.123');
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('accepts valid numeric input', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.fiatAmount).toBe('20');
      });

      it('normalizes a leading decimal without digits', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('.');
        });

        expect(result.current.fiatAmount).toBe('0.');
        expect(result.current.hasValidAmount).toBe(false);
      });

      it('normalizes a leading decimal with digits', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('.5');
        });

        expect(result.current.fiatAmount).toBe('0.5');
        expect(result.current.hasValidAmount).toBe(true);
      });

      it('resets slider percent when the user types a custom amount', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        act(() => {
          result.current.handleSliderChange(50);
        });

        expect(result.current.sliderPercent).toBe(50);

        act(() => {
          result.current.handleAmountChange('25');
        });

        expect(result.current.fiatAmount).toBe('25');
        expect(result.current.sliderPercent).toBe(0);
      });
    });

    describe('handleSliderChange', () => {
      it('updates display state (sliderPercent, fiatAmount) on every 1% tick', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        act(() => {
          result.current.handleSliderChange(50);
        });

        expect(result.current.sliderPercent).toBe(50);
        expect(Number(result.current.fiatAmount)).toBeGreaterThan(0);
      });

      it('does not fire analytics during drag — only updates display', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });
        mockTrackAmountSelected.mockClear();

        act(() => {
          result.current.handleSliderChange(48);
          result.current.handleSliderChange(49);
          result.current.handleSliderChange(51);
        });

        expect(result.current.sliderPercent).toBe(51);
        expect(mockTrackAmountSelected).not.toHaveBeenCalled();
      });
    });

    describe('sheet open defaults', () => {
      it('starts with an empty amount instead of auto-selecting 50%', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        expect(result.current.sliderPercent).toBe(0);
        expect(result.current.fiatAmount).toBe('');
      });
    });

    describe('handleSliderDragEnd', () => {
      it('commits the amount and fires analytics once when the user lifts their finger', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });
        mockTrackAmountSelected.mockClear();

        act(() => {
          result.current.handleSliderChange(48);
          result.current.handleSliderChange(49);
          result.current.handleSliderChange(51);
        });
        act(() => {
          result.current.handleSliderDragEnd(51);
        });

        expect(result.current.sliderPercent).toBe(51);
        expect(mockTrackAmountSelected).toHaveBeenCalledTimes(1);
        expect(mockTrackAmountSelected).toHaveBeenCalledWith(
          expect.any(Number),
          'slider',
          expect.any(String),
          51,
          undefined,
        );
      });

      it('deduplicates identical commit values (Tap + Pan double-fire guard)', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        act(() => {
          result.current.handleSliderDragEnd(50);
          result.current.handleSliderDragEnd(50);
        });

        expect(mockTrackAmountSelected).toHaveBeenCalledTimes(1);
      });
    });

    describe('handleQuickAmountPress', () => {
      it('commits the fiat amount, syncs the slider, and tracks PRESET analytics', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 200 },
          balance: {
            displayBalance: '10',
            atomicBalance: '10000000000000000000',
          },
        });

        act(() => {
          result.current.handleQuickAmountPress(50, 50);
        });

        expect(result.current.fiatAmount).toBe('50.00');
        expect(result.current.sliderPercent).toBe(3);
        expect(mockTrackAmountSelected).toHaveBeenCalledWith(
          expect.any(Number),
          'preset',
          expect.any(String),
          undefined,
          undefined,
          50,
        );
      });

      it('enables Add Funds when a pill exceeds the available balance', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
        });

        act(() => {
          result.current.handleQuickAmountPress(250, 250);
        });

        expect(result.current.fiatAmount).toBe('250.00');
        expect(result.current.sliderPercent).toBe(100);
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.add_funds',
        );
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('enables Add Funds when keypad entry exceeds the available balance', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
        });

        act(() => {
          result.current.handleAmountChange('250');
        });

        expect(result.current.fiatAmount).toBe('250');
        expect(result.current.isPresetAddFundsMode).toBe(true);
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.add_funds',
        );
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('routes to Ramp buy when Add Funds is confirmed', async () => {
        const onClose = jest.fn();
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
          onClose,
        });

        act(() => {
          result.current.handleQuickAmountPress(250, 250);
        });

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockGoToBuy).toHaveBeenCalledWith(
          expect.objectContaining({ assetId: expect.any(String) }),
          { buyFlowOrigin: 'tokenInfo' },
        );
        expect(onClose).toHaveBeenCalled();
      });

      it('does not close the sheet when pay-with asset id cannot be resolved', async () => {
        const onClose = jest.fn();
        const { result, sourceToken } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
          onClose,
        });
        (toAssetId as jest.Mock).mockImplementation((address: string) =>
          address === sourceToken.address
            ? undefined
            : 'eip155:1/erc20:0x0000000000000000000000000000000000000000',
        );

        act(() => {
          result.current.handleQuickAmountPress(250, 250);
        });

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockGoToBuy).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
      });

      it('passes insufficient balance when a pill exceeds the available balance', () => {
        // Balance 0.1 ETH @ 2000 => maxSpendFiat 200; the 250 pill exceeds it.
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
        });

        act(() => {
          result.current.handleQuickAmountPress(250, 250);
        });

        const calls = mockQuoteSource.mock.calls;
        expect(calls[calls.length - 1][0].sourceTokenAmount).toBe('0.125');
        expect(calls[calls.length - 1][0].insufficientBalance).toBe(true);
        // Existing add-funds behaviour is preserved: actionable, labelled "Add funds".
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.add_funds',
        );
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('keeps Add Funds actionable (not loading) even if quotes report loading', () => {
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 2000 },
          balance: {
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          },
        });
        // Force a mid-flight fetch: even if a prior valid-amount request is still
        // reporting loading, the add-funds CTA must not spin.
        setupQuoteSourceMock(
          createQuoteState({
            isQuoteLoading: true,
          }),
        );

        act(() => {
          result.current.handleQuickAmountPress(250, 250);
        });

        // The quote layer still reports a blocking load, but preset add-funds mode
        // decouples the CTA from it — the button stays idle and tappable.
        expect(result.current.isBlockingQuoteLoad).toBe(true);
        expect(result.current.confirmButtonState).toBe('idle');
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('still fetches quotes for a within-balance pill', () => {
        // Balance 10 ETH @ 200 => maxSpendFiat 2000; the 50 pill is well within it.
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 200 },
          balance: {
            displayBalance: '10',
            atomicBalance: '10000000000000000000',
          },
        });

        act(() => {
          result.current.handleQuickAmountPress(50, 50);
        });

        // 50 / 200 = 0.25 ETH is passed through untouched — quotes still fetch.
        const calls = mockQuoteSource.mock.calls;
        expect(calls[calls.length - 1][0].sourceTokenAmount).toBe('0.25');
        expect(result.current.isPresetAddFundsMode).toBe(false);
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.trader_position.buy',
        );
      });

      it('exposes usdToCurrentCurrencyRate from native currency rates', () => {
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
          ETH: { conversionRate: 1000, usdConversionRate: 1200 },
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.usdToCurrentCurrencyRate).toBeCloseTo(
          1000 / 1200,
        );
      });
    });

    describe('user-currency (non-USD)', () => {
      it('formats the headline in the user currency while emitting amount_usd in USD', () => {
        // EUR display currency; native ETH worth €1,000 / $1,200 → USD = EUR * 1.2.
        (selectCurrentCurrency as unknown as jest.Mock).mockReturnValue('EUR');
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
          ETH: { conversionRate: 1000, usdConversionRate: 1200 },
        });
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });
        mockTrackAmountSelected.mockClear();

        act(() => {
          result.current.handleAmountChange('20');
        });

        // Headline is localized to the user's display currency, not hardcoded USD.
        expect(result.current.fiatAmount).toBe('20');
        expect(result.current.fiatAmountLabel).toBe('€20.00');

        // Committing via the slider emits analytics in USD (20 EUR * 1.2 = 24 USD).
        act(() => {
          result.current.handleSliderDragEnd(20);
        });

        expect(mockTrackAmountSelected).toHaveBeenCalledTimes(1);
        expect(mockTrackAmountSelected.mock.calls[0][0]).toBeCloseTo(24);
      });

      it('compares the USD value of the amount against the post-trade share minimum', () => {
        // €8 = $9.60 stays below the $10 minimum; €9 = $10.80 meets it.
        (selectCurrentCurrency as unknown as jest.Mock).mockReturnValue('EUR');
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
          ETH: { conversionRate: 1000, usdConversionRate: 1200 },
        });
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        expect(result.current.isBelowPostTradeShareMinimum).toBe(true);

        act(() => {
          result.current.handleAmountChange('8');
        });

        expect(result.current.isBelowPostTradeShareMinimum).toBe(true);

        act(() => {
          result.current.handleAmountChange('9');
        });

        expect(result.current.isBelowPostTradeShareMinimum).toBe(false);
      });

      it('uses two-decimal fiat state for JPY (same as Bridge fiat input)', () => {
        (selectCurrentCurrency as unknown as jest.Mock).mockReturnValue('JPY');
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
          ETH: { conversionRate: 1000, usdConversionRate: 1000 },
        });
        const { result } = renderWithSource({
          source: { currencyExchangeRate: 1 },
        });

        act(() => {
          result.current.handleSliderChange(33);
        });

        // 33% of a ¥100 cap = ¥33.00 in state (FIAT_INPUT_DECIMALS); headline
        // still formats via Intl as whole yen.
        expect(result.current.fiatAmount).toBe('33.00');
        expect(result.current.fiatAmountLabel).toBe('¥33');
      });
    });

    describe('max ("sell all") source amount', () => {
      // A near-$1 stablecoin whose rate is fractionally below 1. The fiat
      // round-trip (balance → cent-rounded USD → tokens) reconstructs an amount
      // slightly ABOVE the real balance, which previously tripped the
      // insufficient-funds gate when selling the entire balance.
      const NEAR_DOLLAR_RATE = 0.9997;
      const FULL_BALANCE = '0.10003';

      const renderWithStablecoin = () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: FULL_BALANCE,
          atomicBalance: '100030000000000000',
        });
        const stablecoin = createSourceToken({
          symbol: 'MUSD',
          currencyExchangeRate: NEAR_DOLLAR_RATE,
          balance: FULL_BALANCE,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [stablecoin],
        });
        return renderHook(createTarget(), jest.fn());
      };

      it('spends the exact on-chain balance instead of the fiat round-trip at 100%', () => {
        const { result } = renderWithStablecoin();

        act(() => {
          result.current.handleSliderChange(100);
        });
        act(() => {
          result.current.handleSliderDragEnd(100);
        });

        // Exact balance — not `usd / rate`, which would exceed FULL_BALANCE.
        expect(result.current.sourceTokenAmount).toBe(FULL_BALANCE);
      });

      it('passes the exact balance to the insufficient-balance check at 100%', () => {
        const { result } = renderWithStablecoin();

        act(() => {
          result.current.handleSliderChange(100);
        });
        act(() => {
          result.current.handleSliderDragEnd(100);
        });

        expect(useIsInsufficientBalance).toHaveBeenLastCalledWith(
          expect.objectContaining({ amount: FULL_BALANCE }),
        );
      });

      it('still derives the amount from fiat below 100%', () => {
        const { result } = renderWithStablecoin();

        act(() => {
          result.current.handleSliderChange(50);
        });
        act(() => {
          result.current.handleSliderDragEnd(50);
        });

        expect(result.current.sourceTokenAmount).not.toBe(FULL_BALANCE);
        expect(Number(result.current.sourceTokenAmount)).toBeCloseTo(0.05, 2);
      });

      it('clears the max flag once the user types a custom amount', () => {
        const { result } = renderWithStablecoin();

        act(() => {
          result.current.handleSliderChange(100);
        });
        act(() => {
          result.current.handleSliderDragEnd(100);
        });
        expect(result.current.sourceTokenAmount).toBe(FULL_BALANCE);

        act(() => {
          result.current.handleAmountChange('0.05');
        });

        expect(result.current.sourceTokenAmount).not.toBe(FULL_BALANCE);
        expect(Number(result.current.sourceTokenAmount)).toBeCloseTo(0.05, 2);
      });
    });

    describe('handleSelectSourceToken', () => {
      it('updates the selected token and preserves the entered amount', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: '100000000',
        });
        const usdc = createSourceToken({
          symbol: 'USDC',
          currencyExchangeRate: 1,
        });
        const usdt = createSourceToken({
          symbol: 'USDT',
          address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
          currencyExchangeRate: 1,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdc, usdt],
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(50);
          result.current.handleAmountChange('25');
        });

        expect(result.current.fiatAmount).toBe('25');
        expect(result.current.sliderPercent).toBe(0);

        act(() => {
          result.current.handleSelectSourceToken(usdt);
        });

        expect(result.current.selectedSourceToken).toEqual(usdt);
        expect(result.current.fiatAmount).toBe('25');
        expect(result.current.sliderPercent).toBe(0);
      });

      it('resolves a picker token to its priced pay-with option so quotes keep a source amount', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: '100000000',
        });
        const usdc = createSourceToken({
          symbol: 'USDC',
          currencyExchangeRate: 1,
        });
        const usdt = createSourceToken({
          symbol: 'USDT',
          address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
          currencyExchangeRate: 2,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdc, usdt],
        });
        const { currencyExchangeRate: _rate, ...unpricedPickerUsdt } = usdt;

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('10');
          result.current.handleSelectSourceToken(unpricedPickerUsdt);
        });

        expect(result.current.selectedSourceToken).toBe(usdt);
        expect(Number(result.current.sourceTokenAmount)).toBeCloseTo(5);
      });

      it('keeps max-spend mode when the same pay-with token is re-selected', () => {
        const FULL_BALANCE = '0.10003';
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: FULL_BALANCE,
          atomicBalance: '100030000000000000',
        });
        const stablecoin = createSourceToken({
          symbol: 'MUSD',
          currencyExchangeRate: 0.9997,
          balance: FULL_BALANCE,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [stablecoin],
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(100);
          result.current.handleSliderDragEnd(100);
        });
        expect(result.current.sourceTokenAmount).toBe(FULL_BALANCE);

        act(() => {
          result.current.handleSelectSourceToken(stablecoin);
        });

        expect(result.current.sourceTokenAmount).toBe(FULL_BALANCE);
      });

      it('clears max-spend mode when switching to a different pay-with token', () => {
        const FULL_BALANCE = '0.10003';
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: FULL_BALANCE,
          atomicBalance: '100030000000000000',
        });
        const musd = createSourceToken({
          symbol: 'MUSD',
          currencyExchangeRate: 0.9997,
          balance: FULL_BALANCE,
        });
        const usdt = createSourceToken({
          symbol: 'USDT',
          address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
          currencyExchangeRate: 1,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [musd, usdt],
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(100);
          result.current.handleSliderDragEnd(100);
        });
        expect(result.current.sourceTokenAmount).toBe(FULL_BALANCE);

        act(() => {
          result.current.handleSelectSourceToken(usdt);
        });

        expect(result.current.sourceTokenAmount).not.toBe(FULL_BALANCE);
        expect(result.current.fiatAmount).not.toBe('');
      });

      it('tracks pay_with_selected when the user picks a different token', () => {
        const usdc = createSourceToken({
          symbol: 'USDC',
          currencyExchangeRate: 1,
        });
        const usdt = createSourceToken({
          symbol: 'USDT',
          address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
          currencyExchangeRate: 1,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdc, usdt],
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectSourceToken(usdt);
        });

        expect(mockTrackPayWithSelected).toHaveBeenCalledWith('USDT', 'USDC');
      });

      it('does not auto-select a pay-with token after a manual selection is cleared', () => {
        const eth = createSourceToken({ symbol: 'ETH' });
        const usdc = createSourceToken({
          symbol: 'USDC',
          address: '0xusdc',
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [eth, usdc],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectSourceToken(usdc);
        });
        act(() => {
          result.current.setSelectedSourceToken(undefined);
        });

        expect(result.current.selectedSourceToken).toBeUndefined();
      });

      it('tracks pay_with_selected with an empty previous token when none is selected', () => {
        const eth = createSourceToken({ symbol: 'ETH' });
        const usdc = createSourceToken({
          symbol: 'USDC',
          address: '0xusdc',
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [eth, usdc],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectSourceToken(usdc);
        });
        act(() => {
          result.current.setSelectedSourceToken(undefined);
        });
        mockTrackPayWithSelected.mockClear();
        act(() => {
          result.current.handleSelectSourceToken(usdc);
        });

        expect(mockTrackPayWithSelected).toHaveBeenCalledWith('USDC', '');
      });
    });

    describe('getButtonLabel', () => {
      it('returns the buy label when all conditions are normal', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.trader_position.buy',
        );
      });

      it('returns the insufficient-funds label when source balance is too low', () => {
        (useIsInsufficientBalance as jest.Mock).mockReturnValue(true);

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.buttonError).toBe('insufficient_balance');
        expect(result.current.getButtonLabel()).toBe(
          'bridge.insufficient_funds',
        );
      });

      it('returns the native-reserve label and disables confirm when the amount eats the reserve', () => {
        const { result, rerender, props } = settleQuote();
        expect(result.current.isConfirmDisabled).toBe(false);

        (useInsufficientNativeReserveError as jest.Mock).mockReturnValue({
          minimumNativeBalanceToBeKeptInAccount: '3',
          maxSwappableNativeBalance: '1',
        });
        rerender(props);

        expect(result.current.buttonError).toBe('insufficient_native_reserve');
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.insufficient_native_reserve',
        );
        expect(result.current.isConfirmDisabled).toBe(true);
      });

      it('returns the insufficient-gas label when gas is short', () => {
        (useHasSufficientGas as jest.Mock).mockReturnValue(false);

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.buttonError).toBe('insufficient_gas');
        expect(result.current.getButtonLabel()).toBe('bridge.insufficient_gas');

        (useHasSufficientGas as jest.Mock).mockReturnValue(true);
      });

      it('returns the insufficient-funds label when BTC network fee is unavailable', () => {
        const activeQuote = createActiveQuote({
          chainId: formatChainIdToCaip(ChainId.BTC),
          quote: {
            feeData: {
              network: [
                {
                  normalizedAmount: '0',
                  asset: {
                    symbol: 'BTC',
                  },
                },
              ],
            },
          },
        });

        setupQuoteSourceMock(
          createQuoteState({
            activeQuote,
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.buttonError).toBe('insufficient_balance');
        expect(result.current.getButtonLabel()).toBe(
          'bridge.insufficient_funds',
        );
        expect(useHasSufficientGas).toHaveBeenCalledWith({
          quote: activeQuote,
        });
      });
    });

    describe('quoteOverride wiring', () => {
      it('passes null to useIsInsufficientBalance when there is no active quote', () => {
        renderHook(createTarget(), jest.fn());

        expect(useIsInsufficientBalance).toHaveBeenLastCalledWith(
          expect.objectContaining({
            quoteOverride: null,
          }),
        );
      });

      it('passes the active quote to useIsInsufficientBalance when one is available', () => {
        const activeQuote = createActiveQuote();
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote,
            destTokenAmount: '5',
          }),
        );

        renderHook(createTarget(), jest.fn());

        expect(useIsInsufficientBalance).toHaveBeenLastCalledWith(
          expect.objectContaining({
            quoteOverride: activeQuote,
          }),
        );
      });
    });

    describe('isConfirmDisabled', () => {
      it('is disabled when fiatAmount is empty', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.isConfirmDisabled).toBe(true);
      });

      it('is disabled when amount is valid and there is no active quote', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.isConfirmDisabled).toBe(true);
      });

      // TSA-984: a fully unfunded account holds no tokens on any bridge-enabled
      // chain, so `usePayWithTokens` returns an empty option list and the
      // controller's auto-select effect never resolves a source token — this is
      // the only way `sourceToken` stays missing while a quote already exists.
      // The CTA must surface an actionable "Add funds" state instead of sitting
      // silently disabled with no explanation (the original bug report).
      it('is enabled with an Add Funds CTA when the user holds nothing to pay with, even if a quote exists', () => {
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [],
          isLoading: false,
        });
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.isConfirmDisabled).toBe(false);
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.add_funds',
        );
        expect(result.current.confirmButtonState).toBe('idle');
      });

      // Regression guard for a layout shift: gating `hasNoPayWithFunds` on
      // `isSetupLoading` made it flip false→true mid-mount, which let the keypad
      // open and then collapse so the sheet visibly grew and shrank. Held-token
      // emptiness is known synchronously, so the verdict must hold from render 1
      // even while dest-token metadata is still in flight.
      it('reports no pay-with funds immediately, before setup finishes loading', () => {
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [],
          isLoading: false,
        });
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: undefined,
          isLoading: true,
          isUnsupportedChain: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.hasNoPayWithFunds).toBe(true);
        // The CTA is actionable on first paint too — routing to Ramp only needs
        // the dest chain's native asset, which resolves synchronously.
        expect(result.current.isConfirmDisabled).toBe(false);
        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.quick_buy.add_funds',
        );
      });

      it('reports pay-with funds available while setup loads when the user holds tokens', () => {
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: undefined,
          isLoading: true,
          isUnsupportedChain: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        // A funded account must never see the inert treatment, even transiently.
        expect(result.current.hasNoPayWithFunds).toBe(false);
      });

      // The assetId must be the native slip44 CAIP-19, NOT `erc20:0x000…000`.
      // Ramps resolves natives by looking for `/slip44:`, so an erc20-namespaced
      // zero address matches no listed token and opens the buy screen empty.
      it('routes to Ramp buy for the destination chain native asset when the user holds nothing to pay with', async () => {
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [],
          isLoading: false,
        });
        const onClose = jest.fn();

        const { result } = renderHook(createTarget(), onClose);

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockGoToBuy).toHaveBeenCalledWith(
          { assetId: 'eip155:1/slip44:60' },
          { buyFlowOrigin: 'tokenInfo' },
        );
        expect(onClose).toHaveBeenCalled();
      });

      it('is disabled when a destination address is required but missing', () => {
        (selectIsEvmNonEvmBridge as unknown as jest.Mock).mockReturnValue(true);
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.isConfirmDisabled).toBe(true);
        expect(result.current.confirmButtonState).toBe('idle');
      });

      it('is enabled after quote loading settles for the entered amount', () => {
        const { result, rerender, props, quoteState } = renderWithAmount();

        quoteState.isQuoteLoading = true;
        rerender(props);

        quoteState.isQuoteLoading = false;
        quoteState.activeQuote = createActiveQuote();
        rerender(props);
        rerender(props);

        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('enables the CTA on the same render the loader clears when the quote arrives', () => {
        const { result, rerender, props, quoteState } = renderWithAmount();

        quoteState.isQuoteLoading = true;
        rerender(props);

        expect(result.current.isBlockingQuoteLoad).toBe(true);
        expect(result.current.isConfirmDisabled).toBe(true);
        expect(result.current.confirmButtonState).toBe('loading');

        // A single render with the matching quote both clears the loader and
        // enables the CTA — no extra render needed (regression: the button used to
        // lag the loader by a render because settling lived in a post-commit ref).
        quoteState.isQuoteLoading = false;
        quoteState.activeQuote = createActiveQuote();
        rerender(props);

        expect(result.current.isBlockingQuoteLoad).toBe(false);
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('enables the CTA when sentAmount is missing but quote.srcTokenAmount matches the request', () => {
        // Partial QuoteMetadata (#33559) can omit sentAmount. Without a fallback
        // to quote.srcTokenAmount the CTA stayed disabled with a valid quote.
        const { result, rerender, props, quoteState } = renderWithAmount();

        quoteState.activeQuote = createActiveQuote({
          quote: { srcTokenAmount: '10000000000000000' },
          sentAmount: { amount: undefined },
        });
        rerender(props);

        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('enables the CTA for a gas-included quote whose srcTokenAmount is the post-fee amount', () => {
        const { result, rerender, props, quoteState } = renderWithAmount();

        quoteState.isQuoteLoading = true;
        rerender(props);
        quoteState.isQuoteLoading = false;
        // Requested amount is 0.01 ETH ($20 / $2000). For a gas-included quote the
        // bridge deducts the fee from the routing amount, so quote.srcTokenAmount
        // comes back smaller than requested (0.009 here). sentAmount adds the fee
        // back, reconstructing the requested 0.01 — that is what must be matched.
        quoteState.activeQuote = createActiveQuote({
          quote: { srcTokenAmount: '9000000000000000' },
          sentAmount: { amount: '0.01' },
        });
        rerender(props);
        rerender(props);

        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('is disabled when amount changes after quote loading settles', () => {
        const { result } = settleQuote();

        act(() => {
          result.current.handleAmountChange('30');
        });

        expect(result.current.isConfirmDisabled).toBe(true);
        expect(result.current.confirmButtonState).toBe('idle');
      });

      it('is disabled when a hardware wallet sources from Solana', () => {
        (selectIsSolanaSourced as unknown as jest.Mock).mockReturnValue(true);
        const { isHardwareAccount } = jest.requireMock(
          '../../../../util/address',
        );
        isHardwareAccount.mockReturnValue(true);

        const { result } = settleQuote();

        expect(result.current.isHardwareSolanaBlocked).toBe(true);
        expect(result.current.isConfirmDisabled).toBe(true);

        isHardwareAccount.mockReturnValue(false);
      });

      it('does not block hardware Solana when no selected address is set', () => {
        (
          selectSelectedInternalAccountFormattedAddress as unknown as jest.Mock
        ).mockReturnValue(undefined);
        (selectIsSolanaSourced as unknown as jest.Mock).mockReturnValue(true);
        const { isHardwareAccount } = jest.requireMock(
          '../../../../util/address',
        );
        isHardwareAccount.mockReturnValue(true);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.isHardwareSolanaBlocked).toBe(false);

        isHardwareAccount.mockReturnValue(false);
      });

      it('sets isPriceImpactError when price impact exceeds error threshold, but does NOT disable the button (intercept handled by context)', () => {
        // Use the same settle cycle as the hardware-Solana test so that
        // settledSourceTokenAmountRef is properly updated and isPendingQuoteRefresh = false.
        const { result, rerender, props, quoteState } = renderWithAmount();

        // Simulate quote loading cycle so settledSourceTokenAmountRef is settled.
        quoteState.isQuoteLoading = true;
        rerender(props);
        quoteState.isQuoteLoading = false;
        // Inject a high-price-impact active quote. The spread keeps the default
        // sentAmount (0.01) so the quote still matches the requested amount
        // (isPendingQuoteRefresh = false).
        quoteState.activeQuote = {
          ...createActiveQuote(),
          quote: {
            src: { amount: '10000000000000000' },
            priceData: { priceImpact: { amount: '0.30' } },
          },
        } as never;
        rerender(props);
        rerender(props);

        expect(result.current.isPriceImpactError).toBe(true);
        // The Buy button is ENABLED at error tier — the intercept lives in
        // QuickBuyContext.handleBuy which routes to priceImpactConfirm instead.
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('keeps the CTA enabled during a background refresh of a usable quote', () => {
        const { result, rerender, props, quoteState } = settleQuote();

        expect(result.current.isConfirmDisabled).toBe(false);

        quoteState.isQuoteLoading = true;
        rerender(props);

        expect(result.current.isBlockingQuoteLoad).toBe(false);
        expect(result.current.isConfirmDisabled).toBe(false);
        expect(result.current.isTotalLoading).toBe(false);
      });

      it('blocks the CTA on the initial load when no usable quote exists yet', () => {
        const { result, rerender, props, quoteState } = renderWithAmount();

        quoteState.isQuoteLoading = true;
        rerender(props);

        expect(result.current.isBlockingQuoteLoad).toBe(true);
        expect(result.current.isConfirmDisabled).toBe(true);
        expect(result.current.isTotalLoading).toBe(true);
      });

      it('blocks the CTA when a request input change makes the displayed quote stale', () => {
        const { result, rerender, props, quoteState } = settleQuote();

        expect(result.current.isConfirmDisabled).toBe(false);

        // Slippage/destination address/gas settings changed: the quotes hook keeps
        // the prior activeQuote but flags the request as stale. The CTA must
        // disable even before a new fetch starts (no blocking load reported yet).
        quoteState.isQuoteRequestStale = true;
        rerender(props);

        expect(result.current.isBlockingQuoteLoad).toBe(false);
        expect(result.current.isConfirmDisabled).toBe(true);
        expect(result.current.isTotalLoading).toBe(true);
      });
    });

    describe('formattedExchangeRate', () => {
      it('shows pay-with token on the left in buy mode pre-quote', () => {
        const solToken = createSourceToken({
          symbol: 'SOL',
          currencyExchangeRate: 150,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [solToken],
          isLoading: false,
        });
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: '0xDEST',
            chainId: '0x1',
            decimals: 18,
            symbol: 'GIGA',
            name: 'Gigachad',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        (usePositionTokenBalance as jest.Mock).mockReturnValue({
          currencyExchangeRate: 0.006375,
        });

        const { result } = renderHook(
          createTarget({ tokenSymbol: 'GIGA' }),
          jest.fn(),
        );

        expect(result.current.formattedExchangeRate).toMatch(/^1 SOL = /);
        expect(result.current.formattedExchangeRate).not.toMatch(/^1 GIGA = /);
      });

      it('shows the pre-quote rate from the balance-independent lookup when the user holds no balance of the buy token', () => {
        const solToken = createSourceToken({
          symbol: 'SOL',
          currencyExchangeRate: 150,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [solToken],
          isLoading: false,
        });
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: '0xDEST',
            chainId: '0x1',
            decimals: 18,
            symbol: 'GIGA',
            name: 'Gigachad',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        // User holds no balance of GIGA, so the position-token rate is undefined…
        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        // …but the display-only lookup still resolves a price for it.
        (useDestTokenExchangeRate as jest.Mock).mockReturnValue(0.006375);

        const { result } = renderHook(
          createTarget({ tokenSymbol: 'GIGA' }),
          jest.fn(),
        );

        expect(result.current.formattedExchangeRate).toMatch(/^1 SOL = /);
      });

      it('shows the pre-quote rate from the host-supplied token price when the user holds no balance and no market data exists', () => {
        const solToken = createSourceToken({
          symbol: 'SOL',
          currencyExchangeRate: 150,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [solToken],
          isLoading: false,
        });
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: '0xDEST',
            chainId: '0x1',
            decimals: 18,
            symbol: 'GIGA',
            name: 'Gigachad',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        // No balance and no cached market-data rate…
        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        (useDestTokenExchangeRate as jest.Mock).mockReturnValue(undefined);

        // …but the host passes the chart price for the buy token.
        const { result } = renderHook(
          createTarget({ tokenSymbol: 'GIGA' }),
          jest.fn(),
          {
            tokenPriceFiat: 0.95625,
            source: 'market_insights' as const,
          },
        );

        expect(result.current.formattedExchangeRate).toMatch(/^1 SOL = /);
      });

      it('does not render a pre-quote rate when neither the lookup nor the held balance resolves a price', () => {
        const solToken = createSourceToken({
          symbol: 'SOL',
          currencyExchangeRate: 150,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [solToken],
          isLoading: false,
        });
        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        (useDestTokenExchangeRate as jest.Mock).mockReturnValue(undefined);

        const { result } = renderHook(
          createTarget({ tokenSymbol: 'GIGA' }),
          jest.fn(),
        );

        expect(result.current.formattedExchangeRate).toBeUndefined();
      });
    });

    describe('source token auto-selection', () => {
      it('auto-selects the first option when options load (legacy — native on dest chain matches priority 1)', () => {
        const firstToken = createSourceToken({ symbol: 'ETH' });

        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [firstToken, createSourceToken({ symbol: 'USDC' })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        // createPosition uses chain 'base' → destChainId '0x1' in default mock,
        // and ETH (zero address, chainId '0x1') is native on that chain → priority 1.
        expect(result.current.sourceToken?.symbol).toBe('ETH');
      });

      it('defers source preselection until setup resolves so the normalised dest address is used', () => {
        const destAddress = '0x0000000000000000000000000000000000000000';
        const destChainId = '0x1';

        const ethOnMainnet = createSourceToken({
          address: destAddress,
          chainId: destChainId,
          symbol: 'ETH',
          tokenFiatAmount: 2000,
        });
        const usdcOnMainnet = createSourceToken({
          address: '0xTokenUSDC',
          chainId: destChainId,
          symbol: 'USDC',
          tokenFiatAmount: 1000,
        });

        // While setup is loading, the auto-select effect must NOT run — picking
        // against the raw `target.tokenAddress` could let a CAIP-19-wrapped EVM
        // dest (e.g. `eip155:137/slip44:966`) leak through the address filter,
        // and the `selectedSourceToken` guard would prevent self-correction
        // once setup lands.
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: destChainId,
          destToken: undefined,
          isLoading: true,
          isUnsupportedChain: false,
        });

        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [ethOnMainnet, usdcOnMainnet],
          isLoading: false,
        });

        const { result, rerender } = renderHook(
          createTarget({ tokenAddress: destAddress }),
          jest.fn(),
        );

        // No selection while setup is loading.
        expect(result.current.sourceToken).toBeUndefined();

        // Setup resolves with the normalised dest token; selection now picks
        // USDC, never ETH (which matches the dest).
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: destChainId,
          destToken: {
            address: destAddress,
            chainId: destChainId,
            symbol: 'ETH',
            name: 'Ether',
            decimals: 18,
            image: '',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        rerender(undefined);

        expect(result.current.sourceToken?.symbol).toBe('USDC');
      });

      it('does not preselect the destination token (non-EVM) once setup resolves with the normalised dest address', () => {
        // For non-EVM natives, `useQuickBuySetup` resolves synchronously via
        // `getNativeSourceToken`, so the lookup key matches source candidates
        // exactly (both share the canonical `…/slip44:NNN` form). The selector
        // filters SOL by address and the next-best option (USDC) is preselected.
        const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
        const canonicalSolAddress = `${solChainId}/slip44:501`;

        const solNative = createSourceToken({
          address: canonicalSolAddress,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
          tokenFiatAmount: 2,
        });
        const usdcOnSolana = createSourceToken({
          address: `${solChainId}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'USDC',
          tokenFiatAmount: 50,
        });

        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: solChainId,
          destToken: {
            address: canonicalSolAddress,
            chainId: solChainId as BridgeToken['chainId'],
            symbol: 'SOL',
            name: 'Solana',
            decimals: 9,
            image: '',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });

        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdcOnSolana, solNative],
          isLoading: false,
        });

        const { result } = renderHook(
          createTarget({
            chain: 'solana',
            tokenAddress: 'So11111111111111111111111111111111111111112',
            tokenSymbol: 'SOL',
          }),
          jest.fn(),
        );

        expect(result.current.sourceToken?.symbol).toBe('USDC');
      });
    });

    describe('live available balances (TSA-632)', () => {
      interface LatestBalanceArgs {
        address?: string;
        decimals?: number;
        chainId?: string;
        balance?: string;
        refreshKey?: string | number;
      }

      const lastLatestBalanceArgs = (): LatestBalanceArgs =>
        (useLatestBalance as jest.Mock).mock.calls.at(
          -1,
        )?.[0] as LatestBalanceArgs;

      // `useLatestBalance` is mocked to echo the `balance` it is fed, so the
      // displayed source fiat tracks whatever balance the controller resolves.
      const echoLatestBalance = () => {
        (useLatestBalance as jest.Mock).mockImplementation(
          (args: LatestBalanceArgs) => ({
            displayBalance: args.balance,
            atomicBalance: undefined,
          }),
        );
      };

      const createReceiveToken = (
        overrides: Partial<BridgeToken> = {},
      ): BridgeToken =>
        ({
          address: '0xUSDC',
          chainId: '0x1',
          decimals: 6,
          symbol: 'USDC',
          name: 'USD Coin',
          currencyExchangeRate: 1,
          balance: '100',
          balanceFiat: '$100.00',
          tokenFiatAmount: 100,
          ...overrides,
        }) as BridgeToken;

      describe('source (Pay with) balance', () => {
        it('updates the displayed source balance when the underlying balance changes (external transfer)', () => {
          // Arrange — sheet opens; ETH auto-selected with a live 1.0 balance.
          echoLatestBalance();
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '1.0' })],
            isLoading: false,
          });
          const { result, rerender } = renderHook(createTarget(), jest.fn());
          // 1.0 ETH * $2000 rate.
          expect(result.current.sourceBalanceFiat).toBe('$2,000.00');

          // Act — an external transfer (NOT via QuickBuy) lands: the reactive
          // usePayWithTokens list recomputes with a higher balance while the
          // selected token snapshot is unchanged.
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '1.5' })],
            isLoading: false,
          });
          rerender(undefined);

          // Assert — the displayed available balance reflects the new state.
          expect(lastLatestBalanceArgs().balance).toBe('1.5');
          expect(result.current.sourceBalanceFiat).toBe('$3,000.00');
        });

        it('re-keys the on-chain fetch off the live balance so any change re-fetches', () => {
          // Arrange
          echoLatestBalance();
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '1.0' })],
            isLoading: false,
          });
          const { rerender } = renderHook(createTarget(), jest.fn());
          // The key is derived from the live balance itself, NOT from any
          // QuickBuy-specific state.
          const initialRefreshKey = lastLatestBalanceArgs().refreshKey;
          expect(initialRefreshKey).toBe('1.0');

          // Act — any balance change (external or QuickBuy) updates the live value.
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '0.75' })],
            isLoading: false,
          });
          rerender(undefined);

          // Assert — the key changes, forcing a fresh on-chain read.
          expect(lastLatestBalanceArgs().refreshKey).toBe('0.75');
          expect(lastLatestBalanceArgs().balance).toBe('0.75');
        });

        it('falls back to the snapshot balance when the selected token leaves the options list', () => {
          // Arrange
          echoLatestBalance();
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '1.0' })],
            isLoading: false,
          });
          const { result, rerender } = renderHook(createTarget(), jest.fn());

          // Act — the user spent the whole balance, so the held-token list no
          // longer contains the selected token.
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [],
            isLoading: false,
          });
          rerender(undefined);

          // Assert — no live match: degrade to the snapshot value rather than
          // blanking out.
          expect(lastLatestBalanceArgs().balance).toBe('1.0');
          expect(result.current.sourceBalanceFiat).toBe('$2,000.00');
        });

        it('updates the displayed fiat balance when the exchange rate refreshes without a balance change', () => {
          echoLatestBalance();
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [
              createSourceToken({ balance: '1.0', currencyExchangeRate: 2000 }),
            ],
            isLoading: false,
          });
          const { result, rerender } = renderHook(createTarget(), jest.fn());

          expect(result.current.sourceBalanceFiat).toBe('$2,000.00');

          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [
              createSourceToken({ balance: '1.0', currencyExchangeRate: 2500 }),
            ],
            isLoading: false,
          });
          rerender(undefined);

          expect(result.current.sourceBalanceFiat).toBe('$2,500.00');
        });

        it('updates the source balance when a QuickBuy swap settles (existing behaviour preserved)', () => {
          // Arrange
          echoLatestBalance();
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '1.0' })],
            isLoading: false,
          });
          const { result, rerender } = renderHook(createTarget(), jest.fn());
          expect(result.current.sourceBalanceFiat).toBe('$2,000.00');

          // Act — a QuickBuy swap settles: TokenBalancesController updates Redux
          // and usePayWithTokens recomputes the same token with a lower balance.
          (usePayWithTokens as jest.Mock).mockReturnValue({
            options: [createSourceToken({ balance: '0.75' })],
            isLoading: false,
          });
          rerender(undefined);

          // Assert
          expect(result.current.sourceBalanceFiat).toBe('$1,500.00');
        });
      });

      describe('dest (Receive) balance', () => {
        const renderSellMode = () => {
          const utils = renderHook(createTarget(), jest.fn());
          act(() => {
            utils.result.current.setTradeMode('sell');
          });
          return utils;
        };

        it('updates the displayed dest balance when the underlying balance changes (external transfer)', () => {
          // Arrange — sell mode; USDC receive token auto-selected at $100.
          (useReceiveTokens as jest.Mock).mockReturnValue([
            createReceiveToken({ balanceFiat: '$100.00' }),
          ]);
          const { result, rerender } = renderSellMode();
          expect(result.current.destBalanceFiat).toBe('$100.00');

          // Act — an external transfer lands: the reactive useReceiveTokens list
          // recomputes with a higher balance while the selection is unchanged.
          (useReceiveTokens as jest.Mock).mockReturnValue([
            createReceiveToken({ balance: '150', balanceFiat: '$150.00' }),
          ]);
          rerender(undefined);

          // Assert — the displayed receive balance reflects the new state.
          expect(result.current.destBalanceFiat).toBe('$150.00');
        });

        it('updates the dest balance when a QuickBuy swap settles (existing behaviour preserved)', () => {
          // Arrange
          (useReceiveTokens as jest.Mock).mockReturnValue([
            createReceiveToken({ balanceFiat: '$100.00' }),
          ]);
          const { result, rerender } = renderSellMode();
          expect(result.current.destBalanceFiat).toBe('$100.00');

          // Act — a QuickBuy sell settles into the receive token, raising its
          // balance; the reactive list recomputes.
          (useReceiveTokens as jest.Mock).mockReturnValue([
            createReceiveToken({ balance: '125', balanceFiat: '$125.00' }),
          ]);
          rerender(undefined);

          // Assert
          expect(result.current.destBalanceFiat).toBe('$125.00');
        });

        it('falls back to the snapshot balance when the selected receive token leaves the list', () => {
          // Arrange
          (useReceiveTokens as jest.Mock).mockReturnValue([
            createReceiveToken({ balanceFiat: '$100.00' }),
          ]);
          const { result, rerender } = renderSellMode();

          // Act — the list no longer contains the selected token.
          (useReceiveTokens as jest.Mock).mockReturnValue([]);
          rerender(undefined);

          // Assert — degrade to the snapshot's fiat rather than blanking out.
          expect(result.current.destBalanceFiat).toBe('$100.00');
        });
      });
    });

    describe('sell mode availability', () => {
      const createPositionToken = (overrides: Partial<BridgeToken> = {}) =>
        createSourceToken({
          address: '0xDEST',
          chainId: '0x1',
          symbol: 'TARGET',
          ...overrides,
        });

      const createSellReceiveNative = () =>
        createSourceToken({
          address: '0x0000000000000000000000000000000000000000',
          chainId: '0x1',
          symbol: 'ETH',
          currencyExchangeRate: 2000,
        });

      it('keeps Sell enabled when the position token price ticks after a quote settles', () => {
        // Regression (TSA-976): sell mode derived sourceTokenAmount from the live
        // position-token rate. Market-data ticks changed the amount for the same
        // fiat input, so isPendingQuoteRefresh stayed true and Sell remained
        // disabled even with a valid quote on screen (no error label).
        let positionToken = createPositionToken({ currencyExchangeRate: 2000 });
        (usePositionTokenBalance as jest.Mock).mockImplementation(
          () => positionToken,
        );
        (useReceiveTokens as jest.Mock).mockReturnValue([
          createSellReceiveNative(),
        ]);
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '1.0',
          atomicBalance: '1000000000000000000',
        });

        const quoteState = createQuoteState();
        setupQuoteSourceMock(quoteState);

        const props = {
          target: createTarget(),
          onClose: jest.fn(),
        };
        const { result, rerender } = renderHook(
          undefined,
          undefined,
          undefined,
          props,
        );

        act(() => {
          result.current.setTradeMode('sell');
        });
        act(() => {
          result.current.handleAmountChange('20');
        });

        const committedSourceAmount = result.current.sourceTokenAmount;
        expect(committedSourceAmount).toBe('0.01');

        quoteState.activeQuote = createActiveQuote({
          sentAmount: { amount: '0.01' },
        });
        rerender(props);
        expect(result.current.isConfirmDisabled).toBe(false);

        // Price tick: same token identity, new exchange rate. The committed sell
        // amount (and CTA) must stay stable — buy mode gets this for free via the
        // pay-with useState snapshot; sell must freeze the quote conversion rate.
        positionToken = createPositionToken({ currencyExchangeRate: 2500 });
        rerender(props);

        expect(result.current.sourceTokenAmount).toBe(committedSourceAmount);
        expect(result.current.isConfirmDisabled).toBe(false);
      });

      it('resets tradeMode to buy when the position token balance becomes zero', () => {
        (usePositionTokenBalance as jest.Mock).mockReturnValue(
          createPositionToken(),
        );
        const { result, rerender } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.setTradeMode('sell');
        });
        expect(result.current.tradeMode).toBe('sell');

        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        rerender(undefined);

        expect(result.current.tradeMode).toBe('buy');
      });

      it('keeps an initial sell mode until setup loads, then falls back to buy without a position', () => {
        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        const setup = {
          chainId: '0x1',
          destToken: undefined,
          isLoading: true,
          isUnsupportedChain: false,
        };
        (useQuickBuySetup as jest.Mock).mockReturnValue(setup);
        const { result, rerender } = renderHook(
          createTarget(),
          jest.fn(),
          undefined,
          undefined,
          'sell',
        );

        expect(result.current.tradeMode).toBe('sell');

        (useQuickBuySetup as jest.Mock).mockReturnValue({
          ...setup,
          isLoading: false,
        });
        rerender(undefined);

        expect(result.current.tradeMode).toBe('buy');
      });

      it('exposes hasSellableBalance false when there is no position token', () => {
        (usePositionTokenBalance as jest.Mock).mockReturnValue(undefined);
        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.hasSellableBalance).toBe(false);
      });

      it('exposes hasSellableBalance true when a position token exists', () => {
        (usePositionTokenBalance as jest.Mock).mockReturnValue(
          createPositionToken(),
        );
        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.hasSellableBalance).toBe(true);
      });
    });

    describe('receive token auto-selection', () => {
      const NATIVE_ADDRESS = '0x0000000000000000000000000000000000000000';
      const USDC_DEST = '0xDEST'; // matches the default-mock position token

      it('defaults the receive token to the chain native instead of the token being sold', () => {
        // Selling 0xDEST on chain 0x1. The receive options are stablecoins-first,
        // so options[0] is the very token being sold — the default must skip it
        // and pick the chain's native token instead.
        const usdcDest = createSourceToken({
          address: USDC_DEST,
          chainId: '0x1',
          symbol: 'USDC',
        });
        const nativeDest = createSourceToken({
          address: NATIVE_ADDRESS,
          chainId: '0x1',
          symbol: 'ETH',
        });
        (useReceiveTokens as jest.Mock).mockReturnValue([usdcDest, nativeDest]);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.selectedReceiveToken?.symbol).toBe('ETH');
      });

      it('falls back to the first non-sold candidate when selling the native token', () => {
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: NATIVE_ADDRESS,
            chainId: '0x1',
            decimals: 18,
            symbol: 'ETH',
            name: 'Ether',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        const nativeDest = createSourceToken({
          address: NATIVE_ADDRESS,
          chainId: '0x1',
          symbol: 'ETH',
        });
        const usdcDest = createSourceToken({
          address: USDC_DEST,
          chainId: '0x1',
          symbol: 'USDC',
        });
        (useReceiveTokens as jest.Mock).mockReturnValue([nativeDest, usdcDest]);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.selectedReceiveToken?.symbol).toBe('USDC');
      });

      it('excludes the token being sold from the receive options entirely', () => {
        const usdcDest = createSourceToken({
          address: USDC_DEST,
          chainId: '0x1',
          symbol: 'USDC',
        });
        const nativeDest = createSourceToken({
          address: NATIVE_ADDRESS,
          chainId: '0x1',
          symbol: 'ETH',
        });
        (useReceiveTokens as jest.Mock).mockReturnValue([usdcDest, nativeDest]);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.selectedReceiveToken?.symbol).toBe('ETH');
      });

      it('does not auto-select while setup is still loading', () => {
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: undefined,
          isLoading: true,
          isUnsupportedChain: false,
        });
        const usdcDest = createSourceToken({
          address: USDC_DEST,
          chainId: '0x1',
          symbol: 'USDC',
        });
        (useReceiveTokens as jest.Mock).mockReturnValue([usdcDest]);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.selectedReceiveToken).toBeUndefined();
      });
    });

    describe('sourceTokenOptions destination filtering (TSA-660)', () => {
      it('excludes the asset being bought from the pay-with options (case-insensitive address match)', () => {
        const destChecksumAddress =
          '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: destChecksumAddress,
            chainId: '0x1',
            decimals: 6,
            symbol: 'USDC',
            name: 'USD Coin',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        const usdcOnMainnet = createSourceToken({
          address: destChecksumAddress.toLowerCase(),
          chainId: '0x1',
          symbol: 'USDC',
          tokenFiatAmount: 3000,
        });
        const ethOnMainnet = createSourceToken({
          symbol: 'ETH',
          tokenFiatAmount: 2000,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdcOnMainnet, ethOnMainnet],
          isLoading: false,
        });

        const { result } = renderHook(
          createTarget({
            tokenAddress: destChecksumAddress,
            tokenSymbol: 'USDC',
          }),
          jest.fn(),
        );

        expect(result.current.sourceTokenOptions).toEqual([ethOnMainnet]);
      });

      it('keeps a same-address token on a different chain in the pay-with options', () => {
        const sharedAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: sharedAddress,
            chainId: '0x1',
            decimals: 6,
            symbol: 'USDC',
            name: 'USD Coin',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        const usdcOnBase = createSourceToken({
          address: sharedAddress.toLowerCase(),
          chainId: '0x2105',
          symbol: 'USDC',
          tokenFiatAmount: 3000,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [usdcOnBase],
          isLoading: false,
        });

        const { result } = renderHook(
          createTarget({ tokenAddress: sharedAddress, tokenSymbol: 'USDC' }),
          jest.fn(),
        );

        expect(result.current.sourceTokenOptions).toEqual([usdcOnBase]);
      });

      it('excludes the non-EVM destination when CAIP forms differ but the symbol matches', () => {
        const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
        const solNative = createSourceToken({
          address: `${solChainId}/slip44:501`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
          tokenFiatAmount: 5000,
        });
        const usdcOnSolana = createSourceToken({
          address: `${solChainId}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'USDC',
          tokenFiatAmount: 1000,
        });
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: solChainId,
          destToken: {
            address: 'So11111111111111111111111111111111111111112',
            chainId: solChainId as BridgeToken['chainId'],
            symbol: 'SOL',
            name: 'Solana',
            decimals: 9,
            image: '',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [solNative, usdcOnSolana],
          isLoading: false,
        });

        const { result } = renderHook(
          createTarget({
            chain: 'solana',
            tokenAddress: 'So11111111111111111111111111111111111111112',
            tokenSymbol: 'SOL',
          }),
          jest.fn(),
        );

        expect(result.current.sourceTokenOptions).toEqual([usdcOnSolana]);
      });

      it('returns no pay-with options and no selection when the destination is the only holding', () => {
        const nativeAddress = '0x0000000000000000000000000000000000000000';
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: nativeAddress,
            chainId: '0x1',
            decimals: 18,
            symbol: 'ETH',
            name: 'Ether',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [createSourceToken()],
          isLoading: false,
        });

        const { result } = renderHook(
          createTarget({ tokenAddress: nativeAddress, tokenSymbol: 'ETH' }),
          jest.fn(),
        );

        expect(result.current.sourceTokenOptions).toEqual([]);
        expect(result.current.sourceToken).toBeUndefined();
      });

      it('falls back to another token when the selected pay token resolves to the destination asset', () => {
        const nativeAddress = '0x0000000000000000000000000000000000000000';
        const ethOnMainnet = createSourceToken({
          symbol: 'ETH',
          tokenFiatAmount: 2000,
        });
        const usdcOnMainnet = createSourceToken({
          address: '0xTokenUSDC',
          symbol: 'USDC',
          tokenFiatAmount: 1000,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [ethOnMainnet, usdcOnMainnet],
          isLoading: false,
        });

        // Setup initially resolves a non-ETH destination, so ETH (native on the
        // dest chain) is auto-selected as the pay-with token.
        const { result, rerender } = renderHook(
          createTarget({ tokenAddress: nativeAddress, tokenSymbol: 'ETH' }),
          jest.fn(),
        );
        expect(result.current.sourceToken?.symbol).toBe('ETH');

        // The destination then normalises to native ETH — the very token that is
        // selected. The selection must fall back to another holding instead of
        // keeping an invalid same-token pair.
        (useQuickBuySetup as jest.Mock).mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: nativeAddress,
            chainId: '0x1',
            decimals: 18,
            symbol: 'ETH',
            name: 'Ether',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        rerender(undefined);

        expect(result.current.sourceTokenOptions).toEqual([usdcOnMainnet]);
        expect(result.current.sourceToken?.symbol).toBe('USDC');
      });
    });

    describe('isSameAsset', () => {
      const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

      it('matches EVM addresses case-insensitively on the same chain', () => {
        const token = createSourceToken({
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x1',
          symbol: 'USDC',
        });

        const result = isSameAsset(token, {
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          chainId: '0x1' as BridgeToken['chainId'],
        });

        expect(result).toBe(true);
      });

      it('treats the same address on a different chain as a different asset', () => {
        const token = createSourceToken({
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x2105',
          symbol: 'USDC',
        });

        const result = isSameAsset(token, {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x1' as BridgeToken['chainId'],
        });

        expect(result).toBe(false);
      });

      it('falls back to symbol matching on non-EVM chains when address forms differ', () => {
        const token = createSourceToken({
          address: `${solChainId}/slip44:501`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
        });

        const result = isSameAsset(token, {
          address: 'So11111111111111111111111111111111111111112',
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
        });

        expect(result).toBe(true);
      });

      it('does NOT fall back to symbol matching on EVM chains', () => {
        const token = createSourceToken({
          address: '0xfakefakefakefakefakefakefakefakefakefake',
          chainId: '0x1',
          symbol: 'USDC',
        });

        const result = isSameAsset(token, {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x1' as BridgeToken['chainId'],
          symbol: 'USDC',
        });

        expect(result).toBe(false);
      });
    });

    describe('selectDefaultSourceToken', () => {
      const native = (chainId: string, fiat = 1000): BridgeToken =>
        createSourceToken({
          address: '0x0000000000000000000000000000000000000000',
          chainId: chainId as `0x${string}`,
          symbol: 'ETH',
          tokenFiatAmount: fiat,
        });

      const erc20 = (
        chainId: string,
        symbol: string,
        fiat = 1000,
      ): BridgeToken =>
        createSourceToken({
          address: `0xToken${symbol}`,
          chainId: chainId as `0x${string}`,
          symbol,
          tokenFiatAmount: fiat,
        });

      it('returns undefined when options list is empty', () => {
        expect(selectDefaultSourceToken([], '0x1')).toBeUndefined();
      });

      it('priority 1: selects native token on the destination chain', () => {
        const ethOnBase = native('0x2105', 500);
        const usdcOnBase = erc20('0x2105', 'USDC', 3000);
        const ethOnMainnet = native('0x1', 2000);

        // Sorted by highest fiat: USDC on Base, ETH mainnet, ETH on Base
        const result = selectDefaultSourceToken(
          [usdcOnBase, ethOnMainnet, ethOnBase],
          '0x2105',
        );

        expect(result?.symbol).toBe('ETH');
        expect(result?.chainId).toBe('0x2105');
      });

      it('priority 2: selects highest-balance token on the dest chain when no native exists there', () => {
        const usdcOnBase = erc20('0x2105', 'USDC', 3000);
        const usdtOnBase = erc20('0x2105', 'USDT', 1000);
        const ethOnMainnet = native('0x1', 2000);

        // Sorted by highest fiat: USDC on Base, ETH mainnet, USDT on Base
        const result = selectDefaultSourceToken(
          [usdcOnBase, ethOnMainnet, usdtOnBase],
          '0x2105',
        );

        expect(result?.symbol).toBe('USDC');
        expect(result?.chainId).toBe('0x2105');
      });

      it('priority 3: selects the native token with the highest balance when no tokens exist on the dest chain', () => {
        const usdcOnMainnet = erc20('0x1', 'USDC', 5000);
        const ethOnArbitrum = native('0xa4b1', 3000);
        const ethOnMainnet = native('0x1', 2000);

        // Sorted by highest fiat: USDC mainnet, ETH Arbitrum, ETH mainnet
        const result = selectDefaultSourceToken(
          [usdcOnMainnet, ethOnArbitrum, ethOnMainnet],
          '0x2105', // Base — no tokens here
        );

        // ETH on Arbitrum (index 1) is the first native in the sorted list
        expect(result?.symbol).toBe('ETH');
        expect(result?.chainId).toBe('0xa4b1');
      });

      it('priority 3 fallback: returns first option when no native tokens exist on any chain', () => {
        const usdcOnMainnet = erc20('0x1', 'USDC', 5000);
        const usdtOnMainnet = erc20('0x1', 'USDT', 3000);

        const result = selectDefaultSourceToken(
          [usdcOnMainnet, usdtOnMainnet],
          '0x2105', // Base — no tokens here
        );

        expect(result?.symbol).toBe('USDC');
      });

      it('selects native SOL as priority 3 when no EVM native is available', () => {
        const solNative: BridgeToken = createSourceToken({
          address: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501',
          chainId: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
          symbol: 'SOL',
          tokenFiatAmount: 2000,
        });
        const usdcOnMainnet = erc20('0x1', 'USDC', 5000);

        const result = selectDefaultSourceToken(
          [usdcOnMainnet, solNative],
          '0x2105',
        );

        // SOL is native (slip44:501) and highest among natives
        expect(result?.symbol).toBe('SOL');
      });

      it('works correctly when destChainId is undefined', () => {
        const ethOnMainnet = native('0x1', 2000);
        const usdcOnMainnet = erc20('0x1', 'USDC', 5000);

        // Without destChainId, skip priorities 1 & 2 and go straight to priority 3
        const result = selectDefaultSourceToken(
          [usdcOnMainnet, ethOnMainnet],
          undefined,
        );

        expect(result?.symbol).toBe('ETH');
      });

      // ── destToken deprioritization ────────────────────────────────────────────

      it('deprioritizes the destination token: skips SOL when buying SOL and picks USDC instead', () => {
        const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
        const solAddress = `${solChainId}/slip44:501`;

        const solNative: BridgeToken = createSourceToken({
          address: solAddress,
          chainId: solChainId,
          symbol: 'SOL',
          tokenFiatAmount: 5000,
        });
        const usdcOnSolana: BridgeToken = createSourceToken({
          address: `${solChainId}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
          chainId: solChainId,
          symbol: 'USDC',
          tokenFiatAmount: 1000,
        });

        const destToken: Pick<BridgeToken, 'address' | 'chainId'> = {
          address: solAddress,
          chainId: solChainId as BridgeToken['chainId'],
        };
        const result = selectDefaultSourceToken(
          [solNative, usdcOnSolana],
          solChainId,
          destToken,
        );

        expect(result?.symbol).toBe('USDC');
        expect(result?.chainId).toBe(solChainId);
      });

      it('deprioritizes destination token on EVM: skips ETH on mainnet when buying ETH on mainnet', () => {
        const ethOnMainnet = native('0x1', 2000);
        const ethOnBase = native('0x2105', 1500);
        const destToken: Pick<BridgeToken, 'address' | 'chainId'> = {
          address: '0x0000000000000000000000000000000000000000',
          chainId: '0x1' as BridgeToken['chainId'],
        };

        const result = selectDefaultSourceToken(
          [ethOnMainnet, ethOnBase],
          '0x1',
          destToken,
        );

        // ETH on mainnet is the dest token; ETH on Base (native on non-dest chain) is tier 3
        expect(result?.symbol).toBe('ETH');
        expect(result?.chainId).toBe('0x2105');
      });

      it('treats cross-chain same-symbol as a different token: USDC on Base is NOT filtered when buying USDC on Ethereum', () => {
        const usdcOnBase = createSourceToken({
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'.toLowerCase(),
          chainId: '0x2105',
          symbol: 'USDC',
          tokenFiatAmount: 3000,
        });
        const destToken: Pick<BridgeToken, 'address' | 'chainId'> = {
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          chainId: '0x1' as BridgeToken['chainId'],
        };

        const result = selectDefaultSourceToken([usdcOnBase], '0x1', destToken);

        // usdcOnBase is on a different chain → not the dest token → should be selected
        expect(result?.symbol).toBe('USDC');
        expect(result?.chainId).toBe('0x2105');
      });

      it('last-resort fallback: returns destination token when it is the only holding', () => {
        const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';
        const solAddress = `${solChainId}/slip44:501`;

        const solNative: BridgeToken = createSourceToken({
          address: solAddress,
          chainId: solChainId,
          symbol: 'SOL',
          tokenFiatAmount: 5000,
        });

        const destToken: Pick<BridgeToken, 'address' | 'chainId'> = {
          address: solAddress,
          chainId: solChainId as BridgeToken['chainId'],
        };
        const result = selectDefaultSourceToken(
          [solNative],
          solChainId,
          destToken,
        );

        // Only holding is the dest token — fall back rather than returning undefined
        expect(result?.symbol).toBe('SOL');
      });

      it('address comparison is case-insensitive: filters dest token when source address is lowercase and dest address is checksum', () => {
        const checksumAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
        const lowercaseAddress = checksumAddress.toLowerCase();

        const usdcOnMainnet = createSourceToken({
          address: lowercaseAddress,
          chainId: '0x1',
          symbol: 'USDC',
          tokenFiatAmount: 3000,
        });
        const usdtOnMainnet = createSourceToken({
          address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
          chainId: '0x1',
          symbol: 'USDT',
          tokenFiatAmount: 1000,
        });

        // destToken uses checksum address; source candidate uses lowercase
        const destToken: Pick<BridgeToken, 'address' | 'chainId'> = {
          address: checksumAddress,
          chainId: '0x1' as BridgeToken['chainId'],
        };
        const result = selectDefaultSourceToken(
          [usdcOnMainnet, usdtOnMainnet],
          '0x1',
          destToken,
        );

        // USDC (matching dest) is filtered; USDT is selected
        expect(result?.symbol).toBe('USDT');
      });

      it('non-EVM symbol fallback: filters dest token when source/dest CAIP forms differ but symbol matches on the same non-EVM chain', () => {
        const solChainId = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp';

        // Source uses canonical native CAIP form
        const solNative: BridgeToken = createSourceToken({
          address: `${solChainId}/slip44:501`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
          tokenFiatAmount: 5000,
        });
        const usdcOnSolana: BridgeToken = createSourceToken({
          address: `${solChainId}/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`,
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'USDC',
          tokenFiatAmount: 1000,
        });

        // Dest uses a different form (e.g. wrapped SOL mint from the position payload)
        const destToken: Pick<BridgeToken, 'address' | 'chainId' | 'symbol'> = {
          address: 'So11111111111111111111111111111111111111112',
          chainId: solChainId as BridgeToken['chainId'],
          symbol: 'SOL',
        };

        const result = selectDefaultSourceToken(
          [solNative, usdcOnSolana],
          solChainId,
          destToken,
        );

        // Address comparison fails, but non-EVM symbol fallback filters SOL → USDC picked.
        expect(result?.symbol).toBe('USDC');
      });

      it('does NOT use symbol fallback on EVM chains (protects against fake-token symbol collisions)', () => {
        const realUsdc = createSourceToken({
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x1' as BridgeToken['chainId'],
          symbol: 'USDC',
          tokenFiatAmount: 5000,
        });
        const fakeUsdc = createSourceToken({
          address: '0xfakefakefakefakefakefakefakefakefakefake',
          chainId: '0x1' as BridgeToken['chainId'],
          symbol: 'USDC', // hijacked symbol
          tokenFiatAmount: 1000,
        });

        const destToken: Pick<BridgeToken, 'address' | 'chainId' | 'symbol'> = {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: '0x1' as BridgeToken['chainId'],
          symbol: 'USDC',
        };

        const result = selectDefaultSourceToken(
          [realUsdc, fakeUsdc],
          '0x1',
          destToken,
        );

        // Real USDC matches by address (filtered). Fake USDC matches only by symbol —
        // on EVM that is NOT considered the dest, so it gets selected.
        expect(result?.address).toBe(
          '0xfakefakefakefakefakefakefakefakefakefake',
        );
      });

      it('ignores destToken parameter when it is undefined (backward-compatible)', () => {
        const ethOnBase = native('0x2105', 500);
        const usdcOnBase = erc20('0x2105', 'USDC', 3000);

        const result = selectDefaultSourceToken(
          [usdcOnBase, ethOnBase],
          '0x2105',
          undefined,
        );

        // No filtering — priority 1 native on dest chain is selected
        expect(result?.symbol).toBe('ETH');
        expect(result?.chainId).toBe('0x2105');
      });
    });

    describe('selectedQuoteRequestId', () => {
      const quoteWithRequestId = (requestId: string) =>
        createActiveQuote({
          quote: { requestId, srcTokenAmount: '10000000000000000' },
        });

      it('clears manual selection when requestId is not in the current quote batch', () => {
        const quoteState = createQuoteState({
          activeQuote: quoteWithRequestId('quote-a'),
          sortedQuotes: [quoteWithRequestId('quote-a')],
          destTokenAmount: '1',
          quoteCount: 1,
          quotesLastFetchedAt: Date.now(),
          refreshCount: 1,
        });
        setupQuoteSourceMock(quoteState);

        const props = {
          target: createTarget(),
          onClose: jest.fn(),
        };
        const { result, rerender } = renderHook(
          undefined,
          undefined,
          undefined,
          props,
        );

        act(() => {
          result.current.setSelectedQuoteRequestId('quote-a');
        });
        expect(result.current.selectedQuoteRequestId).toBe('quote-a');

        quoteState.sortedQuotes = [quoteWithRequestId('quote-b')];
        rerender(props);

        expect(result.current.selectedQuoteRequestId).toBeUndefined();
      });

      it('tracks quote_selected with index when user selects a quote', () => {
        const sortedQuotes = [
          quoteWithRequestId('quote-a'),
          quoteWithRequestId('quote-b'),
        ];
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: sortedQuotes[0],
            sortedQuotes,
            destTokenAmount: '1',
            quoteCount: sortedQuotes.length,
            quotesLastFetchedAt: Date.now(),
            refreshCount: 1,
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectQuote('quote-b');
        });

        expect(mockTrackQuoteSelected).toHaveBeenCalledWith(1, 2);
        expect(result.current.selectedQuoteRequestId).toBe('quote-b');
      });

      it('drops a manual selection when the next refresh returns a new quote batch', () => {
        const quoteState = createQuoteState({
          activeQuote: quoteWithRequestId('quote-a'),
          sortedQuotes: [
            quoteWithRequestId('quote-a'),
            quoteWithRequestId('quote-b'),
          ],
          destTokenAmount: '1',
          quoteCount: 2,
          quotesLastFetchedAt: Date.now(),
          refreshCount: 1,
        });
        setupQuoteSourceMock(quoteState);

        const props = { target: createTarget(), onClose: jest.fn() };
        const { result, rerender } = renderHook(
          undefined,
          undefined,
          undefined,
          props,
        );

        // Lock onto a genuinely different provider (index 1).
        act(() => {
          result.current.handleSelectQuote('quote-b');
        });
        expect(result.current.selectedQuoteRequestId).toBe('quote-b');

        // Auto-refresh is never paused, so the next batch (new requestIds) drops
        // the selection and the active quote falls back to the recommended.
        quoteState.sortedQuotes = [
          quoteWithRequestId('quote-c'),
          quoteWithRequestId('quote-d'),
        ];
        rerender(props);
        expect(result.current.selectedQuoteRequestId).toBeUndefined();
      });

      it('never asks the quotes hook to pause auto-refresh', () => {
        const sortedQuotes = [quoteWithRequestId('quote-a')];
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: sortedQuotes[0],
            sortedQuotes,
            destTokenAmount: '1',
            quoteCount: sortedQuotes.length,
            quotesLastFetchedAt: Date.now(),
            refreshCount: 1,
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.setSelectedQuoteRequestId('quote-a');
        });

        // Selecting a quote must not pass a `pauseAutoRefresh` flag — refresh
        // always runs (streams terminate on their own via the server `complete`).
        const lastCall = mockQuoteSource.mock.calls.at(-1)?.[0];
        expect(lastCall).not.toHaveProperty('pauseAutoRefresh');
      });
    });

    describe('quick buy interacted analytics', () => {
      it('does not track slippage_changed on initial mount', () => {
        renderHook(createTarget(), jest.fn());
        expect(mockTrackSlippageChanged).not.toHaveBeenCalled();
      });

      it('tracks slippage_changed when slippage updates after mount', () => {
        const props = {
          target: createTarget(),
          onClose: jest.fn(),
        };
        const { rerender } = renderHook(undefined, undefined, undefined, props);

        (selectSlippage as unknown as jest.Mock).mockReturnValue('2');
        rerender(props);

        expect(mockTrackSlippageChanged).toHaveBeenCalledWith('2', '0.5');
      });

      it('tracks slippage_changed from Auto when previous slippage is unset', () => {
        (selectSlippage as unknown as jest.Mock).mockReturnValue(undefined);
        const props = {
          target: createTarget(),
          onClose: jest.fn(),
        };
        const { rerender } = renderHook(undefined, undefined, undefined, props);

        (selectSlippage as unknown as jest.Mock).mockReturnValue('1');
        rerender(props);

        expect(mockTrackSlippageChanged).toHaveBeenCalledWith('1', 'Auto');
      });

      it('tracks receive_token_selected when the user picks a receive token', () => {
        const usdc = createSourceToken({
          symbol: 'USDC',
          address: '0xusdc',
          currencyExchangeRate: 1,
        });
        const eth = createSourceToken({
          symbol: 'ETH',
          address: '0x0000000000000000000000000000000000000000',
          currencyExchangeRate: 2000,
        });
        (useReceiveTokens as jest.Mock).mockReturnValue([usdc, eth]);

        const { result } = renderHook(createTarget(), jest.fn());

        const previousSymbol = result.current.selectedReceiveToken?.symbol;
        const nextToken = previousSymbol === 'USDC' ? eth : usdc;

        act(() => {
          result.current.handleSelectReceiveToken(nextToken);
        });

        expect(mockTrackReceiveTokenSelected).toHaveBeenCalledWith(
          nextToken.symbol,
          previousSymbol ?? '',
        );
      });

      it('tracks receive_token_selected with an empty previous token when none is selected', () => {
        const usdc = createSourceToken({
          symbol: 'USDC',
          address: '0xusdc',
          currencyExchangeRate: 1,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectReceiveToken(usdc);
        });

        expect(mockTrackReceiveTokenSelected).toHaveBeenCalledWith('USDC', '');
      });
    });

    describe('handleClose', () => {
      it('calls the onClose prop', () => {
        const onClose = jest.fn();
        const { result } = renderHook(createTarget(), onClose);

        act(() => {
          result.current.handleClose();
        });

        expect(onClose).toHaveBeenCalledTimes(1);
      });
    });

    describe('handleConfirm', () => {
      it('syncs STX and 7702 gas-included flags for the source chain', () => {
        renderHook(createTarget(), jest.fn());

        expect(useIsGasIncludedSTXSendBundleSupported).toHaveBeenCalledWith(
          '0x1',
        );
        expect(useIsGasIncluded7702Supported).toHaveBeenCalledWith('0x1');
      });

      it('submits via BridgeStatusController.submitTx with normalised approval and stxEnabled', async () => {
        const activeQuote = {
          ...createActiveQuote(),
          approval: null,
        } as unknown as ReturnType<typeof createActiveQuote>;

        setupQuoteSourceMock(
          createQuoteState({
            activeQuote,
            destTokenAmount: '1',
          }),
        );
        (
          selectIsGasIncludedSTXSendBundleSupported as unknown as jest.Mock
        ).mockReturnValue(true);

        const onClose = jest.fn();
        const { result } = renderHook(createTarget(), onClose);

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(
          Engine.context.BridgeStatusController.submitTx,
        ).toHaveBeenCalledWith({
          accountAddress: '0xWALLET',
          quoteResponses: [expect.objectContaining({ approval: null })],
          isStxEnabled: true,
          tokenSecurityTypeDestination: null,
          inputPrimaryDenomination: 'token_amount',
          migrationPhase: '1.5',
        });
        expect(mockNavigate).not.toHaveBeenCalled();
        expect(mockPreserveBridgeStateOnUnmount).not.toHaveBeenCalled();
      });

      describe('hardware wallet accounts', () => {
        const startHardwareWalletConfirm = async (
          copyTradeOrigin?: CopyTradeOrigin,
        ) => {
          const { isHardwareAccount } = jest.requireMock(
            '../../../../util/address',
          );
          isHardwareAccount.mockReturnValue(true);
          const activeQuote = createActiveQuote({
            quoteId: 'quote-request-1',
            quote: { dest: { normalizedAmount: '5' } },
          });
          setupQuoteSourceMock(
            createQuoteState({ activeQuote, destTokenAmount: '5' }),
          );
          const onClose = jest.fn();
          const { result } = renderHook(
            createTarget(),
            onClose,
            { source: 'profile_position' },
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );
          act(() => {
            result.current.handleAmountChange('20');
          });

          let confirmPromise: Promise<void> = Promise.resolve();
          await act(async () => {
            confirmPromise = result.current.handleConfirm();
          });
          const [, params] = mockNavigate.mock.calls[0];
          return {
            activeQuote,
            onClose,
            confirmPromise,
            outcomeListenerId: params.submissionParams
              .outcomeListenerId as string,
          };
        };

        it('signs on the HW screen instead of submitting directly', async () => {
          const { activeQuote, onClose } = await startHardwareWalletConfirm();

          expect(
            Engine.context.BridgeStatusController.submitTx,
          ).not.toHaveBeenCalled();
          expect(
            Engine.context.BridgeStatusController.submitIntent,
          ).not.toHaveBeenCalled();
          expect(mockPreserveBridgeStateOnUnmount).toHaveBeenCalledTimes(1);
          expect(resetHardwareWalletsSwaps).toHaveBeenCalledTimes(1);
          expect(updateHardwareWalletsSwaps).toHaveBeenCalledWith(
            expect.objectContaining({
              payload: expect.objectContaining({ totalSteps: 1 }),
            }),
          );
          expect(mockNavigate).toHaveBeenCalledWith(
            Routes.BRIDGE.HARDWARE_WALLETS_SWAPS,
            {
              bridgeEntryPoint: BridgeEntryPoint.QuickBuy,
              submissionParams: {
                quoteResponse: activeQuote,
                postTradeModalParams: expect.objectContaining({
                  destAmount: '5',
                  destToken: expect.objectContaining({ symbol: 'TARGET' }),
                }),
                outcomeListenerId: expect.any(String),
              },
            },
          );
          expect(onClose).toHaveBeenCalledTimes(1);
          expect(mockToast).not.toHaveBeenCalled();
          expect(mockTrackTradeCompleted).not.toHaveBeenCalled();
        });

        it('runs the regular post-submit handling once the HW session submits', async () => {
          const { confirmPromise, outcomeListenerId } =
            await startHardwareWalletConfirm();

          await act(async () => {
            notifyHwSubmissionOutcome(outcomeListenerId, {
              status: 'submitted',
              transaction: { id: 'tx-1', hash: '0xhash' } as TransactionMeta,
            });
            await confirmPromise;
          });

          expect(mockToast).toHaveBeenCalledWith({ kind: 'pending' });
          expect(mockRecordSocialTrade).toHaveBeenCalledTimes(1);
          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ status: 'success', tx_hash: '0xhash' }),
          );
        });

        it('treats a HW session that ends without submitting as a failed trade', async () => {
          const { confirmPromise, outcomeListenerId } =
            await startHardwareWalletConfirm();

          await act(async () => {
            notifyHwSubmissionOutcome(outcomeListenerId, { status: 'failed' });
            await confirmPromise;
          });

          expect(mockToast).toHaveBeenCalledWith({ kind: 'failed' });
          expect(mockToast).not.toHaveBeenCalledWith({ kind: 'pending' });
          expect(mockRecordSocialTrade).not.toHaveBeenCalled();
          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ status: 'failed' }),
          );
        });

        it('opens the share sheet only after the HW session submits', async () => {
          mockResolvePostTradePrompt.mockReturnValue({
            kind: 'share_sheet',
            countKey: { address: '0xlinked', product: 'swap' },
          });
          const { confirmPromise, outcomeListenerId } =
            await startHardwareWalletConfirm();

          expect(getPostTradeShareSession()).toBeNull();

          await act(async () => {
            notifyHwSubmissionOutcome(outcomeListenerId, {
              status: 'submitted',
              transaction: { id: 'tx-1', hash: '0xhash' } as TransactionMeta,
            });
            await confirmPromise;
          });

          expect(getPostTradeShareSession()).toEqual(
            expect.objectContaining({
              status: 'pending',
              variant: 'share',
              transactionHash: '0xhash',
            }),
          );
          expect(mockToast).not.toHaveBeenCalledWith({ kind: 'pending' });
        });

        it('never opens the share sheet when the HW session ends without submitting', async () => {
          mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });
          const { confirmPromise, outcomeListenerId } =
            await startHardwareWalletConfirm();

          await act(async () => {
            notifyHwSubmissionOutcome(outcomeListenerId, { status: 'failed' });
            await confirmPromise;
          });

          expect(getPostTradeShareSession()).toBeNull();
          expect(mockToast).toHaveBeenCalledWith({ kind: 'failed' });
        });

        it('never opens the share sheet after signing a quote token trade', async () => {
          mockIsUnsupportedPostTradeAsset.mockReturnValue(true);
          mockResolvePostTradePrompt.mockReturnValue({
            kind: 'share_sheet',
            countKey: { address: '0xlinked', product: 'swap' },
          });
          const { confirmPromise, outcomeListenerId } =
            await startHardwareWalletConfirm();

          await act(async () => {
            notifyHwSubmissionOutcome(outcomeListenerId, {
              status: 'submitted',
              transaction: { id: 'tx-1', hash: '0xhash' } as TransactionMeta,
            });
            await confirmPromise;
          });

          expect(getPostTradeShareSession()).toBeNull();
          expect(mockToast).toHaveBeenCalledWith({ kind: 'pending' });
        });

        it('posts the copy-trade intent before signing', async () => {
          await startHardwareWalletConfirm({
            commentId: '7f1a9c2e-5b8d-4e3f-9a6c-1d2e3f4a5b6c',
          });

          expect(Engine.controllerMessenger.call).toHaveBeenCalledWith(
            'SocialService:createCopyTradeIntent',
            expect.objectContaining({
              execution: { product: 'swaps', quoteId: 'quote-request-1' },
            }),
          );
        });
      });

      it('records social activity after a resolved social Quick Buy', async () => {
        const callOrder: string[] = [];
        mockRecordSocialTrade.mockImplementation(() => {
          callOrder.push('record');
        });
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockImplementation(async () => {
          callOrder.push('submit');
          return undefined;
        });
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn(), {
          source: 'profile_position',
        });

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockRecordSocialTrade).toHaveBeenCalledWith();
        expect(callOrder).toStrictEqual(['submit', 'record']);
      });

      it('submits intent quotes through submitIntent', async () => {
        const callOrder: string[] = [];
        const submitIntent = Engine.context.BridgeStatusController
          .submitIntent as jest.Mock;
        submitIntent.mockImplementation(async () => {
          callOrder.push('submitIntent');
          return undefined;
        });
        mockRecordSocialTrade.mockImplementation(() => {
          callOrder.push('record');
        });
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote({
              quote: {
                intent: { protocol: 'cowswap' },
              },
            }),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn(), {
          source: 'profile_position',
        });

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(submitIntent).toHaveBeenCalledWith(
          expect.objectContaining({
            accountAddress: '0xWALLET',
            inputPrimaryDenomination: 'token_amount',
            quoteResponse: expect.objectContaining({
              quote: expect.objectContaining({
                intent: { protocol: 'cowswap' },
              }),
            }),
          }),
        );
        expect(
          Engine.context.BridgeStatusController.submitTx,
        ).not.toHaveBeenCalled();
        expect(callOrder).toStrictEqual(['submitIntent', 'record']);
      });

      it('does not record activity for a non-social Quick Buy', async () => {
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn(), {
          source: 'asset_details',
        });

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockRecordSocialTrade).not.toHaveBeenCalled();
      });

      it('does not call submitTx when there is no active quote', async () => {
        setupQuoteSourceMock(createQuoteState());

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(
          Engine.context.BridgeStatusController.submitTx,
        ).not.toHaveBeenCalled();
      });

      it('logs feature:social when submitTx fails', async () => {
        const submitError = new Error('user rejected');
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockRejectedValue(submitError);

        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(Logger.error).toHaveBeenCalledWith(
          submitError,
          expect.objectContaining({
            tags: expect.objectContaining({
              feature: 'social',
              surface: 'quick_buy',
              operation: 'submit_tx',
              source: 'useQuickBuyController',
            }),
            extras: expect.objectContaining({
              message: 'Error submitting QuickBuy tx at useQuickBuyController',
            }),
          }),
        );
        expect(mockRecordSocialTrade).not.toHaveBeenCalled();
      });

      describe('copy-trade intents', () => {
        const copyTradeOrigin: CopyTradeOrigin = {
          commentId: '7f1a9c2e-5b8d-4e3f-9a6c-1d2e3f4a5b6c',
        };
        const expectedIntent = {
          origin: { kind: 'comment', id: copyTradeOrigin.commentId },
          copierAccount: { caip10: 'eip155:1:0xWALLET' },
          execution: {
            product: 'swaps',
            quoteId: 'b16f3319-fb64-4b15-9a16-ff8769195eb2',
          },
        };
        const mockMessengerCall = () =>
          Engine.controllerMessenger.call as jest.Mock;

        const mockQuote = () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote({
                quoteId: 'b16f3319-fb64-4b15-9a16-ff8769195eb2',
                quote: { requestId: 'quote-request-1' },
              }),
              destTokenAmount: '1',
            }),
          );
        };

        it('posts a swaps intent for the submitted quote before submitTx', async () => {
          mockQuote();
          const callOrder: string[] = [];
          mockMessengerCall().mockImplementation(() => {
            callOrder.push('intent');
          });
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockImplementation(async () => {
            callOrder.push('submitTx');
          });
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockMessengerCall()).toHaveBeenCalledWith(
            'SocialService:createCopyTradeIntent',
            expectedIntent,
          );
          expect(callOrder).toStrictEqual(['intent', 'submitTx']);
        });

        it('posts a swaps intent for a sell', async () => {
          mockUsePositionTokenBalance.mockReturnValue(
            createSourceToken({ address: '0xDEST', symbol: 'TARGET' }),
          );
          mockUseReceiveTokens.mockReturnValue([
            createSourceToken({
              address: '0xusdc',
              symbol: 'USDC',
              currencyExchangeRate: 1,
            }),
          ]);
          mockQuote();
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            'sell',
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockMessengerCall()).toHaveBeenCalledWith(
            'SocialService:createCopyTradeIntent',
            expectedIntent,
          );
        });

        it('posts no intent without a copy-trade origin', async () => {
          mockQuote();
          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockMessengerCall()).not.toHaveBeenCalled();
          expect(
            Engine.context.BridgeStatusController.submitTx,
          ).toHaveBeenCalled();
        });

        it('posts no intent when the quote has no Bridge quoteId', async () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote({
                quote: { requestId: 'quote-request-1' },
              }),
              destTokenAmount: '1',
            }),
          );
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockMessengerCall()).not.toHaveBeenCalled();
          expect(
            Engine.context.BridgeStatusController.submitTx,
          ).toHaveBeenCalled();
        });

        it('posts no intent when confirm opens add funds', async () => {
          (useLatestBalance as jest.Mock).mockReturnValue({
            displayBalance: '0.1',
            atomicBalance: '100000000000000000',
          });
          mockQuote();
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );
          act(() => {
            result.current.handleAmountChange('250');
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockGoToBuy).toHaveBeenCalled();
          expect(mockMessengerCall()).not.toHaveBeenCalled();
        });

        it('submits the swap when the intent request rejects', async () => {
          mockQuote();
          mockMessengerCall().mockRejectedValue(new Error('500'));
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(
            Engine.context.BridgeStatusController.submitTx,
          ).toHaveBeenCalled();
          expect(Logger.error).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
              tags: expect.objectContaining({
                operation: 'create_copy_trade_intent',
              }),
            }),
          );
        });

        it('submits the swap when the intent action is not registered', async () => {
          mockQuote();
          mockMessengerCall().mockImplementation(() => {
            throw new Error(
              'A handler for SocialService:createCopyTradeIntent has not been registered',
            );
          });
          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(
            Engine.context.BridgeStatusController.submitTx,
          ).toHaveBeenCalled();
        });
      });

      describe('trade-level analytics', () => {
        const mockSuccessfulSubmit = () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote(),
              destTokenAmount: '1',
            }),
          );
        };

        it('tracks trade submitted and completed when no trader is in context (asset details entry)', async () => {
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn(), {
            source: 'asset_details',
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ caip19: expect.any(String) }),
          );
          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ caip19: expect.any(String) }),
          );
          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ is_copy_trade: false }),
          );
        });

        const confirmCopyTrade = async (
          analyticsContext: QuickBuyAnalyticsContext,
          copyTradeOrigin?: CopyTradeOrigin,
        ) => {
          mockSuccessfulSubmit();

          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            analyticsContext,
            undefined,
            undefined,
            undefined,
            copyTradeOrigin,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ is_copy_trade: true }),
          );
          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ is_copy_trade: true }),
          );
        };

        it('marks trade submitted and completed as a copy trade with a copy-trade origin', async () => {
          await confirmCopyTrade(
            { source: 'trader_feed', traderAddress: '0xTRADER' },
            { commentId: 'comment-1' },
          );
        });

        it('reports is_copy_trade false for a trader-feed sheet without Copy trade', async () => {
          mockSuccessfulSubmit();
          const { result } = renderHook(createTarget(), jest.fn(), {
            source: 'trader_feed',
            traderAddress: '0xTRADER',
          });
          await act(async () => {
            await result.current.handleConfirm();
          });
          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ is_copy_trade: false }),
          );
        });

        it('marks a copy trade when the sheet was opened from Copy trade without a comment', async () => {
          await confirmCopyTrade({
            source: 'trader_feed',
            traderAddress: '0xTRADER',
            isCopyTrade: true,
          });
        });

        it.each([
          ['button', 'buy', 'sell', false, undefined],
          ['comment', 'buy', 'sell', false, undefined],
          ['button', 'buy', 'buy', true, undefined],
          ['comment', 'buy', 'buy', true, undefined],
          ['comment', 'sell', 'sell', false, 'buy'],
          ['comment', 'sell', 'buy', true, 'buy'],
          ['button', 'sell', 'sell', false, 'buy'],
          ['button', 'sell', 'buy', true, 'buy'],
          ['comment', 'buy', 'sell', true, 'sell'],
          ['comment', 'buy', 'buy', false, 'sell'],
        ] as const)(
          'classifies a %s copy-trade entry opened on %s and submitted on %s as is_copy_trade=%s (explicit copy side: %s)',
          async (entry, initialSide, finalSide, isCopyTrade, copyTradeMode) => {
            const copyTradeOrigin =
              entry === 'comment' ? { commentId: 'comment-1' } : undefined;
            const createIntent = jest.spyOn(Engine.controllerMessenger, 'call');
            mockUsePositionTokenBalance.mockReturnValue(
              createSourceToken({ address: '0xDEST', symbol: 'TARGET' }),
            );
            mockUseReceiveTokens.mockReturnValue([
              createSourceToken({ address: '0xusdc', symbol: 'USDC' }),
            ]);
            setupQuoteSourceMock(
              createQuoteState({
                activeQuote: createActiveQuote({ quoteId: 'quote-1' }),
                destTokenAmount: '1',
              }),
            );
            const { result } = renderHook(
              createTarget(),
              jest.fn(),
              { source: 'trader_feed', isCopyTrade: entry === 'button' },
              undefined,
              initialSide,
              undefined,
              copyTradeOrigin,
              undefined,
              copyTradeMode,
            );

            if (initialSide === 'buy') {
              act(() => result.current.setTradeMode('sell'));
            }
            if (finalSide === 'buy') {
              act(() => result.current.setTradeMode('buy'));
            }
            await act(async () => result.current.handleConfirm());

            const properties = {
              trade_type: finalSide,
              is_copy_trade: isCopyTrade,
            };
            expect(mockUseQuickBuyAnalytics).toHaveBeenLastCalledWith(
              '',
              expect.any(String),
              { source: 'trader_feed', isCopyTrade: entry === 'button' },
              finalSide,
              copyTradeOrigin,
            );
            expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
              expect.objectContaining(properties),
            );
            expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
              expect.objectContaining(properties),
            );
            expect(createIntent).toHaveBeenCalledTimes(
              isCopyTrade && copyTradeOrigin ? 1 : 0,
            );
          },
        );

        it('reports submit execution time from the start timestamp', async () => {
          mockSuccessfulSubmit();
          const submitStartedAtRef = { current: null as number | null };
          const analytics = mockUseQuickBuyAnalytics('', '', {
            source: 'market_insights' as const,
          });
          mockUseQuickBuyAnalytics.mockReturnValue({
            ...analytics,
            refs: {
              ...analytics.refs,
              submitStartedAtRef,
            },
          });
          const now = jest.spyOn(Date, 'now');
          now.mockReturnValue(1_000);
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockImplementation(async () => {
            now.mockReturnValue(1_250);
            return { id: 'tx-1', hash: '0xabc' };
          });

          const { result } = renderHook(createTarget(), jest.fn());

          try {
            await act(async () => {
              await result.current.handleConfirm();
            });

            expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
              expect.objectContaining({
                execution_time_ms: 250,
                tx_hash: '0xabc',
              }),
            );
          } finally {
            now.mockRestore();
          }
        });

        it('omits trader_address from trade props when no trader is in context', async () => {
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn(), {
            source: 'asset_details',
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.not.objectContaining({ trader_address: expect.anything() }),
          );
        });

        it('includes trader_address in trade props when a trader is in context', async () => {
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn(), {
            traderAddress: '0xTRADER',
            source: 'leaderboard',
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ trader_address: '0xTRADER' }),
          );
        });

        it('omits amount_usd from trade submitted when fiat amount is zero', async () => {
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.not.objectContaining({ amount_usd: expect.anything() }),
          );
        });

        it('includes amount_usd on trade submitted when fiat amount is positive', async () => {
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.handleAmountChange('20');
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({
              amount_usd: 20,
              metamask_fee_usd: 0.175,
            }),
          );
        });

        it('omits tx_hash when an intent history item has no chain hash', async () => {
          mockSuccessfulSubmit();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-intent' });
          (
            Engine.context.BridgeStatusController as {
              state?: {
                txHistory: Record<string, { originalTransactionId?: string }>;
              };
            }
          ).state = {
            txHistory: {
              'order-uid-1': { originalTransactionId: 'tx-intent' },
            },
          };

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ status: 'success' }),
          );
          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.not.objectContaining({ tx_hash: expect.anything() }),
          );
        });

        it('includes tx_hash from bridge history when the submit result has none', async () => {
          mockSuccessfulSubmit();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-stx' });
          (
            Engine.context.BridgeStatusController as {
              state?: {
                txHistory: Record<
                  string,
                  { status?: { srcChain?: { txHash?: string } } }
                >;
              };
            }
          ).state = {
            txHistory: {
              'tx-stx': { status: { srcChain: { txHash: '0xsrc' } } },
            },
          };

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({
              status: 'success',
              tx_hash: '0xsrc',
            }),
          );
        });

        it('omits tx_hash on success when no hash can be resolved', async () => {
          mockSuccessfulSubmit();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-missing' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.not.objectContaining({ tx_hash: expect.anything() }),
          );
        });

        it('includes amount_token on trade completed when dest amount is numeric', async () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote({
                quote: { dest: { normalizedAmount: '1.5' } },
              }),
              destTokenAmount: '1.5',
            }),
          );
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ amount_token: 1.5 }),
          );
        });

        it('omits amount_token from trade completed when dest amount is not numeric', async () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote({
                quote: { dest: { normalizedAmount: 'abc' } },
              }),
              destTokenAmount: 'abc',
            }),
          );
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeCompleted).toHaveBeenCalledWith(
            expect.objectContaining({ amount_token: undefined }),
          );
        });

        it('omits amount_usd from trade submitted when currency rates cannot convert fiat', async () => {
          (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({});
          (selectNetworkConfigurations as unknown as jest.Mock).mockReturnValue(
            {},
          );
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.handleAmountChange('20');
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.not.objectContaining({ amount_usd: expect.anything() }),
          );
        });

        it('omits pay_with_token and includes receive_token on trade submitted in sell mode', async () => {
          mockUsePositionTokenBalance.mockReturnValue(
            createSourceToken({
              address: '0xDEST',
              symbol: 'TARGET',
            }),
          );
          mockUseReceiveTokens.mockReturnValue([
            createSourceToken({
              address: '0xusdc',
              symbol: 'USDC',
              currencyExchangeRate: 1,
            }),
          ]);
          mockSuccessfulSubmit();

          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.setTradeMode('sell');
          });

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.objectContaining({ receive_token: 'USDC' }),
          );
          expect(mockTrackTradeSubmitted).toHaveBeenCalledWith(
            expect.not.objectContaining({ pay_with_token: expect.anything() }),
          );
        });
      });

      describe('stay-on-screen swap toasts', () => {
        const mockUsableQuote = (amount = '20', destAmount?: string) => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote({
                quote: {
                  src: {
                    amount: BigNumber.from(amount)
                      .mul('1000000000000000')
                      .toString(),
                  },
                  ...(destAmount === undefined
                    ? {}
                    : { dest: { normalizedAmount: destAmount } }),
                },
              }),
              destTokenAmount: '1',
            }),
          );
        };

        it('closes the sheet immediately on confirm', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });
          const onClose = jest.fn();

          const { result } = renderHook(createTarget(), onClose);

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('shows the pending toast immediately on close, before submit resolves', async () => {
          mockUsableQuote();
          let resolveSubmit: (value: unknown) => void = () => undefined;
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockReturnValue(
            new Promise((resolve) => {
              resolveSubmit = resolve;
            }),
          );
          const onClose = jest.fn();

          const { result } = renderHook(createTarget(), onClose);

          let confirmPromise: Promise<void> | undefined;
          act(() => {
            confirmPromise = result.current.handleConfirm();
          });

          expect(onClose).toHaveBeenCalledTimes(1);
          expect(buildQuickBuyToastOptions).toHaveBeenCalledWith('pending', {
            trade: expect.objectContaining({
              tokenSymbol: 'TEST',
              tradeMode: 'buy',
            }),
          });
          expect(mockToast).toHaveBeenCalledWith({ kind: 'pending' });
          expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);

          await act(async () => {
            resolveSubmit({ id: 'tx-1', hash: '0xabc' });
            await confirmPromise;
          });
        });

        it('labels the in-flight trade with the bought token chain when the pay token is on another chain', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            undefined,
            undefined,
            'buy',
            true,
          );

          act(() => {
            result.current.handleAmountChange('20');
          });
          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(getPostTradeShareSession()).toEqual(
            expect.objectContaining({
              status: 'pending',
              tradeInFlightChain: 'base',
              preview: expect.objectContaining({
                chain: 'base',
              }),
            }),
          );
          expect(buildQuickBuyToastOptions).not.toHaveBeenCalledWith(
            'pending',
            expect.anything(),
          );
        });

        it('labels a Robinhood buy paid in ETH with the Robinhood chain', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(
            createTarget({ chain: 'robinhood' }),
            jest.fn(),
            undefined,
            undefined,
            'buy',
            true,
          );

          act(() => {
            result.current.handleAmountChange('20');
          });
          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(getPostTradeShareSession()).toEqual(
            expect.objectContaining({
              tradeInFlightChain: 'robinhood',
              preview: expect.objectContaining({ chain: 'robinhood' }),
            }),
          );
        });

        it('formats the share pair label with swap sheet decimals and grouping', async () => {
          setupQuoteSourceMock(
            createQuoteState({
              activeQuote: createActiveQuote(),
              destTokenAmount: '1234.5678912345',
            }),
          );
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          // The test i18n mock returns keys, so spy on the interpolation the
          // pair label is built from. Restore in `finally` because the suite's
          // `resetAllMocks` would otherwise leave the spy returning undefined.
          const i18nMock = jest.requireMock('../../../../../locales/i18n');
          const stringsSpy = jest.spyOn(i18nMock, 'strings');
          try {
            const { result } = renderHook(
              createTarget(),
              jest.fn(),
              undefined,
              undefined,
              'buy',
              true,
            );

            act(() => {
              result.current.handleAmountChange('20');
            });
            await act(async () => {
              await result.current.handleConfirm();
            });

            expect(stringsSpy).toHaveBeenCalledWith(
              'bridge.post_trade_modal.trade_subtitle',
              {
                sourceAmount: '0.01',
                sourceSymbol: 'ETH',
                destAmount: '1,234.56789',
                destSymbol: 'TARGET',
              },
            );
          } finally {
            stringsSpy.mockRestore();
          }
        });

        it('stores the copy-trade origin on the post-trade share session', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });
          const copyTradeOrigin: CopyTradeOrigin = {
            commentId: 'comment-1',
          };

          const { result } = renderHook(
            createTarget(),
            jest.fn(),
            { source: 'trader_feed', traderAddress: '0xTRADER' },
            undefined,
            'buy',
            true,
            copyTradeOrigin,
            'social-v1-feed',
          );

          act(() => {
            result.current.handleAmountChange('20');
          });
          await act(async () => {
            await result.current.handleConfirm();
          });

          const session = getPostTradeShareSession();
          if (session?.product !== 'spot') {
            throw new Error('post-trade share session is not a spot session');
          }
          expect(session.copyTradeOrigin).toEqual(copyTradeOrigin);
          expect(session.isCopyTrade).toBe(true);
          expect(session.traderAddress).toBe('0xTRADER');
          expect(session.owner).toBe('social-v1-feed');
        });

        it('uses normal Quick Buy feedback for unsupported trade-in-flight chains', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(
            createTarget({ chain: 'arbitrum' }),
            jest.fn(),
            undefined,
            undefined,
            'buy',
            true,
          );

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(getPostTradeShareSession()).toBeNull();
          expect(buildQuickBuyToastOptions).toHaveBeenCalledWith(
            'pending',
            expect.objectContaining({
              trade: expect.objectContaining({ tradeMode: 'buy' }),
            }),
          );
        });

        it('tracks the trade and shows a pending toast on successful submit', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'tx-1',
            expect.objectContaining({ tokenSymbol: 'TEST', tradeMode: 'buy' }),
          );
          expect(buildQuickBuyToastOptions).toHaveBeenCalledWith('pending', {
            trade: expect.objectContaining({
              tokenSymbol: 'TEST',
              tradeMode: 'buy',
            }),
          });
          expect(mockToast).toHaveBeenCalledWith({ kind: 'pending' });
        });

        describe('in-flight preview entry', () => {
          const submitWithPostTradeShare = async (
            tradeMode: 'buy' | 'sell',
            analyticsContext: QuickBuyAnalyticsContext,
            destAmount?: string,
          ) => {
            mockUsableQuote('20', destAmount);
            (
              Engine.context.BridgeStatusController.submitTx as jest.Mock
            ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });
            const { result } = renderHook(
              createTarget(),
              jest.fn(),
              analyticsContext,
              undefined,
              tradeMode,
              true,
            );
            act(() => {
              result.current.handleAmountChange('20');
            });
            await act(async () => {
              await result.current.handleConfirm();
            });
            return result;
          };

          it('uses the quoted USD cost per bought token as the buy preview entry', async () => {
            await submitWithPostTradeShare(
              'buy',
              { source: 'profile_position', tokenPriceFiat: 0.006235 },
              '0.004',
            );

            // $20 buys 0.004 tokens: $5,000 each. The $0.006235 market price is
            // not what this trade paid, so it does not feed the preview.
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                preview: expect.objectContaining({
                  side: 'buy',
                  costLabel: '$20.00',
                  entryPriceLabel: '$5,000',
                }),
              }),
            );
          });

          it('converts the typed buy amount from the user currency to USD', async () => {
            (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
              ETH: { conversionRate: 1000, usdConversionRate: 1200 },
            });

            await submitWithPostTradeShare(
              'buy',
              { source: 'profile_position' },
              '0.004',
            );

            // 20 in the user currency is $24 USD at this rate, so $6,000 each.
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                preview: expect.objectContaining({
                  costLabel: '$24.00',
                  entryPriceLabel: '$6,000',
                }),
              }),
            );
          });

          it('leaves the buy preview entry empty without a quoted destination amount', async () => {
            await submitWithPostTradeShare('buy', {
              source: 'profile_position',
              tokenPriceFiat: 0.006235,
            });

            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                preview: expect.objectContaining({
                  side: 'buy',
                  costLabel: '$20.00',
                }),
              }),
            );
            expect(
              getPostTradeShareSession()?.preview.entryPriceLabel,
            ).toBeUndefined();
          });

          it('uses the quoted USD value per token sold as the sell preview entry', async () => {
            (usePositionTokenBalance as jest.Mock).mockReturnValue(
              createSourceToken({
                address: '0xDEST',
                symbol: 'TARGET',
                currencyExchangeRate: 2000,
              }),
            );
            (useReceiveTokens as jest.Mock).mockReturnValue([
              createSourceToken({
                address: '0x0000000000000000000000000000000000000000',
                symbol: 'ETH',
                currencyExchangeRate: 2000,
              }),
            ]);
            (useLatestBalance as jest.Mock).mockReturnValue({
              displayBalance: '1.0',
              atomicBalance: '1000000000000000000',
            });
            await submitWithPostTradeShare('sell', {
              source: 'profile_position',
            });

            // $20 sold from the quoted 0.01 tokens: $2,000 each, not the swap
            // rate between the two tokens.
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                preview: expect.objectContaining({
                  side: 'sell',
                  costLabel: '$20.00',
                  entryPriceLabel: '$2,000',
                }),
              }),
            );
          });
        });

        describe('post-trade prompt', () => {
          const submit = async (postTradeShare?: boolean, amount = '20') => {
            mockUsableQuote(amount);
            (
              Engine.context.BridgeStatusController.submitTx as jest.Mock
            ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });
            const { result } = renderHook(
              createTarget(),
              jest.fn(),
              undefined,
              undefined,
              'buy',
              postTradeShare,
            );
            act(() => {
              result.current.handleAmountChange(amount);
            });
            await act(async () => {
              await result.current.handleConfirm();
            });
          };

          const mockShareSheetPrompt = () => {
            mockResolvePostTradePrompt.mockReturnValue({
              kind: 'share_sheet',
              countKey: { address: '0xlinked', product: 'swap' },
            });
          };

          const expectNormalQuickBuyFeedback = () => {
            expect(getPostTradeShareSession()).toBeNull();
            expect(mockToast).toHaveBeenCalledWith({ kind: 'pending' });
            expect(trackQuickBuyTrade).toHaveBeenCalledWith(
              'tx-1',
              expect.objectContaining({
                postTradeShare: false,
                postTradePrompt: undefined,
              }),
            );
          };

          it('opens a pending share sheet for a copy-trade from the linked account', async () => {
            await submit(true);

            expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                product: 'spot',
                status: 'pending',
                variant: 'share',
              }),
            );
          });

          it('retains the share sheet and retry for a failed opposite-side swap after the share limit', async () => {
            mockResolvePostTradePrompt.mockReturnValue({
              kind: 'post_to_feed_toast',
            });
            mockUsePositionTokenBalance.mockReturnValue(
              createSourceToken({ address: '0xDEST', symbol: 'TARGET' }),
            );
            mockUseReceiveTokens.mockReturnValue([
              createSourceToken({ address: '0xusdc', symbol: 'USDC' }),
            ]);
            mockUsableQuote();
            jest
              .spyOn(Engine.context.BridgeStatusController, 'submitTx')
              .mockRejectedValueOnce(new Error('Swap failed'));
            const { result } = renderHook(
              createTarget(),
              jest.fn(),
              { source: 'trader_feed', isCopyTrade: true },
              undefined,
              'buy',
              true,
              { commentId: 'comment-1' },
              'social-v1-feed',
            );

            act(() => result.current.setTradeMode('sell'));
            act(() => result.current.handleAmountChange('20'));
            await act(async () => result.current.handleConfirm());

            expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                product: 'spot',
                status: 'failed',
                variant: 'share',
                isCopyTrade: false,
                copyTradeOrigin: undefined,
                copyTradeEntry: {
                  tradeMode: 'buy',
                  origin: { commentId: 'comment-1' },
                },
                owner: 'social-v1-feed',
              }),
            );
          });

          it('uses normal toasts for a copy-trade from an account that cannot post', async () => {
            mockCanShareCopyTrade.mockReturnValue(false);

            await submit(true);

            expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
            expectNormalQuickBuyFeedback();
          });

          it.each([
            ['the minimum amount', '10'],
            ['an amount above the minimum', '20'],
          ])('opens a pending share sheet for %s', async (_, amount) => {
            const countKey = { address: '0xlinked', product: 'swap' };
            mockResolvePostTradePrompt.mockReturnValue({
              kind: 'share_sheet',
              countKey,
            });

            await submit(false, amount);

            expect(mockResolvePostTradePrompt).toHaveBeenCalledWith('swap');
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                product: 'spot',
                status: 'pending',
                variant: 'share',
              }),
            );
            expect(buildQuickBuyToastOptions).not.toHaveBeenCalledWith(
              'pending',
              expect.anything(),
            );
            expect(trackQuickBuyTrade).toHaveBeenCalledWith(
              'tx-1',
              expect.objectContaining({
                postTradeShare: true,
                postTradePrompt: { kind: 'share_sheet', countKey },
              }),
            );
          });

          it('opens a pending create profile sheet for a user without a profile', async () => {
            mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });

            await submit();

            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({
                product: 'spot',
                status: 'pending',
                variant: 'create_profile',
              }),
            );
            expect(mockToast).not.toHaveBeenCalledWith({ kind: 'pending' });
            expect(trackQuickBuyTrade).toHaveBeenCalledWith(
              'tx-1',
              expect.objectContaining({
                postTradeShare: true,
                postTradePrompt: { kind: 'claim_sheet' },
              }),
            );
          });

          it('tracks the post-to-feed toast with the composer preview', async () => {
            mockResolvePostTradePrompt.mockReturnValue({
              kind: 'post_to_feed_toast',
            });

            await submit();

            expect(getPostTradeShareSession()).toBeNull();
            expect(trackQuickBuyTrade).toHaveBeenCalledWith(
              'tx-1',
              expect.objectContaining({
                postTradePrompt: expect.objectContaining({
                  kind: 'post_to_feed_toast',
                  tradeInFlightChain: 'base',
                  preview: expect.objectContaining({ side: 'buy' }),
                }),
              }),
            );
          });

          it('uses normal toasts for share trades below the minimum amount', async () => {
            mockShareSheetPrompt();

            await submit(false, '5');

            expectNormalQuickBuyFeedback();
          });

          it('uses normal toasts for create profile below the minimum amount', async () => {
            mockResolvePostTradePrompt.mockReturnValue({ kind: 'claim_sheet' });

            await submit(false, '5');

            expectNormalQuickBuyFeedback();
          });

          it('uses normal toasts for copy-trades below the minimum amount', async () => {
            await submit(true, '5');

            expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
            expectNormalQuickBuyFeedback();
          });

          it('uses normal toasts without the post-to-feed link below the minimum amount', async () => {
            mockResolvePostTradePrompt.mockReturnValue({
              kind: 'post_to_feed_toast',
            });

            await submit(false, '5');

            expectNormalQuickBuyFeedback();
          });

          it('skips the prompt for copy-trades', async () => {
            await submit(true);

            expect(mockResolvePostTradePrompt).not.toHaveBeenCalled();
            expect(trackQuickBuyTrade).toHaveBeenCalledWith(
              'tx-1',
              expect.objectContaining({
                postTradeShare: true,
                postTradePrompt: undefined,
              }),
            );
          });

          describe('quote token positions', () => {
            beforeEach(() => {
              mockIsUnsupportedPostTradeAsset.mockReturnValue(true);
            });

            it('checks the position token on its own chain', async () => {
              mockShareSheetPrompt();

              await submit();

              const target = createTarget();
              expect(mockIsUnsupportedPostTradeAsset).toHaveBeenCalledWith(
                target.tokenAddress,
                target.chain,
              );
            });

            it('uses normal toasts for a share prompt', async () => {
              mockShareSheetPrompt();

              await submit();

              expectNormalQuickBuyFeedback();
            });

            it('uses normal toasts for a create profile prompt', async () => {
              mockResolvePostTradePrompt.mockReturnValue({
                kind: 'claim_sheet',
              });

              await submit();

              expectNormalQuickBuyFeedback();
            });

            it('uses normal toasts for copy-trades', async () => {
              await submit(true);

              expectNormalQuickBuyFeedback();
            });

            it('drops the post-to-feed link', async () => {
              mockResolvePostTradePrompt.mockReturnValue({
                kind: 'post_to_feed_toast',
              });

              await submit();

              expectNormalQuickBuyFeedback();
            });
          });

          it('shares a bridged trade when its position token is not a quote token', async () => {
            mockUsableQuote();
            (
              Engine.context.BridgeStatusController.submitTx as jest.Mock
            ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });
            const target = createTarget({ chain: 'robinhood' });

            const { result } = renderHook(
              target,
              jest.fn(),
              undefined,
              undefined,
              'buy',
              true,
            );
            act(() => {
              result.current.handleAmountChange('20');
            });
            await act(async () => {
              await result.current.handleConfirm();
            });

            expect(mockIsUnsupportedPostTradeAsset).toHaveBeenCalledWith(
              target.tokenAddress,
              target.chain,
            );
            expect(getPostTradeShareSession()).toEqual(
              expect.objectContaining({ tradeInFlightChain: 'robinhood' }),
            );
          });
        });

        it('tracks an EVM swap with isNonEvmSwap false and the tx hash as the signature', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'tx-1',
            expect.objectContaining({
              isNonEvmSwap: false,
              txSignature: '0xabc',
            }),
          );
        });

        it('tracks a same-chain Solana swap with isNonEvmSwap true and the signature', async () => {
          mockUsableQuote();
          (selectIsSolanaSourced as unknown as jest.Mock).mockReturnValue(true);
          (selectIsNonEvmSourced as unknown as jest.Mock).mockReturnValue(true);
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'sig-1', hash: 'sig-1' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'sig-1',
            expect.objectContaining({
              isNonEvmSwap: true,
              txSignature: 'sig-1',
            }),
          );
        });

        it('tracks a same-chain Tron swap with isNonEvmSwap true and the signature', async () => {
          mockUsableQuote();
          (selectIsNonEvmSourced as unknown as jest.Mock).mockReturnValue(true);
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'trx-sig', hash: 'trx-sig' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'trx-sig',
            expect.objectContaining({
              isNonEvmSwap: true,
              txSignature: 'trx-sig',
            }),
          );
        });

        it('tracks a same-chain Bitcoin swap with isNonEvmSwap true and the signature', async () => {
          mockUsableQuote();
          (selectIsNonEvmSourced as unknown as jest.Mock).mockReturnValue(true);
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'btc-sig', hash: 'btc-sig' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'btc-sig',
            expect.objectContaining({
              isNonEvmSwap: true,
              txSignature: 'btc-sig',
            }),
          );
        });

        it('tracks a cross-chain non-EVM bridge with isNonEvmSwap false', async () => {
          mockUsableQuote();
          (selectIsSolanaSourced as unknown as jest.Mock).mockReturnValue(true);
          (selectIsNonEvmSourced as unknown as jest.Mock).mockReturnValue(true);
          (selectIsNonEvmNonEvmBridge as unknown as jest.Mock).mockReturnValue(
            true,
          );
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'sig-1', hash: 'sig-1' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(trackQuickBuyTrade).toHaveBeenCalledWith(
            'sig-1',
            expect.objectContaining({ isNonEvmSwap: false }),
          );
        });

        it('reconciles against the current bridge status right after tracking', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(resolveQuickBuyTerminalToast).toHaveBeenCalledWith('tx-1');
        });

        it('uses an empty counter token symbol when the source has no symbol', async () => {
          mockUsePayWithTokens.mockReturnValue({
            options: [createSourceToken({ symbol: undefined })],
            isLoading: false,
          });
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(buildQuickBuyToastOptions).toHaveBeenCalledWith('pending', {
            trade: expect.objectContaining({
              counterTokenSymbol: '',
            }),
          });
        });

        it('shows a failed toast and does not track the trade when submit throws', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockRejectedValue(new Error('user rejected'));
          const onClose = jest.fn();

          const { result } = renderHook(createTarget(), onClose);

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(onClose).toHaveBeenCalledTimes(1);
          expect(buildQuickBuyToastOptions).toHaveBeenCalledWith('failed', {
            trade: expect.objectContaining({
              tokenSymbol: 'TEST',
              tradeMode: 'buy',
            }),
          });
          expect(mockToast).toHaveBeenCalledWith({ kind: 'failed' });
          expect(playErrorNotification).toHaveBeenCalledTimes(1);
          expect(trackQuickBuyTrade).not.toHaveBeenCalled();
        });

        it('marks the submission in flight before submit and clears it after success', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockResolvedValue({ id: 'tx-1', hash: '0xabc' });

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(beginQuickBuySubmission).toHaveBeenCalledTimes(1);
          expect(endQuickBuySubmission).toHaveBeenCalledTimes(1);
          const beginOrder = (beginQuickBuySubmission as jest.Mock).mock
            .invocationCallOrder[0];
          const trackOrder = (trackQuickBuyTrade as jest.Mock).mock
            .invocationCallOrder[0];
          const endOrder = (endQuickBuySubmission as jest.Mock).mock
            .invocationCallOrder[0];
          expect(beginOrder).toBeLessThan(trackOrder);
          expect(trackOrder).toBeLessThan(endOrder);
        });

        it('clears the in-flight submission marker when submit throws', async () => {
          mockUsableQuote();
          (
            Engine.context.BridgeStatusController.submitTx as jest.Mock
          ).mockRejectedValue(new Error('user rejected'));

          const { result } = renderHook(createTarget(), jest.fn());

          await act(async () => {
            await result.current.handleConfirm();
          });

          expect(beginQuickBuySubmission).toHaveBeenCalledTimes(1);
          expect(endQuickBuySubmission).toHaveBeenCalledTimes(1);
        });
      });
    });

    describe('add funds disabled state', () => {
      it('keeps pay-with options unfiltered when dest chain id is missing', () => {
        mockUseQuickBuySetup.mockReturnValue({
          chainId: undefined,
          destToken: undefined,
          isLoading: false,
          isUnsupportedChain: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(
          result.current.sourceTokenOptions.map((token) => token.symbol),
        ).toEqual(['ETH']);
      });

      it('does not auto-select a pay-with token when the option list is empty', () => {
        mockUseQuickBuySetup.mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: '0x0000000000000000000000000000000000000000',
            chainId: '0x1',
            decimals: 18,
            symbol: 'ETH',
            name: 'Ethereum',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });
        (usePayWithTokens as jest.Mock).mockReturnValue({
          options: [],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.sourceTokenOptions).toEqual([]);
        expect(result.current.sourceToken).toBeUndefined();
      });

      it('disables confirm when the dest native asset cannot be resolved', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [],
          isLoading: false,
        });
        mockUseQuickBuySetup.mockReturnValue({
          chainId: '0xdead',
          destToken: {
            address: '0xDEST',
            chainId: '0xdead',
            decimals: 18,
            symbol: 'TARGET',
            name: 'Target Token',
          },
          isLoading: false,
          isUnsupportedChain: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.isConfirmDisabled).toBe(true);
      });
    });

    describe('currency rates', () => {
      it('uses an empty currency-rate map when the selector returns undefined', () => {
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue(
          undefined,
        );

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.usdToCurrentCurrencyRate).toBeUndefined();
      });

      it('returns undefined usdToCurrentCurrencyRate when conversion rates are missing', () => {
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({});
        (selectNetworkConfigurations as unknown as jest.Mock).mockReturnValue(
          {},
        );

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.usdToCurrentCurrencyRate).toBeUndefined();
      });

      it('uses a fallback currency-rate entry when the source chain has none', () => {
        (selectNetworkConfigurations as unknown as jest.Mock).mockReturnValue({
          '0x1': { nativeCurrency: 'UNKNOWN' },
        });
        (selectCurrencyRates as unknown as jest.Mock).mockReturnValue({
          ETH: { conversionRate: 2000, usdConversionRate: 1000 },
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.usdToCurrentCurrencyRate).toBe(2);
      });
    });

    describe('auto-add missing network', () => {
      const baseReceiveToken = createSourceToken({
        address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        chainId: '0x2105',
        symbol: 'USDC',
      });

      it('adds a missing popular network without switching when a receive token is selected', () => {
        const baseNetwork = PopularList.find(
          (network) => network.chainId === '0x2105',
        );
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectReceiveToken(baseReceiveToken);
        });

        expect(mockAddPopularNetwork).toHaveBeenCalledTimes(1);
        expect(mockAddPopularNetwork).toHaveBeenCalledWith(baseNetwork, false);
      });

      it('does not add the network when the receive token chain is already configured', () => {
        (selectNetworkConfigurations as unknown as jest.Mock).mockReturnValue({
          '0x1': { nativeCurrency: 'ETH' },
          '0x2105': { nativeCurrency: 'ETH' },
        });
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectReceiveToken(baseReceiveToken);
        });

        expect(mockAddPopularNetwork).not.toHaveBeenCalled();
      });

      it('prices the estimated receive fiat with a fetched rate when the default receive token is unpriced', async () => {
        (getTokenExchangeRate as jest.Mock).mockResolvedValue(0.99);
        mockUsePositionTokenBalance.mockReturnValue(createSourceToken());
        mockUseReceiveTokens.mockReturnValue([
          { ...baseReceiveToken, currencyExchangeRate: undefined },
        ]);

        renderHook(createTarget(), jest.fn(), undefined, undefined, 'sell');
        await act(() => Promise.resolve());

        expect(getTokenExchangeRate).toHaveBeenCalledWith({
          chainId: '0x2105',
          tokenAddress: baseReceiveToken.address,
          currency: 'USD',
        });
        expect(jest.mocked(useDisplayCurrencyValue)).toHaveBeenLastCalledWith(
          undefined,
          expect.objectContaining({
            chainId: '0x2105',
            currencyExchangeRate: 0.99,
          }),
        );
      });
    });

    describe('receive token rate fetch', () => {
      it('ignores a stale rate response after the receive token changes', async () => {
        let resolveStaleRate: (rate: number) => void = jest.fn();
        (getTokenExchangeRate as jest.Mock)
          .mockReturnValueOnce(
            new Promise((resolve) => {
              resolveStaleRate = resolve;
            }),
          )
          .mockResolvedValueOnce(0.99);
        mockUsePositionTokenBalance.mockReturnValue(createSourceToken());
        mockUseReceiveTokens.mockReturnValue([
          createSourceToken({
            address: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58',
            chainId: '0xa',
            symbol: 'USDT',
            currencyExchangeRate: undefined,
          }),
        ]);
        const { result } = renderHook(
          createTarget(),
          jest.fn(),
          undefined,
          undefined,
          'sell',
        );

        act(() => {
          result.current.handleSelectReceiveToken(
            createSourceToken({
              address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
              chainId: '0x2105',
              symbol: 'USDC',
              currencyExchangeRate: undefined,
            }),
          );
        });
        await act(() => Promise.resolve());
        resolveStaleRate(1.5);
        await act(() => Promise.resolve());

        expect(jest.mocked(useDisplayCurrencyValue)).toHaveBeenLastCalledWith(
          undefined,
          expect.objectContaining({
            chainId: '0x2105',
            currencyExchangeRate: 0.99,
          }),
        );
      });
    });

    describe('source chain client lookup', () => {
      it('keeps sourceChainId when NetworkController has no client for the chain', () => {
        (
          Engine.context.NetworkController
            .findNetworkClientIdByChainId as jest.Mock
        ).mockImplementation(() => {
          throw new Error('unknown client');
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.sourceChainId).toBe('0x1');
      });
    });

    describe('quote display fields', () => {
      const quotedDisplayState = () =>
        createQuoteState({
          activeQuote: createActiveQuote({
            quote: {
              gasIncluded: true,
              src: { amount: '10000000000000000', normalizedAmount: '0.01' },
              dest: { minAmountNormalized: '1', normalizedAmount: '0.01' },
              feeData: {
                txFee: [{ valueInCurrency: '1.5' }],
              },
              priceData: { priceImpact: { amount: '0.0123' } },
            },
          }),
          destTokenAmount: '20',
        });

      const setupQuotedDisplayState = (
        overrides: Partial<UseQuickBuyQuotesResult> = {},
      ) => setupQuoteSourceMock({ ...quotedDisplayState(), ...overrides });

      it('formats minimum received from dest.minAmountNormalized', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '1',
          atomicBalance: undefined,
        });
        setupQuotedDisplayState();

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedMinimumReceived).toBe('1 TARGET');
      });

      it('formats price impact as a percent', () => {
        setupQuotedDisplayState();

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedPriceImpact).toBe('1.23%');
      });

      it('formats a rate at or below 1 with significant digits', () => {
        setupQuotedDisplayState({ destTokenAmount: '0.005' });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedRate).toBe('1 ETH = 0.50 TARGET');
      });

      it('formats the exchange rate from the quote source and dest amounts', () => {
        setupQuotedDisplayState();

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedRate).toBe('1 ETH = 2,000.0 TARGET');
      });

      it('exposes the receive value for a gasless quote', () => {
        setupQuotedDisplayState();
        jest.mocked(useDisplayCurrencyValue).mockReturnValue('$20.00');
        jest.mocked(useFormattedNetworkFee).mockReturnValue('$1.50');

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.estimatedReceiveFiat).toBe('$20.00');
      });

      it('uses the quote dest value when the dest token has no local price', () => {
        const state = quotedDisplayState();
        setupQuotedDisplayState({
          activeQuote: createActiveQuote({
            quote: {
              ...state.activeQuote?.quote,
              dest: { normalizedAmount: '0.01', valueInCurrency: '19.5' },
            },
          }),
        });
        jest.mocked(useDisplayCurrencyValue).mockReturnValue('$0.00');

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.estimatedReceiveFiat).toBe('$19.50');
      });

      it('exposes no receive value without a quote', () => {
        setupQuotedDisplayState({ activeQuote: undefined });
        jest.mocked(useDisplayCurrencyValue).mockReturnValue('$0.00');

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.estimatedReceiveFiat).toBeUndefined();
      });

      it('returns no formatted rate when the quote source amount is zero', () => {
        setupQuotedDisplayState({
          activeQuote: createActiveQuote({
            quote: {
              src: { amount: '0', normalizedAmount: '0' },
            },
          }),
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedRate).toBeUndefined();
      });

      it('shows Auto slippage when slippage is unset', () => {
        (selectSlippage as unknown as jest.Mock).mockReturnValue(undefined);
        setupQuotedDisplayState({ destTokenAmount: undefined });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedSlippage).toBe('Auto');
      });

      it('shows a dash price impact when priceData is missing', () => {
        setupQuotedDisplayState({
          activeQuote: createActiveQuote({
            quote: { priceData: undefined },
          }),
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedPriceImpact).toBe('-');
      });

      it('shows a dash minimum received when dest min amount is missing', () => {
        setupQuotedDisplayState({
          destTokenAmount: undefined,
          activeQuote: createActiveQuote({
            quote: { dest: undefined },
          }),
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.formattedMinimumReceived).toBe('-');
      });
    });

    describe('slider', () => {
      it('ignores a slider tick that rounds to the same percent', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 1 })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(50);
          result.current.handleSliderChange(50.2);
        });

        expect(result.current.sliderPercent).toBe(50);
      });

      it('sets sourceAmountTokens from the slider when the source is unpriced', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '10',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(50);
        });

        expect(result.current.sourceAmountTokens).toBe('5');
      });

      it('spends the full token balance at 100% when the source is unpriced', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '10',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(100);
        });

        expect(result.current.sourceTokenAmount).toBe('10');
      });

      it('clears the unpriced slider amount at 0%', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '10',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(50);
          result.current.handleSliderChange(0);
        });

        expect(result.current.sourceAmountTokens).toBe('');
      });

      it('clears the priced slider fiat at 0%', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 1 })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(50);
          result.current.handleSliderChange(0);
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('clears the unpriced slider amount when there is no token balance', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: undefined,
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(40);
        });

        expect(result.current.sourceAmountTokens).toBe('');
      });

      it('tracks slider release against the dest token in sell mode', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: undefined,
        });
        mockUsePositionTokenBalance.mockReturnValue(
          createSourceToken({
            address: '0xDEST',
            symbol: 'TARGET',
            currencyExchangeRate: 1,
          }),
        );
        mockUseReceiveTokens.mockReturnValue([
          createSourceToken({ symbol: 'USDC', address: '0xusdc' }),
        ]);

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.setTradeMode('sell');
        });

        act(() => {
          result.current.handleSliderDragEnd(50);
        });

        expect(mockTrackAmountSelected).toHaveBeenCalledWith(
          50,
          'slider',
          undefined,
          50,
          expect.any(String),
        );
      });

      it('commits an empty fiat amount when the priced slider ends at 0%', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 1 })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderDragEnd(0);
        });

        expect(result.current.fiatAmount).toBe('');
        expect(mockTrackAmountSelected).not.toHaveBeenCalled();
      });

      it('does not track slider release after a committed amount is cleared to 0%', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '100',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 1 })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderDragEnd(50);
        });
        mockTrackAmountSelected.mockClear();

        act(() => {
          result.current.handleSliderDragEnd(0);
        });

        expect(result.current.fiatAmount).toBe('');
        expect(mockTrackAmountSelected).not.toHaveBeenCalled();
      });

      it('clears fiat when the priced slider has no spendable balance', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '0',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 1 })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderChange(25);
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('does not track slider release when there is no spendable balance', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '0',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [
            createSourceToken({ currencyExchangeRate: 1, balance: '0' }),
          ],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSliderDragEnd(50);
        });

        expect(result.current.fiatAmount).toBe('');
        expect(mockTrackAmountSelected).not.toHaveBeenCalled();
      });
    });

    describe('quick amounts and display mode', () => {
      it('ignores a zero quick amount press', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleQuickAmountPress(0);
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('leaves source amount unset when an unpriced token has no entered tokens', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.hasSourcePrice).toBe(false);
        expect(result.current.sourceTokenAmount).toBeUndefined();
      });

      it('leaves source amount unset when an unpriced token amount is zero', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('0');
        });

        expect(result.current.sourceAmountTokens).toBe('0');
        expect(result.current.sourceTokenAmount).toBeUndefined();
      });

      it('sets slider percent to 0 when a quick amount is pressed with no spendable balance', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '0',
          atomicBalance: undefined,
        });
        mockUsePayWithTokens.mockReturnValue({
          options: [
            createSourceToken({ currencyExchangeRate: 1, balance: '0' }),
          ],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleQuickAmountPress(50, 50);
        });

        expect(result.current.sliderPercent).toBe(0);
        expect(result.current.fiatAmount).toBe('50.00');
      });

      it('tracks a quick buy amount without a pay-with token symbol', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ symbol: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleQuickAmountPress(20, 20);
        });

        expect(mockTrackAmountSelected).toHaveBeenCalledWith(
          20,
          'preset',
          undefined,
          undefined,
          undefined,
          20,
        );
      });

      it('tracks a quick sell amount without a receive token', () => {
        mockUsePositionTokenBalance.mockReturnValue(
          createSourceToken({
            address: '0xDEST',
            symbol: 'TARGET',
            currencyExchangeRate: 1,
          }),
        );
        mockUseReceiveTokens.mockReturnValue([]);

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.setTradeMode('sell');
        });
        act(() => {
          result.current.handleQuickAmountPress(20, 20);
        });

        expect(mockTrackAmountSelected).toHaveBeenCalledWith(
          20,
          'preset',
          undefined,
          undefined,
          undefined,
          20,
        );
      });

      it('does not track a custom amount of zero', () => {
        jest.useFakeTimers();

        try {
          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.handleAmountChange('0');
          });

          act(() => {
            jest.advanceTimersByTime(500);
          });

          expect(mockTrackAmountSelected).not.toHaveBeenCalled();
        } finally {
          jest.useRealTimers();
        }
      });

      it('ignores a NaN quick amount press', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleQuickAmountPress(Number.NaN);
        });

        expect(result.current.fiatAmount).toBe('');
      });

      it('focuses the hidden input when the amount area is pressed', () => {
        const { result } = renderHook(createTarget(), jest.fn());
        const focus = jest.fn();
        (
          result.current.hiddenInputRef as { current: { focus: () => void } }
        ).current = { focus };

        act(() => {
          result.current.handleAmountAreaPress();
        });

        expect(focus).toHaveBeenCalled();
      });

      it('sets crypto display mode when the amount area is pressed without a price', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: undefined })],
          isLoading: false,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountAreaPress();
        });

        expect(result.current.amountDisplayMode).toBe('crypto');
      });

      it('hides the source balance when displayBalance is not a number', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: 'abc',
          atomicBalance: undefined,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.sourceBalanceDisplay).toBeUndefined();
        expect(result.current.sourceBalanceFiat).toBe('$0.00');
      });

      it('hides the source balance when displayBalance is NaN', () => {
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: 'NaN',
          atomicBalance: undefined,
        });

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.sourceBalanceDisplay).toBeUndefined();
      });

      it('toggles amount display from crypto back to fiat', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleToggleAmountDisplay();
          result.current.handleToggleAmountDisplay();
        });

        expect(result.current.amountDisplayMode).toBe('fiat');
      });

      it('toggles amount display from fiat to crypto', () => {
        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleToggleAmountDisplay();
        });

        expect(result.current.amountDisplayMode).toBe('crypto');
      });

      it('converts an entered token amount to fiat when a price arrives', () => {
        const unpriced = createSourceToken({ currencyExchangeRate: undefined });
        mockUsePayWithTokens.mockReturnValue({
          options: [unpriced],
          isLoading: false,
        });
        (useLatestBalance as jest.Mock).mockReturnValue({
          displayBalance: '10',
          atomicBalance: undefined,
        });

        const props = {
          target: createTarget(),
          onClose: jest.fn(),
        };
        const { result, rerender } = renderHook(
          undefined,
          undefined,
          undefined,
          props,
        );

        act(() => {
          result.current.handleAmountChange('2');
        });

        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ currencyExchangeRate: 10 })],
          isLoading: false,
        });
        rerender(props);

        expect(result.current.amountDisplayMode).toBe('fiat');
        expect(result.current.fiatAmount).toBe('20.00');
      });

      it('tracks a custom sell amount against the dest token', () => {
        jest.useFakeTimers();

        try {
          mockUsePositionTokenBalance.mockReturnValue(
            createSourceToken({
              address: '0xDEST',
              symbol: 'TARGET',
              currencyExchangeRate: 1,
            }),
          );

          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.setTradeMode('sell');
          });

          act(() => {
            result.current.handleAmountChange('20');
          });

          act(() => {
            jest.advanceTimersByTime(500);
          });

          expect(mockTrackAmountSelected).toHaveBeenCalledWith(
            20,
            'custom_input',
            undefined,
            undefined,
            undefined,
          );
        } finally {
          jest.useRealTimers();
        }
      });

      it('tracks custom amount entry after the typing debounce', () => {
        jest.useFakeTimers();

        try {
          const { result } = renderHook(createTarget(), jest.fn());

          act(() => {
            result.current.handleAmountChange('20');
          });

          act(() => {
            jest.advanceTimersByTime(500);
          });

          expect(mockTrackAmountSelected).toHaveBeenCalledWith(
            20,
            'custom_input',
            'ETH',
            undefined,
            undefined,
          );
        } finally {
          jest.useRealTimers();
        }
      });

      it('does not re-track a custom amount that already matches the last tracked usd', () => {
        jest.useFakeTimers();

        try {
          const { result } = renderHook(createTarget(), jest.fn());
          const lastTrackedAmountRef = mockUseQuickBuyAnalytics.mock.results.at(
            -1,
          )?.value.refs.lastTrackedAmountRef as { current: string };
          lastTrackedAmountRef.current = '20';

          act(() => {
            result.current.handleAmountChange('20');
          });

          act(() => {
            jest.advanceTimersByTime(500);
          });

          expect(mockTrackAmountSelected).not.toHaveBeenCalled();
        } finally {
          jest.useRealTimers();
        }
      });
    });

    describe('button labels and errors', () => {
      it('returns the submitting label while a transaction is in flight', () => {
        (selectIsSubmittingTx as unknown as jest.Mock).mockReturnValue(true);

        const { result } = renderHook(createTarget(), jest.fn());

        expect(result.current.getButtonLabel()).toBe(
          'bridge.submitting_transaction',
        );
      });

      it('does not track slippage changes when the user did not override slippage', () => {
        (selectIsSlippageUserOverride as unknown as jest.Mock).mockReturnValue(
          false,
        );
        const target = createTarget();
        const onClose = jest.fn();
        const { rerender } = renderHook(target, onClose);

        (selectSlippage as unknown as jest.Mock).mockReturnValue('1');
        rerender({ target, onClose });

        expect(mockTrackSlippageChanged).not.toHaveBeenCalled();
      });

      it('tracks slippage as Auto when the value is cleared', () => {
        const target = createTarget();
        const onClose = jest.fn();
        const { rerender } = renderHook(target, onClose);

        (selectSlippage as unknown as jest.Mock).mockReturnValue(undefined);
        rerender({ target, onClose });

        expect(mockTrackSlippageChanged).toHaveBeenCalledWith('Auto', '0.5');
      });

      it('returns the sell label in sell mode', () => {
        mockUsePositionTokenBalance.mockReturnValue(
          createSourceToken({
            address: '0xDEST',
            symbol: 'TARGET',
            currencyExchangeRate: 1,
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.setTradeMode('sell');
        });

        expect(result.current.getButtonLabel()).toBe(
          'social_leaderboard.trader_position.sell',
        );
      });

      it('sets buttonError to no_quotes when the quotes hook reports none', () => {
        setupQuoteSourceMock(
          createQuoteState({
            isNoQuotesAvailable: true,
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.buttonError).toBe('no_quotes');
      });
    });

    describe('quote selection and confirm guards', () => {
      it('disables confirm when token decimals cannot be converted to atomic units', () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [
            createSourceToken({
              decimals: {
                valueOf() {
                  throw new Error('cannot convert decimals');
                },
              } as unknown as number,
            }),
          ],
          isLoading: false,
        });
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote({
              quote: {
                src: { amount: '', normalizedAmount: '0' },
              },
            }),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleAmountChange('20');
        });

        expect(result.current.isConfirmDisabled).toBe(true);
      });

      it('does not track quote_selected when the request id is not in the batch', () => {
        setupQuoteSourceMock(createQuoteState());

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectQuote('missing');
        });

        expect(mockTrackQuoteSelected).not.toHaveBeenCalled();
      });

      it('does not submit when wallet address is missing', async () => {
        (selectSourceWalletAddress as unknown as jest.Mock).mockReturnValue(
          undefined,
        );
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(
          Engine.context.BridgeStatusController.submitTx,
        ).not.toHaveBeenCalled();
      });

      it('omits trade submitted analytics when caip19 cannot be resolved', async () => {
        mockToAssetId.mockReturnValue(undefined);
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockResolvedValue({});

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockTrackTradeSubmitted).not.toHaveBeenCalled();
      });

      it('omits trade completed analytics when submit throws and caip19 cannot be resolved', async () => {
        mockToAssetId.mockReturnValue(undefined);
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockRejectedValue(new Error('user rejected'));

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(mockTrackTradeCompleted).not.toHaveBeenCalled();
      });

      it('tags submit failures with unknown chain ids when tokens omit chainId', async () => {
        mockUsePayWithTokens.mockReturnValue({
          options: [createSourceToken({ chainId: undefined })],
          isLoading: false,
        });
        mockUseQuickBuySetup.mockReturnValue({
          chainId: '0x1',
          destToken: {
            address: '0xDEST',
            decimals: 18,
            symbol: 'TARGET',
            name: 'Target Token',
          } as BridgeToken,
          isLoading: false,
          isUnsupportedChain: false,
        });
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );
        const submitError = new Error('user rejected');
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockRejectedValue(submitError);

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(Logger.error).toHaveBeenCalledWith(
          submitError,
          expect.objectContaining({
            tags: expect.objectContaining({
              sourceChainId: 'unknown',
              destChainId: 'unknown',
            }),
          }),
        );
      });

      it('logs a string submit failure as an Error', async () => {
        setupQuoteSourceMock(
          createQuoteState({
            activeQuote: createActiveQuote(),
            destTokenAmount: '1',
          }),
        );
        (
          Engine.context.BridgeStatusController.submitTx as jest.Mock
        ).mockRejectedValue('rejected');

        const { result } = renderHook(createTarget(), jest.fn());

        await act(async () => {
          await result.current.handleConfirm();
        });

        expect(Logger.error).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'rejected' }),
          expect.objectContaining({
            tags: expect.objectContaining({
              feature: 'social',
              surface: 'quick_buy',
              operation: 'submit_tx',
            }),
          }),
        );
      });

      it('does not track receive_token_selected when the same symbol is re-selected', () => {
        const usdc = createSourceToken({
          symbol: 'USDC',
          address: '0xusdc',
          currencyExchangeRate: 1,
        });
        mockUseReceiveTokens.mockReturnValue([usdc]);
        mockUsePositionTokenBalance.mockReturnValue(
          createSourceToken({
            address: '0xDEST',
            symbol: 'TARGET',
          }),
        );

        const { result } = renderHook(createTarget(), jest.fn());

        act(() => {
          result.current.handleSelectReceiveToken(usdc);
        });

        expect(mockTrackReceiveTokenSelected).not.toHaveBeenCalled();
      });
    });
  });
};
