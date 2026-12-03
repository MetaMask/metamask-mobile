import type { PerpsFeeDiscountKind } from '../../../../utils/feeDiscount';
import {
  BASIS_POINTS_DIVISOR,
  DECIMAL_PRECISION_CONFIG,
  CHASE_ORDER_CONFIG,
  PERFORMANCE_CONFIG,
  PERPS_CONSTANTS,
  PERPS_ERROR_CODES,
  SCALE_ORDER_COUNT,
  TRADING_DEFAULTS,
  calculateMarginRequired,
  computeScalePriceLadder,
  formatHyperLiquidPrice,
  formatPositionSize,
  getTriggerExecution,
  isLimitExecutionOrderType,
  isTriggerOrderType,
  splitScaleSizes,
  type ChaseOrder,
  type ExpectedScaleLadder,
  type GetScalePriceLadderParams,
  type MarginMode,
  type MarginModeLockReason,
  type OrderType,
  type PerpsFeeSource,
  type PerpsMarketData,
  type PerpsProviderType,
  type Position,
  type TriggerOrderType,
} from '@metamask/perps-controller';
import {
  PERPS_EVENT_PROPERTY,
  PERPS_EVENT_VALUE,
} from '@metamask/perps-controller/constants';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import BigNumber from 'bignumber.js';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../../../locales/i18n';
import Engine from '../../../../../../../core/Engine';
import { MetaMetricsEvents } from '../../../../../../../core/Analytics';
import { DevLogger } from '../../../../../../../core/SDKConnect/utils/DevLogger';
import Routes from '../../../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../../../core/NavigationService/types';
import { selectSelectedInternalAccountAddress } from '../../../../../../../selectors/accountsController';
import { ImpactMoment, useHaptics } from '../../../../../../../util/haptics';
import Logger from '../../../../../../../util/Logger';
import { ensureError } from '../../../../../../../util/errorUtils';
import { useVipTier } from '../../../../../Rewards/hooks/useVipTier';
import { useComplianceGate } from '../../../../../Compliance';
import type { PerpsTooltipContentKey } from '../../../../components/PerpsBottomSheetTooltip/PerpsBottomSheetTooltip.types';
import {
  PERPS_ANALYTICS_PREVIOUS_LEVERAGE,
  PERPS_ANALYTICS_SIZE_UNIT,
} from '../../../../constants/perpsAnalytics';
import { toPerpsSizeUnitAnalyticsValue } from '../../../../utils/perpsSizeDenomination';
import {
  bpsToPercent,
  resolvePerpsMaxSlippageBps,
} from '../../../../constants/slippageConfig';
import { usePerpsOrderContext } from '../../../../contexts/PerpsOrderContext';
import type { PerpsOrderPriceField } from '../../../../hooks/usePerpsOrderForm';
import { usePerpsSavePendingConfig } from '../../../../hooks/usePerpsSavePendingConfig';
import {
  useHasExistingPosition,
  usePerpsLiquidationPrice,
  usePerpsMarketData,
  usePerpsNetwork,
  usePerpsOrderExecution,
  usePerpsOrderFees,
  usePerpsQuotedFeeReservation,
  usePerpsOrderValidation,
  usePerpsToasts,
  usePerpsTrading,
  getPerpsToastLabels,
} from '../../../../hooks';
import { usePerpsHomeActions } from '../../../../hooks/usePerpsHomeActions';
import {
  usePerpsLiveAccount,
  usePerpsLivePrices,
  usePerpsTopOfBook,
} from '../../../../hooks/stream';
import {
  getCrossLiquidationRefreshKey,
  liquidationPriceForOrderSide,
  presentCrossLiquidationEstimate,
} from '../../../../utils/crossMarginSummary';
import { usePerpsCrossLiquidationEstimate } from '../../../../hooks/usePerpsCrossLiquidationEstimate';
import { usePerpsConnection } from '../../../../hooks/usePerpsConnection';
import { usePerpsEstimatedSlippage } from '../../../../hooks/usePerpsEstimatedSlippage';
import { usePerpsOrderSubmitGate } from '../../../../hooks/usePerpsOrderSubmitGate';
import type { UnsupportedContentKey } from '../../../../hooks/usePerpsAccountSupport';
import { usePerpsEventTracking } from '../../../../hooks/usePerpsEventTracking';
import { usePerpsMaxSlippage } from '../../../../hooks/usePerpsMaxSlippage';
import {
  ChaseOrderRequestError,
  usePerpsChaseOrders,
} from '../../../../hooks/usePerpsChaseOrders';
import { usePerpsOICap } from '../../../../hooks/usePerpsOICap';
import { usePerpsScalePriceLadder } from '../../../../hooks/usePerpsScalePriceLadder';
import { PerpsCacheInvalidator } from '../../../../services/PerpsCacheInvalidator';
import {
  newPerpsUiObservationId,
  recordPerpsUiScaleForm,
  unmountPerpsUiScaleForm,
} from '../../../../utils/perpsUiObservations';
import { usePerpsScreenVsBottomSheetAbTest } from '../../../../hooks/usePerpsScreenVsBottomSheetAbTest';
import { usePerpsFeeDisplayAbTest } from '../../../../hooks/usePerpsFeeDisplayAbTest';
import { usePerpsMarginModeLock } from '../../../../hooks/usePerpsMarginModeLock';
import { usePerpsSavedMarginMode } from '../../../../hooks/usePerpsSavedMarginMode';
import { selectPerpsSelectedAccountAddress } from '../../../../selectors/selectedAccountAddress';
import type { PerpsStackParamList } from '../../../../types/navigation';
import { getPerpsChartLibrary } from '../../../../utils/chartAnalytics';
import {
  formatPerpsFiat,
  formatPerpsPrice,
  formatWithSignificantDigits,
  PRICE_RANGES_MINIMAL_VIEW,
  PRICE_RANGES_UNIVERSAL,
  formatSlippagePercent,
} from '../../../../utils/formatUtils';
import {
  buildPerpsOrderParams,
  buildPerpsScaleOrderParams,
  buildPerpsOrderTrackingData,
  isVenueSizedScaleOrder,
} from '../../../../utils/orderParams';
import {
  deriveOrderSizing,
  getProspectiveExecutionPrice,
  getReduceOnlyMaxUsdAmount,
} from '../../../../utils/orderSizing';
import { willFlipPosition } from '../../../../utils/orderUtils';
import {
  isPerpsErrorCode,
  translatePerpsError,
} from '../../../../utils/translatePerpsError';
import {
  validateReduceOnlyOrder,
  getReduceOnlyPositionError,
  type ReduceOnlyValidationCode,
} from '../../../../utils/reduceOnlyValidation';
import {
  getPerpsOrderTpSlWarnings,
  type PerpsOrderTpSlWarnings,
} from '../../../../utils/tpslValidation';
import { getLimitPriceFarFromMarketWarning } from '../../../../utils/limitPriceFarFromMarket';
import {
  canonicalizeOrderPrice,
  getLimitPriceCrossingWarning,
  getLimitVsTriggerWarning,
  getOrderFormFieldIssueMessage,
  getOrderFormFieldIssues,
  getScalePriceCrossingWarning,
  isAdvisoryOrderFormFieldIssue,
} from '../../../../utils/triggerOrderValidation';
import {
  CHASE_ORDER_UI_CONFIG,
  CHASE_RETAINED_STATUSES,
  FAR_FROM_MARKET_WARNING_INTERACTION,
  FAR_FROM_MARKET_WARNING_TYPE,
  MAX_PERPS_INPUT_DIGITS,
  PERPS_TWAP_UI_CONFIG,
  PROVIDER_CONFIG,
} from '../../../../constants/perpsConfig';
import { CHASE_METAMETRICS_INTERACTION } from '../../../../constants/chaseAnalytics';
import {
  finalizeNumericTextInput,
  normalizeNumericTextInput,
} from '../../../../../../Base/Keypad/normalizeNumericTextInput';
import {
  selectPerpsAdvancedChartEnabledFlag,
  selectPerpsPositionModifyPreviewEnabledFlag,
} from '../../../../selectors/featureFlags';
import type {
  PerpsProOrderDirection,
  PerpsProOrderNotice,
  PerpsProRebateQuote,
  PerpsProOrderSummaryProps,
  PerpsProScaleOrderModel,
  PerpsProSizeInputModel,
  PerpsProSizeSliderModel,
  PerpsProTwapModel,
} from './PerpsProOrderForm.types';
import { formatTwapRuntimeSummary } from './PerpsProTwapFields';
import { usePerpsProSizeInput } from './usePerpsProSizeInput';
import { usePerpsProPositionModifyPreview } from './usePerpsProPositionModifyPreview';
import { getLighterScaleReceipt, getVenueScalePreview } from './scalePreview';

const SCALE_DEFAULT_SKEW = '1.00';
const SCALE_SKEW_DECIMAL_PLACES = 2;
// A binary search needs at most 53 halvings across the safe-integer domain.
const SCALE_SIZE_SEARCH_MAX_STEPS = Math.ceil(
  Math.log2(Number.MAX_SAFE_INTEGER),
);
const SCALE_VALIDATION_MAX_ATTEMPTS = 2;
const CHASE_VALIDATION_MAX_ATTEMPTS = 2;
const occupiesChasePlacementSlot = (order: Pick<ChaseOrder, 'status'>) =>
  CHASE_RETAINED_STATUSES.has(order.status);
function chaseSubmissionChangedMessage(
  accountChanged: boolean,
  routeChanged: boolean,
) {
  if (accountChanged)
    return strings('perps.order.validation.chase_account_changed');
  if (routeChanged)
    return strings('perps.order.validation.chase_route_changed');
  return strings('perps.order.validation.chase_details_changed');
}

type ScaleOrderValidationCode =
  | 'prices_required'
  | 'size_required'
  | 'invalid_range'
  | 'invalid_order_count'
  | 'invalid_skew'
  | 'minimum_lot'
  | 'calculation_error';

// The authorized controller-v13 Yarn patch backports this shared Scale
// analytics contract until a published controller release includes it.
type ScaleSettingType =
  | typeof PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_START_PRICE
  | typeof PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_END_PRICE
  | typeof PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_TOTAL_ORDERS
  | typeof PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_SIZE_SKEW;

type ScaleLadderResult =
  | {
      success: true;
      rungs: PerpsProScaleOrderModel['rungs'];
      minPrice: string;
      maxPrice: string;
      orderCount: number;
      skew: number;
      orderValue: string;
      totalSize: string;
      sizingIntent?: GetScalePriceLadderParams['sizing'];
      expectedScaleLadder?: ExpectedScaleLadder;
    }
  | { success: false; pending: true }
  | { success: false; code: ScaleOrderValidationCode; message?: string };

const REDUCE_ONLY_ERROR_I18N_KEYS: Record<ReduceOnlyValidationCode, string> = {
  no_position: 'perps.order.validation.reduce_only_no_position',
  wrong_side: 'perps.order.validation.reduce_only_wrong_side',
  too_large: 'perps.order.validation.reduce_only_too_large',
};

const SCALE_ERROR_I18N_KEYS: Record<ScaleOrderValidationCode, string> = {
  prices_required: 'perps.pro_order_form.scale.validation.prices_required',
  size_required: 'perps.pro_order_form.scale.validation.size_required',
  invalid_range: 'perps.pro_order_form.scale.validation.invalid_range',
  invalid_order_count:
    'perps.pro_order_form.scale.validation.invalid_order_count',
  invalid_skew: 'perps.pro_order_form.scale.validation.invalid_skew',
  minimum_lot: 'perps.pro_order_form.scale.validation.minimum_lot',
  calculation_error: 'perps.order.validation.error',
};

const getScaleValidationMessage = (
  code: ScaleOrderValidationCode,
  minOrderValue: number,
): string =>
  strings(
    SCALE_ERROR_I18N_KEYS[code],
    code === 'invalid_order_count'
      ? {
          minOrderCount: SCALE_ORDER_COUNT.min,
          maxOrderCount: SCALE_ORDER_COUNT.max,
        }
      : code === 'minimum_lot'
        ? { minOrderValue }
        : undefined,
  );

const coerceScaleSkew = (value: string): string => {
  const parsed = new BigNumber(value);
  return parsed.isFinite() && parsed.gt(0)
    ? parsed
        .decimalPlaces(SCALE_SKEW_DECIMAL_PLACES, BigNumber.ROUND_HALF_UP)
        .toFixed(SCALE_SKEW_DECIMAL_PLACES)
    : value;
};

/**
 * Digit-capped Chase offset. A distance is not a venue price, so this does not
 * apply price-tick rounding, which can turn a positive sub-tick offset into 0.
 *
 * @param value - Positive USD distance or percent offset.
 * @returns Decimal string within the shared 9-digit input cap.
 */
const formatChaseDistanceValue = (value: BigNumber): string => {
  const integerDigits = value
    .integerValue(BigNumber.ROUND_DOWN)
    .toFixed(0).length;
  const fractionDigits = Math.max(0, MAX_PERPS_INPUT_DIGITS - integerDigits);
  const fixed = value
    .decimalPlaces(fractionDigits, BigNumber.ROUND_HALF_UP)
    .toFixed(fractionDigits);
  const [whole, fraction] = fixed.split('.');
  const trimmedFraction = (fraction ?? '').replace(/0+$/u, '');
  return trimmedFraction.length > 0 ? `${whole}.${trimmedFraction}` : whole;
};

const getScaleRangePercentage = (minPrice: number, maxPrice: number) =>
  minPrice > 0 && maxPrice > minPrice
    ? ((maxPrice - minPrice) / minPrice) * 100
    : undefined;

/** Prefix of the interpolated insufficient-balance message (stable across amounts). */
const INSUFFICIENT_BALANCE_PREFIX = strings(
  'perps.order.validation.insufficient_balance',
  { required: '__REQ__', available: '__AVAIL__' },
).split('__REQ__')[0];

/**
 * Order types that build their own price inputs and therefore throw away any
 * limit/trigger price already typed. Both the price reset and the
 * committed-price reset below are derived from this one list so they cannot
 * drift apart.
 *
 * @param type - Order type being switched to.
 * @returns `true` when switching to this type discards the typed prices.
 */
const discardsPriceDrafts = (type: OrderType): boolean =>
  type === 'twap' || type === 'scale' || type === 'chase';

const TWAP_OWNED_PROTOCOL_ERROR_CODES = [
  PERPS_ERROR_CODES.ORDER_TWAP_DURATION_REQUIRED,
  PERPS_ERROR_CODES.ORDER_TWAP_DURATION_INVALID,
  PERPS_ERROR_CODES.ORDER_TWAP_NOTIONAL_TOO_SMALL,
] as const;

const normalizeTwapDurationPart = (value: string): string =>
  value
    .replace(/\D/gu, '')
    .replace(/^0+(?=\d)/u, '')
    .slice(0, MAX_PERPS_INPUT_DIGITS);

const isMarginValidationError = (message: string): boolean =>
  message.startsWith(INSUFFICIENT_BALANCE_PREFIX) ||
  message === strings('perps.order.validation.insufficient_funds') ||
  message ===
    strings('perps.order.validation.insufficient_funds_to_cover_trade');

const isLimitPriceValidationError = (message: string): boolean =>
  message === strings('perps.order.validation.limit_price_required') ||
  message === strings('perps.order.validation.please_set_a_limit_price') ||
  message ===
    strings(
      'perps.order.validation.limit_price_must_be_set_before_configuring_tpsl',
    );

type MarketDataBlockingReason = 'loading' | 'error' | 'price-unavailable';

const getMarketDataBlockingReason = ({
  isLoading,
  hasError,
  price,
}: {
  isLoading: boolean;
  hasError: boolean;
  price: number;
}): MarketDataBlockingReason | null => {
  if (hasError) {
    return 'error';
  }
  if (isLoading) {
    return 'loading';
  }
  return price > 0 ? null : 'price-unavailable';
};

const getBlockingNotices = ({
  reduceOnlyErrorCode,
  isReduceOnlyPositionLoading,
  isTriggerOrderUnavailable,
  marketDataBlockingReason,
  filteredErrors,
}: {
  reduceOnlyErrorCode?: ReduceOnlyValidationCode;
  isReduceOnlyPositionLoading: boolean;
  isTriggerOrderUnavailable: boolean;
  marketDataBlockingReason: MarketDataBlockingReason | null;
  filteredErrors: string[];
}): PerpsProOrderNotice[] => {
  if (isTriggerOrderUnavailable) {
    return [
      {
        id: 'trigger-orders-unavailable',
        variant: 'banner',
        message: strings('perps.order.validation.trigger_orders_unavailable'),
      },
    ];
  }

  if (marketDataBlockingReason === 'loading') {
    return [];
  }

  if (marketDataBlockingReason === 'error') {
    return [
      {
        id: 'market-data',
        variant: 'banner',
        message: strings('perps.failed_to_load_market_data'),
      },
    ];
  }

  if (marketDataBlockingReason === 'price-unavailable') {
    return [
      {
        id: 'price-unavailable',
        variant: 'banner',
        message: strings('perps.pro_order_form.price_unavailable'),
      },
    ];
  }

  // Position data is unresolved — skipValidation retains prior errors, so hide
  // stale validation errors until the live reduce-only state can be evaluated.
  if (isReduceOnlyPositionLoading) {
    return [
      {
        id: 'position-loading',
        variant: 'banner',
        message: strings('perps.loading_positions'),
      },
    ];
  }

  if (reduceOnlyErrorCode) {
    return [
      {
        id: 'reduce-only',
        variant: 'banner',
        message: strings(REDUCE_ONLY_ERROR_I18N_KEYS[reduceOnlyErrorCode]),
      },
    ];
  }

  const marginError = filteredErrors.find(isMarginValidationError);
  if (marginError) {
    return [{ id: 'margin', variant: 'banner', message: marginError }];
  }

  const limitPriceError = filteredErrors.find(isLimitPriceValidationError);
  if (limitPriceError) {
    return [
      {
        id: 'limit-price',
        variant: 'banner',
        message: limitPriceError,
      },
    ];
  }

  return filteredErrors.map((message, index) => ({
    id: `validation-${index}`,
    variant: 'inline',
    message,
  }));
};

const getTpslNotices = ({
  reduceOnly,
  direction,
  doesStopLossRiskLiquidation,
  isTakeProfitPriceInvalid,
  isStopLossPriceInvalid,
  tpslPriceType,
}: {
  reduceOnly: boolean;
  direction: PerpsProOrderDirection;
  doesStopLossRiskLiquidation: boolean;
  isTakeProfitPriceInvalid: boolean;
  isStopLossPriceInvalid: boolean;
  tpslPriceType: PerpsOrderTpSlWarnings['tpslPriceType'];
}): PerpsProOrderNotice[] => {
  if (reduceOnly) {
    return [];
  }

  const notices: PerpsProOrderNotice[] = [];
  const isLong = direction === 'long';

  if (doesStopLossRiskLiquidation) {
    notices.push({
      id: 'sl-liq-risk',
      variant: 'inline',
      message: strings('perps.tpsl.stop_loss_order_view_warning', {
        direction: strings(isLong ? 'perps.tpsl.below' : 'perps.tpsl.above'),
      }),
    });
  }

  if (isTakeProfitPriceInvalid) {
    notices.push({
      id: 'tp-invalid',
      variant: 'inline',
      message: strings('perps.tpsl.take_profit_wrong_side_warning', {
        direction: strings(isLong ? 'perps.tpsl.above' : 'perps.tpsl.below'),
        priceType: tpslPriceType,
      }),
    });
  }

  if (isStopLossPriceInvalid) {
    notices.push({
      id: 'sl-invalid',
      variant: 'inline',
      message: strings('perps.tpsl.stop_loss_wrong_side_warning', {
        direction: strings(isLong ? 'perps.tpsl.below' : 'perps.tpsl.above'),
        priceType: tpslPriceType,
      }),
    });
  }

  return notices;
};

export interface UsePerpsProOrderFormParams {
  market: PerpsMarketData;
  /** Feature-gate trigger order placement as well as the type picker. */
  isTriggeredOrdersEnabled: boolean;
  /** True while the selected route's trigger capability query is unresolved. */
  isTriggerAvailabilityPending: boolean;
  /** Standalone types explicitly declared by the selected provider route. */
  supportedTriggerOrderTypes: readonly TriggerOrderType[];
  /** Concrete route whose standalone trigger declaration authorizes placement. */
  resolvedTriggerProviderId: PerpsProviderType | undefined;
  /** Refresh the selected route immediately before sending a trigger order. */
  checkTriggerOrderSupport: (type: TriggerOrderType) => Promise<boolean>;
  /** Gate Hyperliquid TWAP placement as well as the type picker. */
  isTwapEnabled: boolean;
  /** True while a rollout-enabled market capability query is unresolved. */
  isTwapAvailabilityPending: boolean;
  /** Concrete provider route returned by the ready capability response. */
  resolvedTwapProviderId?: PerpsProviderType;
  /** Re-check selected-route TWAP support immediately before placement. */
  checkTwapOrderSupport: () => Promise<boolean>;
  /** Concrete provider route used for Scale capability discovery. */
  scaleProviderId: PerpsProviderType | undefined;
  /** Feature-gate Scale order placement as well as the type picker. */
  isScaleOrdersEnabled: boolean;
  /** Prevent placement while selected-route Scale support is refreshing. */
  isScaleOrderSupportPending: boolean;
  /** Re-check selected-route Scale support immediately before placement. */
  checkScaleOrderSupport: () => Promise<boolean>;
  /** Flag and selected-provider capability gate for Chase. */
  isChaseEnabled: boolean;
  /** Preserve a selected Chase draft while route capability is unresolved. */
  isChaseAvailabilityPending: boolean;
  /** Re-checks selected market/provider capability at the submit boundary. */
  refreshChaseCapability: () => Promise<PerpsProviderType | null>;
  /** Concrete controller-resolved route used by validation and placement. */
  chaseProviderId: PerpsProviderType | null;
  /** Whether this Pro market screen is currently focused. */
  isScreenFocused?: boolean;
  /** Flag, provider, and market allow placing Cross margin orders. */
  isCrossMarginAvailable?: boolean;
}

