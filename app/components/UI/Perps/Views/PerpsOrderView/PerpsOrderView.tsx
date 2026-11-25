import {
  useNavigation,
  useRoute,
  CommonActions,
  type RouteProp,
} from '@react-navigation/native';
import type {
  AppNavigationProp,
  AppStackNavigationProp,
} from '../../../../../core/NavigationService/types';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ScrollView, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PerpsOrderViewSelectorsIDs } from '../../Perps.testIds';
import {
  Box,
  Button,
  ButtonBaseSize,
  ButtonVariant,
  ButtonSize as ButtonSizeRNDesignSystem,
  TextVariant,
  TextColor,
  Text,
  Icon,
  IconName,
  IconSize,
  IconColor,
  KeyValueRow,
  KeyValueRowVariant,
} from '@metamask/design-system-react-native';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { BigNumber } from 'bignumber.js';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import { ButtonVariants } from '../../../../../component-library/components/Buttons/Button';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import useTooltipModal from '../../../../../components/hooks/useTooltipModal';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import { ImpactMoment, useHaptics } from '../../../../../util/haptics';
import { useTheme } from '../../../../../util/theme';
import { getPerformanceTimestamp, TraceName } from '../../../../../util/trace';
import Logger from '../../../../../util/Logger';
import { ensureError } from '../../../../../util/errorUtils';
import {
  completePerpsTradeSheetInteractiveTrace,
  failPerpsTradeSheetInteractiveTrace,
} from '../../utils/perpsTradeSheetInteractiveTrace';
import Keypad from '../../../../Base/Keypad';
import PerpsServiceInterruptionBanner from '../../components/PerpsServiceInterruptionBanner';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import {
  ARBITRUM_USDC,
  PERPS_CURRENCY,
} from '../../../../Views/confirmations/constants/perps';
import { useRampNavigation } from '../../../Ramp/hooks/useRampNavigation';
import { useComplianceGate } from '../../../Compliance';
import {
  useIsTransactionPayQuoteLoading,
  useIsTransactionPaySubmitReady,
  useTransactionPayTotals,
} from '../../../../Views/confirmations/hooks/pay/useTransactionPayData';
import { useIsTransactionPayAmountStale } from '../../../../Views/confirmations/hooks/pay/useIsTransactionPayAmountStale';
import { useTransactionPayMetrics } from '../../../../Views/confirmations/hooks/pay/useTransactionPayMetrics';
import { useConfirmationMetricEvents } from '../../../../Views/confirmations/hooks/metrics/useConfirmationMetricEvents';
import { useTransactionPayToken } from '../../../../Views/confirmations/hooks/pay/useTransactionPayToken';
import { usePayTokenOrMoneyAccountBalance } from '../../../../Views/confirmations/hooks/pay/usePayTokenOrMoneyAccountBalance';
import { useMoneyAccountDepositAndOrder } from '../../../../Views/confirmations/hooks/pay/useMoneyAccountDepositAndOrder';
import { useAddToken } from '../../../../Views/confirmations/hooks/tokens/useAddToken';
import { useTransactionConfirm } from '../../../../Views/confirmations/hooks/transactions/useTransactionConfirm';
import { useTransactionCustomAmount } from '../../../../Views/confirmations/hooks/transactions/useTransactionCustomAmount';
import { useTransactionMetadataRequest } from '../../../../Views/confirmations/hooks/transactions/useTransactionMetadataRequest';
import AddRewardsAccount from '../../../Rewards/components/AddRewardsAccount/AddRewardsAccount';
import RewardsAnimations, {
  RewardAnimationState,
} from '../../../Rewards/components/RewardPointsAnimation';
import TrendingFeedSessionManager from '../../../Trending/services/TrendingFeedSessionManager';
import PerpsAmountDisplay from '../../components/PerpsAmountDisplay';
import PerpsBottomSheetTooltip from '../../components/PerpsBottomSheetTooltip';
import PerpsAccountUnsupportedModal from '../../components/PerpsAccountUnsupportedModal';
import { PerpsTooltipContentKey } from '../../components/PerpsBottomSheetTooltip/PerpsBottomSheetTooltip.types';
import PerpsFeesDisplay from '../../components/PerpsFeesDisplay';
import PerpsRebateBanner from '../../components/PerpsRebateBanner';
import PerpsLeverageBottomSheet from '../../components/PerpsLeverageBottomSheet';
import PerpsLimitPriceBottomSheet from '../../components/PerpsLimitPriceBottomSheet';
import PerpsSlippageBottomSheet from '../../components/PerpsSlippageBottomSheet';
import PerpsOICapWarning from '../../components/PerpsOICapWarning';
import PerpsOrderHeader from '../../components/PerpsOrderHeader';
import PerpsOrderTypeBottomSheet from '../../components/PerpsOrderTypeBottomSheet';
import PerpsSlider from '../../components/PerpsSlider';
import PerpsTradeBottomSheet, {
  type PerpsTradeSheetScreen,
  PerpsTradeSheetFrame,
  PerpsTradeSheetPlaceholder,
} from '../../components/PerpsTradeBottomSheet/PerpsTradeBottomSheet';
import PerpsTradeScreen from '../../components/PerpsTradeBottomSheet/PerpsTradeScreen';
import {
  PerpsTradeAccountUnsupportedScreen,
  PerpsTradeInfoScreen,
  PerpsTradeLeverageScreen,
  PerpsTradePayWithScreen,
  PerpsTradeTPSLScreen,
} from '../../components/PerpsTradeBottomSheet/PerpsTradeNestedScreens';
import {
  DECIMAL_PRECISION_CONFIG,
  PERPS_CONSTANTS,
  calculatePositionSize,
  calculateRoEForPrice,
  getPerpsDisplaySymbol,
  type InputMethod,
  type OrderParams,
  type OrderType,
  type PerpsProviderType,
  type Position,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import {
  PERPS_ANALYTICS_PREVIOUS_LEVERAGE,
  PERPS_ANALYTICS_SIZE_UNIT,
} from '../../constants/perpsAnalytics';
import {
  resolveShownPerpsSizeDenomination,
  toPerpsSizeUnitAnalyticsValue,
} from '../../utils/perpsSizeDenomination';
import { usePerpsSizeDenomination } from '../../hooks/usePerpsSizeDenomination';
import { usePerpsAccountSupport } from '../../hooks/usePerpsAccountSupport';
import type { ValidationAttempt } from '../../hooks/usePerpsOrderValidation';
import { bpsToPercent } from '../../constants/slippageConfig';
import {
  PerpsOrderProvider,
  usePerpsOrderContext,
} from '../../contexts/PerpsOrderContext';
import {
  useHasExistingPosition,
  useMinimumOrderAmount,
  usePerpsLiquidationPrice,
  usePerpsMarketData,
  usePerpsMarkets,
  usePerpsFeeDisplayAbTest,
  usePerpsOrderDepositTracking,
  usePerpsOrderExecution,
  usePerpsOrderFees,
  usePerpsQuotedFeeReservation,
  usePerpsOrderValidation,
  usePerpsRewards,
  usePerpsToasts,
  usePerpsTrading,
} from '../../hooks';
import {
  usePerpsLiveAccount,
  usePerpsLiveFocusedPrice,
  usePerpsLivePrices,
  usePerpsTopOfBook,
} from '../../hooks/stream';
import { usePerpsConnection } from '../../hooks/usePerpsConnection';
import { usePerpsEstimatedSlippage } from '../../hooks/usePerpsEstimatedSlippage';
import { usePerpsMaxSlippage } from '../../hooks/usePerpsMaxSlippage';
import { useIsPerpsBalanceSelected } from '../../hooks/useIsPerpsBalanceSelected';
import { usePerpsEventTracking } from '../../hooks/usePerpsEventTracking';
import { usePerpsAbandonOrderTracking } from '../../hooks/usePerpsAbandonOrderTracking';
import { usePerpsMeasurement } from '../../hooks/usePerpsMeasurement';
import { usePerpsMarginModeLock } from '../../hooks/usePerpsMarginModeLock';
import {
  MAX_PERPS_INPUT_DIGITS,
  PERPS_MIN_BALANCE_THRESHOLD,
} from '../../constants/perpsConfig';
import { buildPerpsCufStartTags } from '../../utils/perpsCufTrace';
import { translatePerpsError } from '../../utils/translatePerpsError';
import { useOrderLiquidationRow } from '../../hooks/useOrderLiquidationRow';
import {
  getCrossLiquidationRefreshKey,
  liquidationPriceForOrderSide,
} from '../../utils/crossMarginSummary';
import { PERPS_CUF_TAG, PERPS_CUF_VARIANT } from '../../constants/perpsCufTags';
import { usePerpsOICap } from '../../hooks/usePerpsOICap';
import { usePerpsSavePendingConfig } from '../../hooks/usePerpsSavePendingConfig';
import {
  selectPerpsAdvancedChartEnabledFlag,
  selectPerpsCrossMarginEnabledFlag,
  selectPerpsServiceInterruptionBannerEnabledFlag,
  selectPerpsTradeWithAnyTokenEnabledFlag,
} from '../../selectors/featureFlags';
import { selectPerpsChartPreferredCandlePeriod } from '../../selectors/chartPreferences';
import { usePerpsStream } from '../../providers/PerpsStreamManager';
import {
  getCachedPerpsHeaderQuote,
  type CachedPerpsHeaderQuote,
} from '../../utils/cachedPerpsHeaderQuote';
import PerpsDirectionButton from '../../components/PerpsDirectionButton';
import {
  formatLiquidationDistance,
  formatPerpsFiat,
  formatWithSignificantDigits,
  PRICE_RANGES_MINIMAL_VIEW,
  PRICE_RANGES_UNIVERSAL,
} from '../../utils/formatUtils';
import {
  formatCombinedFeePercentage,
  formatOriginalCombinedFeePercentage,
} from '../../utils/feeDiscount';
import { willFlipPosition } from '../../utils/orderUtils';
import { getStandardOrderManagementToastKey as getOrderManagementToastKey } from '../../utils/orderToasts';
import { derivePerpsTradeAction } from '../../utils/deriveTradeAction';
import { getPerpsChartLibrary } from '../../utils/chartAnalytics';
import { getPerpsOrderTpSlWarnings } from '../../utils/tpslValidation';
import {
  deriveOrderSizing,
  getPayWithTokenDepositAmount,
} from '../../utils/orderSizing';
import {
  buildPerpsOrderParams,
  buildPerpsOrderTrackingData,
} from '../../utils/orderParams';
import createStyles from './PerpsOrderView.styles';
import { PerpsPayRow, PerpsPayTokenIcon } from './PerpsPayRow';
import { useUpdateTokenAmount } from '../../../../Views/confirmations/hooks/transactions/useUpdateTokenAmount';
import { useConfirmActions } from '../../../../Views/confirmations/hooks/useConfirmActions';
import { useConfirmReject } from '../../../../Views/confirmations/hooks/useConfirmReject';
import { useInsufficientPayTokenBalanceAlert } from '../../../../Views/confirmations/hooks/alerts/useInsufficientPayTokenBalanceAlert';
import {
  consumePerpsPaymentTokenSelection,
  resetPerpsPaymentTokenSelection,
} from '../../utils/perpsPaymentTokenSelection';
import { useNoPayTokenQuotesAlert } from '../../../../Views/confirmations/hooks/alerts/useNoPayTokenQuotesAlert';
import { AlertKeys } from '../../../../Views/confirmations/constants/alerts';
import { useInitPerpsPaymentToken } from './useInitPerpsPaymentToken';
import { useVipTier } from '../../../Rewards/hooks/useVipTier';
import { isHardwareAccount } from '../../../../../util/address';
import { getLimitPriceCrossingWarning } from '../../utils/triggerOrderValidation';
import { RootState } from '../../../../../reducers';
import { selectPaymentOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import {
  selectPerpsOrderProvider,
  selectPerpsProvider,
} from '../../selectors/perpsController';
import { selectIsProfileTradingActivityPrivate } from '../../../../../selectors/profileController';
import {
  postCopyTradeIntent,
  type CopyTradeOrigin,
} from '../../../../../util/social/copyTradeIntent';
import {
  buildPerpsCopyTradeIntent,
  getCopyTradeOid,
} from '../../utils/copyTradeIntent';
import {
  beginPerpsPostTradeShare,
  buildPerpsPostTradePreview,
  canPromptPerpsPostTrade,
  completePerpsPostTradeShare,
  failPerpsPostTradeShare,
  isPerpsPostTradeShareEligible,
  openPerpsPostTradeShareSession,
} from '../../utils/perpsPostTradeShare';
import { useIsPerpsProModeActive } from '../../utils/perpsModeSwitch';
import {
  usePostTradePromptResolver,
  useCanShareCopyTrade,
} from '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/usePostTradePromptResolver';
import {
  SocialEvent,
  getSocialEventSource,
} from '../../../../Views/SocialLeaderboard/analytics/socialEvents';
import { trackPostToFeedToast } from '../../../../Views/SocialLeaderboard/analytics/trackPostToFeedToast';
import { buildCopyTradeSubmittedProperties } from '../../../../Views/SocialLeaderboard/analytics/buildCopyTradeSubmittedProperties';
import { useSocialAnalytics } from '../../../../Views/SocialLeaderboard/analytics/useSocialV1Analytics';
import type { PostTradePrompt } from '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/resolvePostTradePrompt';
import {
  buildPerpsPostTradeComposerParams,
  openPostTradeComposer,
} from '../../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/postTradeComposerParams';
import {
  incrementShareSheetCount,
  markClaimSheetSeen,
} from '../../../../../util/social/postTradePromptStorage';
import ToastService from '../../../../../core/ToastService';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';

// Navigation params interface
interface OrderRouteParams {
  direction?: 'long' | 'short';
  asset?: string;
  /** Venue that will sign this order. Omitted follows the active provider. */
  providerId?: PerpsProviderType;
  amount?: string;
  leverage?: number;
  // Existing position param
  existingPosition?: Position;
  // Modal return values
  leverageUpdate?: number;
  orderTypeUpdate?: OrderType;
  tpslUpdate?: {
    takeProfitPrice?: string;
    stopLossPrice?: string;
  };
  limitPriceUpdate?: string;
  // Hide TP/SL when modifying existing position
  hideTPSL?: boolean;
  /** When true, the order was initiated from the token details screen */
  fromTokenDetails?: boolean;
  /**
   * After submit, dismiss back to the presenting screen instead of opening
   * market details. The order still places and the same toasts still fire.
   */
  stayOnCurrentScreen?: boolean;
  /** Social post being copied; a matching order records a copy-trade intent. */
  copyTradeOrigin?: CopyTradeOrigin;
  isCopyTrade?: boolean;
  /** Analytics: how the user got to the order screen (e.g. trade_action, order_book_long_button, asset_detail_screen) */
  source?: string;
  /** Analytics: market-list discovery section forwarded from market details */
  source_section?: string;
  /** Analytics: chart library active when the order flow started */
  chartLibrary?: string;
  defaultSzDecimals?: number;
  defaultMaxLeverage?: number;
  useBottomSheet?: boolean;
}

type PlaceOrderHandler = (
  forceTrade?: boolean,
  hasCheckedAccountSupport?: boolean,
) => Promise<'accountUnsupported' | undefined>;

interface PerpsOrderViewContentProps {
  hideTPSL?: boolean;
  defaultSzDecimals?: number;
  defaultMaxLeverage?: number;
  useBottomSheet?: boolean;
  /** When the order view route mounted, for CUF spans when the form mounts later. */
  openStartTime?: number;
}

/** Reports a rejected fire-and-forget promise from this view. */
const logRejection = (operation: string) => (error: unknown) => {
  const name = `PerpsOrderView.${operation}`;
  Logger.error(ensureError(error, name), {
    tags: { feature: PERPS_CONSTANTS.FeatureName },
    context: { name, data: {} },
  });
};

const TRADE_SHEET_SCREEN_DEPTH: Record<PerpsTradeSheetScreen, number> = {
  trade: 0,
  leverage: 1,
  tpsl: 1,
  payWith: 1,
  marginInfo: 1,
  liquidationInfo: 1,
  accountUnsupported: 1,
};
/** Nested screens that size to their content instead of the Trade screen height. */
const TRADE_SHEET_CONTENT_SIZED_SCREENS: readonly PerpsTradeSheetScreen[] = [
  'leverage',
  'payWith',
  'marginInfo',
  'liquidationInfo',
  'accountUnsupported',
];

/**
 * PerpsOrderViewContentBase
 * Main content component for the Perps order view
 *
 * Features:
 * - Order submission with race condition guard (prevents double submission on Android)
 * - Real-time price updates and calculations
 * - Dynamic TP/SL percentage display
 * - Auto-opening limit price modal when switching order types
 * - Comprehensive order validation
 */
const PerpsOrderViewContentBase: React.FC<PerpsOrderViewContentProps> = ({
  hideTPSL = false,
  defaultSzDecimals,
  defaultMaxLeverage,
  useBottomSheet = false,
  openStartTime,
}) => {
  const navigation = useNavigation<AppNavigationProp>();
  const { fireImpact } = useHaptics();
  const route = useRoute<RouteProp<{ params: OrderRouteParams }, 'params'>>();
  // Source: from route params (caller-passed) or trending session, else default
  const source =
    route.params?.source ??
    (TrendingFeedSessionManager.getInstance().isFromTrending
      ? 'trending'
      : undefined);
  const sourceSection = route.params?.source_section;
  const shareAnalyticsSource = getSocialEventSource(source);
  const isAdvancedChartEnabled = useSelector(
    selectPerpsAdvancedChartEnabledFlag,
  );
  const selectedCandlePeriod = useSelector(
    selectPerpsChartPreferredCandlePeriod,
  );
  const stream = usePerpsStream();
  const chartLibrary =
    route.params?.chartLibrary ?? getPerpsChartLibrary(isAdvancedChartEnabled);
  const fromTokenDetails = route.params?.fromTokenDetails ?? false;
  const stayOnCurrentScreen = route.params?.stayOnCurrentScreen ?? false;
  const copyTradeOrigin = route.params?.copyTradeOrigin;
  const orderProviderId = route.params?.providerId;
  const activePerpsProvider = useSelector(selectPerpsProvider);
  const orderProvider = useSelector(selectPerpsOrderProvider);
  // Same order as the PerpsOrderProvider venue: route, then the existing
  // position being changed, then the routing default.
  const orderVenueId =
    route.params?.providerId ??
    route.params?.existingPosition?.providerId ??
    orderProvider ??
    undefined;
  const getSelectedAccountByScope = useSelector(
    selectSelectedInternalAccountByScope,
  );
  const { colors } = useTheme();
  // Work that is not needed to draw the form (Money account setup,
  // condition-based analytics) waits until the open animation or push
  // transition has finished, so it runs outside the open frame.
  const [isSheetOpened, setIsSheetOpened] = useState(false);
  const stackNavigation = useNavigation<AppStackNavigationProp>();
  const [isScreenTransitionComplete, setIsScreenTransitionComplete] =
    useState(false);
  useLayoutEffect(() => {
    if (useBottomSheet) {
      return undefined;
    }
    // The native stack emits transitionEnd from the screen's onAppear, which
    // fires for every presentation (animated, `animation: 'none'`, initial
    // route), so completion needs no timer. A layout effect subscribes before
    // the screen can appear.
    return stackNavigation.addListener('transitionEnd', (event) => {
      if (!event.data.closing) {
        setIsScreenTransitionComplete(true);
      }
    });
  }, [stackNavigation, useBottomSheet]);
  const isOpenComplete = useBottomSheet
    ? isSheetOpened
    : isScreenTransitionComplete;
  const handleTradeSheetOpen = useCallback(() => setIsSheetOpened(true), []);

  useAddToken({
    chainId: CHAIN_IDS.ARBITRUM,
    decimals: ARBITRUM_USDC.decimals,
    name: ARBITRUM_USDC.name,
    symbol: ARBITRUM_USDC.symbol,
    tokenAddress: ARBITRUM_USDC.address,
  });

  // Clear confirmation when leaving the order view
  const { onReject } = useConfirmActions();
  // The reject bound at mount (this view's own approval), held in state so the
  // unmount effect needs no lint disable.
  const [rejectOnLeave] = useState(() => onReject);
  useEffect(
    () => () => {
      rejectOnLeave(undefined, true).catch(
        logRejection('rejectConfirmationOnUnmount'),
      );
    },
    [rejectOnLeave],
  );

  useTransactionPayMetrics();
  const { setConfirmationMetric } = useConfirmationMetricEvents();

  const styles = createStyles(colors);

  // Deferred loading: Load non-critical data after UI renders
  const [isDataReady, setIsDataReady] = useState(false);
  useEffect(() => {
    // Defer data loading to next frame for faster initial render
    requestAnimationFrame(() => {
      setIsDataReady(true);
    });
  }, []);

  const [selectedTooltip, setSelectedTooltip] =
    useState<PerpsTooltipContentKey | null>(null);

  const { payToken } = useTransactionPayToken();
  const payTokenChainId = decodePaymentTokenAssetId(payToken)?.chainId;
  const { balanceUsd: payTokenBalanceUsd } = usePayTokenOrMoneyAccountBalance();
  const isPayTokenPerpsBalance = useIsPerpsBalanceSelected();
  const hasCustomTokenSelected = !isPayTokenPerpsBalance;

  const { track } = usePerpsEventTracking();
  const { trackInteraction: trackSocialInteraction } = useSocialAnalytics();
  const { denomination: sizeDenomination } = usePerpsSizeDenomination();
  const sizeDenominationRef = useRef(sizeDenomination);
  useLayoutEffect(() => {
    sizeDenominationRef.current = sizeDenomination;
  }, [sizeDenomination]);
  // Price used to decide the unit on screen. Assigned once effectivePrice
  // exists; events read it at fire time so a price tick does not restart
  // the considered debounce.
  const sizePriceRef = useRef(0);
  // Set when a saved coin unit is still shown in USD and the user types.
  // Cleared when the keypad closes, matching PerpsTradeScreen.
  const holdUsdSizeEditRef = useRef(false);
  // Full-screen Lite has no coin toggle. Read the arm at event time so a
  // saved coin unit is not reported for a USD entry.
  const useBottomSheetRef = useRef(useBottomSheet);
  useLayoutEffect(() => {
    useBottomSheetRef.current = useBottomSheet;
  }, [useBottomSheet]);
  const { openTooltipModal } = useTooltipModal();

  // Feature flags
  const isTradeWithAnyTokenEnabled = useSelector(
    selectPerpsTradeWithAnyTokenEnabledFlag,
  );
  const isCrossMarginEnabled = useSelector(selectPerpsCrossMarginEnabledFlag);
  const isServiceInterruptionBannerEnabled = useSelector(
    selectPerpsServiceInterruptionBannerEnabledFlag,
  );

  // Check if there's an active transaction
  const activeTransactionMeta = useTransactionMetadataRequest();
  const paymentOverride = useSelector((state: RootState) =>
    selectPaymentOverrideByTransactionId(
      state,
      activeTransactionMeta?.id ?? '',
    ),
  );
  const isMoneyAccountSelected =
    paymentOverride === PaymentOverride.MoneyAccount;
  const isPayWithDisabled = Boolean(
    isHardwareAccount(activeTransactionMeta?.txParams?.from ?? ''),
  );

  // Ref to access current orderType in callbacks
  const orderTypeRef = useRef<OrderType>('market');

  const isSubmittingRef = useRef(false);
  // Held only while the pay-with-token deposit confirmation is awaited, so a
  // second tap cannot start a parallel confirmation. It is separate from
  // `isSubmittingRef` because the deposit tracker re-enters
  // `handlePlaceOrder(true)` from the transaction-confirmed event, which can
  // fire while that await is still pending (`waitForResult` confirmations);
  // that programmatic re-entry must place the order, not be treated as a
  // double tap.
  const isConfirmingDepositRef = useRef(false);
  // Set by that forced re-entry once it has placed the order and navigated
  // away, so the deposit branch does not navigate a second time when its own
  // await settles.
  const hasPlacedOrderAfterDepositRef = useRef(false);
  // Set by the deposit branch once it has committed to leaving this screen
  // with the order deferred to the deposit tracker. The tracker's later
  // re-entry (`handlePlaceOrder(true)`) then fires long after this screen is
  // gone, while the user is on some other screen, so it must still place the
  // order but not navigate back to this order's market.
  const hasLeftAfterDepositRef = useRef(false);
  // Set once the Trade sheet has been dismissed (`handleTradeSheetClose`) or
  // the view unmounts, so `handlePlaceOrder` can bail after an `await` (e.g.
  // validation still in flight) instead of placing an order the user can no
  // longer see. The sheet's exit animation and `navigation.goBack()` run
  // before the unmount, so an unmount-only flag would miss a validation that
  // settles in that window. Reset in the effect body so a Fast Refresh effect
  // re-run does not leave it stuck at `true`.
  const isDismissedRef = useRef(false);
  // Set only by `handleTradeSheetClose`, which has already navigated away.
  // The unmount cleanup must not set it: confirming a deposit deletes the
  // approval and unmounts this view while the user is still on the sheet, and
  // that path still needs to leave once the confirmation settles.
  const isClosedByUserRef = useRef(false);
  // Bumped on a real exit (back, gesture, tab switch) that may leave this view
  // mounted, so a user submit awaiting a check started before it is retired.
  const submissionGenerationRef = useRef(0);
  const retireSubmissionAttempts = useCallback(() => {
    submissionGenerationRef.current += 1;
  }, []);
  useEffect(() => {
    isDismissedRef.current = false;
    return () => {
      isDismissedRef.current = true;
    };
  }, []);
  const inputMethodRef = useRef<InputMethod>('default');
  const tradeSheetLimitPriceInputMethodRef = useRef<string | null>(null);
  const tradeSheetPayTokenIdentityRef = useRef<string | null>(null);

  // Track whether the user actually placed a trade so leaving the
  // screen without one (back swipe, hardware back, tab switch) is emitted as an
  // abandon interaction via the focus-effect cleanup below.
  const hasPlacedOrderRef = useRef(false);
  /** Share-sheet session for a Social V1 perps copy-trade, if one was opened. */
  const perpsShareSessionIdRef = useRef<string | undefined>(undefined);
  /** Post-trade prompt chosen at submit for a Lite market order that is not a copy-trade. */
  const perpsPostTradePromptRef = useRef<PostTradePrompt | undefined>(
    undefined,
  );
  const resolvePostTradePrompt = usePostTradePromptResolver();
  const canShareCopyTrade = useCanShareCopyTrade();
  const isProfileTradingActivityPrivate = useSelector(
    selectIsProfileTradingActivityPrivate,
  );
  const isPerpsProModeActive = useIsPerpsProModeActive();
  // Survives the abandon-tracking focus reset of `hasPlacedOrderRef`, so a
  // stay-on-screen submit that already `goBack`'d is not popped again.
  const hasDismissedAfterSubmitRef = useRef(false);
  const latestAbandonPropsRef = useRef<Record<string, unknown>>({});

  const { isInitialized } = usePerpsConnection();
  const { subscribeToPrices, updatePositionTPSL } = usePerpsTrading();
  const {
    isAccountUnsupportedModalVisible,
    checkAccountSupport,
    closeAccountUnsupportedModal,
    supportContextKey,
    unsupportedContextKey,
  } = usePerpsAccountSupport();
  const { account, isInitialLoading: isLoadingAccount } = usePerpsLiveAccount();

  // Get order form state from context; balanceForValidation respects custom token amount when set
  const {
    orderForm,
    updateOrderForm,
    setAmount,
    setLeverage,
    setTakeProfitPrice,
    setStopLossPrice,
    setLimitPrice,
    setOrderType,
    handlePercentageAmount,
    handleMaxAmount,
    maxPossibleAmount,
    balanceForValidation: spendableBalance,
    perpsAvailableToTrade,
    isAvailableToTradeLoading,
    // existingPosition is available in context but not used in this component
  } = usePerpsOrderContext();
  // Live slider display value for immediate UI feedback while dragging. The
  // committed `orderForm.amount` only updates on drag end, since it drives
  // the expensive fee/rewards/slippage recompute pipeline (usePerpsOrderFees
  // et al.). `displayAmount` is derived (not effect-synced) so every other
  // input method (keypad, percentage, max, clamp, leverage adjustment)
  // renders the committed amount immediately, with no one-render window
  // waiting on a `useEffect` to catch up.
  const [liveDragAmount, setLiveDragAmount] = useState(orderForm.amount);
  const [isDraggingSlider, setIsDraggingSlider] = useState(false);
  const displayAmount = isDraggingSlider ? liveDragAmount : orderForm.amount;

  // Single funnel for "the slider is no longer the source of truth for
  // displayAmount" — used by drag end/cancel below, and by every other input
  // method's commit path (keypad, percentage, max, leverage clamp) so a
  // gesture that never fires `onDragEnd` (see handleSliderDragCancel) cannot
  // permanently wedge displayAmount on a stale liveDragAmount once the user
  // does anything else. Unlike a quiet-period timer, this depends only on
  // real "something else just committed a value" events, so it can never
  // misfire mid-drag (e.g. a paused-but-still-active `step={1}` hold, where
  // onValueChange legitimately stops ticking without the gesture ending).
  const commitAmount = useCallback(
    (amount: string) => {
      setIsDraggingSlider(false);
      setLiveDragAmount(amount);
      setAmount(amount);
    },
    [setAmount],
  );

  const handleSliderValueChange = useCallback((value: number) => {
    inputMethodRef.current = 'slider';
    setIsDraggingSlider(true);
    setLiveDragAmount(Math.floor(value).toString());
  }, []);

  const handleSliderDragEnd = useCallback(
    (value: number) => {
      commitAmount(Math.floor(value).toString());
    },
    [commitAmount],
  );

  // A pan gesture cancelled by competing-gesture arbitration (e.g. a parent
  // ScrollView taking over) finalizes internally in the design-system Slider
  // without ever calling `onDragEnd`, and react-native-gesture-handler owns
  // the touch outside RN's responder system, so this `onTouchCancel` is only
  // a best-effort signal, not a guarantee. The real safety net is that every
  // other input method explicitly clears `isDraggingSlider` (via
  // `commitAmount`, or directly for paths — percentage, max, leverage confirm
  // — whose resulting amount isn't computed at the call site) — so even if
  // this never fires, the very next keypad/percentage/max/leverage edit (or
  // the place-order guard below) self-heals the stuck flag instead of
  // leaving it wedged indefinitely.
  const handleSliderDragCancel = useCallback(() => {
    if (isDraggingSlider) {
      commitAmount(liveDragAmount);
    }
  }, [commitAmount, isDraggingSlider, liveDragAmount]);

  // The compact Trade sheet exposes market and limit orders only.
  useEffect(() => {
    if (!useBottomSheet) {
      return;
    }

    if (orderForm.type === 'market' && orderForm.limitPrice) {
      updateOrderForm({ type: 'market', limitPrice: undefined });
    } else if (orderForm.type !== 'market' && orderForm.type !== 'limit') {
      updateOrderForm({
        type: 'market',
        limitPrice: undefined,
      });
    }
  }, [orderForm.limitPrice, orderForm.type, updateOrderForm, useBottomSheet]);

  // Save pending trade config when user navigates away
  usePerpsSavePendingConfig(orderForm);

  /**
   * PROTOCOL CONSTRAINT: Existing position leverage
   *
   * HyperLiquid protocol requirement: when adding to an existing position,
   * the new order's leverage MUST be >= the existing position's leverage.
   * If not met, the order will fail.
   *
   * This is SEPARATE from user preference (saved trade configuration):
   * - User preference (saved config): Default for NEW positions (no existing position)
   * - Protocol constraint: Required minimum for EXISTING positions
   *
   * Priority chain for leverage selection (enforced in usePerpsOrderForm):
   * 1. Navigation param (explicit user intent via route)
   * 2. Existing position leverage (protocol requirement - synced via hook effect)
   * 3. Saved trade config (user preference - from controller state)
   * 4. Default 3x (fallback)
   *
   * Note: Positions load asynchronously via WebSocket. usePerpsOrderForm handles
   * updating leverage after positions load to prevent protocol violations.
   */

  // Market data hook with automatic error toast handling (deferred)

  const { marketData, isLoading: isMarketDataLoading } = usePerpsMarketData({
    asset: isDataReady ? orderForm.asset : '', // Defer until UI renders
    showErrorToast: true,
  });

  const szDecimals = marketData?.szDecimals ?? defaultSzDecimals ?? null;
  const maxLeverage = marketData?.maxLeverage ?? defaultMaxLeverage ?? null;
  // The first frame requests no asset (`isDataReady` is still false). Treat
  // that as loading, not a failed market, so entries without route defaults
  // (Social copy trade) do not flash the error.
  const isMarketDataUnavailable =
    isDataReady && (szDecimals === null || maxLeverage === null);
  const isLoadingMarketData = isMarketDataLoading && isMarketDataUnavailable;

  // The venue the order will go to, so the margin lock and the cross
  // estimate follow the position it will change. Another venue's position for
  // this symbol must not set the cross estimate. When neither the order venue
  // nor the market reports a provider, it stays `undefined`: the margin lock is
  // not read and the cross estimate is unavailable, rather than guessing a
  // venue in the client.
  const liquidationProviderId = orderVenueId ?? marketData?.providerId;
  const {
    existingPosition: currentMarketPosition,
    isLoading: isCurrentPositionLoading,
  } = useHasExistingPosition({
    asset: orderForm.asset || '',
    // A route provider wins. Otherwise use the venue this order will go to,
    // so the sheet and the order logic follow the position it will change.
    providerId: orderVenueId,
    loadOnMount: true,
  });
  const { lock: marginModeLock } = usePerpsMarginModeLock({
    symbol: orderForm.asset || '',
    providerId: liquidationProviderId,
    enabled:
      isCrossMarginEnabled &&
      Boolean(orderForm.asset) &&
      liquidationProviderId !== undefined,
    refreshKey: currentMarketPosition?.leverage?.type,
  });
  const isCrossOrder =
    isCrossMarginEnabled &&
    (currentMarketPosition?.leverage?.type === 'cross' ||
      (marginModeLock?.status === 'locked' &&
        marginModeLock.marginMode === 'cross'));

  // Check if market is at OI cap (zero network overhead - uses existing webData2 subscription)
  const { isAtCap: isAtOICap } = usePerpsOICap(orderForm.asset, orderVenueId);

  // Markets data for navigation
  const { markets } = usePerpsMarkets();

  const { showToast, PerpsToastOptions } = usePerpsToasts();

  // Find formatted market data for navigation
  const navigationMarketData = useMemo(
    () => markets.find((market) => market.symbol === orderForm.asset),
    [markets, orderForm.asset],
  );

  // Update ref when orderType changes
  useEffect(() => {
    orderTypeRef.current = orderForm.type;
  }, [orderForm.type]);

  const [isLeverageVisible, setIsLeverageVisible] = useState(false);
  const [isLimitPriceVisible, setIsLimitPriceVisible] = useState(false);
  const [isOrderTypeVisible, setIsOrderTypeVisible] = useState(false);
  const [isSlippageVisible, setIsSlippageVisible] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  useLayoutEffect(() => {
    if (!isInputFocused) {
      holdUsdSizeEditRef.current = false;
    }
  }, [isInputFocused]);
  const [isLimitPriceFocused, setIsLimitPriceFocused] = useState(false);
  const [shouldOpenLimitPrice, setShouldOpenLimitPrice] = useState(false);

  // Max slippage from persisted controller state via hook so the component
  // never reaches into PerpsController directly (perps anti-pattern rule).
  // The hook also exposes the source (default vs user-configured) for
  // MetaMetrics and a setter that refreshes the read on save.
  const { maxSlippageBps, maxSlippageSource, setMaxSlippage } =
    usePerpsMaxSlippage();

  const isPayRowVisible = Boolean(
    isTradeWithAnyTokenEnabled && activeTransactionMeta,
  );
  const payTokenIdentity = payToken?.assetId ?? '';

  // The Trade sheet's payment token picker is an inline screen, so there is
  // no focus change to observe: the screen reports when it is left and the
  // selection marker tells an explicit pick apart from backing out.
  const handleTradeSheetPayWithDismiss = useCallback(() => {
    const identityAtOpen = tradeSheetPayTokenIdentityRef.current;
    if (identityAtOpen === null) {
      return;
    }
    tradeSheetPayTokenIdentityRef.current = null;
    const selectionMade = consumePerpsPaymentTokenSelection();
    if (!selectionMade && payTokenIdentity === identityAtOpen) {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.PAYMENT_TOKEN_SELECTOR_DISMISSED,
        [PERPS_EVENT_PROPERTY.CURRENT_TOKEN]: payToken?.symbol,
      });
    }
  }, [payToken?.symbol, payTokenIdentity, track]);

  // Handle opening limit price modal after order type modal closes
  useEffect(() => {
    if (!isOrderTypeVisible && shouldOpenLimitPrice) {
      setIsLimitPriceVisible(true);
      setShouldOpenLimitPrice(false);
    }
  }, [isOrderTypeVisible, shouldOpenLimitPrice]);

  // Track trading screen viewed event using unified declarative API (main's event name)
  const perpsScreenViewedProps = {
    [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
    [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
    [PERPS_EVENT_PROPERTY.DIRECTION]:
      orderForm.direction === 'long'
        ? PERPS_EVENT_VALUE.DIRECTION.LONG
        : PERPS_EVENT_VALUE.DIRECTION.SHORT,
    [PERPS_EVENT_PROPERTY.SOURCE]:
      source ?? PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN,
    [PERPS_EVENT_PROPERTY.CHART_LIBRARY]: chartLibrary,
    [PERPS_EVENT_PROPERTY.ASSET_TYPE]: PERPS_EVENT_VALUE.ASSET_TYPE.PERP,
    [PERPS_EVENT_PROPERTY.OPEN_POSITION]: currentMarketPosition ? 1 : 0,
    [PERPS_EVENT_PROPERTY.HAS_PERP_BALANCE]: Boolean(
      account?.totalBalance && Number.parseFloat(account.totalBalance) > 0,
    ),
    [PERPS_EVENT_PROPERTY.OUTAGE_BANNER_SHOWN]:
      isServiceInterruptionBannerEnabled,
  };

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_SCREEN_VIEWED,
    properties: perpsScreenViewedProps,
  });

  // Ensure the venue mark price (markPrice) is available for margin calculation.
  // The PriceStreamChannel subscribes without includeMarketData, so the
  // HyperLiquid marketDataCache has no mark or oracle price and markPrice is
  // always undefined when entering from Token Details (no prior market data
  // sub). This subscription populates the cache for the traded asset so that
  // subsequent allMids price updates include markPrice and oraclePrice.
  //
  // We gate on isInitialized (from usePerpsConnection) so the subscription
  // is deferred until the controller is ready. This mirrors the pattern in
  // usePerpsPrices and avoids a silent failure that would leave markPrice
  // undefined with no retry (the old deps would never change).
  useEffect(() => {
    if (!isDataReady || !isInitialized || !orderForm.asset) return;

    const unsubscribe = subscribeToPrices({
      symbols: [orderForm.asset],
      includeMarketData: true,
      callback: () => {
        // No-op callback — the side effect of populating the
        // marketDataCache with the mark and oracle prices is all we need.
      },
    });

    return unsubscribe;
  }, [isDataReady, isInitialized, orderForm.asset, subscribeToPrices]);

  // Fast focused price via activeAssetCtx projection (~0.5 s)
  const focusedPriceUpdate = usePerpsLiveFocusedPrice({
    providerId: orderVenueId,
    symbol: isDataReady ? orderForm.asset : '',
    enabled: isDataReady,
  });

  // allMids baseline as first-render fallback (~2 s)
  const prices = usePerpsLivePrices({
    providerId: orderVenueId,
    symbols: isDataReady ? [orderForm.asset] : [],
    throttleMs: !isDataReady ? 0 : 1000,
  });

  // Prefer fast focused price; fall back to allMids baseline
  const currentPrice = focusedPriceUpdate ?? prices[orderForm.asset];

  // Get top of book data for maker/taker fee determination (deferred)
  const currentTopOfBook = usePerpsTopOfBook({
    symbol: isDataReady ? orderForm.asset : '', // Defer subscription
    providerId: orderVenueId,
  });

  // Track screen load with unified hook (measure data loading, not initial render)
  usePerpsMeasurement({
    traceName: TraceName.PerpsOrderView,
    startTime: openStartTime,
    // endConditions: the simple `conditions` API resets while isDataReady is
    // false, which would restart the span without the tap startTime.
    endConditions: [isDataReady, !!currentPrice, !!account],
  });

  // Trade page CUF: order form ready with live price + account. Tags at mount.
  const tradePageCufTags = useMemo(() => buildPerpsCufStartTags(), []);
  usePerpsMeasurement({
    traceName: TraceName.PerpsTradePageRender,
    startTime: openStartTime,
    // endConditions (not the simple `conditions` API), which would auto-reset
    // while the first condition is false and restart the span before readiness
    // flips — making the reported trade-page render duration falsely faster.
    // The funded/unfunded endData reads account.totalBalance, so gate on account
    // freshness (!isLoadingAccount), not just presence — a present-but-stale
    // account would otherwise misclassify a funded user as unfunded.
    endConditions: [isDataReady, !!currentPrice, !!account, !isLoadingAccount],
    tags: tradePageCufTags,
    endData: {
      [PERPS_CUF_TAG.VARIANT]:
        !!account?.totalBalance && Number.parseFloat(account.totalBalance) > 0
          ? PERPS_CUF_VARIANT.FUNDED
          : PERPS_CUF_VARIANT.UNFUNDED,
    },
  });

  const assetData = useMemo(() => {
    if (!currentPrice) {
      return { price: 0, change: 0, markPrice: 0 };
    }
    const price = parseFloat(currentPrice.price || '0');
    const markPrice = parseFloat(currentPrice.markPrice || '0');
    const change = parseFloat(currentPrice.percentChange24h || '0');
    return {
      price: isNaN(price) ? 0 : price, // Mid price used for display
      markPrice: isNaN(markPrice) ? 0 : markPrice,
      change: isNaN(change) ? 0 : change,
    };
  }, [currentPrice]);

  // Fee row shows a $ amount, or Taker/Maker rates when treatment is assigned.
  const { feeDisplayMode } = usePerpsFeeDisplayAbTest();

  // Calculate estimated fees using the new hook
  const feeResults = usePerpsOrderFees({
    orderType: orderForm.type,
    amount: orderForm.amount,
    symbol: orderForm.asset,
    isClosing: false,
    limitPrice: orderForm.limitPrice,
    direction: orderForm.direction,
    currentAskPrice: currentTopOfBook?.bestAsk
      ? Number.parseFloat(currentTopOfBook.bestAsk)
      : undefined,
    currentBidPrice: currentTopOfBook?.bestBid
      ? Number.parseFloat(currentTopOfBook.bestBid)
      : undefined,
    includeFeeRateBreakdown: feeDisplayMode === 'percentage',
  });

  // Size the max off the same resolved quote that drives the displayed fee.
  usePerpsQuotedFeeReservation(feeResults.totalFeeRate);
  const estimatedFees = feeResults.totalFee;
  const undiscountedEstimatedFees = feeResults.undiscountedTotalFee;
  // Deposit/bridge fees from transaction pay (when paying with custom token)
  const payTotals = useTransactionPayTotals();
  const isPayTotalsLoading = useIsTransactionPayQuoteLoading();
  const isPayAmountStale = useIsTransactionPayAmountStale();
  const isPaySubmitReady = useIsTransactionPaySubmitReady();
  const depositFeeUsd = useMemo(() => {
    if (!hasCustomTokenSelected || !payTotals?.fees) return 0;
    const { provider, sourceNetwork, targetNetwork } = payTotals.fees;
    return new BigNumber(provider?.usd ?? 0)
      .plus(sourceNetwork?.estimate?.usd ?? 0)
      .plus(targetNetwork?.usd ?? 0)
      .toNumber();
  }, [hasCustomTokenSelected, payTotals]);

  const combinedFees = useMemo(
    () => estimatedFees + depositFeeUsd,
    [estimatedFees, depositFeeUsd],
  );

  const feesToDisplay = hasCustomTokenSelected ? combinedFees : estimatedFees;
  const undiscountedFeesToDisplay = hasCustomTokenSelected
    ? undiscountedEstimatedFees + depositFeeUsd
    : undiscountedEstimatedFees;

  // Mirror the publish guard: while the deposit transaction exists but has no
  // executable quote and no validated direct or fiat route, a tap would be
  // rejected at publish with "Cannot submit without quote". The loading and
  // stale-amount checks alone miss states where the quote fetch failed, never
  // started, or the payment token is still unset.
  const isPayStateNotReady =
    isPayTotalsLoading ||
    isPayAmountStale ||
    (Boolean(activeTransactionMeta) && !isPaySubmitReady);

  const isFeesLoading =
    feeResults.isLoadingMetamaskFee ||
    (hasCustomTokenSelected && isPayStateNotReady);
  const shouldBlockBecauseOfFeesLoading =
    hasCustomTokenSelected && isPayStateNotReady;

  const isMarketOrder = orderForm.type === 'market';

  // Simple boolean calculation - no need for expensive memoization
  const hasValidAmount = parseFloat(orderForm.amount) > 0;

  // Live VWAP slippage estimate for market orders; limit orders skip it.
  const orderUsdAmount = useMemo(
    () => parseFloat(orderForm.amount) || 0,
    [orderForm.amount],
  );
  const {
    estimatedSlippageBps,
    isReady: isSlippageReady,
    canFillWithinSlippage,
  } = usePerpsEstimatedSlippage({
    symbol: orderForm.asset,
    providerId: orderVenueId,
    sizeUsd: orderUsdAmount,
    currentPrice: assetData.price,
    maxSlippageBps,
    szDecimals: szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals,
    isBuy: orderForm.direction === 'long',
    // Gate on `isInitialized` so the order-book subscription waits until the
    // perps providers are wired; otherwise the subscription becomes a no-op
    // and the estimate stays null until the screen remounts.
    enabled: isMarketOrder && hasValidAmount && isInitialized,
  });
  // Keep VWAP for display; submission eligibility uses the worst required level.
  const liquidityError =
    isMarketOrder && hasValidAmount && isSlippageReady
      ? estimatedSlippageBps === null
        ? strings('perps.slippage.insufficient_depth')
        : canFillWithinSlippage === false
          ? strings(
              useBottomSheet
                ? 'perps.slippage.cannot_fill_reduce_size'
                : 'perps.slippage.cannot_fill',
            )
          : undefined
      : undefined;
  const estimatedSlippagePct: number | null = useMemo(
    () =>
      typeof estimatedSlippageBps === 'number'
        ? bpsToPercent(estimatedSlippageBps)
        : null,
    [estimatedSlippageBps],
  );
  const estimatedSlippagePctDisplay: string | null = useMemo(
    () =>
      estimatedSlippagePct === null ? null : estimatedSlippagePct.toFixed(2),
    [estimatedSlippagePct],
  );
  const exceedsMaxSlippage =
    isMarketOrder &&
    typeof estimatedSlippageBps === 'number' &&
    estimatedSlippageBps > maxSlippageBps;

  // Get rewards state using the new hook
  const rewardsState = usePerpsRewards({
    feeResults,
    hasValidAmount,
    isFeesLoading: feeResults.isLoadingMetamaskFee,
    orderAmount: orderForm.amount,
  });

  const vipTier = useVipTier();

  // Track order type viewed event using unified declarative API (main's event structure)
  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_UI_INTERACTION,
    conditions: [
      isOpenComplete,
      !!(orderForm.amount && parseFloat(orderForm.amount) > 0),
    ],
    properties: {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_TYPE_VIEWED,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.DIRECTION]:
        orderForm.direction === 'long'
          ? PERPS_EVENT_VALUE.DIRECTION.LONG
          : PERPS_EVENT_VALUE.DIRECTION.SHORT,
      [PERPS_EVENT_PROPERTY.ORDER_SIZE]: parseFloat(orderForm.amount || '0'),
      [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: parseFloat(
        String(orderForm.leverage),
      ),
      [PERPS_EVENT_PROPERTY.ORDER_TYPE]: orderForm.type,
    },
  });

  // Position size, margin, and effective price are derived together. For limit
  // orders with a valid limit price, that price is used for sizing/margin;
  // otherwise the market price (sizing) and venue mark price (margin) are used.
  const { effectivePrice, positionSize, marginRequired } = useMemo(
    () =>
      deriveOrderSizing({
        amount: orderForm.amount,
        orderType: orderForm.type,
        limitPrice: orderForm.limitPrice,
        marketPrice: assetData.price,
        markPrice: assetData.markPrice,
        leverage: orderForm.leverage,
        szDecimals,
        isLoadingMarketData,
      }),
    [
      orderForm.amount,
      orderForm.type,
      orderForm.limitPrice,
      orderForm.leverage,
      assetData.price,
      assetData.markPrice,
      szDecimals,
      isLoadingMarketData,
    ],
  );
  useLayoutEffect(() => {
    sizePriceRef.current = effectivePrice;
  }, [effectivePrice]);

  // Live position size for the token-size subtitle only — cheap synchronous
  // calc, safe to recompute every drag frame off the live display amount.
  const livePositionSize = useMemo(() => {
    if (isLoadingMarketData) {
      return PERPS_CONSTANTS.FallbackDataDisplay;
    }
    return calculatePositionSize({
      amount: displayAmount,
      price: effectivePrice,
      szDecimals: szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals,
    });
  }, [displayAmount, effectivePrice, szDecimals, isLoadingMarketData]);

  // Margin plus fees plus a slippage buffer, so the order still fits the
  // credited funds at its submitted price.
  const depositAmount = useMemo(
    () =>
      getPayWithTokenDepositAmount({
        marginRequired,
        estimatedFeesUsd: estimatedFees,
        orderType: orderForm.type,
        maxSlippageBps,
      }),
    [marginRequired, estimatedFees, orderForm.type, maxSlippageBps],
  );

  const hasInsufficientPayTokenBalance = useMemo(() => {
    if (!depositAmount || !payToken || !hasCustomTokenSelected) {
      return false;
    }
    return Number(depositAmount) > Number(payTokenBalanceUsd);
  }, [hasCustomTokenSelected, depositAmount, payToken, payTokenBalanceUsd]);

  // Standard confirmation blocking alerts for pay-with-any-token flow.
  // These validate the relay quote totals (input + fees) against the actual
  // token balance, catching cases the margin-only check above misses.
  const insufficientPayAlerts = useInsufficientPayTokenBalanceAlert();
  const noQuotesAlerts = useNoPayTokenQuotesAlert();

  const blockingPayAlerts = useMemo(() => {
    const allPayAlerts = [...insufficientPayAlerts, ...noQuotesAlerts];
    return allPayAlerts.filter((a) => a.isBlocking);
  }, [insufficientPayAlerts, noQuotesAlerts]);

  const hasBlockingPayAlerts =
    hasCustomTokenSelected && blockingPayAlerts.length > 0;

  const blockingPayAlertMessage = useMemo(
    () => blockingPayAlerts[0]?.message ?? blockingPayAlerts[0]?.title,
    [blockingPayAlerts],
  );

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_ERROR,
    conditions: [
      isOpenComplete,
      hasBlockingPayAlerts,
      blockingPayAlerts.length > 0,
    ],
    resetConditions: [!hasBlockingPayAlerts],
    properties: {
      [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
        PERPS_EVENT_VALUE.ERROR_TYPE.VALIDATION,
      [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]:
        typeof blockingPayAlerts[0]?.message === 'string'
          ? blockingPayAlerts[0].message
          : (blockingPayAlerts[0]?.title ??
            blockingPayAlerts[0]?.key ??
            'unknown_blocking_alert'),
      [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
    },
  });

  usePerpsEventTracking({
    eventName: MetaMetricsEvents.PERPS_ERROR,
    conditions: [isOpenComplete, hasInsufficientPayTokenBalance],
    resetConditions: [!hasInsufficientPayTokenBalance],
    properties: {
      [PERPS_EVENT_PROPERTY.ERROR_TYPE]: PERPS_EVENT_VALUE.ERROR_TYPE.WARNING,
      [PERPS_EVENT_PROPERTY.WARNING_MESSAGE]:
        PERPS_EVENT_VALUE.ERROR_MESSAGE_KEY.INSUFFICIENT_BALANCE,
      [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
    },
  });

  const currentMarketPositionSize = currentMarketPosition?.size;
  const consideredTradeAction = useMemo(
    () =>
      derivePerpsTradeAction(
        currentMarketPositionSize ? { size: currentMarketPositionSize } : null,
        orderForm.direction,
      ),
    [currentMarketPositionSize, orderForm.direction],
  );

  // Same decision as the Trade sheet: saved coin stays `usd` until a positive
  // price can project it, and while a pre-price USD edit is still open.
  // Full-screen Lite has no coin toggle. Reads refs at fire time so a price
  // tick or a unit toggle does not restart the considered debounce.
  const readShownSizeUnit = useCallback(
    (): 'usd' | 'coin' =>
      toPerpsSizeUnitAnalyticsValue(
        resolveShownPerpsSizeDenomination({
          saved: useBottomSheetRef.current
            ? sizeDenominationRef.current
            : 'usd',
          price: sizePriceRef.current,
          holdUsdEdit: holdUsdSizeEditRef.current,
        }),
      ),
    [],
  );

  // Emit "transaction considered" once the user has a stable,
  // meaningful fill. Debounced 1s and reset on each change so it fires once per
  // settled fill instead of on every keystroke.
  useEffect(() => {
    const orderSize = parseFloat(orderForm.amount);
    if (!(orderSize > 0)) {
      return;
    }

    const timeoutId = setTimeout(() => {
      const consideredProps: Record<string, unknown> = {
        // No ORDER_CONTEXT value enum exists; 'trade' denotes the open-order
        // screen (the close screen would be 'close').
        [PERPS_EVENT_PROPERTY.ORDER_CONTEXT]: 'trade',
        [PERPS_EVENT_PROPERTY.ACTION]: consideredTradeAction,
        [PERPS_EVENT_PROPERTY.ORDER_SIZE]: orderSize,
        [PERPS_EVENT_PROPERTY.INPUT_METHOD]: inputMethodRef.current,
        [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
        [PERPS_EVENT_PROPERTY.DIRECTION]:
          orderForm.direction === 'long'
            ? PERPS_EVENT_VALUE.DIRECTION.LONG
            : PERPS_EVENT_VALUE.DIRECTION.SHORT,
        [PERPS_EVENT_PROPERTY.ORDER_TYPE]: orderForm.type,
        [PERPS_EVENT_PROPERTY.ORDER_HAS_TP]: Boolean(orderForm.takeProfitPrice),
        [PERPS_EVENT_PROPERTY.ORDER_HAS_SL]: Boolean(orderForm.stopLossPrice),
        [PERPS_EVENT_PROPERTY.LEVERAGE]: orderForm.leverage,
        [PERPS_EVENT_PROPERTY.TRADE_WITH_TOKEN]: hasCustomTokenSelected,
        [PERPS_ANALYTICS_SIZE_UNIT]: readShownSizeUnit(),
      };
      if (hasCustomTokenSelected && payToken) {
        consideredProps[PERPS_EVENT_PROPERTY.FROM_TOKEN] = payToken.symbol;
        consideredProps[PERPS_EVENT_PROPERTY.FROM_CHAIN] = payTokenChainId;
      }
      track(MetaMetricsEvents.PERPS_TRANSACTION_CONSIDERED, consideredProps);
    }, 1000);

    return () => clearTimeout(timeoutId);
  }, [
    orderForm.amount,
    orderForm.asset,
    orderForm.direction,
    orderForm.type,
    orderForm.leverage,
    orderForm.takeProfitPrice,
    orderForm.stopLossPrice,
    consideredTradeAction,
    hasCustomTokenSelected,
    payToken,
    payTokenChainId,
    readShownSizeUnit,
    track,
  ]);

  // Emit "trade quote received" when a pay-with-token relay quote
  // request completes. Loading transitions provide real latency; cached quotes
  // that are already settled emit once with zero latency instead of being
  // skipped because no loading start was observed.
  const payQuoteStartRef = useRef<number | null>(null);
  const lastEmittedPayQuoteKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hasCustomTokenSelected) {
      payQuoteStartRef.current = null;
      lastEmittedPayQuoteKeyRef.current = null;
      return;
    }

    if (isPayTotalsLoading) {
      // Start timing on the first observation of an in-flight quote — this
      // covers both a fresh false→true transition and a quote already loading
      // when this effect first runs (custom token pre-selected), so a
      // completing quote is never missed for lack of a recorded start.
      // Explicit check: React Compiler cannot lower `??=`, which would skip
      // this whole component.
      if (payQuoteStartRef.current === null) {
        payQuoteStartRef.current = Date.now();
      }
      return;
    }

    const blockingNoQuoteAlert = noQuotesAlerts.find((a) => a.isBlocking);
    const succeeded = Boolean(payTotals) && !blockingNoQuoteAlert;

    if (!payTotals && !blockingNoQuoteAlert) {
      payQuoteStartRef.current = null;
      return;
    }

    // Include the amount and pay-token identity so a retry after changing them
    // is a distinct attempt, not deduped against the previous one — a failed
    // quote carries no payTotals, so without these a repeated failure with the
    // same blocking alert would be silently undercounted.
    const quoteKey = JSON.stringify({
      asset: orderForm.asset,
      amount: orderForm.amount,
      payToken: payToken
        ? `${payToken.symbol ?? ''}:${payTokenChainId ?? ''}`
        : null,
      payTotals,
      errorKey: blockingNoQuoteAlert?.key,
      errorMessage: blockingNoQuoteAlert?.message,
    });

    if (lastEmittedPayQuoteKeyRef.current === quoteKey) {
      payQuoteStartRef.current = null;
      return;
    }

    const latencyMs =
      payQuoteStartRef.current === null
        ? 0
        : Date.now() - payQuoteStartRef.current;
    payQuoteStartRef.current = null;
    lastEmittedPayQuoteKeyRef.current = quoteKey;

    const quoteProps: Record<string, unknown> = {
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.STATUS]: succeeded
        ? PERPS_EVENT_VALUE.STATUS.SUCCESS
        : PERPS_EVENT_VALUE.STATUS.FAILED,
      [PERPS_EVENT_PROPERTY.QUOTE_LATENCY_MS]: latencyMs,
    };
    if (!succeeded && blockingNoQuoteAlert) {
      if (typeof blockingNoQuoteAlert.message === 'string') {
        quoteProps[PERPS_EVENT_PROPERTY.ERROR_MESSAGE] =
          blockingNoQuoteAlert.message;
      }
      if (blockingNoQuoteAlert.key) {
        quoteProps[PERPS_EVENT_PROPERTY.ERROR_REASON] =
          blockingNoQuoteAlert.key;
      }
    }
    track(MetaMetricsEvents.PERPS_TRADE_QUOTE_RECEIVED, quoteProps);
  }, [
    isPayTotalsLoading,
    hasCustomTokenSelected,
    payTotals,
    noQuotesAlerts,
    orderForm.asset,
    orderForm.amount,
    payToken,
    payTokenChainId,
    track,
  ]);

  // Snapshot of the abandon-order props, refreshed each render so the
  // focus-effect cleanup emits the latest form state when the user leaves.
  const abandonProps = {
    [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
      PERPS_EVENT_VALUE.INTERACTION_TYPE.TAP,
    [PERPS_EVENT_PROPERTY.ACTION]: PERPS_EVENT_VALUE.ACTION.ABANDON_ORDER,
    [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
    [PERPS_EVENT_PROPERTY.DIRECTION]:
      orderForm.direction === 'long'
        ? PERPS_EVENT_VALUE.DIRECTION.LONG
        : PERPS_EVENT_VALUE.DIRECTION.SHORT,
    [PERPS_EVENT_PROPERTY.ORDER_SIZE]: parseFloat(orderForm.amount || '0'),
    [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: orderForm.leverage,
  };
  useLayoutEffect(() => {
    latestAbandonPropsRef.current = abandonProps;
  });

  // emit abandon_order on a real exit (back swipe, hardware back,
  // programmatic dismissal) AND on a genuine tab switch away, but never when a
  // child route is pushed (TP/SL screen, cross-margin modal, payment-token
  // selector) or after placement (hasPlacedOrderRef).
  const getAbandonProperties = useCallback(
    () => latestAbandonPropsRef.current,
    [],
  );
  usePerpsAbandonOrderTracking({
    getAbandonProperties,
    hasCommittedRef: hasPlacedOrderRef,
    onExit: retireSubmissionAttempts,
  });

  // Order execution hook. Shows standard "Order submitted" toast for all order flows.
  // Execution failures surface through the `onError` toast after we leave the
  // form — market details by default, or the presenting screen when
  // `stayOnCurrentScreen` is set.
  const { placeOrder: executeOrder, isPlacing: isPlacingOrder } =
    usePerpsOrderExecution({
      onSuccess: (_position, result) => {
        const orderId = getCopyTradeOid(orderForm.type, result);
        const prompt = perpsPostTradePromptRef.current;
        const shared = completePerpsPostTradeShare(
          perpsShareSessionIdRef.current,
          {
            orderId,
            entryPrice: result?.averagePrice,
            filledSize: result?.filledSize,
          },
        );
        if (orderId && prompt?.kind === 'share_sheet') {
          incrementShareSheetCount(
            prompt.countKey.address,
            prompt.countKey.product,
          );
        }
        if (orderId && prompt?.kind === 'claim_sheet') {
          markClaimSheetSeen('perps');
        }
        if (!shared) {
          const confirmedToast = PerpsToastOptions.orderManagement[
            getOrderManagementToastKey(orderForm.type)
          ].confirmed(orderForm.direction, positionSize, orderForm.asset);
          showToast(
            orderId && prompt?.kind === 'post_to_feed_toast'
              ? {
                  ...confirmedToast,
                  // Link variant renders in the toast's trailing slot, on the right.
                  closeButtonOptions: {
                    variant: ButtonVariants.Link,
                    label: strings(
                      'social_leaderboard.post_trade_share.post_to_feed',
                    ),
                    onPress: () => {
                      const shareId = `share:${orderId}`;
                      ToastService.toastRef?.current?.closeToast();
                      trackPostToFeedToast({
                        composerEntry:
                          SocialEvent.ComposerEntry.POST_TRADE_PERPS,
                        source: shareAnalyticsSource,
                        tradeType: SocialEvent.Trade.PERPS,
                        shareId,
                        orderId,
                      });
                      openPostTradeComposer(
                        buildPerpsPostTradeComposerParams({
                          orderId,
                          preview: buildPerpsPostTradePreview({
                            asset: orderForm.asset,
                            direction: orderForm.direction,
                            leverage: orderForm.leverage,
                            amountUsd: orderForm.amount,
                            entryPrice: result?.averagePrice,
                            filledSize: result?.filledSize,
                          }),
                          analyticsSource: shareAnalyticsSource,
                          postTrigger: SocialEvent.PostTrigger.FILL_TOAST,
                          shareId,
                        }),
                      );
                    },
                  },
                }
              : confirmedToast,
          );
        }
        postCopyTradeIntent(
          () =>
            buildPerpsCopyTradeIntent({
              copyTradeOrigin,
              asset: orderForm.asset,
              orderType: orderForm.type,
              result,
              address: getSelectedAccountByScope('eip155:1')?.address,
              activeProvider: activePerpsProvider,
            }),
          { surface: 'trader_feed', source: 'PerpsOrderView' },
        );
        if (route.params?.isCopyTrade === true || copyTradeOrigin) {
          const amountUsd = Number.parseFloat(orderForm.amount);
          trackSocialInteraction(
            buildCopyTradeSubmittedProperties({
              source,
              asset: orderForm.asset,
              direction: orderForm.direction,
              ...(Number.isFinite(amountUsd) ? { amountUsd } : {}),
              ...(orderId ? { orderId } : {}),
              ...(copyTradeOrigin ? { postId: copyTradeOrigin.commentId } : {}),
              ...(copyTradeOrigin?.authorId
                ? { authorTraderId: copyTradeOrigin.authorId }
                : {}),
              metamaskFeeUsd: feeResults.metamaskFee,
            }),
          );
        }
      },
      onError: (error) => {
        // Error is already captured in usePerpsOrderExecution hook
        // No need to capture again here to avoid duplicate Sentry reports
        const shared = failPerpsPostTradeShare(perpsShareSessionIdRef.current);
        if (!shared) {
          showToast(
            PerpsToastOptions.orderManagement[
              getOrderManagementToastKey(orderForm.type)
            ].creationFailed(error),
          );
        }
      },
    });

  // Memoize liquidation price params to prevent infinite recalculation
  const liquidationPriceParams = useMemo(
    () => ({
      entryPrice: effectivePrice,
      leverage: orderForm.leverage,
      direction: orderForm.direction,
      asset: orderForm.asset,
    }),
    [effectivePrice, orderForm.leverage, orderForm.direction, orderForm.asset],
  );

  // Real-time liquidation price calculation
  const { liquidationPrice, isCalculating: isCalculatingLiquidationPrice } =
    usePerpsLiquidationPrice(liquidationPriceParams);

  // Minimum order amount (in USD notional) for the current asset/network
  const { minimumOrderAmount } = useMinimumOrderAmount({
    asset: orderForm.asset,
  });

  /**
   * Calculate TP/SL display text with RoE percentages
   * Converts take profit and stop loss prices to RoE (Return on Equity) percentages
   *
   * @returns Formatted string like "TP 10%, SL 5%" or "TP off, SL off"
   *
   * For TP: Shows the RoE percentage gain at the take profit price
   * For SL: Shows the RoE percentage loss at the stop loss price
   */
  const tpSlDisplayText = useMemo(() => {
    const price = parseFloat(currentPrice?.price || '0');
    let tpDisplay = strings('perps.order.off');
    let slDisplay = strings('perps.order.off');

    // Calculate proper entry price based on order type
    const entryPrice =
      orderForm.type === 'limit' && orderForm.limitPrice
        ? parseFloat(orderForm.limitPrice)
        : price; // fallback to current price for market orders or when no limit price set

    if (orderForm.takeProfitPrice && price > 0 && orderForm.leverage) {
      const tpRoE = calculateRoEForPrice(orderForm.takeProfitPrice, true, {
        currentPrice: price,
        direction: orderForm.direction,
        leverage: orderForm.leverage,
        entryPrice,
      });
      const absRoE = Math.abs(parseFloat(tpRoE || '0'));
      tpDisplay =
        absRoE > 0
          ? `${absRoE.toFixed(0)}%`
          : formatPerpsFiat(orderForm.takeProfitPrice, {
              ranges: PRICE_RANGES_UNIVERSAL,
            });
    }

    if (orderForm.stopLossPrice && price > 0 && orderForm.leverage) {
      const slRoE = calculateRoEForPrice(orderForm.stopLossPrice, false, {
        currentPrice: price,
        direction: orderForm.direction,
        leverage: orderForm.leverage,
        entryPrice,
      });
      const absRoE = Math.abs(parseFloat(slRoE || '0'));
      slDisplay =
        absRoE > 0
          ? `${absRoE.toFixed(0)}%`
          : formatPerpsFiat(orderForm.stopLossPrice, {
              ranges: PRICE_RANGES_UNIVERSAL,
            });
    }

    return `${strings('perps.order.tp')} ${tpDisplay}, ${strings(
      'perps.order.sl',
    )} ${slDisplay}`;
  }, [
    currentPrice?.price,
    orderForm.takeProfitPrice,
    orderForm.stopLossPrice,
    orderForm.leverage,
    orderForm.direction,
    orderForm.type,
    orderForm.limitPrice,
  ]);

  // Get existing position leverage for validation (protocol constraint)
  // Note: This is the same value used for initial form state, but needed here for validation
  const existingPositionLeverageForValidation =
    currentMarketPosition?.leverage?.value;

  // Order validation using new hook
  const orderValidation = usePerpsOrderValidation({
    orderForm,
    positionSize,
    assetPrice: assetData.price,
    spendableBalance,
    marginRequired: marginRequired || '0',
    existingPositionLeverage: existingPositionLeverageForValidation,
    skipValidation:
      isInputFocused || isLimitPriceFocused || isAvailableToTradeLoading,
    originalUsdAmount: orderForm.amount,
    maxLeverage: maxLeverage ?? undefined,
    szDecimals: szDecimals ?? undefined,
  });

  // Filter out specific validation error(s) from display (similar to ClosePositionView pattern)
  // Hide the "Size must be a positive number" message from the error list
  const filteredErrors = useMemo(() => {
    const sizePositiveMsg = strings(
      'perps.errors.orderValidation.sizePositive',
    );
    return orderValidation.errors.filter((err) => err !== sizePositiveMsg);
  }, [orderValidation.errors]);

  const { insufficientBalanceErrors } = orderValidation;
  const hasInsufficientFundsError =
    hasInsufficientPayTokenBalance || insufficientBalanceErrors.length > 0;

  // The "Insufficient funds to cover the trade" banner already states this
  // condition, so the matching pay-token alert must not repeat it. The alert
  // still blocks submission through `hasBlockingPayAlerts`.
  const displayedPayAlertMessage =
    hasInsufficientFundsError &&
    blockingPayAlerts[0]?.key === AlertKeys.InsufficientPayTokenBalance
      ? undefined
      : blockingPayAlertMessage;

  // The banner above already states the insufficient-funds condition, so drop
  // only those messages here — any other blocking error stays visible.
  const footerErrors = useMemo(() => {
    if (insufficientBalanceErrors.length === 0) {
      return liquidityError
        ? [...filteredErrors, liquidityError]
        : filteredErrors;
    }
    const covered = new Set(insufficientBalanceErrors);
    const errors = filteredErrors.filter((error) => !covered.has(error));
    return liquidityError ? [...errors, liquidityError] : errors;
  }, [filteredErrors, insufficientBalanceErrors, liquidityError]);

  // Handlers
  const handleTPSLPress = useCallback(() => {
    if (orderForm.type === 'limit' && !orderForm.limitPrice) {
      // We need to set a limit price for limit orders before TP/SL can be set
      showToast(PerpsToastOptions.formValidation.orderForm.limitPriceRequired);
      return;
    }

    navigation.navigate(Routes.PERPS.TPSL, {
      asset: orderForm.asset,
      currentPrice: assetData.price,
      direction: orderForm.direction,
      leverage: orderForm.leverage,
      orderType: orderForm.type,
      limitPrice: orderForm.limitPrice,
      initialTakeProfitPrice: orderForm.takeProfitPrice,
      initialStopLossPrice: orderForm.stopLossPrice,
      amount: orderForm.amount,
      szDecimals: szDecimals ?? undefined,
      onConfirm: async (
        _position?: Position,
        takeProfitPrice?: string,
        stopLossPrice?: string,
      ) => {
        // Order flow: no position; just persist TP/SL in form state
        const tpToSet = takeProfitPrice || undefined;
        const slToSet = stopLossPrice || undefined;

        setTakeProfitPrice(tpToSet);
        setStopLossPrice(slToSet);
      },
    });
  }, [
    PerpsToastOptions.formValidation.orderForm.limitPriceRequired,
    orderForm.limitPrice,
    orderForm.type,
    orderForm.asset,
    orderForm.direction,
    orderForm.leverage,
    orderForm.takeProfitPrice,
    orderForm.stopLossPrice,
    orderForm.amount,
    assetData.price,
    showToast,
    navigation,
    setTakeProfitPrice,
    setStopLossPrice,
    szDecimals,
  ]);

  const handleAmountPress = () => {
    setIsLimitPriceFocused(false);
    setIsInputFocused(true);
  };

  const handleKeypadChange = useCallback(
    ({
      value,
      isAssetAmount,
    }: {
      value: string;
      valueAsNumber: number;
      isAssetAmount?: boolean;
    }) => {
      inputMethodRef.current = 'keypad';
      // A saved coin unit shown in USD (no price yet) must stay in USD for the
      // rest of this keypad session. Coin entries set isAssetAmount.
      if (
        !isAssetAmount &&
        useBottomSheetRef.current &&
        sizeDenominationRef.current === 'asset'
      ) {
        holdUsdSizeEditRef.current = true;
      }
      // The digit cap applies to what the user typed. A coin entry is already
      // capped, then converted to USD — that USD string can be longer than
      // the cap (1 cheap coin is a long decimal) and must still commit.
      if (!isAssetAmount) {
        const digitCount = (value.match(/\d/g) || []).length;
        if (digitCount > MAX_PERPS_INPUT_DIGITS) {
          return;
        }
      }
      commitAmount(value || '0');
    },
    [commitAmount],
  );

  const handlePercentagePress = (percentage: number) => {
    inputMethodRef.current = 'percentage';
    // See commitAmount above: clear a possibly-stuck dragging flag so this
    // committed value renders immediately instead of being shadowed by a
    // stale liveDragAmount from a previously cancelled slider gesture.
    setIsDraggingSlider(false);
    handlePercentageAmount(percentage);
  };

  const handleMaxPress = () => {
    inputMethodRef.current = 'max';
    setIsDraggingSlider(false);
    handleMaxAmount();
  };

  const handleDonePress = () => {
    setIsInputFocused(false);
  };

  const handleTradeSheetLimitPricePress = useCallback(() => {
    fireImpact(ImpactMoment.SecondaryCTA);
    setIsInputFocused(false);
    setIsLimitPriceFocused(true);
    tradeSheetLimitPriceInputMethodRef.current = null;
  }, [fireImpact]);

  const handleTradeSheetLimitPriceChange = useCallback(
    ({ value }: { value: string; valueAsNumber: number }) => {
      const digitCount = (value.match(/\d/g) || []).length;
      if (digitCount <= MAX_PERPS_INPUT_DIGITS) {
        setLimitPrice(value || undefined);
        tradeSheetLimitPriceInputMethodRef.current =
          PERPS_EVENT_VALUE.INPUT_METHOD.KEYBOARD;
      }
    },
    [setLimitPrice],
  );

  const handleTradeSheetLimitPricePreset = useCallback(
    (preset: 'mid' | 'book' | 'percentage-1' | 'percentage-2') => {
      const parsedLimitPrice = Number.parseFloat(orderForm.limitPrice ?? '');
      const marketPrice = assetData.price;
      const basePrice =
        Number.isFinite(parsedLimitPrice) && parsedLimitPrice > 0
          ? parsedLimitPrice
          : marketPrice;
      let nextPrice =
        preset === 'book'
          ? Number.parseFloat(
              (orderForm.direction === 'long'
                ? currentTopOfBook?.bestBid
                : currentTopOfBook?.bestAsk) ||
                currentPrice?.price ||
                '',
            )
          : marketPrice;

      if (preset === 'percentage-1' || preset === 'percentage-2') {
        const percentage = preset === 'percentage-1' ? 1 : 2;
        const multiplier =
          orderForm.direction === 'long'
            ? 1 - percentage / 100
            : 1 + percentage / 100;
        nextPrice = new BigNumber(basePrice)
          .multipliedBy(multiplier)
          .toNumber();
      }

      if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
        return;
      }

      setLimitPrice(
        formatWithSignificantDigits(
          nextPrice,
          DECIMAL_PRECISION_CONFIG.MaxSignificantFigures,
        ).value.toString(),
      );
      tradeSheetLimitPriceInputMethodRef.current =
        preset === 'percentage-1' || preset === 'percentage-2'
          ? PERPS_EVENT_VALUE.INPUT_METHOD.PERCENTAGE_BUTTON
          : PERPS_EVENT_VALUE.INPUT_METHOD.PRESET;
    },
    [
      assetData.price,
      currentTopOfBook?.bestAsk,
      currentTopOfBook?.bestBid,
      currentPrice?.price,
      orderForm.direction,
      orderForm.limitPrice,
      setLimitPrice,
    ],
  );

  const handleTradeSheetLimitPriceDone = useCallback(() => {
    fireImpact(ImpactMoment.SecondaryCTA);
    const inputMethod = tradeSheetLimitPriceInputMethodRef.current;
    if (inputMethod) {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          // eslint-disable-next-line @typescript-eslint/no-deprecated -- Keep parity with the existing limit-price analytics contract.
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SETTING_CHANGED, // NOSONAR
        [PERPS_EVENT_PROPERTY.SETTING_TYPE]: 'limit_price',
        [PERPS_EVENT_PROPERTY.INPUT_METHOD]: inputMethod,
        [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
        [PERPS_EVENT_PROPERTY.DIRECTION]: orderForm.direction,
      });
      tradeSheetLimitPriceInputMethodRef.current = null;
    }
    setIsLimitPriceFocused(false);
  }, [orderForm.asset, orderForm.direction, fireImpact, track]);

  // The sheet only offers market and limit, so the header control swaps
  // between them on tap rather than opening a second bottom sheet.
  const handleTradeSheetOrderTypeToggle = useCallback(() => {
    const nextType = orderForm.type === 'limit' ? 'market' : 'limit';

    fireImpact(ImpactMoment.TabChange);

    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.ORDER_TYPE_SELECTED,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.DIRECTION]:
        orderForm.direction === 'long'
          ? PERPS_EVENT_VALUE.DIRECTION.LONG
          : PERPS_EVENT_VALUE.DIRECTION.SHORT,
      [PERPS_EVENT_PROPERTY.ORDER_TYPE]:
        nextType === 'limit'
          ? PERPS_EVENT_VALUE.ORDER_TYPE.LIMIT
          : PERPS_EVENT_VALUE.ORDER_TYPE.MARKET,
    });

    setOrderType(nextType);
    if (nextType === 'market') {
      setLimitPrice(undefined);
      setIsLimitPriceFocused(false);
      return;
    }
    // Switching to market clears the price, so limit always needs one.
    tradeSheetLimitPriceInputMethodRef.current = null;
    setIsInputFocused(false);
    setIsLimitPriceFocused(true);
  }, [
    orderForm.asset,
    orderForm.direction,
    orderForm.type,
    fireImpact,
    setLimitPrice,
    setOrderType,
    track,
  ]);

  // Clamp amount to the maximum allowed once the keypad/input is dismissed.
  // maxPossibleAmount from context respects selected token amount in USD when paying with custom token.
  // Only clamp on the focused -> unfocused transition: re-clamping on every
  // WebSocket update would overwrite the user's input.
  // Note: this intentionally does not use `useEffectEvent`. This component is
  // wrapped in `React.memo`, and the React Native renderer only refreshes
  // effect-event callbacks for plain function components, so the callback kept
  // the mount-time closure (amount and max = 0 before the account loaded) and
  // reset any typed amount to 0 on keypad Done.
  const wasInputFocusedRef = useRef(isInputFocused);
  useEffect(() => {
    const didCloseInput = wasInputFocusedRef.current && !isInputFocused;
    wasInputFocusedRef.current = isInputFocused;
    // Only clamp if input was from keypad (not from percentage/slider/max)
    // This prevents overwriting intentional user selections from other input methods
    if (!didCloseInput || inputMethodRef.current !== 'keypad') {
      return;
    }
    const currentAmount = parseFloat(orderForm.amount || '0');

    // If user-entered amount exceeds the max purchasable with current balance/leverage,
    // snap it down to the maximum once input is closed.
    if (currentAmount > maxPossibleAmount) {
      commitAmount(String(maxPossibleAmount));
    }
  }, [isInputFocused, orderForm.amount, maxPossibleAmount, commitAmount]);

  const { handleDepositConfirm } = usePerpsOrderDepositTracking();

  const { onConfirm: onDepositConfirm } = useTransactionConfirm();
  const validateOrderNow = orderValidation.validateNow;
  const navigateToMarketAfterOrder = useCallback(() => {
    if (stayOnCurrentScreen) {
      // A pay-token deposit already dismissed back to the presenting screen.
      // Funds arriving later re-enter via `handlePlaceOrder(true)` so the
      // order still places; do not goBack again or the feed (or whatever is
      // now on top) gets popped.
      if (hasDismissedAfterSubmitRef.current) {
        return;
      }
      hasDismissedAfterSubmitRef.current = true;
      navigation.goBack();
      return;
    }
    navigation.navigate(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: navigationMarketData ?? {
          symbol: orderForm.asset,
          name: orderForm.asset,
        },
        monitoringIntent: {
          asset: orderForm.asset,
          monitorOrders: true,
          monitorPositions: true,
        },
      },
      pop: true,
    });
  }, [navigation, navigationMarketData, orderForm.asset, stayOnCurrentScreen]);

  const submissionInputKey = JSON.stringify({
    orderForm,
    payTokenIdentity,
    hasCustomTokenSelected,
  });
  const submissionInputKeyRef = useRef(submissionInputKey);
  submissionInputKeyRef.current = submissionInputKey;
  // The post-deposit re-entry calls handlePlaceOrder again; a callback cannot
  // reference itself under React Compiler, so it goes through this ref.
  const handlePlaceOrderRef = useRef<PlaceOrderHandler | null>(null);

  // Track the Place Order button press for ALL users on the real tap —
  // emitted BEFORE the deposit/direct branching so deposit-path taps are
  // captured too. The active A/B assignment (e.g. button color) is
  // auto-injected onto this PERPS_UI_INTERACTION event via enrichWithABTests().
  const trackPlaceOrderTap = useCallback(() => {
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.TAP,
      [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
        PERPS_EVENT_VALUE.BUTTON_CLICKED.PLACE_ORDER,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.DIRECTION]:
        orderForm.direction === 'long'
          ? PERPS_EVENT_VALUE.DIRECTION.LONG
          : PERPS_EVENT_VALUE.DIRECTION.SHORT,
      [PERPS_ANALYTICS_SIZE_UNIT]: readShownSizeUnit(),
    });
  }, [track, orderForm.asset, orderForm.direction, readShownSizeUnit]);

  // A user-initiated submit no longer owns the action once the user has
  // left: sheet close, unmount, or a real exit that keeps this view
  // mounted. The committed post-deposit re-entry keeps running so a
  // confirmed deposit still produces its order.
  const createAttemptRetiredCheck = useCallback((forceTrade: boolean) => {
    const attemptGeneration = submissionGenerationRef.current;
    return () =>
      !forceTrade &&
      (isDismissedRef.current ||
        submissionGenerationRef.current !== attemptGeneration);
  }, []);

  const checkAccountSupportBeforeSubmit = useCallback(
    async (
      forceTrade: boolean,
      isAttemptRetired: () => boolean,
    ): Promise<'continue' | 'accountUnsupported' | 'abort'> => {
      const inputKeyAtTap = submissionInputKeyRef.current;
      // Cover this await with the submit lock. The validating path sets the
      // same lock only after this read, so a second tap in the same turn
      // would otherwise start a parallel placement.
      isSubmittingRef.current = true;
      const accountSupport = await checkAccountSupport(orderProviderId).finally(
        () => {
          isSubmittingRef.current = false;
        },
      );
      // The post-deposit re-entry runs after this view unmounts, so an
      // unmounted support read is not a reason to drop it. A changed
      // account context still is.
      if (isAttemptRetired()) {
        return 'abort';
      }
      if (accountSupport === 'unsupported') {
        return 'accountUnsupported';
      }
      if (
        accountSupport === 'stale' ||
        (accountSupport === 'unmounted' && !forceTrade)
      ) {
        return 'abort';
      }
      // Inputs edited during the check describe an order the user has not
      // submitted yet. Otherwise continue on the latest render so blockers,
      // validation and price reflect the state after the wait.
      if (submissionInputKeyRef.current !== inputKeyAtTap) {
        return 'abort';
      }
      return 'continue';
    },
    [checkAccountSupport, orderProviderId],
  );

  /** Shows a toast and returns true when liquidity or slippage blocks the order. */
  const showPreSubmitBlocker = useCallback((): boolean => {
    if (liquidityError) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          liquidityError,
        ),
      );
      return true;
    }

    // Bail out before the pay-with-any-token deposit branch so an
    // excessive-slippage order never starts a deposit/signature flow.
    if (!exceedsMaxSlippage || typeof estimatedSlippageBps !== 'number') {
      return false;
    }
    const estPct = bpsToPercent(estimatedSlippageBps);
    const maxPct = bpsToPercent(maxSlippageBps);
    // The Trade sheet deliberately has no slippage control, so its copy
    // must not tell the user to raise a cap they cannot reach; reducing
    // the order size is the only remedy there.
    showToast(
      PerpsToastOptions.formValidation.orderForm.validationError(
        strings(
          useBottomSheet
            ? 'perps.slippage.exceeds_max_reduce_size'
            : 'perps.slippage.exceeds_max',
          {
            est: estPct.toFixed(2),
            max: maxPct.toFixed(2),
          },
        ),
      ),
    );
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_LIMIT_BLOCKED_ORDER,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: maxPct,
      [PERPS_EVENT_PROPERTY.ESTIMATED_SLIPPAGE_PCT]: estPct,
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]: maxSlippageSource,
    });
    return true;
  }, [
    liquidityError,
    exceedsMaxSlippage,
    estimatedSlippageBps,
    maxSlippageBps,
    maxSlippageSource,
    useBottomSheet,
    orderForm.asset,
    showToast,
    PerpsToastOptions.formValidation.orderForm,
    track,
  ]);

  /** Resolves to undefined when the attempt was retired during validation. */
  const resolveSubmissionValidation = useCallback(
    async (
      isAttemptRetired: () => boolean,
    ): Promise<Pick<ValidationAttempt, 'isValid' | 'errors'> | undefined> => {
      if (!orderValidation.isValidating) {
        return {
          isValid: orderValidation.isValid,
          errors: orderValidation.errors,
        };
      }
      isSubmittingRef.current = true;
      // Promise `finally` instead of a `finally` block: React Compiler does
      // not handle try/finally, which kept this whole view uncompiled.
      const validationAttempt = await validateOrderNow().finally(() => {
        isSubmittingRef.current = false;
      });
      // Only a user-initiated submit is abandoned with the sheet. The
      // post-deposit re-entry (`forceTrade`) runs by design after the user
      // has left — the deposit branch itself navigates away once the
      // confirmation resolves — and the confirmed deposit is a commitment
      // that must still produce the order.
      if (isAttemptRetired()) {
        return undefined;
      }
      return validationAttempt;
    },
    [
      orderValidation.isValidating,
      orderValidation.isValid,
      orderValidation.errors,
      validateOrderNow,
    ],
  );

  const reportValidationFailure = useCallback(
    (errors: string[]) => {
      const firstError = errors[0] || strings('perps.order.validation.error');
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(firstError),
      );
      track(MetaMetricsEvents.PERPS_ERROR, {
        [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
          PERPS_EVENT_VALUE.ERROR_TYPE.VALIDATION,
        [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: firstError,
        [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
          PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
      });
    },
    [showToast, PerpsToastOptions.formValidation.orderForm, track],
  );

  const navigateAfterDepositConfirmed = useCallback(() => {
    if (fromTokenDetails) {
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [
            {
              name: Routes.PERPS.MARKET_DETAILS,
              params: {
                market: navigationMarketData ?? {
                  symbol: orderForm.asset,
                  name: orderForm.asset,
                },
                monitoringIntent: {
                  asset: orderForm.asset,
                  monitorOrders: true,
                  monitorPositions: true,
                },
              },
            },
          ],
        }),
      );
      return;
    }
    if (stayOnCurrentScreen) {
      hasDismissedAfterSubmitRef.current = true;
    }
    navigation.goBack();
  }, [
    fromTokenDetails,
    navigation,
    navigationMarketData,
    orderForm.asset,
    stayOnCurrentScreen,
  ]);

  // Deposit first; `placeOrderAfterDeposit` places the order once funds arrive.
  const confirmDepositBeforeOrder = useCallback(
    async (placeOrderAfterDeposit: () => void) => {
      if (marginRequired === undefined || marginRequired === null) {
        return;
      }

      if (!activeTransactionMeta) {
        DevLogger.log('No active transaction to confirm');
        return;
      }

      // Show deposit toast and set up tracking before confirming
      handleDepositConfirm(
        activeTransactionMeta,
        placeOrderAfterDeposit,
        marginRequired,
      );
      // useTransactionConfirm swallows confirm errors and reports them via
      // onError, so capture failure explicitly instead of assuming success.
      // Hold the deposit lock across the await so a second tap cannot start
      // a parallel deposit confirmation.
      isConfirmingDepositRef.current = true;
      let depositConfirmError: unknown;
      await onDepositConfirm({
        onError: (error) => {
          depositConfirmError = error;
        },
      }).finally(() => {
        isConfirmingDepositRef.current = false;
      });
      if (depositConfirmError) {
        // A cancelled/failed deposit confirmation is not a commitment: keep
        // abandon tracking armed and stay on the screen so the user can retry
        // (leaving later then correctly counts as an abandon).
        return;
      }
      if (hasPlacedOrderAfterDepositRef.current) {
        // The deposit confirmed while this await was still pending and the
        // tracker already re-entered `handlePlaceOrder(true)`, which placed
        // the order and navigated away; a second navigation here would pop
        // the market screen it just landed on.
        return;
      }
      // Deposit confirmed: the order is placed once funds arrive, so leaving
      // now is a real commitment, not an abandoned order.
      hasPlacedOrderRef.current = true;
      // The credit can take up to 90 s to arrive, so the re-entry that
      // places the order runs long after this screen is gone; record the
      // departure here so that re-entry skips its navigation (see
      // `placeOrderDirectly`).
      hasLeftAfterDepositRef.current = true;
      if (isClosedByUserRef.current) {
        // The user closed the sheet (before or during the confirmation), so
        // `handleTradeSheetClose` has navigated; a second `goBack` here
        // would pop whatever screen is now on top. `isDismissedRef` is not
        // used here because the unmount caused by this confirm deleting the
        // approval also sets it, and that user still needs to leave.
        return;
      }
      navigateAfterDepositConfirmed();
    },
    [
      marginRequired,
      activeTransactionMeta,
      handleDepositConfirm,
      onDepositConfirm,
      navigateAfterDepositConfirmed,
    ],
  );

  /** Returns true when an existing cross-margin position blocks the order. */
  const blockCrossMarginOrder = useCallback((): boolean => {
    // While cross margin is off, an existing cross position cannot be traded.
    if (
      isCrossMarginEnabled ||
      currentMarketPosition?.leverage?.type !== 'cross'
    ) {
      return false;
    }
    navigation.navigate(Routes.PERPS.MODALS.ROOT, {
      screen: Routes.PERPS.MODALS.CROSS_MARGIN_WARNING,
    });

    track(MetaMetricsEvents.PERPS_ERROR, {
      [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
        PERPS_EVENT_VALUE.ERROR_TYPE.VALIDATION,
      [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: 'Cross margin position detected',
      [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
        PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
      [PERPS_EVENT_PROPERTY.SCREEN_TYPE]: PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
    });
    return true;
  }, [isCrossMarginEnabled, currentMarketPosition, navigation, track]);

  // A Social V1 copy-trade that can return an order id shows the share sheet
  // instead of the submitted toast.
  const preparePostTradePrompt = useCallback(() => {
    perpsShareSessionIdRef.current = isProfileTradingActivityPrivate
      ? undefined
      : beginPerpsPostTradeShare({
          canShare: canShareCopyTrade(),
          copyTradeOrigin,
          orderType: orderForm.type,
          activeProvider: activePerpsProvider,
          asset: orderForm.asset,
          direction: orderForm.direction,
          leverage: orderForm.leverage,
          amountUsd: orderForm.amount,
          analyticsSource: shareAnalyticsSource,
        });
    const resolvedPerpsPostTradePrompt =
      !perpsShareSessionIdRef.current &&
      !isPerpsProModeActive &&
      canPromptPerpsPostTrade({
        orderType: orderForm.type,
        activeProvider: activePerpsProvider,
      })
        ? resolvePostTradePrompt('perps')
        : undefined;
    perpsPostTradePromptRef.current = isPerpsPostTradeShareEligible({
      amountUsd: orderForm.amount,
    })
      ? resolvedPerpsPostTradePrompt
      : undefined;
    const promptKind = perpsPostTradePromptRef.current?.kind;
    if (promptKind === 'share_sheet' || promptKind === 'claim_sheet') {
      perpsShareSessionIdRef.current = openPerpsPostTradeShareSession({
        asset: orderForm.asset,
        direction: orderForm.direction,
        leverage: orderForm.leverage,
        amountUsd: orderForm.amount,
        variant: promptKind === 'claim_sheet' ? 'create_profile' : 'share',
        analyticsSource: shareAnalyticsSource,
      });
    }
  }, [
    isProfileTradingActivityPrivate,
    canShareCopyTrade,
    copyTradeOrigin,
    orderForm.type,
    orderForm.asset,
    orderForm.direction,
    orderForm.leverage,
    orderForm.amount,
    activePerpsProvider,
    shareAnalyticsSource,
    isPerpsProModeActive,
    resolvePostTradePrompt,
  ]);

  // Only include TP/SL if they have valid, non-empty values.
  //
  // HYBRID APPROACH: Pass both USD amount (source of truth) and size (for backward compatibility)
  // The provider will:
  // 1. Validate price hasn't moved beyond maxSlippageBps
  // 2. Recalculate size with fresh price from usdAmount
  // 3. Use the recalculated size for order execution
  const buildOrderParams = useCallback(
    (): OrderParams =>
      buildPerpsOrderParams({
        asset: orderForm.asset,
        isBuy: orderForm.direction === 'long',
        size: positionSize,
        orderType: orderForm.type,
        effectivePrice,
        leverage: orderForm.leverage,
        usdAmount: orderForm.amount,
        maxSlippageBps,
        limitPrice: orderForm.limitPrice,
        takeProfitPrice: orderForm.takeProfitPrice,
        stopLossPrice: orderForm.stopLossPrice,
        providerId: orderProviderId,
        trackingData: buildPerpsOrderTrackingData({
          marginRequired,
          feeResults,
          marketPrice: assetData.price,
          inputMethod: inputMethodRef.current,
          orderType: orderForm.type,
          source,
          sourceSection,
          currentMarketPosition,
          direction: orderForm.direction,
          chartLibrary,
          vipTier,
          hasCustomTokenSelected,
          payToken: payToken && {
            symbol: payToken.symbol,
            chainId: payTokenChainId,
          },
          maxSlippageBps,
          maxSlippageSource,
          estimatedSlippageBps:
            typeof estimatedSlippageBps === 'number'
              ? estimatedSlippageBps
              : undefined,
        }),
      }),
    [
      orderForm.asset,
      orderForm.direction,
      orderForm.type,
      orderForm.leverage,
      orderForm.amount,
      orderForm.limitPrice,
      orderForm.takeProfitPrice,
      orderForm.stopLossPrice,
      orderProviderId,
      positionSize,
      effectivePrice,
      maxSlippageBps,
      marginRequired,
      feeResults,
      assetData.price,
      source,
      sourceSection,
      currentMarketPosition,
      chartLibrary,
      vipTier,
      hasCustomTokenSelected,
      payToken,
      payTokenChainId,
      maxSlippageSource,
      estimatedSlippageBps,
    ],
  );

  /** Resolves to whether the order itself succeeded; a TP/SL failure only toasts. */
  const executeOrderWithTPSL = useCallback(
    async (orderParams: OrderParams): Promise<boolean> => {
      // New positions and position flips set TP/SL separately after the order.
      const shouldHandleTPSLSeparately =
        (orderForm.takeProfitPrice || orderForm.stopLossPrice) &&
        ((!currentMarketPosition && orderForm.type === 'market') ||
          (currentMarketPosition &&
            willFlipPosition(currentMarketPosition, orderParams)));

      if (!shouldHandleTPSLSeparately) {
        const orderResult = await executeOrder(orderParams);
        return Boolean(orderResult?.success);
      }

      const orderWithoutTPSL = { ...orderParams };
      delete orderWithoutTPSL.takeProfitPrice;
      delete orderWithoutTPSL.stopLossPrice;

      const orderResult = await executeOrder(orderWithoutTPSL);
      if (!orderResult?.success) {
        return false;
      }

      const tpslResult = await updatePositionTPSL({
        symbol: orderForm.asset,
        takeProfitPrice: orderForm.takeProfitPrice,
        stopLossPrice: orderForm.stopLossPrice,
      });

      if (!tpslResult.success) {
        const errorMessage = translatePerpsError(tpslResult);
        showToast(
          PerpsToastOptions.positionManagement.tpsl.updateTPSLError(
            errorMessage,
          ),
        );
      }
      return true;
    },
    [
      orderForm.takeProfitPrice,
      orderForm.stopLossPrice,
      orderForm.type,
      orderForm.asset,
      currentMarketPosition,
      executeOrder,
      updatePositionTPSL,
      showToast,
      PerpsToastOptions.positionManagement.tpsl,
    ],
  );

  // Clear pending trade config after successful submission to prevent
  // stale TP/SL values from being restored on the next order form visit.
  // Size, TP/SL, and limit price reset; leverage and order type persist.
  const resetOrderFormAfterSubmit = useCallback(() => {
    Engine.context.PerpsController?.clearPendingTradeConfiguration(
      orderForm.asset,
    );
    updateOrderForm({
      amount: '',
      takeProfitPrice: undefined,
      stopLossPrice: undefined,
      limitPrice: undefined,
    });
    setLimitPrice(undefined);
  }, [orderForm.asset, updateOrderForm, setLimitPrice]);

  // Note: order_execution_latency_ms is intentionally not emitted
  // here — the terminal Perp transaction event is owned by the perps
  // controller, and the latency field lands with the @metamask/perps-controller
  // 9.2.2 bump (TrackingData.orderExecutionLatencyMs) in a follow-up PR.
  const placeOrderDirectly = useCallback(
    async (forceTrade: boolean) => {
      isSubmittingRef.current = true;
      // Promise `finally` instead of a `finally` block: React Compiler does
      // not handle try/finally, which kept this whole view uncompiled.
      const placeOrder = async () => {
        if (blockCrossMarginOrder()) {
          return;
        }

        // Navigate immediately BEFORE order execution (enhanced with monitoring parameters for data-driven tab selection)
        // Always monitor both orders and positions because:
        // - Market orders: Usually create positions immediately
        // - Limit orders: Usually stay pending BUT can fill immediately in volatile markets
        // Monitoring both ensures we route to the correct tab regardless of execution speed
        // Real placement is underway; leaving now is not an abandon.
        hasPlacedOrderRef.current = true;
        if (forceTrade) {
          hasPlacedOrderAfterDepositRef.current = true;
        }

        // Both the full-screen form and the Trade sheet leave as soon as the
        // order is submitted. Default is market details; `stayOnCurrentScreen`
        // dismisses back to the presenting screen.
        preparePostTradePrompt();
        if (perpsShareSessionIdRef.current && forceTrade) {
          // On the pay-with-token path the share sheet replaces the deposit
          // confirmation toast that is still visible, so it must go — the
          // share sheet is the submission feedback now. Outside a deposit
          // there is no toast to close, and the submitted-toast skip below
          // is the only change in feedback.
          ToastService.toastRef?.current?.closeToast();
        }
        // A deposit-path re-entry (`forceTrade`) that fires after the deposit
        // branch already left this screen (`hasLeftAfterDepositRef`) — or
        // after the user closed the Trade sheet mid-confirmation
        // (`isClosedByUserRef`, set only by `handleTradeSheetClose`, which
        // has already navigated away) — runs while the user is elsewhere, so
        // it must not pull them back to this order's market. Funds arriving
        // while the user is still here (neither has happened yet) keep the
        // usual navigation. `isDismissedRef` is deliberately not used here:
        // the unmount that a deposit confirmation itself triggers also sets
        // it while the user is still looking at the sheet.
        if (
          !(
            forceTrade &&
            (hasLeftAfterDepositRef.current || isClosedByUserRef.current)
          )
        ) {
          navigateToMarketAfterOrder();
        }

        const orderParams = buildOrderParams();

        if (!perpsShareSessionIdRef.current) {
          showToast(
            PerpsToastOptions.orderManagement[
              getOrderManagementToastKey(orderForm.type)
            ].submitted(orderForm.direction, positionSize, orderForm.asset),
          );
        }

        const orderSucceeded = await executeOrderWithTPSL(orderParams);
        if (!orderSucceeded) {
          failPerpsPostTradeShare(perpsShareSessionIdRef.current);
          return;
        }

        resetOrderFormAfterSubmit();
      };
      await placeOrder().finally(() => {
        isSubmittingRef.current = false;
      });
    },
    [
      blockCrossMarginOrder,
      preparePostTradePrompt,
      navigateToMarketAfterOrder,
      buildOrderParams,
      showToast,
      PerpsToastOptions.orderManagement,
      orderForm.type,
      orderForm.direction,
      orderForm.asset,
      positionSize,
      executeOrderWithTPSL,
      resetOrderFormAfterSubmit,
    ],
  );

  // Runs once the account support check has passed. An already-valid form
  // skips the validating-branch guard, so dismissal is read again on this
  // continuation, which is what can still submit after the support request
  // resolves. A committed post-deposit re-entry is not retired.
  const submitCheckedOrder = useCallback(
    async (
      forceTrade: boolean,
      isAttemptRetired: () => boolean,
      placeOrderAfterDeposit: () => void,
    ) => {
      if (isAttemptRetired() || showPreSubmitBlocker()) {
        return;
      }

      if (useBottomSheet && !forceTrade) {
        fireImpact(ImpactMoment.PrimaryCTA);
      }

      const validation = await resolveSubmissionValidation(isAttemptRetired);
      if (!validation) {
        return;
      }
      if (!validation.isValid) {
        reportValidationFailure(validation.errors);
        return;
      }

      const needsDeposit =
        isTradeWithAnyTokenEnabled &&
        depositAmount &&
        depositAmount.trim() !== '' &&
        activeTransactionMeta &&
        hasCustomTokenSelected;

      if (needsDeposit && !forceTrade) {
        await confirmDepositBeforeOrder(placeOrderAfterDeposit);
        return;
      }

      await placeOrderDirectly(forceTrade);
    },
    [
      showPreSubmitBlocker,
      useBottomSheet,
      fireImpact,
      resolveSubmissionValidation,
      reportValidationFailure,
      isTradeWithAnyTokenEnabled,
      depositAmount,
      activeTransactionMeta,
      hasCustomTokenSelected,
      confirmDepositBeforeOrder,
      placeOrderDirectly,
    ],
  );

  const handlePlaceOrder = useCallback<PlaceOrderHandler>(
    async (forceTrade = false, hasCheckedAccountSupport = false) => {
      if (
        isSubmittingRef.current ||
        (!forceTrade && isConfirmingDepositRef.current)
      ) {
        return;
      }

      // Guard against submitting a stale committed `orderForm.amount` while
      // `isDraggingSlider` is (or is stuck) true — e.g. a cancelled gesture
      // that never reached commitAmount (see handleSliderDragCancel above).
      // Flush the last live value and bail; `orderForm.amount` reflects it
      // on the next render, so the very next tap submits the right amount
      // instead of racing a same-tick submit against a state update.
      if (isDraggingSlider) {
        commitAmount(liveDragAmount);
        return;
      }

      const isAttemptRetired = createAttemptRetiredCheck(forceTrade);

      if (!hasCheckedAccountSupport) {
        // `forceTrade` marks the post-deposit re-invocation, not a user tap.
        if (!forceTrade) {
          trackPlaceOrderTap();
        }
        const accountSupport = await checkAccountSupportBeforeSubmit(
          forceTrade,
          isAttemptRetired,
        );
        if (accountSupport !== 'continue') {
          return accountSupport === 'accountUnsupported'
            ? accountSupport
            : undefined;
        }
        return handlePlaceOrderRef.current?.(forceTrade, true);
      }

      await submitCheckedOrder(forceTrade, isAttemptRetired, () => {
        handlePlaceOrderRef
          .current?.(true)
          .catch(logRejection('placeOrderAfterDeposit'));
      });
      return undefined;
    },
    [
      isDraggingSlider,
      commitAmount,
      liveDragAmount,
      createAttemptRetiredCheck,
      trackPlaceOrderTap,
      checkAccountSupportBeforeSubmit,
      submitCheckedOrder,
    ],
  );
  // Layout effect: a tap can never run before the committed callback is stored.
  useLayoutEffect(() => {
    handlePlaceOrderRef.current = handlePlaceOrder;
  }, [handlePlaceOrder]);

  // Setup transaction custom amount for deposit
  // Note: This hook requires activeTransactionMeta to exist, otherwise it will crash
  // We create the transaction in useEffect below when depositAmount is set

  const { updatePendingAmount, amountHuman } = useTransactionCustomAmount({
    currency: PERPS_CURRENCY,
  });

  // Get updateTokenAmountCallback directly for more control
  const { updateTokenAmount: updateTokenAmountCallback } =
    useUpdateTokenAmount();

  // Set deposit amount when depositAmount changes
  useEffect(() => {
    if (depositAmount && depositAmount.trim() !== '' && activeTransactionMeta) {
      updatePendingAmount(depositAmount);
    }
  }, [depositAmount, activeTransactionMeta, updatePendingAmount]);

  // Update token amount when amountHuman changes (after updatePendingAmount has updated it)
  useEffect(() => {
    if (
      amountHuman &&
      amountHuman !== '0' &&
      depositAmount &&
      depositAmount.trim() !== '' &&
      activeTransactionMeta
    ) {
      // useUpdateTokenAmount logs a failed update before rethrowing it.
      updateTokenAmountCallback(amountHuman)?.catch(() => undefined);
    }
  }, [
    amountHuman,
    depositAmount,
    activeTransactionMeta,
    updateTokenAmountCallback,
  ]);

  // Memoize the tooltip handlers to prevent recreating them on every render
  const handleTooltipPress = useCallback(
    (contentKey: PerpsTooltipContentKey) => {
      setSelectedTooltip(contentKey);
    },
    [],
  );

  const handleTooltipClose = useCallback(() => {
    setSelectedTooltip(null);
  }, []);

  const trackSlippageConfigOpened = useCallback(() => {
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_CONFIG_OPENED,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: bpsToPercent(maxSlippageBps),
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]: maxSlippageSource,
    });
  }, [track, orderForm.asset, maxSlippageBps, maxSlippageSource]);

  const handleSlippageEditPress = useCallback(() => {
    setIsSlippageVisible(true);
    trackSlippageConfigOpened();
  }, [trackSlippageConfigOpened]);

  const handlePayWithPress = useCallback(() => {
    if (isPayWithDisabled) {
      return;
    }
    setConfirmationMetric({
      properties: {
        mm_pay_token_list_opened: true,
      },
    });
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.PAYMENT_TOKEN_SELECTOR,
    });
    // The Trade screen navigates to the sheet's inline `payWith` screen next.
    tradeSheetPayTokenIdentityRef.current = payTokenIdentity;
    resetPerpsPaymentTokenSelection();
  }, [isPayWithDisabled, payTokenIdentity, setConfirmationMetric, track]);

  const handleSlippageSave = useCallback(
    (valueBps: number) => {
      setMaxSlippage(valueBps);
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_CONFIG_CHANGED,
        [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
        [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: bpsToPercent(valueBps),
        [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]:
          PERPS_EVENT_VALUE.MAX_SLIPPAGE_SOURCE.USER_CONFIGURED,
        [PERPS_EVENT_PROPERTY.SETTING_TYPE]:
          PERPS_EVENT_VALUE.SETTING_TYPE.SLIPPAGE,
      });
    },
    [orderForm.asset, setMaxSlippage, track],
  );

  const handleTradeTPSLSave = useCallback(
    (takeProfitPrice?: string, stopLossPrice?: string) => {
      setTakeProfitPrice(takeProfitPrice);
      setStopLossPrice(stopLossPrice);
    },
    [setStopLossPrice, setTakeProfitPrice],
  );

  useInitPerpsPaymentToken(orderForm.asset ?? '');

  // Money Account is not reachable through this view's own pay-token
  // defaulting, so opt this flow into the shared money-account selection.
  // A funded Perps balance is this view's default funding source and the
  // shared selection only reads the EOA token balance, so hold it back until
  // the live account proves the Perps balance cannot cover the order. An
  // unknown Perps balance is not a zero one, so it also holds the selection
  // back, even when a pay-token balance stops `isAvailableToTradeLoading`.
  const isPerpsBalanceUnknown = perpsAvailableToTrade === undefined;
  useMoneyAccountDepositAndOrder({
    disable:
      !isOpenComplete ||
      isLoadingAccount ||
      isAvailableToTradeLoading ||
      isPerpsBalanceUnknown ||
      perpsAvailableToTrade >= PERPS_MIN_BALANCE_THRESHOLD,
  });

  // Use the same calculation as handleMaxAmount in usePerpsOrderForm to avoid insufficient funds error
  const amountTimesLeverage = Math.floor(spendableBalance * orderForm.leverage);

  const isAmountDisabled = amountTimesLeverage < minimumOrderAmount;

  // Button label: show Insufficient funds when user's max notional is below minimum
  const orderButtonKey =
    orderForm.direction === 'long'
      ? 'perps.order.button.long'
      : 'perps.order.button.short';
  const isInsufficientFunds =
    !isLoadingAccount &&
    !isAvailableToTradeLoading &&
    amountTimesLeverage < minimumOrderAmount;
  const placeOrderLabel =
    isInsufficientFunds && !hasInsufficientFundsError
      ? strings('perps.order.validation.insufficient_funds')
      : strings(orderButtonKey, {
          asset: getPerpsDisplaySymbol(orderForm.asset),
        });

  const existingSignedSize = Number.parseFloat(
    currentMarketPosition?.size ?? '0',
  );
  // Cross orders liquidate against the account, so the controller estimates
  // them. The hook also owns the isolated fallback; this view only renders.
  const orderLiquidation = useOrderLiquidationRow({
    isCrossOrder,
    symbol: orderForm.asset,
    direction: orderForm.direction,
    entryPrice: effectivePrice,
    positionSize,
    leverage: orderForm.leverage,
    providerId: liquidationProviderId,
    refreshKey: getCrossLiquidationRefreshKey({
      account,
      positionSize: currentMarketPosition?.size,
    }),
    hasValidAmount,
    isolatedPrice: liquidationPrice,
  });
  const { contentKey: liquidationInfoContentKey } = orderLiquidation;
  const orderFormLiquidationPrice = orderLiquidation.rawPrice;
  // The row can show the remaining position's price. The stop check and the
  // nested auto-close screen follow the order side, so a reduce that does not
  // flip must not use that price.
  const liquidationPriceForTpSl = isCrossOrder
    ? liquidationPriceForOrderSide({
        liquidationPrice: orderFormLiquidationPrice,
        existingSignedSize,
        orderSize: Number.parseFloat(positionSize),
        orderIsLong: orderForm.direction === 'long',
      })
    : orderFormLiquidationPrice;

  const {
    doesStopLossRiskLiquidation,
    isTakeProfitPriceInvalid,
    isStopLossPriceInvalid,
    tpslPriceType,
  } = getPerpsOrderTpSlWarnings({
    orderType: orderForm.type,
    limitPrice: orderForm.limitPrice,
    direction: orderForm.direction,
    takeProfitPrice: orderForm.takeProfitPrice,
    stopLossPrice: orderForm.stopLossPrice,
    liquidationPrice: liquidationPriceForTpSl,
    marketPrice: assetData.price,
  });

  const hasInvalidTPSL = isTakeProfitPriceInvalid || isStopLossPriceInvalid;

  // Keep every order-validity and submission-safety gate shared between the
  // full-screen and Trade-sheet CTAs. Async validation is intentionally not a
  // presentation blocker: both surfaces allow the tap and handlePlaceOrder
  // awaits validateNow() before any deposit or order execution.
  const isOrderSubmissionBlocked =
    Boolean(liquidityError) ||
    !orderValidation.isValid ||
    isPlacingOrder ||
    doesStopLossRiskLiquidation ||
    hasInvalidTPSL ||
    isAtOICap ||
    shouldBlockBecauseOfFeesLoading ||
    hasBlockingPayAlerts;

  let rewardAnimationState = RewardAnimationState.Idle;
  if (rewardsState.isLoading) {
    rewardAnimationState = RewardAnimationState.Loading;
  } else if (rewardsState.hasError) {
    rewardAnimationState = RewardAnimationState.ErrorState;
  }

  const handleLeverageConfirm = useCallback(
    (leverage: number, inputMethod?: 'slider' | 'preset') => {
      setLeverage(leverage);

      const effectiveAmount = isDraggingSlider
        ? liveDragAmount
        : orderForm.amount;
      const currentAmount = parseFloat(effectiveAmount || '0');
      const newMaxAmount = spendableBalance * leverage;
      if (!isAvailableToTradeLoading && currentAmount > newMaxAmount) {
        commitAmount(Math.floor(newMaxAmount).toString());
      } else if (isDraggingSlider) {
        commitAmount(effectiveAmount);
      }

      setIsLeverageVisible(false);

      const eventProperties: Record<string, string | number> = {
        [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
        [PERPS_EVENT_PROPERTY.DIRECTION]:
          orderForm.direction === 'long'
            ? PERPS_EVENT_VALUE.DIRECTION.LONG
            : PERPS_EVENT_VALUE.DIRECTION.SHORT,
        [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: leverage,
        [PERPS_ANALYTICS_PREVIOUS_LEVERAGE]: orderForm.leverage,
      };
      if (inputMethod) {
        eventProperties[PERPS_EVENT_PROPERTY.INPUT_METHOD] =
          inputMethod === 'slider'
            ? PERPS_EVENT_VALUE.INPUT_METHOD.SLIDER
            : PERPS_EVENT_VALUE.INPUT_METHOD.PRESET;
      }
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        ...eventProperties,
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.LEVERAGE_CHANGED,
        [PERPS_EVENT_PROPERTY.SETTING_TYPE]:
          PERPS_EVENT_VALUE.SETTING_TYPE.LEVERAGE,
      });
    },
    [
      commitAmount,
      isAvailableToTradeLoading,
      isDraggingSlider,
      liveDragAmount,
      orderForm.amount,
      orderForm.asset,
      orderForm.direction,
      orderForm.leverage,
      setLeverage,
      spendableBalance,
      track,
    ],
  );

  const handleTradeSheetClose = useCallback(() => {
    // The sheet is gone from the user's point of view even though this view
    // stays mounted until the navigation transition finishes; stop any submit
    // that is still awaiting validation from placing an order.
    isDismissedRef.current = true;
    isClosedByUserRef.current = true;
    // Submit already dismissed the presenting modal. A second goBack here
    // would pop the feed (or whatever is now on top).
    if (hasDismissedAfterSubmitRef.current) {
      return;
    }
    if (fromTokenDetails) {
      const parentNavigation = navigation.getParent();
      if (parentNavigation?.canGoBack()) {
        parentNavigation.goBack();
        return;
      }
    }
    navigation.goBack();
  }, [fromTokenDetails, navigation]);

  // Add funds closes the sheet first: iOS would present Ramp from the bottom
  // over a modal, so Ramp opens as a normal page once the sheet is gone.
  const { goToBuy } = useRampNavigation();
  const { gate: complianceGate } = useComplianceGate(
    getSelectedAccountByScope('eip155:1')?.address,
  );
  const isAddFundsPendingRef = useRef(false);
  const handleAddFundsPress = useCallback(() => {
    isAddFundsPendingRef.current = true;
  }, []);
  const handleTradeSheetClosed = useCallback(() => {
    handleTradeSheetClose();
    if (isAddFundsPendingRef.current) {
      isAddFundsPendingRef.current = false;
      // Same compliance check as the other Perps add-funds entry points. The
      // click is tracked inside the gate so blocked wallets do not emit it.
      complianceGate(async () => {
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.BUTTON_CLICKED,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.DEPOSIT,
          [PERPS_EVENT_PROPERTY.BUTTON_LOCATION]:
            PERPS_EVENT_VALUE.BUTTON_LOCATION.SCREEN,
        });
        await goToBuy();
      }).catch(logRejection('addFunds'));
    }
  }, [complianceGate, goToBuy, handleTradeSheetClose, track]);

  const handleTradeSheetInteractive = useCallback(() => {
    completePerpsTradeSheetInteractiveTrace();
  }, []);

  const handleTradeSheetCancelBeforeInteractive = useCallback(() => {
    failPerpsTradeSheetInteractiveTrace('dismissed_before_interactive');
  }, []);

  if (useBottomSheet) {
    const feePercentage = formatCombinedFeePercentage(
      feeResults.protocolFeeRate,
      feeResults.metamaskFeeRate,
    );
    const originalFeePercentage = formatOriginalCombinedFeePercentage(
      feeResults.protocolFeeRate,
      feeResults.metamaskFeeRate,
      feeResults.originalMetamaskFeeRate,
    );
    // Same formatter as the full-screen fees tooltip. Perps balance and the
    // Money Account have no bridge, and a missing or zero quote stays on the
    // trade-fee line.
    const bridgeFee =
      hasCustomTokenSelected && !isMoneyAccountSelected && depositFeeUsd > 0
        ? formatPerpsFiat(depositFeeUsd, {
            ranges: PRICE_RANGES_MINIMAL_VIEW,
          })
        : undefined;
    let payWithName = payToken?.symbol ?? '';
    if (isPayTokenPerpsBalance) {
      payWithName = strings('perps.adjust_margin.perps_balance');
    }
    if (isMoneyAccountSelected) {
      payWithName = strings('confirm.pay_with_bottom_sheet.money_account');
    }
    // Perps balance on the order form is the venue's available to trade for
    // this market and side. While that figure is unknown, show the
    // placeholder instead of a zero.
    // Withdraw surfaces keep the venue withdrawable amount.
    const payWithBalanceUsd = isPayTokenPerpsBalance
      ? perpsAvailableToTrade
      : payTokenBalanceUsd;
    const payWithBalance =
      payWithBalanceUsd === undefined
        ? PERPS_CONSTANTS.FallbackPriceDisplay
        : formatPerpsFiat(payWithBalanceUsd, {
            ranges: PRICE_RANGES_MINIMAL_VIEW,
          });
    const marginDisplay =
      marginRequired !== undefined && marginRequired !== null
        ? formatPerpsFiat(marginRequired, {
            ranges: PRICE_RANGES_MINIMAL_VIEW,
          })
        : PERPS_CONSTANTS.FallbackDataDisplay;
    const tradeSheetOrderType = orderForm.type === 'limit' ? 'limit' : 'market';
    const limitPriceWarning = getLimitPriceCrossingWarning({
      orderType: tradeSheetOrderType,
      direction: orderForm.direction,
      limitPrice: orderForm.limitPrice,
      midPrice: assetData.price,
      szDecimals: szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals,
    });
    const rawPercentChange = Number.parseFloat(
      currentPrice?.percentChange24h ?? '',
    );
    const tradeSheetPercentChange = Number.isFinite(rawPercentChange)
      ? rawPercentChange
      : null;
    // Until this sheet's own subscription delivers, seed the header from what
    // the asset screen already has in memory so the first frame shows that
    // price instead of a skeleton. Once a live mid exists the header follows
    // it, matching the price the order math validates against. The cache
    // reads are skipped on live renders so keystrokes and ticks stay cheap.
    const hasLiveHeaderPrice = Boolean(currentPrice) && assetData.price > 0;
    let cachedHeaderQuote: CachedPerpsHeaderQuote | null = null;
    if (!hasLiveHeaderPrice) {
      // The Advanced Chart renders TradingView's own bar close, which is not
      // in the candle cache, so only the Lite chart close can seed the header.
      const cachedChart =
        chartLibrary === PERPS_EVENT_VALUE.CHART_LIBRARY.ADVANCED
          ? null
          : stream.candles.getCachedData(orderForm.asset, selectedCandlePeriod);
      cachedHeaderQuote = getCachedPerpsHeaderQuote({
        asset: orderForm.asset,
        candleData:
          cachedChart && stream.candles.isChartCacheFresh(cachedChart)
            ? cachedChart
            : null,
        focusedPrice: stream.focusedPrice.getSnapshot() ?? null,
        cachedPrice: stream.prices.getSnapshotForSymbol(
          orderForm.asset,
          orderVenueId,
        ),
      });
    }
    const tradeSheetHeaderPrice = hasLiveHeaderPrice
      ? assetData.price
      : (cachedHeaderQuote?.price ?? 0);
    const tradeSheetHeaderChange = hasLiveHeaderPrice
      ? tradeSheetPercentChange
      : (cachedHeaderQuote?.percentChange24h ?? null);
    const isTradeSheetHeaderLoading = tradeSheetHeaderPrice <= 0;
    // Keep the selected pay token visible while its quote refreshes after form
    // changes. The token and balance are still valid during that refetch.
    const isTradeSheetPayWithLoading =
      isLoadingAccount || (isPayTokenPerpsBalance && isAvailableToTradeLoading);
    const isTradeSheetMarginLoading =
      isLoadingMarketData || (hasValidAmount && marginRequired == null);
    const parsedLiquidationPrice =
      liquidationPrice === undefined
        ? undefined
        : Number.parseFloat(liquidationPrice);
    const hasLiquidationPrice =
      !isCrossOrder &&
      hasValidAmount &&
      parsedLiquidationPrice !== undefined &&
      Number.isFinite(parsedLiquidationPrice) &&
      parsedLiquidationPrice > 0;
    // Keep the last valid price visible during a refetch. The liquidation
    // hooks retain it while calculating; only the initial unresolved request
    // needs a skeleton.
    const isTradeSheetLiquidationLoading = isCrossOrder
      ? orderLiquidation.isCrossEstimateLoading
      : isLoadingMarketData ||
        (hasValidAmount &&
          isCalculatingLiquidationPrice &&
          !hasLiquidationPrice);
    const tradeSheetLiquidationPrice = orderLiquidation.display;
    const tradeSheetLiquidationDistance =
      orderLiquidation.distancePrice === undefined
        ? undefined
        : formatLiquidationDistance(
            effectivePrice,
            orderLiquidation.distancePrice,
          );
    // No funds to trade with: the submit button becomes an Add funds CTA.
    // Wait for the live available-to-trade balance so it can't flash early,
    // and never swap the button while an order is being placed.
    const isAddFundsMode =
      !isLoadingAccount &&
      !isAvailableToTradeLoading &&
      !isPlacingOrder &&
      (spendableBalance === 0 || hasInsufficientFundsError);
    const submitDisabled =
      !isAddFundsMode &&
      (isOrderSubmissionBlocked ||
        isLoadingAccount ||
        isLoadingMarketData ||
        isMarketDataUnavailable ||
        isFeesLoading);
    const bottomSheetErrors = [
      ...(isMarketDataUnavailable && !isMarketDataLoading
        ? [
            {
              key: 'market-data-unavailable',
              message: strings('perps.failed_to_load_market_data'),
            },
          ]
        : []),
      ...(hasInsufficientFundsError
        ? [
            {
              key: 'insufficient-funds',
              message: strings(
                'perps.order.validation.insufficient_funds_to_cover_trade',
              ),
            },
          ]
        : []),
      ...(!isLoadingMarketData && currentPrice != null
        ? footerErrors.map((error) => ({
            key: `validation-${error}`,
            message: error,
          }))
        : []),
      ...(hasBlockingPayAlerts && displayedPayAlertMessage
        ? [
            {
              key:
                blockingPayAlerts[0]?.key ??
                `pay-alert-${String(displayedPayAlertMessage)}`,
              message: displayedPayAlertMessage,
            },
          ]
        : []),
      ...(!hideTPSL && doesStopLossRiskLiquidation
        ? [
            {
              key: 'stop-loss-liquidation',
              message: strings('perps.tpsl.stop_loss_order_view_warning', {
                direction:
                  orderForm.direction === 'long'
                    ? strings('perps.tpsl.below')
                    : strings('perps.tpsl.above'),
              }),
            },
          ]
        : []),
      ...(!hideTPSL && isTakeProfitPriceInvalid
        ? [
            {
              key: 'take-profit-invalid',
              message: strings('perps.tpsl.take_profit_wrong_side_warning', {
                direction:
                  orderForm.direction === 'long'
                    ? strings('perps.tpsl.above')
                    : strings('perps.tpsl.below'),
                priceType: tpslPriceType,
              }),
            },
          ]
        : []),
      ...(!hideTPSL && isStopLossPriceInvalid
        ? [
            {
              key: 'stop-loss-invalid',
              message: strings('perps.tpsl.stop_loss_wrong_side_warning', {
                direction:
                  orderForm.direction === 'long'
                    ? strings('perps.tpsl.below')
                    : strings('perps.tpsl.above'),
                priceType: tpslPriceType,
              }),
            },
          ]
        : []),
    ];

    return (
      <>
        <PerpsTradeBottomSheet<PerpsTradeSheetScreen>
          onClose={handleTradeSheetClosed}
          onOpen={handleTradeSheetOpen}
          onInteractive={handleTradeSheetInteractive}
          onCancelBeforeInteractive={handleTradeSheetCancelBeforeInteractive}
          rootScreen="trade"
          screenDepth={TRADE_SHEET_SCREEN_DEPTH}
          contentSizedScreens={TRADE_SHEET_CONTENT_SIZED_SCREENS}
          popToRootOnChange={
            // The nested unsupported explanation is bound to the context it
            // was shown for: an account/provider/network switch pops the
            // sheet back to the root at once, while the next support read is
            // still pending.
            unsupportedContextKey !== supportContextKey
              ? supportContextKey
              : undefined
          }
          screens={{
            trade: (
              <PerpsTradeScreen
                asset={getPerpsDisplaySymbol(orderForm.asset)}
                oiCapSymbol={orderForm.asset}
                oiCapProviderId={orderVenueId}
                direction={orderForm.direction}
                leverage={orderForm.leverage}
                maxLeverage={maxLeverage}
                currentPrice={tradeSheetHeaderPrice}
                percentChange24h={tradeSheetHeaderChange}
                orderType={tradeSheetOrderType}
                limitPrice={orderForm.limitPrice}
                limitPriceWarning={limitPriceWarning}
                autoCloseText={tpSlDisplayText}
                showAutoClose={!hideTPSL}
                margin={marginDisplay}
                marginMode={
                  isCurrentPositionLoading
                    ? undefined
                    : isCrossMarginEnabled &&
                        currentMarketPosition?.leverage?.type === 'cross'
                      ? 'cross'
                      : 'isolated'
                }
                liquidationPrice={tradeSheetLiquidationPrice}
                liquidationDistance={tradeSheetLiquidationDistance}
                amount={displayAmount}
                tokenAmount={livePositionSize}
                amountPrice={effectivePrice}
                sizeDecimals={
                  szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals
                }
                sliderMaximum={maxPossibleAmount}
                isAmountDisabled={isAmountDisabled}
                isAmountLoading={isLoadingAccount || isLoadingMarketData}
                isHeaderLoading={isTradeSheetHeaderLoading}
                isPayWithLoading={isTradeSheetPayWithLoading}
                isMarginLoading={isTradeSheetMarginLoading}
                isLiquidationLoading={isTradeSheetLiquidationLoading}
                isFeeLoading={isFeesLoading}
                isOrderTypeDisabled={isMarketDataUnavailable || isPlacingOrder}
                areLimitPricePresetsDisabled={assetData.price <= 0}
                hasAmountError={
                  spendableBalance > 0 && filteredErrors.length > 0
                }
                showAmountWarning={
                  !isLoadingAccount &&
                  !isAvailableToTradeLoading &&
                  spendableBalance === 0
                }
                isInputFocused={isInputFocused}
                isLimitPriceFocused={isLimitPriceFocused}
                payWithName={payWithName}
                payWithBalance={payWithBalance}
                payWithIcon={<PerpsPayTokenIcon />}
                showPayWith={isPayRowVisible}
                isPayWithDisabled={isPayWithDisabled}
                feePercentage={feePercentage}
                originalFeePercentage={originalFeePercentage}
                bridgeFee={bridgeFee}
                feeDiscountPercentage={rewardsState.feeDiscountPercentage}
                feeDiscountKind={rewardsState.feeDiscountKind}
                isSubmitting={isPlacingOrder}
                isSubmitDisabled={submitDisabled}
                submitLabel={
                  isAddFundsMode ? strings('perps.add_funds') : placeOrderLabel
                }
                errorMessages={bottomSheetErrors}
                isAtOICap={isAtOICap}
                showServiceInterruptionBanner={
                  isServiceInterruptionBannerEnabled
                }
                onAmountPress={handleAmountPress}
                onSliderValueChange={handleSliderValueChange}
                onSliderDragEnd={handleSliderDragEnd}
                onKeypadChange={handleKeypadChange}
                onPercentagePress={handlePercentagePress}
                onMaxPress={handleMaxPress}
                onDonePress={handleDonePress}
                onOrderTypeToggle={handleTradeSheetOrderTypeToggle}
                onLimitPricePress={handleTradeSheetLimitPricePress}
                onLimitPriceKeypadChange={handleTradeSheetLimitPriceChange}
                onLimitPricePresetPress={handleTradeSheetLimitPricePreset}
                onLimitPriceDonePress={handleTradeSheetLimitPriceDone}
                onPayWithPress={handlePayWithPress}
                closesSheetOnSubmit={isAddFundsMode}
                onSubmit={
                  isAddFundsMode
                    ? handleAddFundsPress
                    : () => handlePlaceOrder()
                }
              />
            ),
            leverage: (
              <PerpsTradeLeverageScreen
                providerId={orderVenueId}
                onConfirm={handleLeverageConfirm}
                leverage={orderForm.leverage}
                minLeverage={1}
                maxLeverage={maxLeverage ?? defaultMaxLeverage ?? 40}
                currentPrice={assetData.price}
                direction={orderForm.direction}
                asset={orderForm.asset}
                limitPrice={orderForm.limitPrice}
                orderType={orderForm.type}
              />
            ),
            tpsl: (
              <PerpsTradeTPSLScreen
                asset={orderForm.asset}
                amount={orderForm.amount}
                currentPrice={assetData.price}
                direction={orderForm.direction}
                initialTakeProfitPrice={orderForm.takeProfitPrice}
                initialStopLossPrice={orderForm.stopLossPrice}
                leverage={orderForm.leverage}
                limitPrice={orderForm.limitPrice}
                liquidationPrice={liquidationPriceForTpSl || undefined}
                orderType={tradeSheetOrderType}
                szDecimals={szDecimals ?? undefined}
                onSave={handleTradeTPSLSave}
              />
            ),
            payWith: (
              <PerpsTradePayWithScreen
                onDismiss={handleTradeSheetPayWithDismiss}
              />
            ),
            marginInfo: <PerpsTradeInfoScreen contentKey="margin" />,
            liquidationInfo: (
              <PerpsTradeInfoScreen contentKey={liquidationInfoContentKey} />
            ),
            accountUnsupported: (
              <PerpsTradeAccountUnsupportedScreen
                onDismiss={closeAccountUnsupportedModal}
              />
            ),
          }}
        />
      </>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Header */}
      <PerpsOrderHeader
        providerId={orderVenueId}
        asset={orderForm.asset}
        price={assetData.price}
        orderType={orderForm.type}
        direction={orderForm.direction}
        onOrderTypePress={() => setIsOrderTypeVisible(true)}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        style={styles.scrollView}
        testID={PerpsOrderViewSelectorsIDs.SCROLL_VIEW}
        contentContainerStyle={
          isInputFocused
            ? styles.scrollViewContentKeypad
            : styles.scrollViewContent
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Amount Display */}
        <PerpsAmountDisplay
          amount={displayAmount}
          showWarning={
            !isLoadingAccount &&
            !isAvailableToTradeLoading &&
            spendableBalance === 0
          }
          onPress={handleAmountPress}
          isActive={isInputFocused}
          tokenAmount={livePositionSize}
          tokenSymbol={getPerpsDisplaySymbol(orderForm.asset)}
          hasError={spendableBalance > 0 && !!filteredErrors.length}
          isLoading={isLoadingAccount}
          twClassName="pt-4"
        />

        {/* Amount Slider - Hide when keypad is active */}
        {!isInputFocused && (
          <View
            style={styles.sliderSection}
            onTouchCancel={handleSliderDragCancel}
          >
            <PerpsSlider
              value={parseFloat(displayAmount || '0')}
              onValueChange={handleSliderValueChange}
              onDragEnd={handleSliderDragEnd}
              minimumValue={0}
              maximumValue={maxPossibleAmount}
              step={1}
              showPercentageLabels
              disabled={isAmountDisabled}
              testID={PerpsOrderViewSelectorsIDs.AMOUNT_SLIDER}
              ignoreUntilLayout
              layoutTestID={PerpsOrderViewSelectorsIDs.AMOUNT_SLIDER_LAYOUT}
            />
          </View>
        )}

        {/* Order Details */}
        {!isInputFocused && (
          <View style={styles.detailsWrapper}>
            <View style={styles.inputGroupContainer}>
              <TouchableOpacity
                testID={PerpsOrderViewSelectorsIDs.LEVERAGE_ROW}
                onPress={() => setIsLeverageVisible(true)}
              >
                <KeyValueRow
                  variant={KeyValueRowVariant.Input}
                  keyLabel={strings('perps.order.leverage')}
                  keyEndButtonIconProps={{
                    iconName: IconName.Info,
                    onPress: () => handleTooltipPress('leverage'),
                    testID: PerpsOrderViewSelectorsIDs.LEVERAGE_INFO_ICON,
                  }}
                  value={isLoadingMarketData ? '...' : `${orderForm.leverage}x`}
                />
              </TouchableOpacity>

              {orderForm.type === 'limit' && (
                <TouchableOpacity
                  testID={PerpsOrderViewSelectorsIDs.LIMIT_PRICE_ROW}
                  onPress={() => setIsLimitPriceVisible(true)}
                >
                  <KeyValueRow
                    variant={KeyValueRowVariant.Input}
                    keyLabel={strings('perps.order.limit_price')}
                    value={
                      orderForm.limitPrice !== undefined &&
                      orderForm.limitPrice !== null
                        ? formatPerpsFiat(orderForm.limitPrice, {
                            ranges: PRICE_RANGES_UNIVERSAL,
                          })
                        : strings('perps.order.set_price')
                    }
                  />
                </TouchableOpacity>
              )}

              {!hideTPSL && (
                <TouchableOpacity
                  onPress={handleTPSLPress}
                  testID={PerpsOrderViewSelectorsIDs.STOP_LOSS_BUTTON}
                >
                  <KeyValueRow
                    variant={KeyValueRowVariant.Input}
                    keyLabel={strings('perps.order.tp_sl')}
                    keyEndButtonIconProps={{
                      iconName: IconName.Info,
                      onPress: () => handleTooltipPress('tp_sl'),
                      testID: PerpsOrderViewSelectorsIDs.TP_SL_INFO_ICON,
                    }}
                    value={tpSlDisplayText}
                  />
                </TouchableOpacity>
              )}

              {isPayRowVisible && (
                <PerpsPayRow
                  onPayWithInfoPress={() => handleTooltipPress('pay_with')}
                />
              )}
            </View>
            {hasInsufficientFundsError && (
              <View style={styles.insufficientPayTokenWarning}>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                >
                  {strings(
                    'perps.order.validation.insufficient_funds_to_cover_trade',
                  )}
                </Text>
              </View>
            )}
            {!hideTPSL && doesStopLossRiskLiquidation && (
              <View style={styles.stopLossLiquidationWarning}>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                >
                  {strings('perps.tpsl.stop_loss_order_view_warning', {
                    direction:
                      orderForm.direction === 'long'
                        ? strings('perps.tpsl.below')
                        : strings('perps.tpsl.above'),
                  })}
                </Text>
              </View>
            )}
            {!hideTPSL && isTakeProfitPriceInvalid && (
              <View style={styles.stopLossLiquidationWarning}>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                >
                  {strings('perps.tpsl.take_profit_wrong_side_warning', {
                    direction:
                      orderForm.direction === 'long'
                        ? strings('perps.tpsl.above')
                        : strings('perps.tpsl.below'),
                    priceType: tpslPriceType,
                  })}
                </Text>
              </View>
            )}
            {!hideTPSL && isStopLossPriceInvalid && (
              <View style={styles.stopLossLiquidationWarning}>
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.ErrorDefault}
                >
                  {strings('perps.tpsl.stop_loss_wrong_side_warning', {
                    direction:
                      orderForm.direction === 'long'
                        ? strings('perps.tpsl.below')
                        : strings('perps.tpsl.above'),
                    priceType: tpslPriceType,
                  })}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Spacer pushes the info section to the bottom of the scroll view */}
        {!isInputFocused && <View style={styles.infoSectionSpacer} />}

        {/* Info Section */}
        <View
          style={[
            styles.infoSection,
            // eslint-disable-next-line react-native/no-inline-styles
            { marginBottom: orderValidation.errors.length > 0 ? 8 : 0 },
            // eslint-disable-next-line react-native/no-inline-styles
            { marginTop: isInputFocused ? 8 : 0 },
          ]}
        >
          <KeyValueRow
            variant={KeyValueRowVariant.Summary}
            keyLabel={strings('perps.order.margin')}
            keyEndButtonIconProps={{
              iconName: IconName.Info,
              onPress: () => handleTooltipPress('margin'),
              testID: PerpsOrderViewSelectorsIDs.MARGIN_INFO_ICON,
            }}
            value={
              marginRequired !== undefined && marginRequired !== null
                ? formatPerpsFiat(marginRequired, {
                    ranges: PRICE_RANGES_MINIMAL_VIEW,
                  })
                : PERPS_CONSTANTS.FallbackDataDisplay
            }
            valueTextProps={{
              testID: PerpsOrderViewSelectorsIDs.MARGIN_VALUE,
            }}
          />

          <KeyValueRow
            variant={KeyValueRowVariant.Summary}
            keyLabel={strings('perps.order.liquidation_price')}
            keyEndButtonIconProps={{
              iconName: IconName.Info,
              onPress: () => handleTooltipPress(liquidationInfoContentKey),
              testID: PerpsOrderViewSelectorsIDs.LIQUIDATION_PRICE_INFO_ICON,
            }}
            value={orderLiquidation.display}
            valueTextProps={{
              testID: PerpsOrderViewSelectorsIDs.LIQUIDATION_PRICE_VALUE,
            }}
          />

          {isMarketOrder && (
            <KeyValueRow
              testID={PerpsOrderViewSelectorsIDs.SLIPPAGE_ROW}
              variant={KeyValueRowVariant.Summary}
              keyLabel={strings('perps.slippage.slippage')}
              value={
                estimatedSlippagePctDisplay === null
                  ? strings('perps.slippage.row_format_pending', {
                      value: bpsToPercent(maxSlippageBps),
                    })
                  : strings('perps.slippage.row_format', {
                      est: estimatedSlippagePctDisplay,
                      value: bpsToPercent(maxSlippageBps),
                    })
              }
              valueTextProps={{
                testID: PerpsOrderViewSelectorsIDs.SLIPPAGE_VALUE,
                ...(exceedsMaxSlippage && {
                  color: TextColor.ErrorDefault,
                }),
              }}
              valueEndButtonIconProps={{
                iconName: IconName.Edit,
                onPress: handleSlippageEditPress,
              }}
            />
          )}

          <KeyValueRow
            variant={KeyValueRowVariant.Summary}
            keyLabel={strings('perps.order.fees')}
            keyEndButtonIconProps={{
              iconName: IconName.Info,
              onPress: () => handleTooltipPress('fees'),
              testID: PerpsOrderViewSelectorsIDs.FEES_INFO_ICON,
            }}
            value={
              isFeesLoading ? (
                <Skeleton height={16} width={60} />
              ) : (
                <PerpsFeesDisplay
                  feeDiscountPercentage={rewardsState.feeDiscountPercentage}
                  feeDiscountKind={rewardsState.feeDiscountKind}
                  fee={hasValidAmount ? feesToDisplay : undefined}
                  originalFee={
                    hasValidAmount ? undiscountedFeesToDisplay : undefined
                  }
                  placeholder={PERPS_CONSTANTS.FallbackDataDisplay}
                  testID={PerpsOrderViewSelectorsIDs.FEES_VALUE}
                  feeDisplayMode={feeDisplayMode}
                  takerFeeRate={
                    hasValidAmount ? feeResults.takerFeeRate : undefined
                  }
                  makerFeeRate={
                    hasValidAmount ? feeResults.makerFeeRate : undefined
                  }
                />
              )
            }
          />

          {/* Rewards Points Estimation */}
          {rewardsState.shouldShowRewardsRow &&
            rewardsState.estimatedPoints !== undefined &&
            (rewardsState.accountOptedIn ||
              (rewardsState.accountOptedIn === false &&
                rewardsState.account !== undefined)) && (
              <View style={styles.infoRow}>
                <View style={styles.detailLeft}>
                  <Text
                    variant={TextVariant.BodySm}
                    color={TextColor.TextAlternative}
                  >
                    {strings('perps.estimated_points')}
                  </Text>
                  <TouchableOpacity
                    onPress={() => handleTooltipPress('points')}
                    style={styles.infoIcon}
                  >
                    <Icon
                      name={IconName.Info}
                      size={IconSize.Sm}
                      color={IconColor.IconAlternative}
                    />
                  </TouchableOpacity>
                </View>
                <View style={styles.pointsRightContainer}>
                  {rewardsState.accountOptedIn ? (
                    <RewardsAnimations
                      value={rewardsState.estimatedPoints ?? 0}
                      bonusBips={rewardsState.bonusBips}
                      shouldShow={rewardsState.shouldShowRewardsRow}
                      infoOnPress={() =>
                        openTooltipModal(
                          strings('perps.points_error'),
                          strings('perps.points_error_content'),
                        )
                      }
                      state={rewardAnimationState}
                    />
                  ) : (
                    <AddRewardsAccount
                      account={rewardsState.account ?? undefined}
                    />
                  )}
                </View>
              </View>
            )}
        </View>
      </ScrollView>
      {/* Keypad Section - Show when input is focused */}
      {isInputFocused && (
        <View
          style={styles.bottomSection}
          testID={PerpsOrderViewSelectorsIDs.KEYPAD}
        >
          <View style={styles.percentageButtonsContainer}>
            <Button
              testID={PerpsOrderViewSelectorsIDs.KEYPAD_25_PCT}
              variant={ButtonVariant.Secondary}
              size={ButtonSizeRNDesignSystem.Lg}
              onPress={() => handlePercentagePress(0.25)}
              className="h-12 min-w-0 flex-1 rounded-xl"
            >
              25%
            </Button>
            <Button
              testID={PerpsOrderViewSelectorsIDs.KEYPAD_50_PCT}
              variant={ButtonVariant.Secondary}
              size={ButtonSizeRNDesignSystem.Lg}
              onPress={() => handlePercentagePress(0.5)}
              className="h-12 min-w-0 flex-1 rounded-xl"
            >
              50%
            </Button>
            <Button
              testID={PerpsOrderViewSelectorsIDs.KEYPAD_MAX}
              variant={ButtonVariant.Secondary}
              size={ButtonSizeRNDesignSystem.Lg}
              onPress={handleMaxPress}
              className="h-12 min-w-0 flex-1 rounded-xl"
            >
              {strings('perps.deposit.max_button')}
            </Button>
            <Button
              testID={PerpsOrderViewSelectorsIDs.KEYPAD_DONE}
              variant={ButtonVariant.Secondary}
              size={ButtonSizeRNDesignSystem.Lg}
              onPress={handleDonePress}
              className="h-12 min-w-0 flex-1 rounded-xl"
            >
              {strings('perps.deposit.done_button')}
            </Button>
          </View>

          <Keypad
            value={orderForm.amount}
            onChange={handleKeypadChange}
            currency="USD"
            decimals={0}
            style={styles.keypad}
          />
        </View>
      )}
      {/* OI Cap Warning - Shows when market is at capacity */}
      {!isInputFocused && isAtOICap && (
        <Box className="mb-4 px-4">
          <PerpsOICapWarning symbol={orderForm.asset} variant="banner" />
        </Box>
      )}
      {/* Fixed Place Order Button - Hide when keypad is active or at OI cap */}
      {!isInputFocused && !isAtOICap && (
        <View
          style={styles.fixedBottomContainer}
          testID={PerpsOrderViewSelectorsIDs.FOOTER}
        >
          <PerpsRebateBanner
            coin={orderForm.asset}
            direction={orderForm.direction}
            notionalUsd={orderForm.amount}
            twClassName="mb-3"
          />
          <Box className="-mx-4 mb-3 border-t border-muted" />

          {footerErrors.length > 0 &&
            !isLoadingMarketData &&
            currentPrice != null && (
              <View style={styles.validationContainer}>
                {footerErrors.map((error) => (
                  <Text
                    key={error}
                    variant={TextVariant.BodySm}
                    color={TextColor.ErrorDefault}
                  >
                    {error}
                  </Text>
                ))}
              </View>
            )}

          {hasBlockingPayAlerts && !!displayedPayAlertMessage && (
            <View style={styles.validationContainer}>
              <Text variant={TextVariant.BodySm} color={TextColor.ErrorDefault}>
                {displayedPayAlertMessage}
              </Text>
            </View>
          )}

          {/* Service Interruption Banner */}
          <PerpsServiceInterruptionBanner
            testID={PerpsOrderViewSelectorsIDs.SERVICE_INTERRUPTION_BANNER}
          />

          <PerpsDirectionButton
            direction={orderForm.direction}
            onPress={() => handlePlaceOrder()}
            isFullWidth
            size={ButtonBaseSize.Lg}
            isDisabled={isOrderSubmissionBlocked}
            isLoading={isPlacingOrder}
            testID={PerpsOrderViewSelectorsIDs.PLACE_ORDER_BUTTON}
          >
            {placeOrderLabel}
          </PerpsDirectionButton>
        </View>
      )}
      {/* Child sheets mount only while open: closed, they still ran their
          mount and reset effects inside the open frame. */}
      {/* Leverage Selector */}
      {isLeverageVisible && (
        <PerpsLeverageBottomSheet
          providerId={orderVenueId}
          isVisible={isLeverageVisible}
          onClose={() => setIsLeverageVisible(false)}
          onConfirm={(leverage, inputMethod) => {
            setLeverage(leverage);

            // Resolve the amount to clamp against: flush a possibly-stuck live
            // drag value forward (matching handleSliderDragCancel and the
            // place-order guard above) instead of discarding it back to the
            // stale, pre-drag orderForm.amount — a plain setIsDraggingSlider(false)
            // here would silently drop whatever the user last dragged to.
            const effectiveAmount = isDraggingSlider
              ? liveDragAmount
              : orderForm.amount;

            // Check if current amount exceeds new maximum value and adjust if needed
            const currentAmount = parseFloat(effectiveAmount || '0');
            const newMaxAmount = spendableBalance * leverage;
            if (!isAvailableToTradeLoading && currentAmount > newMaxAmount) {
              commitAmount(Math.floor(newMaxAmount).toString());
            } else if (isDraggingSlider) {
              commitAmount(effectiveAmount);
            }

            setIsLeverageVisible(false);

            // Track leverage change (consolidated here to avoid duplicate tracking)
            const eventProperties: Record<string, string | number> = {
              [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
              [PERPS_EVENT_PROPERTY.DIRECTION]:
                orderForm.direction === 'long'
                  ? PERPS_EVENT_VALUE.DIRECTION.LONG
                  : PERPS_EVENT_VALUE.DIRECTION.SHORT,
              [PERPS_EVENT_PROPERTY.LEVERAGE_USED]: leverage,
              [PERPS_ANALYTICS_PREVIOUS_LEVERAGE]: orderForm.leverage,
            };

            // Add input method if provided
            if (inputMethod) {
              eventProperties[PERPS_EVENT_PROPERTY.INPUT_METHOD] =
                inputMethod === 'slider'
                  ? PERPS_EVENT_VALUE.INPUT_METHOD.SLIDER
                  : PERPS_EVENT_VALUE.INPUT_METHOD.PRESET;
            }

            track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
              ...eventProperties,
              [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
                PERPS_EVENT_VALUE.INTERACTION_TYPE.LEVERAGE_CHANGED,
              [PERPS_EVENT_PROPERTY.SETTING_TYPE]:
                PERPS_EVENT_VALUE.SETTING_TYPE.LEVERAGE,
            });
          }}
          leverage={orderForm.leverage}
          minLeverage={1}
          maxLeverage={maxLeverage || PERPS_CONSTANTS.DefaultMaxLeverage}
          currentPrice={assetData.price}
          direction={orderForm.direction}
          asset={orderForm.asset}
          limitPrice={orderForm.limitPrice}
          orderType={orderForm.type}
        />
      )}
      {/* Limit Price Bottom Sheet */}
      {isLimitPriceVisible && (
        <PerpsLimitPriceBottomSheet
          providerId={orderVenueId}
          isVisible={isLimitPriceVisible}
          onClose={() => {
            setIsLimitPriceVisible(false);
            // If user dismisses without entering a price, revert order type to market (parity with close position view)
            if (orderForm.type === 'limit' && !orderForm.limitPrice) {
              setOrderType('market');
              // Use existing toast option used in close position view for consistency
              // Path: PerpsToastOptions.positionManagement.closePosition.limitClose.partial.switchToMarketOrderMissingLimitPrice
              const revertToast =
                PerpsToastOptions.positionManagement.closePosition.limitClose
                  .partial.switchToMarketOrderMissingLimitPrice;
              showToast(revertToast);
            }
          }}
          onConfirm={(limitPrice) => {
            setLimitPrice(limitPrice);
            setIsLimitPriceVisible(false);
          }}
          asset={orderForm.asset}
          limitPrice={orderForm.limitPrice}
          currentPrice={assetData.price}
          direction={orderForm.direction}
        />
      )}
      {/* Order Type Bottom Sheet */}
      {isOrderTypeVisible && (
        <PerpsOrderTypeBottomSheet
          isVisible={isOrderTypeVisible}
          onClose={() => setIsOrderTypeVisible(false)}
          onSelect={(type) => {
            setOrderType(type);
            // Clear limit price when switching to market order
            if (type === 'market') {
              setLimitPrice(undefined);
            } else if (type === 'limit' && !orderForm.limitPrice) {
              // Flag to open limit price modal after this modal closes
              setShouldOpenLimitPrice(true);
            }
            setIsOrderTypeVisible(false);
          }}
          currentOrderType={orderForm.type}
          asset={orderForm.asset}
          direction={orderForm.direction}
        />
      )}
      {/* Slippage Config Bottom Sheet */}
      {isSlippageVisible && (
        <PerpsSlippageBottomSheet
          isVisible={isSlippageVisible}
          currentValueBps={maxSlippageBps}
          onClose={() => setIsSlippageVisible(false)}
          onSave={handleSlippageSave}
        />
      )}

      {selectedTooltip && (
        <PerpsBottomSheetTooltip
          isVisible
          onClose={handleTooltipClose}
          contentKey={selectedTooltip}
          testID={PerpsOrderViewSelectorsIDs.BOTTOM_SHEET_TOOLTIP}
          key={selectedTooltip}
          buttonLocation={PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_ASSET_SCREEN}
          data={
            selectedTooltip === 'fees'
              ? {
                  metamaskFeeRate: feeResults.metamaskFeeRate,
                  protocolFeeRate: feeResults.protocolFeeRate,
                  originalMetamaskFeeRate: feeResults.originalMetamaskFeeRate,
                  feeDiscountPercentage: feeResults.feeDiscountPercentage,
                  feeDiscountKind: feeResults.feeDiscountKind,
                  ...(hasCustomTokenSelected &&
                    depositFeeUsd > 0 && {
                      bridgeFeeFormatted: formatPerpsFiat(depositFeeUsd, {
                        ranges: PRICE_RANGES_MINIMAL_VIEW,
                      }),
                    }),
                }
              : undefined
          }
        />
      )}
      <PerpsAccountUnsupportedModal
        isVisible={!useBottomSheet && isAccountUnsupportedModalVisible}
        onClose={closeAccountUnsupportedModal}
      />
    </SafeAreaView>
  );
};

// // Enable WDYR tracking BEFORE wrapping with React.memo
// if (__DEV__) {
//   // eslint-disable-next-line @typescript-eslint/no-explicit-any
//   (PerpsOrderViewContentBase as any).whyDidYouRender = {
//     logOnDifferentValues: true,
//     customName: 'PerpsOrderViewContent',
//   };
// }

// Now wrap with React.memo AFTER setting whyDidYouRender
const PerpsOrderViewContent = React.memo(PerpsOrderViewContentBase);

// Set display name for debugging
PerpsOrderViewContent.displayName = 'PerpsOrderViewContent';
// Main component that wraps content with context providers
const PerpsOrderViewForm: React.FC<{ openStartTime?: number }> = ({
  openStartTime,
}) => {
  const route = useRoute<RouteProp<{ params: OrderRouteParams }, 'params'>>();
  const orderProvider = useSelector(selectPerpsOrderProvider);
  const { payToken } = useTransactionPayToken();
  const { balanceUsd: payTokenBalanceUsd } = usePayTokenOrMoneyAccountBalance();
  const hasCustomTokenSelected = !useIsPerpsBalanceSelected();

  // Get navigation params to pass to context provider
  const {
    direction = 'long',
    asset = 'BTC',
    amount: paramAmount,
    leverage: paramLeverage,
    existingPosition,
    hideTPSL = false,
    defaultSzDecimals,
    defaultMaxLeverage,
    useBottomSheet = false,
  } = route.params || {};

  // `payToken.balanceUsd` is a one-time controller snapshot taken when the
  // token is selected, so it reads 0 until the next quote refresh whenever the
  // token's balance was not yet tracked. Because 0 is treated as a real cap
  // (not "unknown"), that snapshot would zero out the sizing slider. Read the
  // resolved pay balance instead, matching the pay-with row and the blocking
  // insufficient-balance alert. It also resolves the Money Account redeemable
  // balance, which the wallet token balance does not cover.
  const effectiveAvailableBalance = useMemo(() => {
    if (!hasCustomTokenSelected || !payToken) return undefined;
    const amount = Number(payTokenBalanceUsd);
    return Number.isFinite(amount) ? amount : undefined;
  }, [hasCustomTokenSelected, payToken, payTokenBalanceUsd]);

  return (
    <PerpsOrderProvider
      // Match the venue the rest of the order view uses; an existing
      // position's venue still wins over the routing default.
      providerId={
        route.params?.providerId ??
        existingPosition?.providerId ??
        orderProvider ??
        undefined
      }
      initialAsset={asset}
      initialDirection={direction}
      initialAmount={paramAmount}
      initialLeverage={paramLeverage}
      initialSzDecimals={defaultSzDecimals}
      existingPosition={existingPosition}
      effectiveAvailableBalance={effectiveAvailableBalance}
    >
      <PerpsOrderViewContent
        hideTPSL={hideTPSL}
        defaultSzDecimals={defaultSzDecimals}
        defaultMaxLeverage={defaultMaxLeverage}
        useBottomSheet={useBottomSheet}
        openStartTime={openStartTime}
      />
    </PerpsOrderProvider>
  );
};

/**
 * Trade sheet route. Mounts the sheet frame with a placeholder first, so the
 * slide-in starts from a cheap commit right after the press instead of waiting
 * for the whole order form, then mounts the form into the sheet on the next
 * frame while the slide runs on the UI thread.
 */
const PerpsOrderSheet: React.FC = () => {
  const [openStartTime] = useState(getPerformanceTimestamp);
  const [isFormMounted, setIsFormMounted] = useState(false);
  const navigation = useNavigation();
  const route = useRoute<RouteProp<{ params: OrderRouteParams }, 'params'>>();
  const fromTokenDetails = route.params?.fromTokenDetails ?? false;
  const { onReject } = useConfirmReject();
  const onRejectRef = useRef(onReject);
  const isFormMountedRef = useRef(false);
  const formFrameRef = useRef<number | null>(null);

  useEffect(() => {
    onRejectRef.current = onReject;
    isFormMountedRef.current = isFormMounted;
  }, [isFormMounted, onReject]);

  // The form rejects the pending order approval when it unmounts. Leaving
  // before it mounted must still reject it.
  useEffect(
    () => () => {
      if (formFrameRef.current !== null) {
        cancelAnimationFrame(formFrameRef.current);
      }
      if (!isFormMountedRef.current) {
        failPerpsTradeSheetInteractiveTrace('dismissed_before_interactive');
        onRejectRef
          .current(undefined, true)
          .catch(logRejection('rejectConfirmationBeforeFormMount'));
      }
    },
    [],
  );

  const handlePlaceholderLayout = useCallback(() => {
    if (formFrameRef.current !== null) {
      return;
    }
    // Normal priority: a transition would be starved by the live screens
    // underneath, so the form would appear much later.
    formFrameRef.current = requestAnimationFrame(() => {
      setIsFormMounted(true);
    });
  }, []);

  const handleCloseBeforeForm = useCallback(() => {
    if (fromTokenDetails) {
      const parentNavigation = navigation.getParent();
      if (parentNavigation?.canGoBack()) {
        parentNavigation.goBack();
        return;
      }
    }
    navigation.goBack();
  }, [fromTokenDetails, navigation]);

  return (
    <PerpsTradeSheetFrame onCloseBeforeContent={handleCloseBeforeForm}>
      {isFormMounted ? (
        <PerpsOrderViewForm openStartTime={openStartTime} />
      ) : (
        <PerpsTradeSheetPlaceholder onLayout={handlePlaceholderLayout} />
      )}
    </PerpsTradeSheetFrame>
  );
};

const PerpsOrderView: React.FC = () => {
  const route = useRoute<RouteProp<{ params: OrderRouteParams }, 'params'>>();
  if (route.params?.useBottomSheet) {
    return <PerpsOrderSheet />;
  }
  return <PerpsOrderViewForm />;
};

export default PerpsOrderView;