export interface UsePerpsProOrderFormResult {
  // Presentational form props
  direction: PerpsProOrderDirection;
  onDirectionChange: (direction: PerpsProOrderDirection) => void;
  leverage: number;
  onLeveragePress: () => void;
  orderType: OrderType;
  onOrderTypeButtonPress: () => void;
  limitPrice: string;
  chaseMaxDistance: string;
  chaseMaxDistanceUnit: 'usd' | 'percent';
  onChaseMaxDistanceUnitChange: (unit: 'usd' | 'percent') => void;
  chaseReferencePrice: string;
  activeChaseCount: number;
  onChaseMaxDistanceChange: (value: string) => void;
  onLimitPriceChange: (value: string) => void;
  onLimitPriceBlur: () => void;
  onUseMidPricePress: () => void;
  triggerPrice: string;
  onTriggerPriceChange: (value: string) => void;
  onTriggerPriceBlur: () => void;
  priceCardMessage?: {
    severity: 'error' | 'warning';
    message: string;
  };
  sizeInput: PerpsProSizeInputModel;
  sizeSlider: PerpsProSizeSliderModel;
  effectiveUsdAmount: string;
  availableBalance: string;
  onAddFundsPress: () => void;
  reduceOnly: boolean;
  onReduceOnlyChange: (value: boolean) => void;
  twap: PerpsProTwapModel;
  isTPSLConfigured: boolean;
  onTPSLPress: () => void;
  notices: PerpsProOrderNotice[];
  summary: PerpsProOrderSummaryProps;
  rebateQuote?: PerpsProRebateQuote;
  scaleOrder: PerpsProScaleOrderModel;
  isPlaceOrderDisabled: boolean;
  isPlaceOrderLoading: boolean;
  onPlaceOrderPress: () => Promise<void>;
  // Margin mode sheet
  marginMode: MarginMode;
  isCrossMarginAvailableForMarket: boolean;
  isMarginModeLocked: boolean;
  /** Why the venue fixes the margin mode; undefined while unknown or unlocked. */
  marginModeLockReason?: MarginModeLockReason;
  /** Re-read the venue lock before the trader changes the margin mode. */
  refreshMarginModeLock: () => void;
  onMarginModeSelect: (marginMode: MarginMode) => void;
  /** Explains why the other margin mode cannot be picked. */
  onLockedMarginModePress: () => void;
  // Leverage sheet
  isLeverageVisible: boolean;
  minLeverage: number;
  maxLeverage: number;
  currentPrice: number;
  onLeverageConfirm: (
    leverage: number,
    inputMethod?: 'slider' | 'preset',
  ) => void;
  closeLeverage: () => void;
  // Slippage sheet
  isSlippageVisible: boolean;
  maxSlippageBps: number;
  onSlippageSave: (valueBps: number) => void;
  closeSlippage: () => void;
  // Order type sheet
  isOrderTypeVisible: boolean;
  onOrderTypeSelect: (type: OrderType) => void;
  closeOrderType: () => void;
  // Eligibility (geo-block) modal
  isEligibilityModalVisible: boolean;
  closeEligibilityModal: () => void;
  unsupportedContentKey: UnsupportedContentKey | null;
  closeAccountUnsupportedModal: () => void;
  // Fees tooltip
  selectedTooltip: PerpsTooltipContentKey | null;
  closeTooltip: () => void;
  feeMetamaskFeeRate: number | undefined;
  feeProtocolFeeRate: number | undefined;
  feeOriginalMetamaskFeeRate: number | undefined;
  feeDiscountPercentage: number | undefined;
  feeDiscountKind: PerpsFeeDiscountKind | undefined;
}

/**
 * Pro-local orchestration hook for the inline order form.
 *
 * Reuses the same business hooks lite (`PerpsOrderView`) uses and composes a
 * trimmed direct-path submit handler (no navigation-on-success, no
 * pay-with-any-token deposit branch, no abandonment tracking). Must render
 * within a `PerpsOrderProvider`.
 *
 * NOTE (TAT-3595): Bespoke Pro lifecycle traces (render trace, abandonment)
 * are intentionally deferred to a follow-up pending the product/analytics sync.
 */
export const usePerpsProOrderForm = ({
  market,
  isTriggeredOrdersEnabled,
  supportedTriggerOrderTypes,
  resolvedTriggerProviderId,
  checkTriggerOrderSupport,
  isTriggerAvailabilityPending,
  isTwapEnabled,
  isTwapAvailabilityPending,
  resolvedTwapProviderId,
  checkTwapOrderSupport,
  scaleProviderId,
  isScaleOrdersEnabled,
  isScaleOrderSupportPending,
  checkScaleOrderSupport,
  isChaseEnabled,
  isChaseAvailabilityPending,
  refreshChaseCapability,
  chaseProviderId,
  isScreenFocused = true,
  isCrossMarginAvailable = false,
}: UsePerpsProOrderFormParams): UsePerpsProOrderFormResult => {
  const symbol = market.symbol;
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
  const normalizedSelectedAddress = selectedAddress?.toLowerCase() ?? '';
  const selectedAddressRef = useRef(normalizedSelectedAddress);
  useLayoutEffect(() => {
    selectedAddressRef.current = normalizedSelectedAddress;
  }, [normalizedSelectedAddress]);

  const navigation = useNavigation<AppNavigationProp>();
  const route =
    useRoute<RouteProp<PerpsStackParamList, 'PerpsMarketDetails'>>();
  const source = route.params?.source;
  const sourceSection = route.params?.source_section;
  const stayOnCurrentScreen = Boolean(
    route.params &&
      'stayOnCurrentScreen' in route.params &&
      route.params.stayOnCurrentScreen,
  );

  const isAdvancedChartEnabled = useSelector(
    selectPerpsAdvancedChartEnabledFlag,
  );
  const isPositionModifyPreviewEnabled = useSelector(
    selectPerpsPositionModifyPreviewEnabledFlag,
  );
  const chartLibrary = getPerpsChartLibrary(isAdvancedChartEnabled);

  const { isInitialized } = usePerpsConnection();
  const { track } = usePerpsEventTracking();
  const { playImpact } = useHaptics();
  const { showToast, PerpsToastOptions } = usePerpsToasts();
  const { updatePositionTPSL } = usePerpsTrading();
  // Tracks exposure. The positions panel on this same screen reads the
  // experiment too, but `useABTest` emits once per session per assignment, so
  // this cannot double-count — and silencing it here would drop exposure
  // entirely whenever that panel is absent.
  const { useBottomSheet } = usePerpsScreenVsBottomSheetAbTest();
  // Fee row shows a $ amount, or Taker/Maker rates when treatment is assigned.
  const { feeDisplayMode } = usePerpsFeeDisplayAbTest();

  const {
    orderForm,
    updateOrderForm,
    setAmount,
    setLeverage,
    setDirection,
    setTakeProfitPrice,
    setStopLossPrice,
    setLimitPrice,
    commitLimitPrice,
    commitTriggerPrice,
    hasBlurredLimitPrice,
    hasBlurredTriggerPrice,
    triggerPrice,
    setTriggerPrice,
    resetPriceInputInteraction,
    registerPriceFieldHandlers,
    setOrderType,
    pendingReduceOnly,
    maxPossibleAmount,
    setMaxPossibleAmountOverride,
    balanceForValidation: spendableBalance,
    isAvailableToTradeLoading,
    orderBookSizeFill,
    clearOrderBookSizeFill,
  } = usePerpsOrderContext();

  // Restore reduce-only from the 30s pending draft.
  const [reduceOnly, setReduceOnly] = useState(Boolean(pendingReduceOnly));
  // Opening orders may show rates. Closes and TWAP stay on dollars: a TWAP
  // quote has no builder fee, and the limit quote for the other side does.
  const effectiveFeeDisplayMode =
    reduceOnly || orderForm.type === 'twap' ? 'dollar' : feeDisplayMode;
  const [twapDays, setTwapDays] = useState('');
  const [twapHours, setTwapHours] = useState('');
  const [twapMinutes, setTwapMinutes] = useState(
    PERPS_TWAP_UI_CONFIG.DefaultMinutes,
  );
  const [twapRandomize, setTwapRandomize] = useState(false);
  const resetTwapDraft = useCallback(() => {
    setTwapDays('');
    setTwapHours('');
    setTwapMinutes(PERPS_TWAP_UI_CONFIG.DefaultMinutes);
    setTwapRandomize(false);
  }, []);
  const [isLeverageVisible, setIsLeverageVisible] = useState(false);
  const [isSlippageVisible, setIsSlippageVisible] = useState(false);
  const [isOrderTypeVisible, setIsOrderTypeVisible] = useState(false);
  const [scaleStartPrice, setScaleStartPrice] = useState('');
  const [scaleEndPrice, setScaleEndPrice] = useState('');
  const [scaleTotalOrders, setScaleTotalOrders] = useState('');
  const [scaleSizeSkew, setScaleSizeSkew] = useState(SCALE_DEFAULT_SKEW);
  const [hasScaleValidationInteraction, setHasScaleValidationInteraction] =
    useState(false);
  const [hasBlurredScalePrice, setHasBlurredScalePrice] = useState(false);
  const [isScalePlacementPending, setIsScalePlacementPending] = useState(false);
  const { chaseOrders, getChaseOrders } = usePerpsChaseOrders({
    isEnabled: isChaseEnabled && isScreenFocused,
    enableDiscovery: false,
  });
  const [chaseMaxDistance, setChaseMaxDistance] = useState('');
  const [chaseMaxDistanceUnit, setChaseMaxDistanceUnit] = useState<
    'usd' | 'percent'
  >('usd');
  // The distance the last order-book tap wrote to Chase max distance, and the
  // tapped price it came from.
  const [orderBookChaseEntry, setOrderBookChaseEntry] = useState<{
    price: string;
    distance: string;
  }>();
  const activeChaseCount = useMemo(
    () => chaseOrders.filter(occupiesChasePlacementSlot).length,
    [chaseOrders],
  );
  const isChaseLimitBannerVisible =
    orderForm.type === 'chase' &&
    activeChaseCount >= CHASE_ORDER_CONFIG.MaxActiveSessions;
  const parsedChaseMaxDistance = Number.parseFloat(chaseMaxDistance);
  const isChaseMaxDistanceNumeric = /^(?:\d+(?:\.\d*)?|\.\d+)$/u.test(
    chaseMaxDistance.trim(),
  );
  const [selectedTooltip, setSelectedTooltip] =
    useState<PerpsTooltipContentKey | null>(null);
  const isSubmittingRef = useRef(false);
  const isScalePlacementLockedRef = useRef(false);
  const isChasePreflightPendingRef = useRef(false);
  const [isChasePreflightPending, setIsChasePreflightPending] = useState(false);
  const scalePlacementProviderIdRef = useRef<PerpsProviderType | undefined>(
    undefined,
  );
  const scalePreflightRef = useRef<
    | {
        account: string;
        network: string;
        providerId: PerpsProviderType | undefined;
        lifecycle: number;
        dispatched: boolean;
        notified: boolean;
      }
    | undefined
  >(undefined);
  const isScaleOrdersEnabledRef = useRef(isScaleOrdersEnabled);
  const isScaleOrderSupportPendingRef = useRef(isScaleOrderSupportPending);
  const scaleProviderIdRef = useRef(scaleProviderId);
  const checkScaleOrderSupportRef = useRef(checkScaleOrderSupport);
  const isChaseEnabledRef = useRef(isChaseEnabled);
  const isChaseAvailabilityPendingRef = useRef(isChaseAvailabilityPending);
  const chaseProviderIdRef = useRef(chaseProviderId);
  const refreshChaseCapabilityRef = useRef(refreshChaseCapability);
  const triggerGateRef = useRef({
    enabled: isTriggeredOrdersEnabled,
    pending: isTriggerAvailabilityPending,
    types: supportedTriggerOrderTypes,
    checkSupport: checkTriggerOrderSupport,
    providerId: resolvedTriggerProviderId,
  });
  useLayoutEffect(() => {
    triggerGateRef.current = {
      enabled: isTriggeredOrdersEnabled,
      pending: isTriggerAvailabilityPending,
      types: supportedTriggerOrderTypes,
      checkSupport: checkTriggerOrderSupport,
      providerId: resolvedTriggerProviderId,
    };
  }, [
    checkTriggerOrderSupport,
    isTriggerAvailabilityPending,
    isTriggeredOrdersEnabled,
    supportedTriggerOrderTypes,
    resolvedTriggerProviderId,
  ]);
  useLayoutEffect(() => {
    isScaleOrdersEnabledRef.current = isScaleOrdersEnabled;
    isScaleOrderSupportPendingRef.current = isScaleOrderSupportPending;
    scaleProviderIdRef.current = scaleProviderId;
    checkScaleOrderSupportRef.current = checkScaleOrderSupport;
    isChaseEnabledRef.current = isChaseEnabled;
    isChaseAvailabilityPendingRef.current = isChaseAvailabilityPending;
    chaseProviderIdRef.current = chaseProviderId;
    refreshChaseCapabilityRef.current = refreshChaseCapability;
  }, [
    chaseProviderId,
    checkScaleOrderSupport,
    isChaseAvailabilityPending,
    isChaseEnabled,
    isScaleOrdersEnabled,
    isScaleOrderSupportPending,
    refreshChaseCapability,
    scaleProviderId,
  ]);
  const lastTrackedScaleValidationRef = useRef<
    ScaleOrderValidationCode | undefined
  >(undefined);
  const lastTrackedFarFromMarketRef = useRef<string | undefined>(undefined);
  const submissionStateRef = useRef('');
  const complianceStateRef = useRef('');
  const lifecycleGenerationRef = useRef(0);
  useLayoutEffect(
    () => () => {
      lifecycleGenerationRef.current += 1;
    },
    [],
  );
  useEffect(() => {
    if (
      orderForm.type === 'chase' &&
      !isChaseAvailabilityPending &&
      !isChaseEnabled
    ) {
      setOrderType('market');
      setChaseMaxDistance('');
      setChaseMaxDistanceUnit('usd');
      setIsOrderTypeVisible(false);
    }
  }, [
    isChaseAvailabilityPending,
    isChaseEnabled,
    orderForm.type,
    setOrderType,
  ]);
  usePerpsSavePendingConfig(orderForm, { reduceOnly });

  const { maxSlippageBps, maxSlippageSource, setMaxSlippage } =
    usePerpsMaxSlippage();
  const resolvedMaxSlippageBps = resolvePerpsMaxSlippageBps({
    orderType: orderForm.type,
    maxSlippageBps,
    maxSlippageSource,
  });

  const { isAtCap } = usePerpsOICap(symbol, market.providerId);
  const vipTier = useVipTier();

  const {
    handleAddFunds,
    isEligible,
    isEligibilityModalVisible,
    closeEligibilityModal,
    showEligibilityModal,
    unsupportedContentKey,
    checkAccountSupport,
    closeAccountUnsupportedModal,
  } = usePerpsHomeActions({
    source: PERPS_EVENT_VALUE.SOURCE.PERP_ASSET_SCREEN,
    buttonLocation: PERPS_EVENT_VALUE.BUTTON_LOCATION.PERPS_ASSET_SCREEN,
  });

  const { gate } = useComplianceGate(selectedAddress ?? '');

  const {
    marketData,
    isLoading: isMarketDataLoading,
    isProviderMetadataAvailable,
    error: marketDataError,
  } = usePerpsMarketData({
    asset: symbol,
    // Aggregated markets list the symbol once per provider; the selected
    // market's restrictions (e.g. isolated-only) decide Cross eligibility.
    providerId: market.providerId,
    // Terminal v4 omits venue-only margin restrictions. Read provider metadata
    // so Pro never offers Cross for an isolated-only market.
    useProviderMetadata: true,
    showErrorToast: false,
  });
  const network = usePerpsNetwork();
  const chaseLimitEpisodeKey = `${orderForm.asset}:${chaseProviderId ?? 'unknown'}:${network}`;
  const trackedChaseLimitEpisodeKeyRef = useRef<string | null>(null);
  const wasChaseLimitBannerVisibleRef = useRef(false);
  const trackChaseConcurrencyLimitHit = useCallback(() => {
    if (trackedChaseLimitEpisodeKeyRef.current === chaseLimitEpisodeKey) return;
    trackedChaseLimitEpisodeKeyRef.current = chaseLimitEpisodeKey;
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        CHASE_METAMETRICS_INTERACTION.CONCURRENCY_LIMIT_HIT,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
    });
  }, [chaseLimitEpisodeKey, orderForm.asset, track]);
  useEffect(() => {
    if (isChaseLimitBannerVisible) {
      trackChaseConcurrencyLimitHit();
    } else if (wasChaseLimitBannerVisibleRef.current) {
      trackedChaseLimitEpisodeKeyRef.current = null;
    }
    wasChaseLimitBannerVisibleRef.current = isChaseLimitBannerVisible;
  }, [isChaseLimitBannerVisible, trackChaseConcurrencyLimitHit]);
  const networkRef = useRef(network);
  useLayoutEffect(() => {
    networkRef.current = network;
  }, [network]);
  useEffect(() => {
    const attempt = scalePreflightRef.current;
    if (
      !isScalePlacementPending ||
      !attempt ||
      attempt.dispatched ||
      attempt.notified ||
      attempt.lifecycle !== lifecycleGenerationRef.current ||
      attempt.account !== normalizedSelectedAddress ||
      (attempt.providerId === scaleProviderId && attempt.network === network)
    )
      return;
    attempt.notified = true;
    showToast(
      PerpsToastOptions.formValidation.orderForm.validationError(
        strings('perps.pro_order_form.scale.validation.route_changed'),
      ),
    );
  }, [
    isScalePlacementPending,
    network,
    normalizedSelectedAddress,
    scaleProviderId,
    showToast,
    PerpsToastOptions.formValidation.orderForm,
  ]);
  const scaleMinimumOrderAmount =
    network === 'mainnet'
      ? TRADING_DEFAULTS.amount.mainnet
      : TRADING_DEFAULTS.amount.testnet;
  const szDecimals =
    marketData?.szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals;
  const maxLeverage =
    marketData?.maxLeverage ?? PERPS_CONSTANTS.DefaultMaxLeverage;
  const isLoadingMarketData = isMarketDataLoading && marketData === null;
  const isScaleOrder = orderForm.type === 'scale';
  const isVenueSizedScale = isVenueSizedScaleOrder(
    orderForm.type,
    scaleProviderId,
  );
  const guardScaleMutation = useCallback((mutation: () => void) => {
    if (
      isScalePlacementLockedRef.current ||
      isChasePreflightPendingRef.current
    ) {
      return;
    }
    mutation();
  }, []);

  useEffect(() => {
    if (
      isScaleOrder &&
      !isScalePlacementPending &&
      !isScaleOrderSupportPending &&
      !isScaleOrdersEnabled &&
      !isScalePlacementLockedRef.current
    ) {
      setOrderType('market');
    }
  }, [
    isScaleOrder,
    isScaleOrdersEnabled,
    isScaleOrderSupportPending,
    isScalePlacementPending,
    setOrderType,
  ]);

  const normalizeScaleInput = useCallback(
    (
      value: string,
      previousValue: string,
      setter: (next: string) => void,
      maxDecimalPlaces?: number,
    ) => {
      const result = normalizeNumericTextInput(value, previousValue, {
        maxDigits: MAX_PERPS_INPUT_DIGITS,
        maxDecimalPlaces,
        acceptedDecimalSeparators: ['.', ','],
      });
      if (result.ok) {
        setter(result.value);
      }
    },
    [],
  );

  const {
    existingPosition: currentMarketPosition,
    isLoading: isPositionStreamLoading,
  } = useHasExistingPosition({
    asset: symbol,
    // Ignore another provider's same-symbol position.
    providerId: market.providerId,
    loadOnMount: true,
  });
  const isReduceOnlyPositionLoading = reduceOnly && isPositionStreamLoading;

  // The venue also refuses Cross on assets restricted to isolated margin; wait
  // for restrictions from the current source (a refetch keeps stale data).
  const isCrossMarginAvailableForMarket =
    isCrossMarginAvailable &&
    isProviderMetadataAvailable &&
    !isMarketDataLoading &&
    !!marketData &&
    !marketData.onlyIsolated &&
    !marketData.marginMode;
  // Loading is temporary uncertainty, not a change to the trader's choice.
  // Clear the in-memory pick only when the gate or fresh metadata rules out
  // Cross. A missing metadata read is not a restriction.
  const isCrossMarginUnsupported =
    !isCrossMarginAvailable ||
    !isProviderMetadataAvailable ||
    (!isMarketDataLoading &&
      !!marketData &&
      !!(marketData.onlyIsolated || marketData.marginMode));
  const isCrossMarginRestrictedByMetadata =
    !isMarketDataLoading &&
    !!marketData &&
    !!(marketData.onlyIsolated || marketData.marginMode);
  // An omitted provider in this eligible flow means the default Hyperliquid
  // route, so hydrating its id does not change the selection context.
  const perpsAccountAddress = useSelector(selectPerpsSelectedAccountAddress);
  const marginModeContextKey = JSON.stringify([
    symbol,
    market.providerId ?? PROVIDER_CONFIG.DefaultProvider,
    perpsAccountAddress,
    network,
  ]);
  const { savedMarginMode, saveMarginMode } = usePerpsSavedMarginMode(
    symbol,
    market.providerId,
  );
  const [marginModeSelection, setMarginModeSelection] = useState<{
    contextKey: string;
    marginMode: MarginMode;
  } | null>(null);
  // Fresh metadata restricted Cross this visit, so a metadata reload must not
  // revive the saved mode. The form is keyed per market, and a later visit
  // reads the saved mode again. The temporary cross-margin gate is not a
  // restriction; isCrossMarginUnsupported hides the saved mode while it lasts.
  const [isSavedMarginModeRuledOut, setIsSavedMarginModeRuledOut] =
    useState(false);
  // The in-memory pick overrides the saved mode for this visit. Drop it on a
  // context change or restriction; the saved per-market mode then applies.
  // A metadata reload in the same context keeps it.
  useEffect(() => {
    setMarginModeSelection((selection) =>
      !isCrossMarginUnsupported &&
      selection?.contextKey === marginModeContextKey
        ? selection
        : null,
    );
  }, [marginModeContextKey, isCrossMarginUnsupported]);
  useEffect(() => {
    if (isCrossMarginRestrictedByMetadata) {
      setIsSavedMarginModeRuledOut(true);
    }
  }, [isCrossMarginRestrictedByMetadata]);
  const persistedMarginMode =
    !isSavedMarginModeRuledOut &&
    (savedMarginMode === 'cross' || savedMarginMode === 'isolated')
      ? savedMarginMode
      : undefined;
  const selectedMarginMode: MarginMode =
    !isCrossMarginUnsupported &&
    marginModeSelection?.contextKey === marginModeContextKey
      ? marginModeSelection.marginMode
      : !isCrossMarginUnsupported && persistedMarginMode
        ? persistedMarginMode
        : 'isolated';
  const onMarginModeSelect = useCallback(
    (nextMarginMode: MarginMode) => {
      setMarginModeSelection({
        contextKey: marginModeContextKey,
        marginMode: nextMarginMode,
      });
      setIsSavedMarginModeRuledOut(false);
      saveMarginMode(nextMarginMode);
    },
    [marginModeContextKey, saveMarginMode],
  );
  const {
    lock: marginModeLock,
    isResolved: isMarginModeLockResolved,
    isPending: isMarginModeLockReadPending,
    refresh: refreshMarginModeLock,
  } = usePerpsMarginModeLock({
    symbol,
    providerId: market.providerId,
    enabled: isCrossMarginAvailableForMarket,
    refreshKey: currentMarketPosition?.leverage?.type,
  });
  // Re-read on return to the screen: orders placed or canceled elsewhere may
  // have changed the venue lock while this form stayed mounted.
  const wasScreenFocusedRef = useRef(isScreenFocused);
  useEffect(() => {
    if (isScreenFocused && !wasScreenFocusedRef.current) {
      refreshMarginModeLock();
    }
    wasScreenFocusedRef.current = isScreenFocused;
  }, [isScreenFocused, refreshMarginModeLock]);
  const venueLockedMarginMode =
    marginModeLock?.status === 'locked' ? marginModeLock.marginMode : undefined;
  // The venue refuses a mode change while a position, resting order, or TWAP
  // is open, so that mode wins over the picker. Undefined keeps the isolated
  // default.
  const resolveOrderMarginMode = useCallback(
    (position?: Position | null): MarginMode | undefined =>
      !isCrossMarginUnsupported
        ? (position?.leverage?.type ??
          venueLockedMarginMode ??
          selectedMarginMode)
        : undefined,
    [isCrossMarginUnsupported, venueLockedMarginMode, selectedMarginMode],
  );
  const marginMode =
    resolveOrderMarginMode(currentMarketPosition) ?? 'isolated';
  // Fail closed: until the venue answers for this account and market, keep the
  // picker on the current mode instead of offering a switch it may refuse.
  const isMarginModeLocked =
    isCrossMarginAvailableForMarket &&
    (!!currentMarketPosition ||
      venueLockedMarginMode !== undefined ||
      !isMarginModeLockResolved);
  const marginModeLockReason: MarginModeLockReason | undefined =
    !isCrossMarginAvailableForMarket
      ? undefined
      : currentMarketPosition
        ? 'position'
        : marginModeLock?.status === 'locked'
          ? marginModeLock.reason
          : undefined;
  const onLockedMarginModePress = useCallback(() => {
    if (!marginModeLockReason) {
      return;
    }
    showToast(
      PerpsToastOptions.formValidation.orderForm.marginModeLocked(
        marginModeLockReason,
      ),
    );
  }, [marginModeLockReason, showToast, PerpsToastOptions]);
  // Keep the displayed choice through a metadata reload, but hold submission
  // until the current restrictions and the subsequent venue read arrive.
  // An `unavailable` lock answer does not hold it; the venue re-checks at submit.
  const isMarginModeLockPending =
    isCrossMarginAvailable &&
    (isMarketDataLoading || !marketData || isMarginModeLockReadPending);
  const isMarginModeLockPendingRef = useRef(isMarginModeLockPending);
  useLayoutEffect(() => {
    isMarginModeLockPendingRef.current = isMarginModeLockPending;
  }, [isMarginModeLockPending]);

  const prices = usePerpsLivePrices({
    providerId: market.providerId,
    symbols: [symbol],
    throttleMs: 1000,
  });
  const currentPrice = prices[symbol];
  const currentTopOfBook = usePerpsTopOfBook({
    symbol,
    providerId: market.providerId,
  });

  const assetData = useMemo(() => {
    if (!currentPrice) {
      return { price: 0, change: 0, markPrice: 0 };
    }
    const price = Number.parseFloat(currentPrice.price || '0');
    const markPrice = Number.parseFloat(currentPrice.markPrice || '0');
    const change = Number.parseFloat(currentPrice.percentChange24h || '0');
    return {
      price: Number.isNaN(price) ? 0 : price,
      markPrice: Number.isNaN(markPrice) ? 0 : markPrice,
      change: Number.isNaN(change) ? 0 : change,
    };
  }, [currentPrice]);
  const latestMidPriceRef = useRef(assetData.price);
  useLayoutEffect(() => {
    latestMidPriceRef.current = assetData.price;
  }, [assetData.price]);

  const marketDataBlockingReason = getMarketDataBlockingReason({
    isLoading: isLoadingMarketData,
    hasError: Boolean(marketDataError),
    price: assetData.price,
  });
  const isMarketDataBlocking = marketDataBlockingReason !== null;
  const chaseMaxDistanceBps =
    chaseMaxDistanceUnit === 'percent'
      ? parsedChaseMaxDistance * 100
      : assetData.price > 0
        ? (parsedChaseMaxDistance / assetData.price) * BASIS_POINTS_DIVISOR
        : Number.NaN;
  const isChaseMaxDistanceBpsResolvable =
    chaseMaxDistanceUnit === 'percent' || assetData.price > 0;
  const isChaseMaxDistanceInvalid =
    orderForm.type === 'chase' &&
    chaseMaxDistance.trim().length > 0 &&
    (!isChaseMaxDistanceNumeric ||
      !Number.isFinite(parsedChaseMaxDistance) ||
      parsedChaseMaxDistance <= 0 ||
      (isChaseMaxDistanceBpsResolvable &&
        (!Number.isFinite(chaseMaxDistanceBps) ||
          chaseMaxDistanceBps >= BASIS_POINTS_DIVISOR)));
  const chaseMaxDistanceErrorMessage = strings(
    chaseMaxDistanceUnit === 'usd'
      ? 'perps.order.validation.chase_max_distance_usd'
      : 'perps.order.validation.chase_max_distance_percent',
  );

  const normalizedTriggerPrice = canonicalizeOrderPrice(
    triggerPrice,
    szDecimals,
  );
  const normalizedLimitPrice = canonicalizeOrderPrice(
    orderForm.limitPrice,
    szDecimals,
  );
  // An order-book row fill sizes the order by the row's exact base size until
  // the amount or the field it filled changes. A field the order type does not
  // use holds no price.
  const orderBookFillFieldPrices: Record<
    PerpsOrderPriceField,
    string | undefined
  > = {
    limit: isLimitExecutionOrderType(orderForm.type)
      ? normalizedLimitPrice
      : undefined,
    trigger: isTriggerOrderType(orderForm.type)
      ? normalizedTriggerPrice
      : undefined,
    scaleStart: isScaleOrder ? scaleStartPrice : undefined,
    scaleEnd: isScaleOrder ? scaleEndPrice : undefined,
    // Chase keeps a distance from the live price, so the tapped price stands
    // while the distance the tap wrote does.
    chaseMaxDistance:
      orderForm.type === 'chase' &&
      orderBookChaseEntry?.distance === chaseMaxDistance
        ? orderBookChaseEntry.price
        : undefined,
  };
  const orderBookFillPrice =
    orderBookSizeFill && orderBookFillFieldPrices[orderBookSizeFill.field];
  const orderBookFillSize =
    orderBookSizeFill !== undefined &&
    orderBookFillPrice !== undefined &&
    orderBookSizeFill.amount === orderForm.amount &&
    new BigNumber(orderBookSizeFill.price).eq(orderBookFillPrice)
      ? orderBookSizeFill.size
      : undefined;
  // Once the amount or price moves off the fill, drop it: setting them back
  // is a new entry and sizes from the amount.
  useEffect(() => {
    if (orderBookSizeFill !== undefined && orderBookFillSize === undefined) {
      clearOrderBookSizeFill();
    }
  }, [clearOrderBookSizeFill, orderBookFillSize, orderBookSizeFill]);

  const effectiveInputPrice = useMemo(
    () =>
      getProspectiveExecutionPrice({
        orderType: orderForm.type,
        limitPrice: normalizedLimitPrice,
        triggerPrice: normalizedTriggerPrice,
        marketPrice: assetData.price,
      }),
    [
      assetData.price,
      normalizedLimitPrice,
      normalizedTriggerPrice,
      orderForm.type,
    ],
  );

  const reduceOnlyPositionError = useMemo(
    () =>
      getReduceOnlyPositionError({
        reduceOnly,
        direction: orderForm.direction,
        position: currentMarketPosition,
      }),
    [currentMarketPosition, orderForm.direction, reduceOnly],
  );
  const keepReduceOnlySizeEmpty =
    Boolean(reduceOnlyPositionError) && !isReduceOnlyPositionLoading;

  // Reduce-only orders close existing size; slider 100% is the open position,
  // not available-margin × leverage. Position errors keep the margin-based
  // range so the slider stays movable while the size field stays empty.
  // While the position stream is unresolved, keep the margin-based range and
  // typed size — same as notices skipping until the snapshot can be evaluated.
  const sizeSliderMaxAmount = useMemo(() => {
    if (!reduceOnly || isReduceOnlyPositionLoading || keepReduceOnlySizeEmpty) {
      return maxPossibleAmount;
    }

    return getReduceOnlyMaxUsdAmount({
      positionSize: currentMarketPosition?.size,
      price: effectiveInputPrice,
    });
  }, [
    currentMarketPosition?.size,
    effectiveInputPrice,
    isReduceOnlyPositionLoading,
    keepReduceOnlySizeEmpty,
    maxPossibleAmount,
    reduceOnly,
  ]);

  const {
    sizeInput,
    sizeSlider,
    effectiveUsdAmount,
    exactAssetAmount,
    commitPendingSliderPreview,
    isAtMaxAmount,
  } = usePerpsProSizeInput({
    usdAmount: orderForm.amount,
    setAmount,
    assetSymbol: symbol,
    effectivePrice: effectiveInputPrice,
    szDecimals,
    maxPossibleAmount: sizeSliderMaxAmount,
    maxDigits: MAX_PERPS_INPUT_DIGITS,
    keepSizeEmpty: keepReduceOnlySizeEmpty,
    preserveMaxIntent: orderForm.type === 'chase',
    preserveAssetIntent: isVenueSizedScale,
    fillAssetAmount: orderBookFillSize,
  });
  // A slider preview or typed draft is a new size intent, so the row size only
  // sizes, validates and places the order while the amount in use is the
  // filled one.
  const exactOrderBookFillSize =
    orderBookSizeFill !== undefined &&
    new BigNumber(effectiveUsdAmount).eq(orderBookSizeFill.amount)
      ? orderBookFillSize
      : undefined;
  const isTwapOrder = orderForm.type === 'twap';
  const isChaseOrder = orderForm.type === 'chase';
  const orderProviderId = isTwapOrder
    ? resolvedTwapProviderId
    : isScaleOrder
      ? scaleProviderId
      : isChaseOrder
        ? (chaseProviderId ?? undefined)
        : isTriggerOrderType(orderForm.type)
          ? resolvedTriggerProviderId
          : market.providerId;
  const isTwapEnabledRef = useRef(isTwapEnabled);
  const resolvedTwapProviderIdRef = useRef(resolvedTwapProviderId);
  const checkTwapOrderSupportRef = useRef(checkTwapOrderSupport);

  useLayoutEffect(() => {
    isTwapEnabledRef.current = isTwapEnabled;
    resolvedTwapProviderIdRef.current = resolvedTwapProviderId;
    checkTwapOrderSupportRef.current = checkTwapOrderSupport;
  }, [checkTwapOrderSupport, isTwapEnabled, resolvedTwapProviderId]);

  useEffect(() => {
    if (isTwapOrder && !isTwapEnabled && !isTwapAvailabilityPending) {
      setOrderType('market');
      resetTwapDraft();
    }
  }, [
    isTwapAvailabilityPending,
    isTwapEnabled,
    isTwapOrder,
    resetTwapDraft,
    setOrderType,
  ]);

  const exactFullCloseSize = useMemo(() => {
    if (
      !reduceOnly ||
      !isAtMaxAmount ||
      isReduceOnlyPositionLoading ||
      keepReduceOnlySizeEmpty ||
      !currentMarketPosition?.size
    ) {
      return undefined;
    }

    const absolutePositionSize = new BigNumber(
      currentMarketPosition.size,
    ).abs();
    if (!absolutePositionSize.isFinite() || absolutePositionSize.lte(0)) {
      return undefined;
    }

    return isVenueSizedScale
      ? absolutePositionSize.toFixed()
      : formatPositionSize(absolutePositionSize.toFixed(), szDecimals);
  }, [
    currentMarketPosition?.size,
    isAtMaxAmount,
    isReduceOnlyPositionLoading,
    keepReduceOnlySizeEmpty,
    reduceOnly,
    isVenueSizedScale,
    szDecimals,
  ]);
  const isExactFullClose = exactFullCloseSize !== undefined;

  const scaleBaseSize =
    exactFullCloseSize ?? exactAssetAmount ?? exactOrderBookFillSize;
  // A live USD projection is display-only when the trader chose asset units.
  const scaleUsdAmount =
    scaleBaseSize === undefined ? effectiveUsdAmount : undefined;
  const scaleExecutionContext = useMemo(
    () => ({
      account: normalizedSelectedAddress,
      network,
      providerId: scaleProviderId,
      asset: orderForm.asset,
    }),
    [normalizedSelectedAddress, network, scaleProviderId, orderForm.asset],
  );
  const scaleExecutionContextRef = useRef<
    typeof scaleExecutionContext | undefined
  >(scaleExecutionContext);
  useLayoutEffect(() => {
    scaleExecutionContextRef.current = scaleExecutionContext;
    return () => {
      scaleExecutionContextRef.current = undefined;
    };
  }, [scaleExecutionContext]);

  const scalePreviewParams = useMemo<
    GetScalePriceLadderParams | undefined
  >(() => {
    const minPrice = Number(scaleStartPrice);
    const maxPrice = Number(scaleEndPrice);
    const count = Number(scaleTotalOrders);
    const skew = Number(scaleSizeSkew);
    const amount = scaleBaseSize ?? scaleUsdAmount;
    if (amount === undefined) return undefined;
    const exposure = new BigNumber(amount);
    if (
      !isScaleOrder ||
      !scaleProviderId ||
      !isScaleOrdersEnabled ||
      isScaleOrderSupportPending ||
      !Number.isFinite(minPrice) ||
      minPrice <= 0 ||
      !Number.isFinite(maxPrice) ||
      maxPrice <= minPrice ||
      !Number.isInteger(count) ||
      count < SCALE_ORDER_COUNT.min ||
      count > SCALE_ORDER_COUNT.max ||
      !Number.isFinite(skew) ||
      skew <= 0 ||
      !exposure.isFinite() ||
      !exposure.gt(0)
    )
      return undefined;
    return {
      symbol: orderForm.asset,
      minPrice,
      maxPrice,
      count,
      providerId: scaleProviderId,
      sizing:
        scaleBaseSize === undefined
          ? { usdAmount: amount, skew }
          : { size: scaleBaseSize, skew },
    };
  }, [
    scaleUsdAmount,
    scaleBaseSize,
    isScaleOrder,
    isScaleOrdersEnabled,
    isScaleOrderSupportPending,
    orderForm.asset,
    scaleEndPrice,
    scaleProviderId,
    scaleSizeSkew,
    scaleStartPrice,
    scaleTotalOrders,
  ]);
  const scalePreview = usePerpsScalePriceLadder(scalePreviewParams);

  const scaleLadderResult = useMemo<ScaleLadderResult>(() => {
    const minPrice = Number(scaleStartPrice);
    const maxPrice = Number(scaleEndPrice);
    const orderCount = Number(scaleTotalOrders);
    const skew = Number(scaleSizeSkew);
    const targetOrderValue = new BigNumber(effectiveUsdAmount);
    const targetExposure = new BigNumber(scaleBaseSize ?? effectiveUsdAmount);
    // A full close or an order-book row size is split as given rather than
    // grown to the USD target.
    const exactTotalSize = exactFullCloseSize ?? exactOrderBookFillSize;

    if (
      !Number.isFinite(minPrice) ||
      !Number.isFinite(maxPrice) ||
      minPrice <= 0 ||
      maxPrice <= 0
    ) {
      return { success: false, code: 'prices_required' };
    }
    if (minPrice >= maxPrice) {
      return { success: false, code: 'invalid_range' };
    }
    if (
      !Number.isInteger(orderCount) ||
      orderCount < SCALE_ORDER_COUNT.min ||
      orderCount > SCALE_ORDER_COUNT.max
    ) {
      return { success: false, code: 'invalid_order_count' };
    }
    if (!Number.isFinite(skew) || skew <= 0) {
      return { success: false, code: 'invalid_skew' };
    }
    if (!targetExposure.isFinite() || targetExposure.lte(0)) {
      return { success: false, code: 'size_required' };
    }
    if (
      scalePreviewParams &&
      scalePreview.result?.status === 'ready' &&
      scalePreview.result.sizingPreview
    ) {
      return (
        getVenueScalePreview(scalePreviewParams, scalePreview.result) ?? {
          success: false,
          code: 'calculation_error',
        }
      );
    }
    if (scaleProviderId !== PROVIDER_CONFIG.DefaultProvider) {
      if (scalePreview.isLoading) return { success: false, pending: true };
      if (scalePreview.error) {
        return {
          success: false,
          code: 'calculation_error',
          message: translatePerpsError(scalePreview.error.message),
        };
      }
      return { success: false, code: 'calculation_error' };
    }

    try {
      // TODO: Replace this composition with normalizeHyperLiquidScalePriceLadder once the controller exports it.
      const scalePrices = computeScalePriceLadder({
        minPrice,
        maxPrice,
        count: orderCount,
      }).map((price) => formatHyperLiquidPrice({ price, szDecimals }));
      if (new Set(scalePrices).size !== scalePrices.length) {
        return { success: false, code: 'invalid_range' };
      }

      const weights = scalePrices.map(
        (_price, index) => 1 + ((skew - 1) * index) / (orderCount - 1),
      );
      const weightTotal = weights.reduce(
        (total, weight) => total.plus(weight),
        new BigNumber(0),
      );
      const weightedAveragePrice = scalePrices
        .reduce(
          (total, price, index) =>
            total.plus(new BigNumber(price).times(weights[index])),
          new BigNumber(0),
        )
        .div(weightTotal);
      let totalSize =
        exactTotalSize ??
        targetOrderValue
          .div(weightedAveragePrice)
          .decimalPlaces(szDecimals, BigNumber.ROUND_CEIL)
          .toFixed(szDecimals);

      const buildRungs = (size: string) => {
        const sizes = splitScaleSizes({
          totalSize: Number(size),
          count: orderCount,
          szDecimals,
          skew,
        });
        return scalePrices.map((price, index) => ({
          index,
          price,
          size: sizes[index],
        }));
      };
      const getOrderValue = (rungs: PerpsProScaleOrderModel['rungs']) =>
        rungs.reduce(
          (total, rung) =>
            total.plus(new BigNumber(rung.size).times(rung.price)),
          new BigNumber(0),
        );

      let rungs = buildRungs(totalSize);
      let orderValue = getOrderValue(rungs);
      if (exactTotalSize === undefined && orderValue.lt(targetOrderValue)) {
        const sizeMultiplier = new BigNumber(10).pow(szDecimals);
        const initialSizeUnits = new BigNumber(totalSize)
          .times(sizeMultiplier)
          .integerValue(BigNumber.ROUND_HALF_UP);
        const maxSafeSizeUnits = new BigNumber(Number.MAX_SAFE_INTEGER);
        let lowerSizeUnits = initialSizeUnits;
        let upperLadder:
          | {
              sizeUnits: BigNumber;
              rungs: PerpsProScaleOrderModel['rungs'];
              orderValue: BigNumber;
            }
          | undefined;
        let sizeStep = new BigNumber(1);

        // Bracket a valid grid size exponentially so extreme accepted skews do
        // not block the UI by advancing one venue increment at a time.
        for (
          let attempt = 0;
          attempt < SCALE_SIZE_SEARCH_MAX_STEPS;
          attempt += 1
        ) {
          const candidateSizeUnits = initialSizeUnits.plus(sizeStep);
          if (candidateSizeUnits.gt(maxSafeSizeUnits)) {
            break;
          }
          const candidateSize = candidateSizeUnits
            .div(sizeMultiplier)
            .toFixed(szDecimals);
          const candidateRungs = buildRungs(candidateSize);
          const candidateOrderValue = getOrderValue(candidateRungs);

          if (candidateOrderValue.gte(targetOrderValue)) {
            upperLadder = {
              sizeUnits: candidateSizeUnits,
              rungs: candidateRungs,
              orderValue: candidateOrderValue,
            };
            break;
          }

          lowerSizeUnits = candidateSizeUnits;
          sizeStep = sizeStep.times(2);
        }

        if (!upperLadder) {
          return { success: false, code: 'minimum_lot' };
        }

        // Refine the bracket in bounded time. The upper endpoint always holds
        // a controller-accepted ladder that meets the requested notional.
        for (
          let attempt = 0;
          attempt < SCALE_SIZE_SEARCH_MAX_STEPS &&
          upperLadder.sizeUnits.minus(lowerSizeUnits).gt(1);
          attempt += 1
        ) {
          const candidateSizeUnits = lowerSizeUnits
            .plus(upperLadder.sizeUnits)
            .div(2)
            .integerValue(BigNumber.ROUND_FLOOR);
          const candidateSize = candidateSizeUnits
            .div(sizeMultiplier)
            .toFixed(szDecimals);
          const candidateRungs = buildRungs(candidateSize);
          const candidateOrderValue = getOrderValue(candidateRungs);

          if (candidateOrderValue.gte(targetOrderValue)) {
            upperLadder = {
              sizeUnits: candidateSizeUnits,
              rungs: candidateRungs,
              orderValue: candidateOrderValue,
            };
          } else {
            lowerSizeUnits = candidateSizeUnits;
          }
        }

        totalSize = upperLadder.sizeUnits
          .div(sizeMultiplier)
          .toFixed(szDecimals);
        rungs = upperLadder.rungs;
        orderValue = upperLadder.orderValue;
      }
      if (
        rungs.some(
          (rung) =>
            Number(rung.size) * Number(rung.price) < scaleMinimumOrderAmount,
        )
      ) {
        return { success: false, code: 'minimum_lot' };
      }

      return {
        success: true,
        rungs,
        minPrice: minPrice.toString(),
        maxPrice: maxPrice.toString(),
        orderCount,
        skew,
        orderValue: orderValue.toFixed(),
        totalSize: new BigNumber(totalSize).toFixed(),
      };
    } catch (error) {
      const normalizedError = ensureError(
        error,
        'usePerpsProOrderForm.calculateScaleLadder',
      );
      if (
        normalizedError.message === PERPS_ERROR_CODES.ORDER_SCALE_COUNT_INVALID
      ) {
        return { success: false, code: 'invalid_order_count' };
      }
      if (
        normalizedError.message === PERPS_ERROR_CODES.ORDER_SCALE_RANGE_INVALID
      ) {
        return { success: false, code: 'invalid_range' };
      }
      if (
        normalizedError.message === PERPS_ERROR_CODES.ORDER_SCALE_SIZE_TOO_SMALL
      ) {
        return { success: false, code: 'minimum_lot' };
      }

      Logger.error(normalizedError, {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
          component: 'usePerpsProOrderForm',
          action: 'calculate_scale_ladder',
        },
      });
      return { success: false, code: 'calculation_error' };
    }
  }, [
    effectiveUsdAmount,
    exactFullCloseSize,
    exactOrderBookFillSize,
    scaleBaseSize,
    scaleMinimumOrderAmount,
    scaleEndPrice,
    scaleSizeSkew,
    scaleStartPrice,
    scaleTotalOrders,
    scaleProviderId,
    scalePreviewParams,
    scalePreview.result,
    scalePreview.error,
    scalePreview.isLoading,
    szDecimals,
  ]);

  const [scaleObservationFormId] = useState(newPerpsUiObservationId);

  const scaleAveragePrice = useMemo(() => {
    if (scaleLadderResult.success) {
      return new BigNumber(scaleLadderResult.orderValue)
        .div(scaleLadderResult.totalSize)
        .toFixed();
    }

    const start = Number.parseFloat(scaleStartPrice);
    const end = Number.parseFloat(scaleEndPrice);
    return Number.isFinite(start) && Number.isFinite(end)
      ? ((start + end) / 2).toString()
      : undefined;
  }, [scaleEndPrice, scaleLadderResult, scaleStartPrice]);
  const calculationOrderType: OrderType = isScaleOrder
    ? 'limit'
    : orderForm.type;
  const calculationLimitPrice = isScaleOrder
    ? scaleAveragePrice
    : normalizedLimitPrice;
  const calculationUsdAmount =
    isScaleOrder && scaleLadderResult.success
      ? scaleLadderResult.orderValue
      : effectiveUsdAmount;
  const feeResults = usePerpsOrderFees({
    orderType: calculationOrderType,
    amount: calculationUsdAmount,
    symbol: orderForm.asset,
    providerId: orderProviderId,
    isClosing: reduceOnly,
    limitPrice: calculationLimitPrice,
    direction: orderForm.direction,
    currentAskPrice: currentTopOfBook?.bestAsk
      ? Number.parseFloat(currentTopOfBook.bestAsk)
      : undefined,
    currentBidPrice: currentTopOfBook?.bestBid
      ? Number.parseFloat(currentTopOfBook.bestBid)
      : undefined,
    includeFeeRateBreakdown: effectiveFeeDisplayMode === 'percentage',
  });
  // Size the max off the same resolved quote that drives the displayed fee.
  usePerpsQuotedFeeReservation(feeResults.totalFeeRate);
  const estimatedFees = feeResults.totalFee;
  const undiscountedEstimatedFees = feeResults.undiscountedTotalFee;
  // Scale endpoints are compared against the side of the book they would hit:
  // best ask for a long, best bid for a short. Top-of-book arrives on its own
  // stream and can be absent for the first frames; mid is not a substitute,
  // because a long between mid and best ask still rests. Stay undefined until
  // the relevant quote arrives so the warning is suppressed rather than wrong.
  const scaleCrossingReferencePrice = useMemo(() => {
    const topOfBookPrice = Number.parseFloat(
      (orderForm.direction === 'long'
        ? currentTopOfBook?.bestAsk
        : currentTopOfBook?.bestBid) ?? '',
    );
    return topOfBookPrice > 0 ? topOfBookPrice : undefined;
  }, [
    currentTopOfBook?.bestAsk,
    currentTopOfBook?.bestBid,
    orderForm.direction,
  ]);

  const isMarketOrder = calculationOrderType === 'market';
  const isTriggerMarketOrder =
    isTriggerOrderType(orderForm.type) &&
    getTriggerExecution(orderForm.type) === 'market';
  const hidesSlippage =
    isScaleOrder || isLimitExecutionOrderType(orderForm.type) || isTwapOrder;
  const hasValidAmount = isVenueSizedScale
    ? scaleLadderResult.success &&
      new BigNumber(scaleLadderResult.totalSize).gt(0)
    : Number.parseFloat(effectiveUsdAmount) > 0;

  const orderUsdAmount = useMemo(
    () => Number.parseFloat(effectiveUsdAmount) || 0,
    [effectiveUsdAmount],
  );
  const twapDuration = useMemo(
    () =>
      (Number.parseInt(twapDays, 10) || 0) *
        PERPS_TWAP_UI_CONFIG.HoursPerDay *
        PERPS_TWAP_UI_CONFIG.MinutesPerHour +
      (Number.parseInt(twapHours, 10) || 0) *
        PERPS_TWAP_UI_CONFIG.MinutesPerHour +
      (Number.parseInt(twapMinutes, 10) || 0),
    [twapDays, twapHours, twapMinutes],
  );
  const hasTwapDurationInput =
    twapDays !== '' || twapHours !== '' || twapMinutes !== '';
  const twapDurationMissing = isTwapOrder && !hasTwapDurationInput;
  const twapPartError =
    isTwapOrder &&
    ((twapDays !== '' &&
      Number.parseInt(twapDays, 10) > PERPS_TWAP_UI_CONFIG.MaximumDays) ||
      (twapHours !== '' &&
        Number.parseInt(twapHours, 10) > PERPS_TWAP_UI_CONFIG.MaximumHours) ||
      (twapMinutes !== '' &&
        Number.parseInt(twapMinutes, 10) >
          PERPS_TWAP_UI_CONFIG.MaximumMinutes));
  const twapDurationError =
    isTwapOrder &&
    hasTwapDurationInput &&
    (twapPartError ||
      twapDuration < PERPS_TWAP_UI_CONFIG.MinimumDurationMinutes ||
      twapDuration > PERPS_TWAP_UI_CONFIG.MaximumDurationMinutes);
  const twapDurationErrorMessage = twapDurationError
    ? strings(
        'perps.pro_order_form.twap.duration_range',
        PERPS_TWAP_UI_CONFIG.DurationRangeI18nValues,
      )
    : twapDurationMissing
      ? strings('perps.errors.orderValidation.twapDurationRequired')
      : undefined;
  const twapMinimumSizeError =
    isTwapOrder &&
    orderUsdAmount > 0 &&
    orderUsdAmount < PERPS_TWAP_UI_CONFIG.MinimumNotionalUsd;
  const {
    estimatedSlippageBps,
    isReady: isSlippageReady,
    canFillWithinSlippage,
  } = usePerpsEstimatedSlippage({
    symbol: orderForm.asset,
    providerId: market.providerId,
    sizeUsd: orderUsdAmount,
    currentPrice: assetData.price,
    maxSlippageBps: resolvedMaxSlippageBps,
    szDecimals: szDecimals ?? DECIMAL_PRECISION_CONFIG.FallbackSizeDecimals,
    reduceOnly,
    size: exactFullCloseSize,
    isBuy: orderForm.direction === 'long',
    enabled: isMarketOrder && hasValidAmount && isInitialized,
  });
  const liquidityError =
    isMarketOrder && hasValidAmount && isSlippageReady
      ? estimatedSlippageBps === null
        ? strings('perps.slippage.insufficient_depth')
        : canFillWithinSlippage === false
          ? strings('perps.slippage.cannot_fill')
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
    estimatedSlippageBps > resolvedMaxSlippageBps;

  const { effectivePrice, positionSize, marginRequired } = useMemo(
    () =>
      deriveOrderSizing({
        amount: calculationUsdAmount,
        orderType: calculationOrderType,
        limitPrice: calculationLimitPrice,
        triggerPrice: normalizedTriggerPrice,
        marketPrice: assetData.price,
        markPrice: assetData.markPrice,
        leverage: orderForm.leverage,
        szDecimals,
        isBuy: orderForm.direction === 'long',
        maxSlippageBps: resolvedMaxSlippageBps,
        isLoadingMarketData,
        size: exactOrderBookFillSize,
      }),
    [
      calculationUsdAmount,
      calculationOrderType,
      calculationLimitPrice,
      normalizedTriggerPrice,
      orderForm.leverage,
      orderForm.direction,
      assetData.price,
      assetData.markPrice,
      szDecimals,
      isLoadingMarketData,
      resolvedMaxSlippageBps,
      exactOrderBookFillSize,
    ],
  );
  const submissionPositionSize =
    isScaleOrder && scaleLadderResult.success
      ? scaleLadderResult.totalSize
      : (exactFullCloseSize ?? positionSize);
  const currentSubmissionState =
    orderForm.type === 'chase'
      ? JSON.stringify({
          type: orderForm.type,
          asset: orderForm.asset,
          direction: orderForm.direction,
          sizeIntent: isAtMaxAmount
            ? { mode: 'max' }
            : { mode: 'explicit', amount: orderForm.amount },
          leverage: orderForm.leverage,
          reduceOnly,
          chaseMaxDistance,
          chaseMaxDistanceUnit,
          selectedAddress: normalizedSelectedAddress,
          providerId: chaseProviderId,
          network,
          marginMode,
          marginModeContextKey,
          isCrossMarginUnsupported,
        })
      : isVenueSizedScale
        ? JSON.stringify({
            type: orderForm.type,
            asset: orderForm.asset,
            direction: orderForm.direction,
            sizeIntent: scalePreviewParams?.sizing,
            scaleStartPrice,
            scaleEndPrice,
            scaleTotalOrders,
            scaleSizeSkew,
            leverage: orderForm.leverage,
            reduceOnly,
            selectedAddress: normalizedSelectedAddress,
            providerId: scaleProviderId,
            network,
            marginMode,
            marginModeContextKey,
            isCrossMarginUnsupported,
          })
        : isTriggerOrderType(orderForm.type)
          ? JSON.stringify({
              type: orderForm.type,
              asset: orderForm.asset,
              direction: orderForm.direction,
              amount: orderForm.amount,
              leverage: orderForm.leverage,
              reduceOnly,
              triggerPrice: normalizedTriggerPrice,
              limitPrice: normalizedLimitPrice,
              maxSlippageBps: resolvedMaxSlippageBps,
              selectedAddress: normalizedSelectedAddress,
              providerId: orderProviderId,
              marketProviderId: market.providerId,
              network,
              marginMode,
              marginModeContextKey,
              isCrossMarginUnsupported,
            })
          : JSON.stringify({
              type: orderForm.type,
              marginMode,
              marginModeContextKey,
              isCrossMarginUnsupported,
            });
  const currentExecutionState = JSON.stringify({
    orderForm,
    reduceOnly,
    triggerPrice: normalizedTriggerPrice,
    selectedAddress: normalizedSelectedAddress,
    orderProviderId,
    marketProviderId: market.providerId,
    network,
    marginMode,
    marginModeContextKey,
    maxSlippageBps: resolvedMaxSlippageBps,
    ...(isTriggerOrderType(orderForm.type)
      ? {
          isTriggeredOrdersEnabled,
          isTriggerAvailabilityPending,
          supportedTriggerOrderTypes,
          resolvedTriggerProviderId,
        }
      : {}),
    ...(isTwapOrder
      ? {
          isTwapEnabled,
          isTwapAvailabilityPending,
          resolvedTwapProviderId,
          twapDuration,
          twapRandomize,
        }
      : {}),
    ...(isScaleOrder
      ? {
          scaleStartPrice,
          scaleEndPrice,
          scaleTotalOrders,
          scaleSizeSkew,
          scaleProviderId,
          isScaleOrdersEnabled,
          isScaleOrderSupportPending,
        }
      : {}),
    ...(isChaseOrder
      ? {
          chaseMaxDistance,
          chaseMaxDistanceUnit,
          isChaseEnabled,
          isChaseAvailabilityPending,
          chaseProviderId,
        }
      : {}),
  });
  const { checkBeforeSubmit } = usePerpsOrderSubmitGate(
    checkAccountSupport,
    currentExecutionState,
  );
  const currentComplianceState =
    orderForm.type === 'chase'
      ? JSON.stringify({
          submissionState: currentSubmissionState,
          effectivePrice: new BigNumber(effectivePrice || 0).toFixed(),
          effectivePositionSize: new BigNumber(
            submissionPositionSize || 0,
          ).toFixed(),
          effectiveUsdAmount: new BigNumber(effectiveUsdAmount || 0).toFixed(),
        })
      : currentSubmissionState;
  useLayoutEffect(() => {
    submissionStateRef.current = currentSubmissionState;
    complianceStateRef.current = currentComplianceState;
  }, [currentComplianceState, currentSubmissionState]);
  const effectiveMarginRequired =
    isScaleOrder && scaleLadderResult.success
      ? calculateMarginRequired({
          amount: scaleLadderResult.orderValue,
          leverage: orderForm.leverage,
        })
      : marginRequired;
  const scaleRungs = useMemo(
    () => (scaleLadderResult.success ? scaleLadderResult.rungs : []),
    [scaleLadderResult],
  );
  const scaleAnalyticsProperties = useMemo(() => {
    const minPrice = Number(scaleStartPrice);
    const maxPrice = Number(scaleEndPrice);
    const orderCount = Number(scaleTotalOrders);
    const skew = Number(scaleSizeSkew);
    const orderValue = Number(
      scaleLadderResult.success
        ? scaleLadderResult.orderValue
        : effectiveUsdAmount,
    );
    const scaleRangePercentage = getScaleRangePercentage(minPrice, maxPrice);

    return {
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.ORDER_TYPE]: PERPS_EVENT_VALUE.ORDER_TYPE.SCALE,
      [PERPS_EVENT_PROPERTY.ORDER_VALUE]:
        Number.isFinite(orderValue) && orderValue > 0 ? orderValue : undefined,
      [PERPS_EVENT_PROPERTY.SCALE_ORDER_COUNT]: Number.isInteger(orderCount)
        ? orderCount
        : undefined,
      [PERPS_EVENT_PROPERTY.SCALE_RANGE_PCT]: scaleRangePercentage,
      [PERPS_EVENT_PROPERTY.SCALE_SKEW]: Number.isFinite(skew)
        ? skew
        : undefined,
      [PERPS_EVENT_PROPERTY.REDUCE_ONLY]: reduceOnly,
    };
  }, [
    effectiveUsdAmount,
    orderForm.asset,
    reduceOnly,
    scaleEndPrice,
    scaleLadderResult,
    scaleSizeSkew,
    scaleStartPrice,
    scaleTotalOrders,
  ]);

  const canCalculateScaleLiquidation =
    scaleLadderResult.success &&
    !isPositionStreamLoading &&
    !currentMarketPosition;
  const liquidationEntryPrice =
    isScaleOrder && !canCalculateScaleLiquidation ? 0 : effectivePrice;
  const liquidationPriceParams = useMemo(
    () => ({
      entryPrice: liquidationEntryPrice,
      leverage: orderForm.leverage,
      direction: orderForm.direction,
      asset: orderForm.asset,
    }),
    [
      liquidationEntryPrice,
      orderForm.leverage,
      orderForm.direction,
      orderForm.asset,
    ],
  );
  const {
    liquidationPrice: isolatedLiquidationPrice,
    isCalculating: isLiquidationCalculating,
  } = usePerpsLiquidationPrice(liquidationPriceParams);
  // A Cross order liquidates against the whole cross account, including an
  // order that changes an open position, so the controller estimates it. A
  // Scale ladder stays unknown.
  const { account: liveAccount } = usePerpsLiveAccount({
    // Subscribe before Cross is selected so the estimate re-reads the account
    // as soon as it changes.
    enabled: isCrossMarginAvailableForMarket || marginMode === 'cross',
  });
  const { estimate: crossLiquidationEstimate } =
    usePerpsCrossLiquidationEstimate({
      enabled: marginMode === 'cross' && !isScaleOrder && hasValidAmount,
      symbol: orderForm.asset,
      direction: orderForm.direction,
      // A max close submits the exact position size, so estimate that size.
      size: submissionPositionSize,
      entryPrice: effectivePrice,
      leverage: orderForm.leverage,
      providerId: market.providerId ?? PROVIDER_CONFIG.DefaultProvider,
      refreshKey: getCrossLiquidationRefreshKey({
        account: liveAccount,
        positionSize: currentMarketPosition?.size,
      }),
      debounceMs: PERFORMANCE_CONFIG.ValidationDebounceMs,
    });
  const presentedCrossLiquidation = presentCrossLiquidationEstimate({
    estimate: crossLiquidationEstimate,
    hasValidAmount,
  });
  const crossLiquidationPrice = presentedCrossLiquidation.rawPrice;
  const crossLiquidationDisplay = presentedCrossLiquidation.display;
  const liquidationPrice =
    marginMode === 'cross'
      ? crossLiquidationPrice || undefined
      : isolatedLiquidationPrice;

  const {
    summaryDisplay: positionModifySummaryDisplay,
    isAwaitingFirstPreview: isAwaitingPositionModifyPreview,
  } = usePerpsProPositionModifyPreview({
    position: currentMarketPosition,
    direction: orderForm.direction,
    size: submissionPositionSize,
    price: effectivePrice,
    leverage: orderForm.leverage,
    reduceOnly,
    feeAmountUsd:
      typeof estimatedFees === 'number' && estimatedFees > 0
        ? estimatedFees
        : undefined,
    providerId: orderProviderId ?? currentMarketPosition?.providerId,
    hasValidAmount,
    // perps-controller 26.0.0 projects held Cross positions; the before→after
    // row stays off for them until product signs off on Cross projections.
    enabled:
      isPositionModifyPreviewEnabled &&
      !isScaleOrder &&
      !isTwapOrder &&
      currentMarketPosition?.leverage?.type !== 'cross',
  });

  const existingPositionLeverageForValidation =
    currentMarketPosition?.leverage?.value;
  const effectiveOrderForm = useMemo(
    () => ({
      ...orderForm,
      amount: calculationUsdAmount,
      type: calculationOrderType,
      limitPrice: calculationLimitPrice,
    }),
    [
      calculationLimitPrice,
      calculationOrderType,
      calculationUsdAmount,
      orderForm,
    ],
  );

  const reduceOnlyValidation = useMemo(
    () =>
      validateReduceOnlyOrder({
        reduceOnly,
        direction: orderForm.direction,
        orderSize: submissionPositionSize,
        position: currentMarketPosition,
      }),
    [
      reduceOnly,
      orderForm.direction,
      submissionPositionSize,
      currentMarketPosition,
    ],
  );

  const orderValidation = usePerpsOrderValidation({
    orderForm: effectiveOrderForm,
    positionSize: submissionPositionSize,
    assetPrice: assetData.price,
    spendableBalance,
    // Reduce-only orders release margin from the existing position; they don't
    // draw from spendableBalance. Pass '0' so the balance gate is not triggered
    // for a valid close/reduce when free collateral is low.
    marginRequired: reduceOnly ? '0' : effectiveMarginRequired || '0',
    existingPositionLeverage: existingPositionLeverageForValidation,
    // Skip protocol validation until position data is ready so we don't flash
    // unrelated errors while waiting for the position snapshot.
    skipValidation:
      isAvailableToTradeLoading ||
      isReduceOnlyPositionLoading ||
      (orderForm.type === 'chase' &&
        (!isChaseEnabled || chaseProviderId === null)),
    // Providers re-derive the size from a USD amount, so exact sizes omit it.
    originalUsdAmount:
      isExactFullClose || isScaleOrder || exactOrderBookFillSize !== undefined
        ? undefined
        : effectiveUsdAmount,
    reduceOnly,
    isFullClose: reduceOnlyValidation.isFullClose || isExactFullClose,
    providerId:
      orderForm.type === 'chase'
        ? (chaseProviderId ?? undefined)
        : orderProviderId,
    triggerPrice: normalizedTriggerPrice,
    midPrice: assetData.price,
    szDecimals,
    twapDuration: isTwapOrder ? twapDuration : undefined,
    twapRandomize: isTwapOrder ? twapRandomize : undefined,
    suppressedProtocolErrorCodes: isTwapOrder
      ? TWAP_OWNED_PROTOCOL_ERROR_CODES
      : undefined,
    maxLeverage: marketData?.maxLeverage,
  });
  const { validateNow } = orderValidation;
  const scaleValidationInputKey = JSON.stringify({
    orderForm: effectiveOrderForm,
    positionSize: submissionPositionSize,
    spendableBalance,
    marginRequired: reduceOnly ? '0' : effectiveMarginRequired || '0',
    existingPositionLeverage: existingPositionLeverageForValidation,
    skipValidation: isAvailableToTradeLoading || isReduceOnlyPositionLoading,
    reduceOnly,
    isFullClose: reduceOnlyValidation.isFullClose || isExactFullClose,
    triggerPrice: normalizedTriggerPrice,
    szDecimals,
    providerId: orderProviderId,
  });
  const currentScalePlacementSnapshot = useMemo(
    () => ({
      assetPrice: assetData.price,
      currentMarketPosition,
      effectiveMarginRequired,
      effectivePrice,
      feeResults,
      isExactFullClose,
      isReduceOnlyPositionLoading,
      normalizedLimitPrice,
      normalizedTriggerPrice,
      orderForm,
      reduceOnly,
      reduceOnlyValidation,
      scaleLadderResult,
      scaleValidationInputKey,
      submissionPositionSize,
      szDecimals,
      validateNow,
    }),
    [
      assetData.price,
      currentMarketPosition,
      effectiveMarginRequired,
      effectivePrice,
      feeResults,
      isExactFullClose,
      isReduceOnlyPositionLoading,
      normalizedLimitPrice,
      normalizedTriggerPrice,
      orderForm,
      reduceOnly,
      reduceOnlyValidation,
      scaleLadderResult,
      scaleValidationInputKey,
      submissionPositionSize,
      szDecimals,
      validateNow,
    ],
  );
  const isScalePreviewCurrent = scalePreview.isCurrent;
  useLayoutEffect(() => {
    if (!__DEV__) return;
    if (!isScaleOrder || !isScreenFocused) {
      unmountPerpsUiScaleForm(scaleObservationFormId);
      return;
    }
    recordPerpsUiScaleForm({
      formId: scaleObservationFormId,
      mounted: true,
      scope: {
        account: normalizedSelectedAddress || null,
        provider: scaleProviderId ?? null,
        network,
        market: orderForm.asset,
      },
      input: {
        minPrice: scaleStartPrice,
        maxPrice: scaleEndPrice,
        count: scaleTotalOrders,
        skew: scaleSizeSkew,
        size: scaleBaseSize,
        usdAmount: effectiveUsdAmount,
        isBuy: orderForm.direction === 'long',
        reduceOnly,
        leverage: orderForm.leverage,
      },
      previewGeneration: scalePreview.observationGeneration,
      previewSequence: scalePreview.observationSequence,
      loading: scalePreview.isLoading,
      stale:
        !isScalePreviewCurrent() ||
        scalePreview.isLoading ||
        !scaleLadderResult.success,
      source: isVenueSizedScale ? 'venue' : 'estimate',
      displayedLeverage: orderForm.leverage,
      preview: scalePreview.result,
      expectedRequest:
        scaleLadderResult.success && scaleProviderId
          ? buildPerpsScaleOrderParams({
              asset: orderForm.asset,
              isBuy: orderForm.direction === 'long',
              size: submissionPositionSize,
              usdAmount: scaleLadderResult.sizingIntent?.usdAmount,
              effectivePrice,
              leverage: orderForm.leverage,
              maxSlippageBps: resolvedMaxSlippageBps,
              reduceOnly,
              providerId: scaleProviderId,
              marginMode: resolveOrderMarginMode(currentMarketPosition),
              isFullClose: reduceOnly
                ? reduceOnlyValidation.isFullClose || isExactFullClose
                : undefined,
              trackingData: undefined,
              scaleMinPrice: scaleLadderResult.minPrice,
              scaleMaxPrice: scaleLadderResult.maxPrice,
              scaleNumOrders: scaleLadderResult.orderCount,
              scaleSkew: scaleLadderResult.skew,
              expectedScaleLadder: scaleLadderResult.expectedScaleLadder,
            })
          : null,
      ladder: scaleLadderResult.success
        ? scaleLadderResult.rungs.map(({ price, size }) => ({ price, size }))
        : null,
    });
  }, [
    scaleObservationFormId,
    isScaleOrder,
    isScreenFocused,
    normalizedSelectedAddress,
    scaleProviderId,
    network,
    orderForm.asset,
    orderForm.direction,
    orderForm.leverage,
    scaleStartPrice,
    scaleEndPrice,
    scaleTotalOrders,
    scaleSizeSkew,
    scaleBaseSize,
    effectiveUsdAmount,
    reduceOnly,
    scalePreview.observationGeneration,
    scalePreview.observationSequence,
    scalePreview.isLoading,
    isScalePreviewCurrent,
    scalePreview.result,
    scaleLadderResult,
    isVenueSizedScale,
    submissionPositionSize,
    effectivePrice,
    resolvedMaxSlippageBps,
    reduceOnlyValidation.isFullClose,
    isExactFullClose,
    resolveOrderMarginMode,
    currentMarketPosition,
  ]);
  useLayoutEffect(
    () => () => unmountPerpsUiScaleForm(scaleObservationFormId),
    [scaleObservationFormId],
  );

  const scalePlacementSnapshotRef = useRef(currentScalePlacementSnapshot);
  useLayoutEffect(() => {
    scalePlacementSnapshotRef.current = currentScalePlacementSnapshot;
  }, [currentScalePlacementSnapshot]);
  const validateLatestScalePlacement = useCallback(
    async (isCurrent: () => boolean) => {
      for (
        let attempt = 0;
        attempt < SCALE_VALIDATION_MAX_ATTEMPTS;
        attempt += 1
      ) {
        const snapshot = scalePlacementSnapshotRef.current;
        const validationResult = await snapshot.validateNow();
        if (!isCurrent()) return undefined;
        const latestSnapshot = scalePlacementSnapshotRef.current;
        if (
          snapshot.scaleValidationInputKey ===
          latestSnapshot.scaleValidationInputKey
        ) {
          return { snapshot: latestSnapshot, validationResult };
        }
      }
      return undefined;
    },
    [],
  );
  const chaseValidationInputKey = JSON.stringify({
    asset: orderForm.asset,
    direction: orderForm.direction,
    amount: effectiveUsdAmount,
    leverage: orderForm.leverage,
    spendableBalance,
    isAvailableToTradeLoading,
    currentPositionIdentity: currentMarketPosition
      ? {
          symbol: currentMarketPosition.symbol,
          size: currentMarketPosition.size,
          providerId: currentMarketPosition.providerId ?? null,
        }
      : null,
    existingPositionLeverage: currentMarketPosition
      ? {
          type: currentMarketPosition.leverage.type,
          value: currentMarketPosition.leverage.value,
        }
      : null,
    reduceOnly,
    isReduceOnlyPositionLoading,
    isFullClose: reduceOnlyValidation.isFullClose || isExactFullClose,
    providerId: chaseProviderId,
  });
  const currentChasePlacementSnapshot = useMemo(
    () => ({
      assetPrice: assetData.price,
      chaseValidationInputKey,
      currentMarketPosition,
      effectiveMarginRequired,
      effectivePrice,
      effectiveUsdAmount,
      feeResults,
      isExactFullClose,
      isReduceOnlyPositionLoading,
      orderForm,
      reduceOnly,
      reduceOnlyValidation,
      submissionPositionSize,
      validateNow,
    }),
    [
      assetData.price,
      chaseValidationInputKey,
      currentMarketPosition,
      effectiveMarginRequired,
      effectivePrice,
      effectiveUsdAmount,
      feeResults,
      isExactFullClose,
      isReduceOnlyPositionLoading,
      orderForm,
      reduceOnly,
      reduceOnlyValidation,
      submissionPositionSize,
      validateNow,
    ],
  );
  const chasePlacementSnapshotRef = useRef(currentChasePlacementSnapshot);
  useLayoutEffect(() => {
    chasePlacementSnapshotRef.current = currentChasePlacementSnapshot;
  }, [currentChasePlacementSnapshot]);
  const validateLatestChasePlacement = useCallback(async () => {
    for (
      let attempt = 0;
      attempt < CHASE_VALIDATION_MAX_ATTEMPTS;
      attempt += 1
    ) {
      const snapshot = chasePlacementSnapshotRef.current;
      const validationResult = await snapshot.validateNow();
      const latestSnapshot = chasePlacementSnapshotRef.current;
      if (
        snapshot.chaseValidationInputKey ===
        latestSnapshot.chaseValidationInputKey
      ) {
        return { snapshot, validationResult };
      }
    }
    return undefined;
  }, []);

  const filteredErrors = useMemo(() => {
    const sizePositiveMsg = strings(
      'perps.errors.orderValidation.sizePositive',
    );
    const withoutSize = orderValidation.errors.filter(
      (err) => err !== sizePositiveMsg,
    );
    const fieldMessages = new Set(
      orderValidation.fieldIssues.map(getOrderFormFieldIssueMessage),
    );
    return withoutSize.filter((err) => !fieldMessages.has(err));
  }, [orderValidation.errors, orderValidation.fieldIssues]);
  const scaleValidationNotice = useMemo<PerpsProOrderNotice | undefined>(() => {
    if (
      !isScaleOrder ||
      !hasScaleValidationInteraction ||
      scaleLadderResult.success ||
      'pending' in scaleLadderResult
    ) {
      return undefined;
    }
    return {
      id: 'scale',
      variant: 'banner',
      message:
        scaleLadderResult.message ??
        getScaleValidationMessage(
          scaleLadderResult.code,
          scaleMinimumOrderAmount,
        ),
    };
  }, [
    hasScaleValidationInteraction,
    isScaleOrder,
    scaleLadderResult,
    scaleMinimumOrderAmount,
  ]);

  useEffect(() => {
    if (
      !isScaleOrder ||
      !hasScaleValidationInteraction ||
      scaleLadderResult.success ||
      'pending' in scaleLadderResult
    ) {
      lastTrackedScaleValidationRef.current = undefined;
      return;
    }
    if (lastTrackedScaleValidationRef.current === scaleLadderResult.code) {
      return;
    }

    lastTrackedScaleValidationRef.current = scaleLadderResult.code;
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.SCALE_VALIDATION_ERROR_SHOWN,
      [PERPS_EVENT_PROPERTY.ERROR_TYPE]: scaleLadderResult.code,
      ...scaleAnalyticsProperties,
    });
  }, [
    hasScaleValidationInteraction,
    isScaleOrder,
    scaleAnalyticsProperties,
    scaleLadderResult,
    track,
  ]);

  const tpslDirection =
    positionModifySummaryDisplay.tpslDirection ?? orderForm.direction;
  const crossLiquidationPriceForTpSl = liquidationPriceForOrderSide({
    liquidationPrice: crossLiquidationPrice,
    existingSignedSize: Number.parseFloat(currentMarketPosition?.size ?? '0'),
    orderSize: Number.parseFloat(submissionPositionSize),
    orderIsLong: orderForm.direction === 'long',
    checkIsLong: tpslDirection === 'long',
  });
  const {
    doesStopLossRiskLiquidation,
    isTakeProfitPriceInvalid,
    isStopLossPriceInvalid,
    tpslPriceType,
  } = getPerpsOrderTpSlWarnings({
    orderType: orderForm.type,
    limitPrice: normalizedLimitPrice,
    direction: tpslDirection,
    takeProfitPrice: orderForm.takeProfitPrice,
    stopLossPrice: orderForm.stopLossPrice,
    liquidationPrice:
      marginMode === 'cross'
        ? crossLiquidationPriceForTpSl || undefined
        : (positionModifySummaryDisplay.tpslLiquidationPrice ??
          liquidationPrice),
    marketPrice: assetData.price,
  });
  const standardOrderToastOptions =
    isScaleOrder ||
    isLimitExecutionOrderType(orderForm.type) ||
    isTriggerOrderType(orderForm.type)
      ? PerpsToastOptions.orderManagement.limit
      : PerpsToastOptions.orderManagement.market;
  const chaseConfirmationPositionSizeRef = useRef(submissionPositionSize);
  const isChaseExecutionRef = useRef(false);
  const scaleExecutionIsCurrentRef = useRef<(() => boolean) | undefined>(
    undefined,
  );

  const { placeOrder: executeOrder, isPlacing } = usePerpsOrderExecution({
    onSuccess: (_position, result) => {
      // A resting order or TWAP now binds the market's margin mode.
      refreshMarginModeLock();
      if (isScaleOrder) {
        return;
      }
      const confirmationPositionSize = isChaseExecutionRef.current
        ? chaseConfirmationPositionSizeRef.current
        : (result?.submittedSize ?? submissionPositionSize);
      const toast = isTwapOrder
        ? PerpsToastOptions.orderManagement.twap.confirmed(
            orderForm.direction,
            confirmationPositionSize,
            orderForm.asset,
            twapDuration,
          )
        : isChaseExecutionRef.current
          ? PerpsToastOptions.orderManagement.chase.confirmed(
              orderForm.direction,
              confirmationPositionSize,
              orderForm.asset,
            )
          : standardOrderToastOptions.confirmed(
              orderForm.direction,
              confirmationPositionSize,
              orderForm.asset,
            );
      showToast(toast);
      // Lighter copy trade has no sheet. The balance-order screen was opened
      // over the feed; after the order is in, return there instead of leaving
      // the trader on the order form.
      if (stayOnCurrentScreen) {
        navigation.goBack();
      }
    },
    onError: (error) => {
      if (isScaleOrder && scaleExecutionIsCurrentRef.current?.() === false)
        return;
      if (
        isChaseExecutionRef.current &&
        isPerpsErrorCode(error, PERPS_ERROR_CODES.ORDER_CHASE_LIMIT_REACHED)
      ) {
        trackChaseConcurrencyLimitHit();
      }
      const toast = isTwapOrder
        ? PerpsToastOptions.orderManagement.twap.creationFailed(error)
        : isChaseExecutionRef.current
          ? PerpsToastOptions.orderManagement.chase.creationFailed(error)
          : standardOrderToastOptions.creationFailed(error);
      showToast(toast);
    },
  });

  const hasTpslBlocker =
    !reduceOnly &&
    !isTriggerOrderType(orderForm.type) &&
    (doesStopLossRiskLiquidation ||
      isTakeProfitPriceInvalid ||
      isStopLossPriceInvalid);
  const directionTrackingValue =
    orderForm.direction === 'long'
      ? PERPS_EVENT_VALUE.DIRECTION.LONG
      : PERPS_EVENT_VALUE.DIRECTION.SHORT;
  const rejectCrossMarginPosition = useCallback(
    (position?: Position | null) => {
      if (
        isCrossMarginAvailableForMarket ||
        position?.leverage?.type !== 'cross'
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
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
      });
      return true;
    },
    [isCrossMarginAvailableForMarket, navigation, track],
  );

  const handlePlaceOrder = async ({
    expectedState,
    expectedSelectedAddress,
    isChaseSubmission,
    expectedChaseProviderId,
    expectedNetwork,
    expectedLifecycleGeneration,
    expectedComplianceState,
    isDraftRetired,
  }: {
    expectedState: string;
    expectedSelectedAddress: string;
    isChaseSubmission: boolean;
    expectedChaseProviderId: PerpsProviderType | null;
    expectedNetwork: typeof network;
    expectedLifecycleGeneration: number;
    expectedComplianceState: string;
    isDraftRetired: () => boolean;
  }) => {
    if (isSubmittingRef.current || isMarginModeLockPendingRef.current) {
      return;
    }

    const reportValidationFailure = (message: string) => {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(message),
      );
      track(MetaMetricsEvents.PERPS_ERROR, {
        [PERPS_EVENT_PROPERTY.ERROR_TYPE]:
          PERPS_EVENT_VALUE.ERROR_TYPE.VALIDATION,
        [PERPS_EVENT_PROPERTY.ERROR_MESSAGE]: message,
        [PERPS_EVENT_PROPERTY.SCREEN_NAME]:
          PERPS_EVENT_VALUE.SCREEN_NAME.PERPS_ORDER,
        [PERPS_EVENT_PROPERTY.SCREEN_TYPE]:
          PERPS_EVENT_VALUE.SCREEN_TYPE.TRADING,
      });
    };
    const hasChaseRouteChanged = () =>
      chaseProviderIdRef.current !== expectedChaseProviderId ||
      networkRef.current !== expectedNetwork;
    const reportChaseRouteChanged = () =>
      reportValidationFailure(
        strings(
          selectedAddressRef.current !== expectedSelectedAddress
            ? 'perps.order.validation.chase_account_changed'
            : 'perps.order.validation.chase_route_changed',
        ),
      );
    const reportChaseSubmissionChanged = () =>
      reportValidationFailure(
        chaseSubmissionChangedMessage(
          selectedAddressRef.current !== expectedSelectedAddress,
          hasChaseRouteChanged(),
        ),
      );
    const isCurrentLifecycle = () =>
      lifecycleGenerationRef.current === expectedLifecycleGeneration;
    const isCurrentSubmission = () =>
      isCurrentLifecycle() &&
      !isMarginModeLockPendingRef.current &&
      submissionStateRef.current === expectedState &&
      (!isVenueSizedScale || scalePreview.isCurrent());
    const canContinue = () => {
      if (isCurrentSubmission()) return true;
      if (isCurrentLifecycle() && !scalePreflightRef.current?.notified) {
        if (isChaseSubmission) reportChaseSubmissionChanged();
        else reportValidationFailure(strings('perps.order.validation.error'));
      }
      return false;
    };
    const canDispatch = () => {
      if (!canContinue()) return false;
      if (
        isDraftRetired() ||
        selectedAddressRef.current !== expectedSelectedAddress ||
        networkRef.current !== expectedNetwork
      ) {
        reportValidationFailure(strings('perps.order.validation.error'));
        return false;
      }
      return true;
    };
    if (!canContinue()) return;

    if (isTriggerOrderType(orderForm.type) && isTriggerAvailabilityPending) {
      reportValidationFailure(
        strings('perps.order.validation.trigger_orders_unavailable'),
      );
      return;
    }

    if (
      isTriggerOrderType(orderForm.type) &&
      (!isTriggeredOrdersEnabled ||
        !supportedTriggerOrderTypes.includes(orderForm.type) ||
        !resolvedTriggerProviderId)
    ) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          strings('perps.order.validation.trigger_orders_unavailable'),
        ),
      );
      return;
    }

    if (!isTwapEnabledRef.current && isTwapOrder) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          strings('perps.order.validation.twap_unavailable'),
        ),
      );
      return;
    }

    if (
      orderForm.type === 'chase' &&
      (isChaseAvailabilityPending ||
        !isChaseEnabled ||
        chaseProviderId === null)
    ) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          strings('perps.order.validation.chase_unavailable'),
        ),
      );
      return;
    }

    // Defensive guard for stale or programmatic invocations. The rendered CTA
    // is already disabled for both expected blocking states.
    if (isMarketDataBlocking || isAtCap) {
      reportValidationFailure(
        strings(
          isAtCap
            ? 'perps.order.validation.oi_cap_reached'
            : 'perps.order.validation.error',
        ),
      );
      return;
    }

    if (
      isScaleOrder &&
      (!isScaleOrdersEnabledRef.current ||
        isScaleOrderSupportPendingRef.current ||
        scaleProviderIdRef.current !== scalePlacementProviderIdRef.current)
    ) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          strings('perps.pro_order_form.scale.validation.unavailable'),
        ),
      );
      return;
    }

    const currentFieldIssues = isScaleOrder
      ? []
      : getOrderFormFieldIssues({
          orderType: orderForm.type,
          direction: orderForm.direction,
          triggerPrice: normalizedTriggerPrice,
          limitPrice: normalizedLimitPrice,
          midPrice: assetData.price,
          szDecimals,
        });
    const currentBlockingIssue = currentFieldIssues.find(
      (issue) => !isAdvisoryOrderFormFieldIssue(issue),
    );
    if (currentBlockingIssue) {
      reportValidationFailure(
        getOrderFormFieldIssueMessage(currentBlockingIssue),
      );
      return;
    }

    if (liquidityError) {
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          liquidityError,
        ),
      );
      return;
    }

    if (exceedsMaxSlippage && typeof estimatedSlippageBps === 'number') {
      const estPct = bpsToPercent(estimatedSlippageBps);
      const maxPct = bpsToPercent(resolvedMaxSlippageBps);
      showToast(
        PerpsToastOptions.formValidation.orderForm.validationError(
          strings('perps.slippage.estimate_above_cap', {
            est: formatSlippagePercent(estPct),
            max: formatSlippagePercent(maxPct),
          }),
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
      return;
    }

    if (hasTpslBlocker) {
      reportValidationFailure(strings('perps.order.validation.error'));
      return;
    }

    if (twapDurationMissing || twapDurationError || twapMinimumSizeError) {
      reportValidationFailure(
        twapDurationErrorMessage ?? strings('perps.order.validation.error'),
      );
      return;
    }

    if (
      isReduceOnlyPositionLoading ||
      (reduceOnly && !reduceOnlyValidation.isValid)
    ) {
      reportValidationFailure(strings('perps.order.validation.error'));
      return;
    }

    isSubmittingRef.current = true;

    try {
      let submissionChaseProviderId = chaseProviderIdRef.current;
      let submissionChaseState: string | undefined;
      let isCurrentChaseRoute: (() => boolean) | undefined;
      if (orderForm.type === 'chase') {
        submissionChaseState = expectedState;
        const expectedProviderId = chaseProviderIdRef.current;
        const refreshCapability = refreshChaseCapabilityRef.current;
        isCurrentChaseRoute = () =>
          !isChaseAvailabilityPendingRef.current &&
          isChaseEnabledRef.current &&
          expectedProviderId !== null &&
          chaseProviderIdRef.current === expectedProviderId &&
          networkRef.current === expectedNetwork &&
          refreshChaseCapabilityRef.current === refreshCapability;
        const refreshedProviderId = await refreshCapability();
        if (!isCurrentLifecycle()) return;
        // A route change during the async refresh invalidates this submission.
        // The new route becomes available on the next user submit.
        if (!isCurrentChaseRoute()) {
          reportChaseRouteChanged();
          return;
        }
        if (refreshedProviderId !== expectedProviderId) {
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              strings('perps.order.validation.chase_unavailable'),
            ),
          );
          return;
        }
        submissionChaseProviderId = expectedProviderId;
        let latestChases: ChaseOrder[];
        try {
          latestChases = await getChaseOrders();
        } catch (error) {
          if (!isCurrentLifecycle()) return;
          if (
            error instanceof ChaseOrderRequestError &&
            error.code === 'stale_request'
          ) {
            reportChaseRouteChanged();
          } else {
            showToast(
              PerpsToastOptions.formValidation.orderForm.validationError(
                strings('perps.order.validation.chase_unavailable'),
              ),
            );
          }
          return;
        }
        if (
          submissionChaseState !== submissionStateRef.current ||
          !isCurrentChaseRoute()
        ) {
          if (!isCurrentChaseRoute()) {
            reportChaseRouteChanged();
          } else {
            reportChaseSubmissionChanged();
          }
          return;
        }
        if (
          latestChases.filter(occupiesChasePlacementSlot).length >=
          CHASE_ORDER_CONFIG.MaxActiveSessions
        ) {
          trackChaseConcurrencyLimitHit();
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              strings('perps.order.validation.chase_limit', {
                count: CHASE_ORDER_CONFIG.MaxActiveSessions,
              }),
            ),
          );
          return;
        }
      }

      const initialScaleValidation = isScaleOrder
        ? await validateLatestScalePlacement(isCurrentSubmission)
        : undefined;
      if (isScaleOrder ? !canContinue() : !isCurrentLifecycle()) return;
      if (isScaleOrder && !initialScaleValidation) {
        reportValidationFailure(strings('perps.order.validation.error'));
        return;
      }
      const latestChaseValidation =
        orderForm.type === 'chase'
          ? await validateLatestChasePlacement()
          : undefined;
      if (!isCurrentLifecycle()) return;
      if (orderForm.type === 'chase' && !latestChaseValidation) {
        reportChaseSubmissionChanged();
        return;
      }
      const submissionChaseSnapshot = latestChaseValidation?.snapshot;
      const validationResult = initialScaleValidation
        ? initialScaleValidation.validationResult
        : latestChaseValidation
          ? latestChaseValidation.validationResult
          : await validateNow();
      if (!isCurrentLifecycle()) return;
      if (!canContinue()) return;
      if (!validationResult.isValid) {
        const firstFieldIssue = validationResult.fieldIssues.find(
          (issue) => !isAdvisoryOrderFormFieldIssue(issue),
        );
        const firstError =
          validationResult.errors[0] ||
          (firstFieldIssue
            ? getOrderFormFieldIssueMessage(firstFieldIssue)
            : strings('perps.order.validation.error'));
        reportValidationFailure(firstError);
        return;
      }

      if (
        isTwapOrder &&
        (!orderProviderId ||
          !isTwapEnabledRef.current ||
          resolvedTwapProviderIdRef.current !== orderProviderId)
      ) {
        reportValidationFailure(
          strings('perps.order.validation.twap_unavailable'),
        );
        return;
      }

      if (isTwapOrder) {
        const expectedProviderId = orderProviderId;
        const checkCurrentTwapSupport = checkTwapOrderSupportRef.current;
        const currentTwapSupport = expectedProviderId
          ? await checkCurrentTwapSupport()
          : false;
        if (!canContinue()) return;
        if (
          !expectedProviderId ||
          !currentTwapSupport ||
          !isTwapEnabledRef.current ||
          resolvedTwapProviderIdRef.current !== expectedProviderId ||
          checkTwapOrderSupportRef.current !== checkCurrentTwapSupport
        ) {
          reportValidationFailure(
            strings('perps.order.validation.twap_unavailable'),
          );
          return;
        }
      }

      const latestFieldIssues = getOrderFormFieldIssues({
        orderType: orderForm.type,
        direction: orderForm.direction,
        triggerPrice: normalizedTriggerPrice,
        limitPrice: normalizedLimitPrice,
        midPrice: latestMidPriceRef.current,
        szDecimals,
      });
      const latestBlockingIssue = latestFieldIssues.find(
        (issue) => !isAdvisoryOrderFormFieldIssue(issue),
      );
      if (latestBlockingIssue) {
        reportValidationFailure(
          getOrderFormFieldIssueMessage(latestBlockingIssue),
        );
        return;
      }

      if (!isScaleOrder) {
        const validatedIsReduceOnlyPositionLoading =
          submissionChaseSnapshot?.isReduceOnlyPositionLoading ??
          isReduceOnlyPositionLoading;
        const validatedReduceOnly =
          submissionChaseSnapshot?.reduceOnly ?? reduceOnly;
        const validatedReduceOnlyValidation =
          submissionChaseSnapshot?.reduceOnlyValidation ?? reduceOnlyValidation;
        const validatedCurrentMarketPosition =
          submissionChaseSnapshot?.currentMarketPosition ??
          currentMarketPosition;
        if (
          validatedIsReduceOnlyPositionLoading ||
          (validatedReduceOnly && !validatedReduceOnlyValidation.isValid)
        ) {
          reportValidationFailure(strings('perps.order.validation.error'));
          return;
        }
        if (rejectCrossMarginPosition(validatedCurrentMarketPosition)) {
          return;
        }
      }

      if (isScaleOrder) {
        let expectedScaleLadder: ExpectedScaleLadder | undefined;
        const expectedProviderId = scalePlacementProviderIdRef.current;
        const checkCurrentScaleSupport = checkScaleOrderSupportRef.current;
        const currentScaleSupport =
          expectedProviderId &&
          isScaleOrdersEnabledRef.current &&
          !isScaleOrderSupportPendingRef.current &&
          scaleProviderIdRef.current === expectedProviderId
            ? await checkCurrentScaleSupport()
            : false;
        if (!canContinue()) return;
        if (
          !expectedProviderId ||
          !currentScaleSupport ||
          // Capability checks are async. Re-read every route guard before
          // accepting the result so a changed flag or provider fails closed.
          !isScaleOrdersEnabledRef.current ||
          isScaleOrderSupportPendingRef.current ||
          scaleProviderIdRef.current !== expectedProviderId ||
          checkScaleOrderSupportRef.current !== checkCurrentScaleSupport
        ) {
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              strings('perps.pro_order_form.scale.validation.unavailable'),
            ),
          );
          return;
        }

        if (isVenueSizedScale) {
          const previewRequest = scalePreviewParams;
          const displayedLadder =
            scalePlacementSnapshotRef.current.scaleLadderResult;
          const previewResult = await scalePreview.refresh();
          if (!canContinue()) return;
          const freshLadder =
            previewRequest &&
            getVenueScalePreview(previewRequest, previewResult);
          if (
            !freshLadder ||
            !displayedLadder.success ||
            JSON.stringify(freshLadder.rungs) !==
              JSON.stringify(displayedLadder.rungs)
          ) {
            reportValidationFailure(strings('perps.order.validation.error'));
            return;
          }
          expectedScaleLadder = freshLadder.expectedScaleLadder;
        }
        const latestScaleValidation =
          await validateLatestScalePlacement(isCurrentSubmission);
        if (!canContinue()) return;
        if (!latestScaleValidation) {
          reportValidationFailure(strings('perps.order.validation.error'));
          return;
        }
        if (!latestScaleValidation.validationResult.isValid) {
          const firstFieldIssue =
            latestScaleValidation.validationResult.fieldIssues.find(
              (issue) => !isAdvisoryOrderFormFieldIssue(issue),
            );
          const firstError =
            latestScaleValidation.validationResult.errors[0] ||
            (firstFieldIssue
              ? getOrderFormFieldIssueMessage(firstFieldIssue)
              : strings('perps.order.validation.error'));
          reportValidationFailure(firstError);
          return;
        }
        if (
          !isScaleOrdersEnabledRef.current ||
          isScaleOrderSupportPendingRef.current ||
          scaleProviderIdRef.current !== expectedProviderId ||
          checkScaleOrderSupportRef.current !== checkCurrentScaleSupport
        ) {
          reportValidationFailure(
            strings('perps.pro_order_form.scale.validation.unavailable'),
          );
          return;
        }

        const latestScale = latestScaleValidation.snapshot;
        if (
          isMarginModeLockPendingRef.current ||
          latestScale.isReduceOnlyPositionLoading ||
          (latestScale.reduceOnly && !latestScale.reduceOnlyValidation.isValid)
        ) {
          reportValidationFailure(strings('perps.order.validation.error'));
          return;
        }
        if (rejectCrossMarginPosition(latestScale.currentMarketPosition)) {
          return;
        }
        if (!latestScale.scaleLadderResult.success) {
          if ('pending' in latestScale.scaleLadderResult) {
            reportValidationFailure(strings('perps.order.validation.error'));
            return;
          }
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              getScaleValidationMessage(
                latestScale.scaleLadderResult.code,
                scaleMinimumOrderAmount,
              ),
            ),
          );
          return;
        }

        const trackingData = buildPerpsOrderTrackingData({
          marginRequired: latestScale.effectiveMarginRequired,
          feeResults: latestScale.feeResults,
          marketPrice: latestScale.assetPrice,
          inputMethod: 'default',
          orderType: 'scale',
          source,
          sourceSection,
          currentMarketPosition: latestScale.currentMarketPosition,
          direction: latestScale.orderForm.direction,
          chartLibrary,
          vipTier,
        });
        const scaleOrderParams = buildPerpsScaleOrderParams({
          asset: latestScale.orderForm.asset,
          isBuy: latestScale.orderForm.direction === 'long',
          size: latestScale.submissionPositionSize,
          usdAmount: latestScale.scaleLadderResult.sizingIntent?.usdAmount,
          effectivePrice: latestScale.effectivePrice,
          leverage: latestScale.orderForm.leverage,
          maxSlippageBps: resolvedMaxSlippageBps,
          reduceOnly: latestScale.reduceOnly,
          providerId: expectedProviderId,
          marginMode: resolveOrderMarginMode(latestScale.currentMarketPosition),
          isFullClose: latestScale.reduceOnly
            ? latestScale.reduceOnlyValidation.isFullClose ||
              latestScale.isExactFullClose
            : undefined,
          trackingData,
          scaleMinPrice: latestScale.scaleLadderResult.minPrice,
          scaleMaxPrice: latestScale.scaleLadderResult.maxPrice,
          scaleNumOrders: latestScale.scaleLadderResult.orderCount,
          scaleSkew: latestScale.scaleLadderResult.skew,
          expectedScaleLadder,
        });

        if (!canDispatch()) return;
        // Haptics are non-critical feedback; a device haptics failure must not
        // prevent the already-validated controller request from being placed.
        playImpact(ImpactMoment.PrimaryCTA).catch(() => undefined);
        const scaleSubmissionSummary = strings(
          'perps.pro_order_form.scale.submission_summary',
          {
            totalCount: latestScale.scaleLadderResult.orderCount,
            size: latestScale.submissionPositionSize,
            assetSymbol: latestScale.orderForm.asset,
          },
        );
        showToast({
          ...PerpsToastOptions.orderManagement.limit.submitted(
            latestScale.orderForm.direction,
            latestScale.submissionPositionSize,
            latestScale.orderForm.asset,
          ),
          labelOptions: getPerpsToastLabels(
            strings('perps.pro_order_form.scale.orders_submitted'),
            scaleSubmissionSummary,
          ),
        });

        isChaseExecutionRef.current = false;
        // After dispatch, receipts belong to the issuing route and lifetime,
        // independently of later preview refreshes or form display projections.
        const isCurrentScaleExecution = () =>
          isCurrentLifecycle() &&
          scaleExecutionContextRef.current === scaleExecutionContext;
        scaleExecutionIsCurrentRef.current = isCurrentScaleExecution;
        if (scalePreflightRef.current)
          scalePreflightRef.current.dispatched = true;
        const orderResult = await executeOrder(scaleOrderParams);
        if (!isCurrentScaleExecution()) return;
        if (isVenueSizedScale) PerpsCacheInvalidator.invalidate('accountState');
        if (!orderResult || (!orderResult.success && !isVenueSizedScale))
          return;

        if (
          isVenueSizedScale &&
          !orderResult.success &&
          !orderResult.orderId &&
          orderResult.acceptedChildren === undefined
        ) {
          showToast(
            PerpsToastOptions.orderManagement.limit.creationFailed(
              orderResult.error,
              orderResult.error ? translatePerpsError(orderResult) : undefined,
            ),
          );
          return;
        }

        const lighterReceipt = isVenueSizedScale
          ? getLighterScaleReceipt(
              orderResult,
              latestScale.scaleLadderResult.orderCount,
            )
          : undefined;
        const acceptedOrderCount = lighterReceipt
          ? (lighterReceipt.acceptedCount ??
            PERPS_CONSTANTS.FallbackDataDisplay)
          : orderResult.acceptedChildren?.length ||
            orderResult.childOrderIds?.length ||
            latestScale.scaleLadderResult.orderCount;
        const acceptedSize = lighterReceipt
          ? (lighterReceipt.acceptedSize ?? PERPS_CONSTANTS.FallbackDataDisplay)
          : (orderResult.acceptedSize ??
            orderResult.submittedSize ??
            latestScale.submissionPositionSize);
        const isUncertainPlacement = lighterReceipt?.isUncertain ?? false;
        const isRejectedPlacement = lighterReceipt?.isRejected ?? false;
        const isPartialPlacement = lighterReceipt
          ? lighterReceipt.isPartial
          : Number(acceptedOrderCount) <
            latestScale.scaleLadderResult.orderCount;
        const scalePlacementTitle = strings(
          isUncertainPlacement
            ? 'perps.pro_order_form.scale.orders_uncertain'
            : isRejectedPlacement
              ? 'perps.pro_order_form.scale.orders_rejected'
              : isPartialPlacement
                ? 'perps.pro_order_form.scale.orders_partially_placed'
                : 'perps.pro_order_form.scale.orders_placed',
        );
        const scalePlacementSummary = strings(
          isUncertainPlacement
            ? 'perps.pro_order_form.scale.uncertain_placement_summary'
            : isRejectedPlacement
              ? 'perps.pro_order_form.scale.rejected_placement_summary'
              : isPartialPlacement
                ? 'perps.pro_order_form.scale.partial_placement_summary'
                : 'perps.pro_order_form.scale.placement_summary',
          {
            submittedCount: acceptedOrderCount,
            totalCount: latestScale.scaleLadderResult.orderCount,
            size: acceptedSize,
            assetSymbol: latestScale.orderForm.asset,
          },
        );
        showToast({
          ...(lighterReceipt && !lighterReceipt.isComplete
            ? PerpsToastOptions.orderManagement.limit.creationFailed(
                orderResult.error,
              )
            : PerpsToastOptions.orderManagement.limit.confirmed(
                latestScale.orderForm.direction,
                acceptedSize,
                latestScale.orderForm.asset,
              )),
          labelOptions: getPerpsToastLabels(
            scalePlacementTitle,
            scalePlacementSummary,
          ),
        });
        if (lighterReceipt && !lighterReceipt.isComplete) return;
        Engine.context.PerpsController?.clearPendingTradeConfiguration(
          latestScale.orderForm.asset,
        );
        updateOrderForm({
          amount: '',
          direction: 'long',
          balancePercent: 0,
          limitPrice: undefined,
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
        });
        setLimitPrice(undefined);
        setTriggerPrice(undefined);
        setScaleStartPrice('');
        setScaleEndPrice('');
        setScaleTotalOrders('');
        setScaleSizeSkew(SCALE_DEFAULT_SKEW);
        setHasScaleValidationInteraction(false);
        setHasBlurredScalePrice(false);
        setReduceOnly(false);
        return;
      }

      // reduce-only is Pro-specific (TAT-3595); the direct Pro path never
      // uses pay-with-any-token, so those tracking fields are omitted.
      // Finalize trailing decimals so Place Order does not depend on blur timing.
      if (orderForm.type === 'chase') {
        if (submissionChaseState !== submissionStateRef.current) {
          reportChaseSubmissionChanged();
          return;
        }
        if (!isCurrentChaseRoute?.()) {
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              strings('perps.order.validation.chase_unavailable'),
            ),
          );
          return;
        }
      }
      if (!canContinue()) return;
      const finalizedLimitPrice = orderForm.limitPrice
        ? canonicalizeOrderPrice(
            finalizeNumericTextInput(orderForm.limitPrice),
            szDecimals,
          )
        : orderForm.limitPrice;
      const finalizedTriggerPrice = normalizedTriggerPrice;

      const latestChaseMaxDistanceBps =
        orderForm.type === 'chase' && chaseMaxDistance.trim()
          ? chaseMaxDistanceUnit === 'percent'
            ? parsedChaseMaxDistance * 100
            : latestMidPriceRef.current > 0
              ? (parsedChaseMaxDistance / latestMidPriceRef.current) *
                BASIS_POINTS_DIVISOR
              : Number.NaN
          : undefined;
      if (
        latestChaseMaxDistanceBps !== undefined &&
        (!Number.isFinite(latestChaseMaxDistanceBps) ||
          latestChaseMaxDistanceBps <= 0 ||
          latestChaseMaxDistanceBps >= BASIS_POINTS_DIVISOR)
      ) {
        reportValidationFailure(chaseMaxDistanceErrorMessage);
        return;
      }

      const placementOrderForm =
        submissionChaseSnapshot?.orderForm ?? orderForm;
      const placementPositionSize =
        submissionChaseSnapshot?.submissionPositionSize ??
        submissionPositionSize;
      if (placementOrderForm.type === 'chase') {
        chaseConfirmationPositionSizeRef.current = placementPositionSize;
      }
      const placementEffectivePrice =
        submissionChaseSnapshot?.effectivePrice ?? effectivePrice;
      const placementUsdAmount =
        submissionChaseSnapshot?.effectiveUsdAmount ?? effectiveUsdAmount;
      const placementReduceOnly =
        submissionChaseSnapshot?.reduceOnly ?? reduceOnly;
      const placementIsExactFullClose =
        submissionChaseSnapshot?.isExactFullClose ?? isExactFullClose;
      const placementReduceOnlyValidation =
        submissionChaseSnapshot?.reduceOnlyValidation ?? reduceOnlyValidation;
      const placementCurrentMarketPosition =
        submissionChaseSnapshot?.currentMarketPosition ?? currentMarketPosition;
      if (
        placementOrderForm.type === 'chase' &&
        complianceStateRef.current !== expectedComplianceState
      ) {
        reportChaseSubmissionChanged();
        return;
      }
      const orderParams = buildPerpsOrderParams({
        asset: placementOrderForm.asset,
        isBuy: placementOrderForm.direction === 'long',
        size: placementPositionSize,
        orderType: placementOrderForm.type,
        effectivePrice: placementEffectivePrice,
        leverage: placementOrderForm.leverage,
        usdAmount:
          placementIsExactFullClose || exactOrderBookFillSize !== undefined
            ? undefined
            : placementUsdAmount,
        maxSlippageBps: resolvedMaxSlippageBps,
        limitPrice: finalizedLimitPrice,
        chaseMaxDistanceBps: latestChaseMaxDistanceBps,
        providerId:
          placementOrderForm.type === 'chase'
            ? (submissionChaseProviderId ?? undefined)
            : isTwapOrder
              ? resolvedTwapProviderIdRef.current
              : orderProviderId,
        triggerPrice: finalizedTriggerPrice,
        takeProfitPrice:
          isTriggerOrderType(placementOrderForm.type) ||
          placementOrderForm.type === 'chase'
            ? undefined
            : placementOrderForm.takeProfitPrice,
        stopLossPrice:
          isTriggerOrderType(placementOrderForm.type) ||
          placementOrderForm.type === 'chase'
            ? undefined
            : placementOrderForm.stopLossPrice,
        reduceOnly: placementReduceOnly,
        marginMode: resolveOrderMarginMode(placementCurrentMarketPosition),
        twapDuration: isTwapOrder ? twapDuration : undefined,
        twapRandomize: isTwapOrder ? twapRandomize : undefined,
        isFullClose: placementReduceOnly
          ? placementReduceOnlyValidation.isFullClose ||
            placementIsExactFullClose
          : undefined,
        trackingData: buildPerpsOrderTrackingData({
          marginRequired:
            submissionChaseSnapshot?.effectiveMarginRequired ??
            effectiveMarginRequired,
          feeResults: submissionChaseSnapshot?.feeResults ?? feeResults,
          marketPrice: submissionChaseSnapshot?.assetPrice ?? assetData.price,
          inputMethod: 'default',
          orderType: placementOrderForm.type,
          source,
          sourceSection,
          currentMarketPosition: placementCurrentMarketPosition,
          direction: placementOrderForm.direction,
          chartLibrary,
          vipTier,
          maxSlippageBps: resolvedMaxSlippageBps,
          maxSlippageSource,
          estimatedSlippageBps:
            typeof estimatedSlippageBps === 'number'
              ? estimatedSlippageBps
              : undefined,
        }),
      });

      if (isTriggerOrderType(placementOrderForm.type)) {
        const triggerGate = triggerGateRef.current;
        const isSupported =
          triggerGate.enabled &&
          !triggerGate.pending &&
          triggerGate.providerId !== undefined &&
          triggerGate.types.includes(placementOrderForm.type) &&
          (await triggerGate.checkSupport(placementOrderForm.type));
        if (
          !isSupported ||
          triggerGateRef.current !== triggerGate ||
          !isCurrentSubmission() ||
          selectedAddressRef.current !== expectedSelectedAddress ||
          networkRef.current !== expectedNetwork
        ) {
          if (isCurrentLifecycle()) {
            showToast(
              PerpsToastOptions.formValidation.orderForm.validationError(
                strings('perps.order.validation.trigger_orders_unavailable'),
              ),
            );
          }
          return;
        }
      }

      if (!canDispatch()) return;
      playImpact(ImpactMoment.PrimaryCTA).catch(() => undefined);
      isChaseExecutionRef.current = isChaseSubmission;
      const submittedToast = isTwapOrder
        ? PerpsToastOptions.orderManagement.twap.submitted(
            placementOrderForm.direction,
            placementPositionSize,
            placementOrderForm.asset,
            twapDuration,
          )
        : isChaseSubmission
          ? PerpsToastOptions.orderManagement.chase.submitted(
              placementOrderForm.direction,
              placementPositionSize,
              placementOrderForm.asset,
            )
          : standardOrderToastOptions.submitted(
              placementOrderForm.direction,
              placementPositionSize,
              placementOrderForm.asset,
            );
      showToast(submittedToast);

      const shouldHandleTPSLSeparately =
        !isTwapOrder &&
        !reduceOnly &&
        !isTriggerOrderType(orderForm.type) &&
        orderForm.type !== 'chase' &&
        (orderForm.takeProfitPrice || orderForm.stopLossPrice) &&
        ((!currentMarketPosition && orderForm.type === 'market') ||
          (currentMarketPosition &&
            willFlipPosition(currentMarketPosition, orderParams)));

      if (shouldHandleTPSLSeparately) {
        const orderWithoutTPSL = { ...orderParams };
        delete orderWithoutTPSL.takeProfitPrice;
        delete orderWithoutTPSL.stopLossPrice;

        const orderResult = await executeOrder(orderWithoutTPSL);
        if (!orderResult?.success) {
          return;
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
      } else {
        const orderResult = await executeOrder(orderParams);
        if (!orderResult?.success) {
          return;
        }
        if (placementOrderForm.type === 'chase') {
          try {
            await getChaseOrders();
          } catch (error) {
            if (error instanceof ChaseOrderRequestError) {
              DevLogger.log(
                'usePerpsProOrderForm: Chase post-placement refresh became stale',
                { code: error.code },
              );
            } else {
              Logger.error(
                ensureError(
                  error,
                  'usePerpsProOrderForm.postPlacementChaseRefresh',
                ),
                {
                  tags: {
                    feature: PERPS_CONSTANTS.FeatureName,
                    component: 'usePerpsProOrderForm',
                    action: 'post_placement_chase_refresh',
                  },
                },
              );
            }
          }
        }
      }

      Engine.context.PerpsController?.clearPendingTradeConfiguration(
        orderForm.asset,
      );
      updateOrderForm({
        amount: '',
        direction: 'long',
        balancePercent: 0,
        limitPrice: undefined,
        takeProfitPrice: undefined,
        stopLossPrice: undefined,
      });
      setLimitPrice(undefined);
      setTriggerPrice(undefined);
      setReduceOnly(false);
      resetTwapDraft();
      setChaseMaxDistance('');
    } finally {
      isSubmittingRef.current = false;
    }
  };
  // Keep the stable press callback pointed at the latest render's financial
  // state without wrapping the large async submission closure in useCallback.
  const handlePlaceOrderRef = useRef(handlePlaceOrder);
  useLayoutEffect(() => {
    handlePlaceOrderRef.current = handlePlaceOrder;
  });

  const onTPSLPress = useCallback(() => {
    if (orderForm.type === 'limit' && !orderForm.limitPrice) {
      showToast(PerpsToastOptions.formValidation.orderForm.limitPriceRequired);
      return;
    }
    playImpact(ImpactMoment.PageNavigation).catch(() => undefined);
    navigation.navigate(Routes.PERPS.TPSL, {
      asset: orderForm.asset,
      currentPrice: assetData.price,
      direction: orderForm.direction,
      leverage: orderForm.leverage,
      orderType: orderForm.type,
      limitPrice: normalizedLimitPrice,
      marginMode,
      initialTakeProfitPrice: orderForm.takeProfitPrice,
      initialStopLossPrice: orderForm.stopLossPrice,
      amount: effectiveUsdAmount,
      szDecimals,
      enableHaptics: true,
      ...(useBottomSheet ? { useBottomSheet: true } : {}),
      onConfirm: async (
        _position?: Position,
        takeProfitPrice?: string,
        stopLossPrice?: string,
      ) => {
        setTakeProfitPrice(takeProfitPrice || undefined);
        setStopLossPrice(stopLossPrice || undefined);
      },
    });
  }, [
    PerpsToastOptions.formValidation.orderForm.limitPriceRequired,
    normalizedLimitPrice,
    marginMode,
    orderForm.limitPrice,
    orderForm.type,
    orderForm.asset,
    orderForm.direction,
    orderForm.leverage,
    orderForm.takeProfitPrice,
    orderForm.stopLossPrice,
    effectiveUsdAmount,
    assetData.price,
    showToast,
    navigation,
    playImpact,
    setTakeProfitPrice,
    setStopLossPrice,
    szDecimals,
    useBottomSheet,
  ]);

  const onLeverageConfirm = useCallback(
    (leverage: number, inputMethod?: 'slider' | 'preset') => {
      guardScaleMutation(() => {
        setLeverage(leverage);

        const currentAmount = Number.parseFloat(effectiveUsdAmount || '0');
        const newMaxAmount = spendableBalance * leverage;
        if (
          !reduceOnly &&
          !isAvailableToTradeLoading &&
          currentAmount > newMaxAmount
        ) {
          setAmount(Math.floor(newMaxAmount).toString());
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
      });
    },
    [
      setLeverage,
      setAmount,
      effectiveUsdAmount,
      orderForm.asset,
      orderForm.direction,
      orderForm.leverage,
      reduceOnly,
      isAvailableToTradeLoading,
      spendableBalance,
      track,
      guardScaleMutation,
    ],
  );

  const onSlippageSave = useCallback(
    (valueBps: number) => {
      setMaxSlippage(valueBps);
      setIsSlippageVisible(false);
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
    [setMaxSlippage, track, orderForm.asset],
  );

  const onSlippagePress = useCallback(() => {
    setIsSlippageVisible(true);
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        PERPS_EVENT_VALUE.INTERACTION_TYPE.SLIPPAGE_CONFIG_OPENED,
      [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_PCT]: bpsToPercent(maxSlippageBps),
      [PERPS_EVENT_PROPERTY.MAX_SLIPPAGE_SOURCE]: maxSlippageSource,
    });
  }, [track, orderForm.asset, maxSlippageBps, maxSlippageSource]);

  const onOrderTypeSelect = useCallback(
    (type: OrderType) => {
      guardScaleMutation(() => {
        if (
          isTriggerOrderType(type) &&
          (isTriggerAvailabilityPending ||
            !isTriggeredOrdersEnabled ||
            !supportedTriggerOrderTypes.includes(type) ||
            !resolvedTriggerProviderId)
        ) {
          setIsOrderTypeVisible(false);
          return;
        }
        if (!isTwapEnabled && type === 'twap') {
          setIsOrderTypeVisible(false);
          return;
        }
        if (!isScaleOrdersEnabled && type === 'scale') {
          setIsOrderTypeVisible(false);
          return;
        }
        if (type === 'chase' && !isChaseEnabled) {
          setIsOrderTypeVisible(false);
          return;
        }
        // Only forget that a price was committed when its value is actually
        // discarded. Switching between trigger types (stop market to stop
        // limit) carries the prices over untouched, so treating them as
        // freshly typed would silently drop guidance the user has already
        // earned about a price that has not changed.
        const discardsPrices = discardsPriceDrafts(type);
        if (type !== orderForm.type && discardsPrices) {
          resetPriceInputInteraction();
        }
        setOrderType(type);
        if (discardsPrices) {
          setLimitPrice(undefined);
          setTriggerPrice(undefined);
          setTakeProfitPrice(undefined);
          setStopLossPrice(undefined);
        }
        setIsOrderTypeVisible(false);
      });
    },
    [
      isTriggerAvailabilityPending,
      isTriggeredOrdersEnabled,
      supportedTriggerOrderTypes,
      resolvedTriggerProviderId,
      isScaleOrdersEnabled,
      isTwapEnabled,
      isChaseEnabled,
      guardScaleMutation,
      orderForm.type,
      resetPriceInputInteraction,
      setLimitPrice,
      setOrderType,
      setStopLossPrice,
      setTakeProfitPrice,
      setTriggerPrice,
    ],
  );

  const onUseMidPricePress = useCallback(() => {
    if (assetData.price > 0) {
      commitLimitPrice(
        canonicalizeOrderPrice(
          formatWithSignificantDigits(
            assetData.price,
            DECIMAL_PRECISION_CONFIG.MaxSignificantFigures,
          ).value.toString(),
          szDecimals,
        ),
      );
    }
  }, [assetData.price, commitLimitPrice, szDecimals]);

  const availableBalance = useMemo(() => {
    if (!isInitialized || isAvailableToTradeLoading) {
      return strings('perps.pro_order_form.available_balance_unavailable');
    }

    return strings('perps.pro_order_form.available_balance', {
      amount: formatPerpsFiat(spendableBalance, {
        ranges: PRICE_RANGES_MINIMAL_VIEW,
      }),
    });
  }, [isAvailableToTradeLoading, isInitialized, spendableBalance]);

  const isTriggerOrderUnavailable =
    isTriggerOrderType(orderForm.type) &&
    !isTriggerAvailabilityPending &&
    (!isTriggeredOrdersEnabled ||
      !supportedTriggerOrderTypes.includes(orderForm.type) ||
      !resolvedTriggerProviderId);

  const farFromMarketWarning = useMemo(() => {
    // Wait for start/end blur. Change-time interaction is too early:
    // a partial start ('8') still ladders if end and count are filled.
    if (isScaleOrder && (!hasBlurredScalePrice || !scaleLadderResult.success)) {
      return undefined;
    }
    // setLimitPrice updates every keystroke, so '9' of '90000' would warn.
    if (!isScaleOrder && !hasBlurredLimitPrice) {
      return undefined;
    }
    return getLimitPriceFarFromMarketWarning({
      orderType: orderForm.type,
      direction: orderForm.direction,
      reduceOnly,
      limitPrice: normalizedLimitPrice,
      startPrice: scaleStartPrice,
      endPrice: scaleEndPrice,
      bestBid: currentTopOfBook?.bestBid
        ? Number.parseFloat(currentTopOfBook.bestBid)
        : undefined,
      bestAsk: currentTopOfBook?.bestAsk
        ? Number.parseFloat(currentTopOfBook.bestAsk)
        : undefined,
      szDecimals,
    });
  }, [
    currentTopOfBook?.bestAsk,
    currentTopOfBook?.bestBid,
    hasBlurredLimitPrice,
    hasBlurredScalePrice,
    isScaleOrder,
    normalizedLimitPrice,
    orderForm.direction,
    orderForm.type,
    reduceOnly,
    scaleEndPrice,
    scaleLadderResult.success,
    scaleStartPrice,
    szDecimals,
  ]);

  useEffect(() => {
    if (!farFromMarketWarning) {
      lastTrackedFarFromMarketRef.current = undefined;
      return;
    }
    if (lastTrackedFarFromMarketRef.current === farFromMarketWarning) {
      return;
    }

    lastTrackedFarFromMarketRef.current = farFromMarketWarning;
    track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
      [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
        FAR_FROM_MARKET_WARNING_INTERACTION,
      [PERPS_EVENT_PROPERTY.WARNING_TYPE]: FAR_FROM_MARKET_WARNING_TYPE,
      [PERPS_EVENT_PROPERTY.WARNING_MESSAGE]: farFromMarketWarning,
      // Limit orders must not inherit empty scale fields (Number('') is 0).
      ...(isScaleOrder
        ? scaleAnalyticsProperties
        : {
            [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
            [PERPS_EVENT_PROPERTY.ORDER_TYPE]: orderForm.type,
            [PERPS_EVENT_PROPERTY.REDUCE_ONLY]: reduceOnly,
          }),
    });
  }, [
    farFromMarketWarning,
    isScaleOrder,
    orderForm.asset,
    orderForm.type,
    reduceOnly,
    scaleAnalyticsProperties,
    track,
  ]);

  const notices = useMemo<PerpsProOrderNotice[]>(() => {
    const list = [
      ...(liquidityError
        ? [
            {
              id: 'liquidity',
              variant: 'banner' as const,
              message: liquidityError,
            },
          ]
        : []),
      ...(scaleValidationNotice ? [scaleValidationNotice] : []),
      ...getBlockingNotices({
        reduceOnlyErrorCode: reduceOnly
          ? reduceOnlyValidation.errorCode
          : undefined,
        isReduceOnlyPositionLoading,
        isTriggerOrderUnavailable,
        marketDataBlockingReason,
        filteredErrors,
      }),
      ...getTpslNotices({
        reduceOnly: reduceOnly || isTriggerOrderType(orderForm.type),
        direction: tpslDirection,
        doesStopLossRiskLiquidation,
        isTakeProfitPriceInvalid,
        isStopLossPriceInvalid,
        tpslPriceType,
      }),
    ];

    if (isAtCap) {
      list.push({
        id: 'oi-cap',
        variant: 'banner',
        message: strings('perps.order.validation.oi_cap_reached'),
      });
    }

    if (twapMinimumSizeError) {
      list.push({
        id: 'twap-min-size',
        variant: 'inline',
        message: strings(
          'perps.pro_order_form.twap.minimum_size',
          PERPS_TWAP_UI_CONFIG.MinimumSizeI18nValues,
        ),
      });
    }

    if (twapDurationError && twapDurationErrorMessage) {
      list.push({
        id: 'twap-duration',
        variant: 'inline',
        message: twapDurationErrorMessage,
      });
    }

    if (twapDurationMissing && twapDurationErrorMessage) {
      list.push({
        id: 'twap-duration-required',
        variant: 'inline',
        message: twapDurationErrorMessage,
      });
    }

    if (isChaseLimitBannerVisible) {
      list.push({
        id: 'chase-limit',
        variant: 'banner',
        message: strings('perps.order.validation.chase_limit', {
          count: CHASE_ORDER_CONFIG.MaxActiveSessions,
        }),
      });
    }

    if (isChaseMaxDistanceInvalid) {
      list.push({
        id: 'chase-max-distance',
        variant: 'banner',
        message: chaseMaxDistanceErrorMessage,
      });
    }

    if (isScaleOrder && farFromMarketWarning) {
      list.push({
        id: 'far-from-market',
        variant: 'banner',
        message: farFromMarketWarning,
      });
    }

    return list;
  }, [
    reduceOnly,
    scaleValidationNotice,
    liquidityError,
    farFromMarketWarning,
    isScaleOrder,
    isReduceOnlyPositionLoading,
    isTriggerOrderUnavailable,
    marketDataBlockingReason,
    reduceOnlyValidation.errorCode,
    filteredErrors,
    doesStopLossRiskLiquidation,
    isTakeProfitPriceInvalid,
    isStopLossPriceInvalid,
    isAtCap,
    tpslDirection,
    orderForm.type,
    tpslPriceType,
    twapDurationMissing,
    twapDurationError,
    twapDurationErrorMessage,
    twapMinimumSizeError,
    isChaseLimitBannerVisible,
    chaseMaxDistanceErrorMessage,
    isChaseMaxDistanceInvalid,
  ]);

  const twapRuntimeSummary = useMemo(
    () => formatTwapRuntimeSummary(twapDuration),
    [twapDuration],
  );
  const twapSizePerSuborder = useMemo(() => {
    const suborderCount = Math.floor(
      (twapDuration * PERPS_TWAP_UI_CONFIG.SecondsPerMinute) /
        PERPS_TWAP_UI_CONFIG.SuborderIntervalSeconds,
    );
    const usdAmount = Number.parseFloat(effectiveUsdAmount);
    const baseSize =
      effectiveInputPrice > 0 && Number.isFinite(usdAmount)
        ? usdAmount / effectiveInputPrice
        : 0;

    if (suborderCount < 1 || baseSize <= 0) {
      return `${PERPS_CONSTANTS.FallbackDataDisplay} ${symbol}`;
    }

    const sizePerSuborder = baseSize / suborderCount;
    const smallestSize = 10 ** -szDecimals;

    // Long runtimes split small orders below the asset's size precision;
    // show the bound instead of a misleading zero.
    if (sizePerSuborder < smallestSize) {
      return `<${smallestSize.toFixed(szDecimals)} ${symbol}`;
    }

    return `${sizePerSuborder.toFixed(szDecimals)} ${symbol}`;
  }, [
    effectiveInputPrice,
    effectiveUsdAmount,
    symbol,
    szDecimals,
    twapDuration,
  ]);
  const summary = useMemo<PerpsProOrderSummaryProps>(() => {
    // Limit-execution orders use a fixed default slippage in buildPerpsOrderParams
    // and the user-configured cap has no effect. Hide the row entirely.
    // Trigger-market shows maximum tolerance only; live market shows est/max.
    let slippage: string | undefined;
    if (!hidesSlippage) {
      if (isTriggerMarketOrder) {
        slippage = strings('perps.slippage.row_format_max', {
          value: bpsToPercent(resolvedMaxSlippageBps),
        });
      } else if (isMarketOrder) {
        slippage =
          estimatedSlippagePctDisplay === null
            ? strings('perps.slippage.row_format_pending', {
                value: bpsToPercent(maxSlippageBps),
              })
            : strings('perps.slippage.row_format', {
                est: estimatedSlippagePctDisplay,
                value: bpsToPercent(maxSlippageBps),
              });
      }
    }
    const formatMargin = (value: number | string) =>
      formatPerpsFiat(value, { ranges: PRICE_RANGES_MINIMAL_VIEW });
    const formatBeforeAfter = (before: string, after: string) =>
      strings('perps.pro_order_form.before_after', { before, after });

    const orderMarginDisplay =
      effectiveMarginRequired !== undefined && effectiveMarginRequired !== null
        ? formatMargin(effectiveMarginRequired)
        : PERPS_CONSTANTS.FallbackDataDisplay;
    let orderLiquidationDisplay: string = PERPS_CONSTANTS.FallbackDataDisplay;
    if (marginMode === 'cross') {
      orderLiquidationDisplay = crossLiquidationDisplay;
    } else if (hasValidAmount && liquidationPrice) {
      orderLiquidationDisplay = formatPerpsFiat(liquidationPrice, {
        ranges: PRICE_RANGES_UNIVERSAL,
      });
    }

    let margin = orderMarginDisplay;
    let liquidationPriceDisplay = orderLiquidationDisplay;
    if (
      isPositionModifyPreviewEnabled &&
      positionModifySummaryDisplay.showBeforeAfter
    ) {
      margin = formatBeforeAfter(
        positionModifySummaryDisplay.currentMarginDisplay,
        positionModifySummaryDisplay.resultingMarginDisplay,
      );
      if (marginMode !== 'cross') {
        liquidationPriceDisplay = formatBeforeAfter(
          positionModifySummaryDisplay.currentLiquidationDisplay,
          positionModifySummaryDisplay.resultingLiquidationDisplay,
        );
      }
    }

    return {
      margin,
      liquidationPrice: liquidationPriceDisplay,
      slippage,
      onSlippagePress:
        isMarketOrder || isTriggerMarketOrder ? onSlippagePress : undefined,
      fee: hasValidAmount ? estimatedFees : undefined,
      originalFee: hasValidAmount ? undiscountedEstimatedFees : undefined,
      feeDiscountPercentage: feeResults.feeDiscountPercentage,
      onFeesInfoPress: () => setSelectedTooltip('fees'),
      feeDiscountKind: feeResults.feeDiscountKind,
      feeDisplayMode: effectiveFeeDisplayMode,
      takerFeeRate: hasValidAmount ? feeResults.takerFeeRate : undefined,
      makerFeeRate: hasValidAmount ? feeResults.makerFeeRate : undefined,
      twapSummary: isTwapOrder
        ? {
            runtime: twapRuntimeSummary,
            sizePerSuborder: twapSizePerSuborder,
          }
        : undefined,
    };
  }, [
    isMarketOrder,
    isTriggerMarketOrder,
    isTwapOrder,
    twapRuntimeSummary,
    twapSizePerSuborder,
    hidesSlippage,
    effectiveMarginRequired,
    hasValidAmount,
    liquidationPrice,
    crossLiquidationDisplay,
    marginMode,
    estimatedSlippagePctDisplay,
    maxSlippageBps,
    resolvedMaxSlippageBps,
    estimatedFees,
    undiscountedEstimatedFees,
    feeResults.feeDiscountPercentage,
    feeResults.feeDiscountKind,
    feeResults.takerFeeRate,
    feeResults.makerFeeRate,
    effectiveFeeDisplayMode,
    onSlippagePress,
    isPositionModifyPreviewEnabled,
    positionModifySummaryDisplay,
  ]);

  const trackScaleConfiguration = useCallback(
    (
      settingType: ScaleSettingType,
      overrides: Record<string, unknown> = {},
    ) => {
      track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
        [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
          PERPS_EVENT_VALUE.INTERACTION_TYPE.SCALE_CONFIG_CHANGED,
        [PERPS_EVENT_PROPERTY.SETTING_TYPE]: settingType,
        ...scaleAnalyticsProperties,
        ...overrides,
      });
    },
    [scaleAnalyticsProperties, track],
  );

  // Lets an order-book tap fill the last focused Scale or Chase field.
  // Chase max distance is an unsigned offset from the live reference, in the
  // field's current unit. Core applies that offset on the adverse side.
  useEffect(() => {
    registerPriceFieldHandlers({
      scaleStart: (price) =>
        guardScaleMutation(() => {
          if (price === undefined) {
            return;
          }
          setHasScaleValidationInteraction(true);
          setHasBlurredScalePrice(true);
          setScaleStartPrice(price);
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_START_PRICE,
          );
        }),
      scaleEnd: (price) =>
        guardScaleMutation(() => {
          if (price === undefined) {
            return;
          }
          setHasScaleValidationInteraction(true);
          setHasBlurredScalePrice(true);
          setScaleEndPrice(price);
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_END_PRICE,
          );
        }),
      chaseMaxDistance: (price) =>
        guardScaleMutation(() => {
          const tappedPrice = new BigNumber(price ?? '');
          const referencePrice = new BigNumber(assetData.price);
          if (
            !tappedPrice.isFinite() ||
            !referencePrice.isFinite() ||
            referencePrice.lte(0)
          ) {
            return;
          }
          const distance = tappedPrice.minus(referencePrice).abs();
          if (distance.lte(0)) {
            return;
          }
          const nextValue =
            chaseMaxDistanceUnit === 'percent'
              ? formatChaseDistanceValue(
                  distance.multipliedBy(100).dividedBy(referencePrice),
                )
              : formatChaseDistanceValue(distance);
          setChaseMaxDistance(nextValue);
          setOrderBookChaseEntry({
            price: tappedPrice.toFixed(),
            distance: nextValue,
          });
        }),
    });

    return () => registerPriceFieldHandlers({});
  }, [
    assetData.price,
    chaseMaxDistanceUnit,
    guardScaleMutation,
    registerPriceFieldHandlers,
    trackScaleConfiguration,
  ]);

  // Margin reports the whole ladder requirement. With no open position, the
  // liquidation row reports the new position at the ladder's average entry.
  // Existing positions need a position-aware controller preview, so Scale keeps
  // that estimate unavailable until the preview supports it.
  const scaleMargin = useMemo(() => {
    // A successful Scale ladder carries a margin figure. The undefined check
    // narrows effectiveMarginRequired before formatting.
    if (
      !isScaleOrder ||
      !scaleLadderResult.success ||
      effectiveMarginRequired === undefined
    ) {
      return PERPS_CONSTANTS.FallbackPriceDisplay;
    }

    return formatPerpsFiat(effectiveMarginRequired, {
      ranges: PRICE_RANGES_MINIMAL_VIEW,
    });
  }, [effectiveMarginRequired, isScaleOrder, scaleLadderResult.success]);

  const scaleLiquidationPrice = useMemo(() => {
    if (
      !canCalculateScaleLiquidation ||
      isLiquidationCalculating ||
      liquidationPrice === undefined
    ) {
      return PERPS_CONSTANTS.FallbackPriceDisplay;
    }

    const target = new BigNumber(liquidationPrice);
    if (!target.isFinite() || target.lte(0)) {
      return PERPS_CONSTANTS.FallbackPriceDisplay;
    }

    return formatPerpsFiat(target.toFixed(), {
      ranges: PRICE_RANGES_UNIVERSAL,
    });
  }, [
    canCalculateScaleLiquidation,
    isLiquidationCalculating,
    liquidationPrice,
  ]);

  const scaleOrder = useMemo<PerpsProScaleOrderModel>(
    () => ({
      startPrice: scaleStartPrice,
      endPrice: scaleEndPrice,
      totalOrders: scaleTotalOrders,
      sizeSkew: scaleSizeSkew,
      onStartPriceChange: (value) =>
        guardScaleMutation(() => {
          setHasScaleValidationInteraction(true);
          setHasBlurredScalePrice(false);
          normalizeScaleInput(value, scaleStartPrice, setScaleStartPrice);
        }),
      onStartPriceBlur: () =>
        guardScaleMutation(() => {
          setHasBlurredScalePrice(true);
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_START_PRICE,
          );
        }),
      onEndPriceChange: (value) =>
        guardScaleMutation(() => {
          setHasScaleValidationInteraction(true);
          setHasBlurredScalePrice(false);
          normalizeScaleInput(value, scaleEndPrice, setScaleEndPrice);
        }),
      onEndPriceBlur: () =>
        guardScaleMutation(() => {
          setHasBlurredScalePrice(true);
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_END_PRICE,
          );
        }),
      onTotalOrdersChange: (value) =>
        guardScaleMutation(() => {
          setHasScaleValidationInteraction(true);
          normalizeScaleInput(value, scaleTotalOrders, setScaleTotalOrders, 0);
        }),
      onTotalOrdersBlur: () =>
        guardScaleMutation(() => {
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_TOTAL_ORDERS,
          );
        }),
      onSizeSkewChange: (value) =>
        guardScaleMutation(() => {
          setHasScaleValidationInteraction(true);
          normalizeScaleInput(
            value,
            scaleSizeSkew,
            setScaleSizeSkew,
            SCALE_SKEW_DECIMAL_PLACES,
          );
        }),
      onSizeSkewBlur: () =>
        guardScaleMutation(() => {
          const coercedSkew = scaleSizeSkew
            ? coerceScaleSkew(scaleSizeSkew)
            : SCALE_DEFAULT_SKEW;
          setScaleSizeSkew(coercedSkew);
          trackScaleConfiguration(
            PERPS_EVENT_VALUE.SETTING_TYPE.SCALE_SIZE_SKEW,
            {
              [PERPS_EVENT_PROPERTY.SCALE_SKEW]: Number(coercedSkew),
            },
          );
        }),
      onSizeSkewInfoPress: () =>
        guardScaleMutation(() => {
          setSelectedTooltip('size_skew');
        }),
      rungs: scaleRungs,
      margin: scaleMargin,
      liquidationPrice: scaleLiquidationPrice,
      fees:
        scaleLadderResult.success && typeof estimatedFees === 'number'
          ? formatPerpsFiat(estimatedFees, {
              ranges: PRICE_RANGES_MINIMAL_VIEW,
            })
          : PERPS_CONSTANTS.FallbackPriceDisplay,
    }),
    [
      estimatedFees,
      guardScaleMutation,
      normalizeScaleInput,
      scaleEndPrice,
      scaleLadderResult,
      scaleLiquidationPrice,
      scaleMargin,
      scaleRungs,
      scaleSizeSkew,
      scaleStartPrice,
      scaleTotalOrders,
      trackScaleConfiguration,
    ],
  );

  const isPlaceOrderDisabled =
    Boolean(liquidityError) ||
    !hasValidAmount ||
    !orderValidation.isValid ||
    isAtCap ||
    (orderForm.type === 'chase' &&
      activeChaseCount >= CHASE_ORDER_CONFIG.MaxActiveSessions) ||
    (orderForm.type === 'chase' &&
      (isChaseAvailabilityPending ||
        !isChaseEnabled ||
        chaseProviderId === null)) ||
    isChaseMaxDistanceInvalid ||
    isPlacing ||
    isAwaitingPositionModifyPreview ||
    isChasePreflightPending ||
    isScalePlacementPending ||
    isMarketDataBlocking ||
    isReduceOnlyPositionLoading ||
    (reduceOnly && !reduceOnlyValidation.isValid) ||
    (isScaleOrder && (!scaleLadderResult.success || scalePreview.isLoading)) ||
    (isScaleOrder && !isScaleOrdersEnabled) ||
    (isScaleOrder && isScaleOrderSupportPending) ||
    (!isTwapEnabled && isTwapOrder) ||
    hasTpslBlocker ||
    (isTriggerOrderType(orderForm.type) && isTriggerAvailabilityPending) ||
    isTriggerOrderUnavailable ||
    twapDurationMissing ||
    twapDurationError ||
    twapMinimumSizeError ||
    isMarginModeLockPending;

  const onDirectionChange = useCallback(
    (direction: PerpsProOrderDirection) =>
      guardScaleMutation(() => setDirection(direction)),
    [guardScaleMutation, setDirection],
  );

  const onLeveragePress = useCallback(() => {
    guardScaleMutation(() => setIsLeverageVisible(true));
  }, [guardScaleMutation]);

  const onOrderTypeButtonPress = useCallback(() => {
    guardScaleMutation(() => setIsOrderTypeVisible(true));
  }, [guardScaleMutation]);

  const onLimitPriceChange = useCallback(
    (value: string) => {
      const result = normalizeNumericTextInput(
        value,
        orderForm.limitPrice ?? '',
        {
          maxDigits: MAX_PERPS_INPUT_DIGITS,
          acceptedDecimalSeparators: ['.', ','],
        },
      );
      if (!result.ok) {
        return;
      }
      setLimitPrice(result.value);
    },
    [orderForm.limitPrice, setLimitPrice],
  );

  const onLimitPriceBlur = useCallback(() => {
    const currentLimitPrice = orderForm.limitPrice ?? '';
    const finalizedLimitPrice = finalizeNumericTextInput(currentLimitPrice);
    commitLimitPrice(canonicalizeOrderPrice(finalizedLimitPrice, szDecimals));
  }, [commitLimitPrice, orderForm.limitPrice, szDecimals]);

  const onTriggerPriceChange = useCallback(
    (value: string) => {
      const result = normalizeNumericTextInput(value, triggerPrice ?? '', {
        maxDigits: MAX_PERPS_INPUT_DIGITS,
        acceptedDecimalSeparators: ['.', ','],
      });
      if (!result.ok) {
        return;
      }
      setTriggerPrice(result.value);
    },
    [setTriggerPrice, triggerPrice],
  );

  const onTriggerPriceBlur = useCallback(() => {
    const currentTriggerPrice = triggerPrice ?? '';
    const finalizedTriggerPrice = finalizeNumericTextInput(currentTriggerPrice);
    commitTriggerPrice(
      canonicalizeOrderPrice(finalizedTriggerPrice, szDecimals),
    );
  }, [commitTriggerPrice, szDecimals, triggerPrice]);

  const onChaseMaxDistanceChange = useCallback(
    (value: string) =>
      guardScaleMutation(() => {
        const result = normalizeNumericTextInput(value, chaseMaxDistance, {
          maxDigits: MAX_PERPS_INPUT_DIGITS,
          acceptedDecimalSeparators: ['.', ','],
        });
        if (result.ok) {
          setChaseMaxDistance(result.value);
        }
      }),
    [chaseMaxDistance, guardScaleMutation, setChaseMaxDistance],
  );

  const onChaseMaxDistanceUnitChange = useCallback(
    (unit: 'usd' | 'percent') =>
      guardScaleMutation(() => {
        if (unit === chaseMaxDistanceUnit) {
          return;
        }
        setChaseMaxDistance('');
        setChaseMaxDistanceUnit(unit);
      }),
    [chaseMaxDistanceUnit, guardScaleMutation],
  );

  const priceCardMessage = useMemo(() => {
    // Scale mode has no trigger or limit field, so the shared price-card slot
    // is free for the ladder crossing warning. Evaluated ahead of the
    // limit-field branches (and their blur gate) because there is no limit
    // field to blur; the memo re-runs on every endpoint or side edit.
    if (isScaleOrder) {
      const scaleWarning = getScalePriceCrossingWarning({
        orderType: orderForm.type,
        direction: orderForm.direction,
        startPrice: scaleStartPrice,
        endPrice: scaleEndPrice,
        referencePrice: scaleCrossingReferencePrice,
        szDecimals,
      });
      return scaleWarning
        ? { severity: 'warning' as const, message: scaleWarning }
        : undefined;
    }

    // A 95% band miss already disables Place. Show it without waiting for
    // blur so the CTA is not dead with no copy. Other issues still wait so
    // a half-typed or empty price is not judged mid-keystroke.
    const visibleIssues = orderValidation.fieldIssues.filter((fieldIssue) => {
      if (
        fieldIssue.field === 'limitPrice' &&
        fieldIssue.issue.code === 'too_far'
      ) {
        return true;
      }
      return fieldIssue.field === 'triggerPrice'
        ? hasBlurredTriggerPrice
        : hasBlurredLimitPrice;
    });
    // A blocking issue explains why the order cannot be placed, so it outranks
    // advice about a price that would place fine. Ordering by field instead
    // would let a trigger warning hide the empty limit price holding the CTA
    // down, leaving the form disabled with nothing on screen explaining it.
    const blockingIssue = visibleIssues.find(
      (fieldIssue) => !isAdvisoryOrderFormFieldIssue(fieldIssue),
    );
    if (blockingIssue) {
      return {
        severity: 'error' as const,
        message: getOrderFormFieldIssueMessage(blockingIssue),
      };
    }

    const advisoryIssue = visibleIssues[0];
    if (advisoryIssue) {
      return {
        severity: 'warning' as const,
        message: getOrderFormFieldIssueMessage(advisoryIssue),
      };
    }

    if (!hasBlurredLimitPrice) {
      return undefined;
    }

    // This rule reads both prices, so it waits for both to be committed. The
    // trigger updates on every keystroke, and most prefixes of a number land on
    // the wrong side of an already-set limit ('3' and '30' on the way to 3000),
    // which would flash a fill warning about a price the user is still typing.
    const limitVsTriggerWarning = hasBlurredTriggerPrice
      ? getLimitVsTriggerWarning({
          orderType: orderForm.type,
          direction: orderForm.direction,
          limitPrice: normalizedLimitPrice,
          triggerPrice: normalizedTriggerPrice,
          szDecimals,
        })
      : undefined;
    if (limitVsTriggerWarning) {
      return { severity: 'warning' as const, message: limitVsTriggerWarning };
    }

    const warning = getLimitPriceCrossingWarning({
      orderType: orderForm.type,
      direction: orderForm.direction,
      limitPrice: normalizedLimitPrice,
      midPrice: assetData.price,
      szDecimals,
    });
    if (warning) {
      return { severity: 'warning' as const, message: warning };
    }

    if (!farFromMarketWarning) {
      return undefined;
    }

    return { severity: 'warning' as const, message: farFromMarketWarning };
  }, [
    assetData.price,
    farFromMarketWarning,
    hasBlurredLimitPrice,
    hasBlurredTriggerPrice,
    isScaleOrder,
    orderForm.direction,
    normalizedLimitPrice,
    normalizedTriggerPrice,
    orderForm.type,
    orderValidation.fieldIssues,
    scaleCrossingReferencePrice,
    scaleEndPrice,
    scaleStartPrice,
    szDecimals,
  ]);

  const onPlaceOrderPress = useCallback(async () => {
    if (isScalePlacementLockedRef.current || isMarginModeLockPending) {
      return;
    }

    // Gesture cancellation can bypass both onDragEnd and RN onTouchCancel.
    // Flush a pending preview and wait for canonical order state to re-render
    // before submitting, matching Lite's interrupted-drag guard.
    if (commitPendingSliderPreview()) {
      return;
    }

    const expectedSubmissionState = submissionStateRef.current;
    const expectedComplianceState = complianceStateRef.current;
    const expectedSelectedAddress = selectedAddressRef.current;
    const isChaseSubmission = orderForm.type === 'chase';
    const expectedChaseProviderId = chaseProviderIdRef.current;
    const expectedNetwork = networkRef.current;
    const expectedLifecycleGeneration = lifecycleGenerationRef.current;
    if (isChaseSubmission && !isChaseLimitBannerVisible) {
      trackedChaseLimitEpisodeKeyRef.current = null;
    }
    if (isScaleOrder) {
      setHasScaleValidationInteraction(true);
    }

    const locksScalePlacement = isScaleOrder;
    const locksChasePreflight = isChaseSubmission;
    if (locksChasePreflight && isChasePreflightPendingRef.current) {
      return;
    }
    if (locksScalePlacement) {
      scalePreflightRef.current = {
        account: expectedSelectedAddress,
        network: expectedNetwork,
        providerId: scaleProviderIdRef.current,
        lifecycle: expectedLifecycleGeneration,
        dispatched: false,
        notified: false,
      };
      isScalePlacementLockedRef.current = true;
      scalePlacementProviderIdRef.current = scaleProviderIdRef.current;
      setIsScalePlacementPending(true);
    }
    if (locksChasePreflight) {
      isChasePreflightPendingRef.current = true;
      setIsChasePreflightPending(true);
    }

    try {
      // Compliance first, then geographic eligibility — matches Lite trade entry
      // and the canonical compliance gate ordering (docs/compliance.md).
      await gate(async () => {
        if (lifecycleGenerationRef.current !== expectedLifecycleGeneration) {
          return;
        }
        if (complianceStateRef.current !== expectedComplianceState) {
          if (isChaseSubmission) {
            showToast(
              PerpsToastOptions.formValidation.orderForm.validationError(
                chaseSubmissionChangedMessage(
                  selectedAddressRef.current !== expectedSelectedAddress,
                  chaseProviderIdRef.current !== expectedChaseProviderId ||
                    networkRef.current !== expectedNetwork,
                ),
              ),
            );
          }
          return;
        }
        if (!isEligible) {
          showEligibilityModal(PERPS_EVENT_VALUE.SOURCE.TRADE_ACTION);
          return;
        }
        if (isSubmittingRef.current) return;
        track(MetaMetricsEvents.PERPS_UI_INTERACTION, {
          [PERPS_EVENT_PROPERTY.INTERACTION_TYPE]:
            PERPS_EVENT_VALUE.INTERACTION_TYPE.TAP,
          [PERPS_EVENT_PROPERTY.BUTTON_CLICKED]:
            PERPS_EVENT_VALUE.BUTTON_CLICKED.PLACE_ORDER,
          [PERPS_EVENT_PROPERTY.ASSET]: orderForm.asset,
          [PERPS_EVENT_PROPERTY.DIRECTION]: directionTrackingValue,
          [PERPS_ANALYTICS_SIZE_UNIT]: toPerpsSizeUnitAnalyticsValue(
            sizeInput.denomination.unit,
          ),
          ...(isChaseSubmission
            ? {
                [PERPS_EVENT_PROPERTY.ORDER_TYPE]:
                  PERPS_EVENT_VALUE.ORDER_TYPE.CHASE,
                [PERPS_EVENT_PROPERTY.REDUCE_ONLY]: reduceOnly,
              }
            : {}),
        });
        isSubmittingRef.current = true;
        const decision = await checkBeforeSubmit(orderProviderId, {
          origin: 'userTap',
        }).finally(() => {
          isSubmittingRef.current = false;
        });
        if (
          lifecycleGenerationRef.current !== expectedLifecycleGeneration ||
          decision.status === 'accountUnsupported' ||
          scalePreflightRef.current?.notified
        )
          return;
        if (
          decision.status === 'abort' ||
          selectedAddressRef.current !== expectedSelectedAddress ||
          networkRef.current !== expectedNetwork ||
          isMarginModeLockPendingRef.current ||
          submissionStateRef.current !== expectedSubmissionState
        ) {
          showToast(
            PerpsToastOptions.formValidation.orderForm.validationError(
              strings(
                orderForm.type === 'twap' && !isTwapEnabledRef.current
                  ? 'perps.order.validation.twap_unavailable'
                  : 'perps.order.validation.error',
              ),
            ),
          );
          return;
        }
        // Re-read pricing, blockers and validateNow from the same committed
        // render. A quote tick is not an edit to the user's order intent.
        await handlePlaceOrderRef.current({
          expectedState: expectedSubmissionState,
          expectedSelectedAddress,
          isChaseSubmission,
          expectedChaseProviderId,
          expectedNetwork,
          expectedLifecycleGeneration,
          expectedComplianceState,
          isDraftRetired: decision.isRetired,
        });
      });
    } finally {
      if (locksScalePlacement) {
        isScalePlacementLockedRef.current = false;
        scalePlacementProviderIdRef.current = undefined;
        scalePreflightRef.current = undefined;
        if (lifecycleGenerationRef.current === expectedLifecycleGeneration)
          setIsScalePlacementPending(false);
      }
      if (locksChasePreflight) {
        isChasePreflightPendingRef.current = false;
        setIsChasePreflightPending(false);
      }
    }
  }, [
    directionTrackingValue,
    orderForm.asset,
    reduceOnly,
    sizeInput.denomination.unit,
    track,
    checkBeforeSubmit,
    orderProviderId,
    commitPendingSliderPreview,
    gate,
    isChaseLimitBannerVisible,
    isEligible,
    isMarginModeLockPending,
    orderForm.type,
    PerpsToastOptions.formValidation.orderForm,
    isScaleOrder,
    showToast,
    showEligibilityModal,
  ]);

  const onReduceOnlyChange = useCallback(
    (value: boolean) => {
      guardScaleMutation(() => {
        setReduceOnly(value);
        if (value) {
          setTakeProfitPrice(undefined);
          setStopLossPrice(undefined);
        }
      });
    },
    [guardScaleMutation, setTakeProfitPrice, setStopLossPrice],
  );

  const onTwapDaysChange = useCallback(
    (value: string) => setTwapDays(normalizeTwapDurationPart(value)),
    [],
  );
  const onTwapHoursChange = useCallback(
    (value: string) => setTwapHours(normalizeTwapDurationPart(value)),
    [],
  );
  const onTwapMinutesChange = useCallback(
    (value: string) => setTwapMinutes(normalizeTwapDurationPart(value)),
    [],
  );
  const onTwapRandomizeChange = useCallback(
    (value: boolean) => setTwapRandomize(value),
    [],
  );
  const onTwapRuntimeInfoPress = useCallback(
    () => setSelectedTooltip('twap_runtime'),
    [setSelectedTooltip],
  );
  const twap = useMemo<PerpsProTwapModel>(
    () => ({
      days: twapDays,
      hours: twapHours,
      minutes: twapMinutes,
      randomize: twapRandomize,
      durationError: twapDurationErrorMessage,
      onDaysChange: onTwapDaysChange,
      onHoursChange: onTwapHoursChange,
      onMinutesChange: onTwapMinutesChange,
      onRandomizeChange: onTwapRandomizeChange,
      onRuntimeInfoPress: onTwapRuntimeInfoPress,
    }),
    [
      onTwapDaysChange,
      onTwapHoursChange,
      onTwapMinutesChange,
      onTwapRandomizeChange,
      onTwapRuntimeInfoPress,
      twapDays,
      twapDurationErrorMessage,
      twapHours,
      twapMinutes,
      twapRandomize,
    ],
  );

  const presentedSizeInput = useMemo<PerpsProSizeInputModel>(
    () => ({
      ...sizeInput,
      onChange: (value) =>
        guardScaleMutation(() => {
          if (isScaleOrder) {
            setHasScaleValidationInteraction(true);
          }
          sizeInput.onChange(value);
        }),
      onFocus: () => guardScaleMutation(sizeInput.onFocus),
      onBlur: () => guardScaleMutation(sizeInput.onBlur),
      onToggleDenomination: () =>
        guardScaleMutation(sizeInput.onToggleDenomination),
    }),
    [guardScaleMutation, isScaleOrder, sizeInput],
  );
  const presentedSizeSlider = useMemo<PerpsProSizeSliderModel>(
    () => ({
      ...sizeSlider,
      onValueChange: (value) =>
        guardScaleMutation(() => sizeSlider.onValueChange(value)),
      onDragEnd: (value) =>
        guardScaleMutation(() => sizeSlider.onDragEnd(value)),
      onDragCancel: () => guardScaleMutation(sizeSlider.onDragCancel),
    }),
    [guardScaleMutation, sizeSlider],
  );

  // Single owner for the Reduce Only size-max override. Toggle and submit only
  // flip `reduceOnly`; this effect applies or clears the cap.
  useEffect(() => {
    if (!reduceOnly) {
      setMaxPossibleAmountOverride(null);
      return;
    }

    if (isReduceOnlyPositionLoading) {
      return;
    }

    if (keepReduceOnlySizeEmpty) {
      setMaxPossibleAmountOverride(null);
      return;
    }

    setMaxPossibleAmountOverride(
      getReduceOnlyMaxUsdAmount({
        positionSize: currentMarketPosition?.size,
        price: effectiveInputPrice,
      }),
    );
  }, [
    currentMarketPosition?.size,
    effectiveInputPrice,
    isReduceOnlyPositionLoading,
    keepReduceOnlySizeEmpty,
    reduceOnly,
    setMaxPossibleAmountOverride,
  ]);

  const orderAmountRef = useRef(orderForm.amount);
  orderAmountRef.current = orderForm.amount;

  useEffect(() => {
    if (!keepReduceOnlySizeEmpty) {
      return;
    }

    const amount = orderAmountRef.current;
    if (amount !== '0' && amount !== '') {
      setAmount('0');
    }
  }, [keepReduceOnlySizeEmpty, setAmount]);

  return {
    direction: orderForm.direction,
    onDirectionChange,
    leverage: orderForm.leverage,
    onLeveragePress,
    orderType: orderForm.type,
    activeChaseCount,
    onOrderTypeButtonPress,
    limitPrice: orderForm.limitPrice ?? '',
    chaseMaxDistance,
    chaseMaxDistanceUnit,
    onChaseMaxDistanceUnitChange,
    chaseReferencePrice:
      assetData.price > 0
        ? formatPerpsPrice(assetData.price, { szDecimals })
        : PERPS_CONSTANTS.FallbackPriceDisplay,
    onChaseMaxDistanceChange,
    onLimitPriceChange,
    onLimitPriceBlur,
    onUseMidPricePress,
    triggerPrice: triggerPrice ?? '',
    onTriggerPriceChange,
    onTriggerPriceBlur,
    priceCardMessage,
    sizeInput: presentedSizeInput,
    sizeSlider: presentedSizeSlider,
    effectiveUsdAmount,
    availableBalance,
    onAddFundsPress: handleAddFunds,
    reduceOnly,
    onReduceOnlyChange,
    twap,
    isTPSLConfigured: Boolean(
      orderForm.takeProfitPrice || orderForm.stopLossPrice,
    ),
    onTPSLPress,
    notices,
    summary,
    rebateQuote: {
      coin: orderForm.asset,
      direction: orderForm.direction,
      notionalUsd: calculationUsdAmount,
    },
    scaleOrder,
    isPlaceOrderDisabled,
    isPlaceOrderLoading:
      isScalePlacementPending || isChasePreflightPending || isPlacing,
    onPlaceOrderPress,
    // Margin mode sheet
    marginMode,
    isCrossMarginAvailableForMarket,
    isMarginModeLocked,
    marginModeLockReason,
    refreshMarginModeLock,
    onMarginModeSelect,
    onLockedMarginModePress,
    // Leverage sheet
    isLeverageVisible,
    minLeverage: 1,
    maxLeverage,
    currentPrice: assetData.price,
    onLeverageConfirm,
    closeLeverage: () => setIsLeverageVisible(false),
    // Slippage sheet
    isSlippageVisible,
    maxSlippageBps,
    onSlippageSave,
    closeSlippage: () => setIsSlippageVisible(false),
    // Order type sheet
    isOrderTypeVisible,
    onOrderTypeSelect,
    closeOrderType: () => setIsOrderTypeVisible(false),
    // Eligibility (geo-block) modal
    isEligibilityModalVisible,
    closeEligibilityModal,
    unsupportedContentKey,
    closeAccountUnsupportedModal,
    // Fees tooltip
    selectedTooltip,
    closeTooltip: () => setSelectedTooltip(null),
    feeMetamaskFeeRate: feeResults.metamaskFeeRate,
    feeProtocolFeeRate: feeResults.protocolFeeRate,
    feeOriginalMetamaskFeeRate: feeResults.originalMetamaskFeeRate,
    feeDiscountPercentage: feeResults.feeDiscountPercentage,
    feeDiscountKind: feeResults.feeDiscountKind,
  };
};

export default usePerpsProOrderForm;
