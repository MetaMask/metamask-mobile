import type { PerpsFeeDiscountKind } from '../../../../utils/feeDiscount';
import type { OrderType } from '@metamask/perps-controller';
import type { Ref } from 'react';
import type { TagSeverity } from '@metamask/design-system-react-native';
import type { View } from 'react-native';

export interface ScaleOrderRung {
  index: number;
  price: string;
  size: string;
}

export type PerpsProOrderDirection = 'long' | 'short';

export interface PerpsProRebateQuote {
  coin: string;
  direction: PerpsProOrderDirection;
  notionalUsd: string;
}

/**
 * Active size-denomination for the Pro order form size field.
 * USD is the canonical controller amount; asset is a UI conversion view.
 */
export type PerpsProSizeDenomination =
  | { unit: 'usd' }
  | { unit: 'asset'; symbol: string };

/**
 * Editable size field state and handlers for the Pro order form.
 */
export interface PerpsProSizeInputModel {
  value: string;
  denomination: PerpsProSizeDenomination;
  canToggleDenomination: boolean;
  onChange: (value: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onToggleDenomination: () => void;
}

/**
 * Amount-domain size slider, matching Lite's USD amount / maxPossibleAmount
 * controlled range rather than a Pro-only percentage adapter.
 */
export interface PerpsProSizeSliderModel {
  disabled?: boolean;
  value: number;
  maximumValue: number;
  onValueChange: (value: number) => void;
  onDragEnd: (value: number) => void;
  onDragCancel: () => void;
}

export interface PerpsProOrderNotice {
  id: string;
  variant: 'banner' | 'inline';
  title?: string;
  message: string;
}

export interface PerpsProOrderSummaryProps {
  margin: string;
  liquidationPrice: string;
  slippage?: string;
  fee?: number;
  originalFee?: number;
  feeDiscountPercentage?: number;
  feeDiscountKind?: PerpsFeeDiscountKind;
  onSlippagePress?: () => void;
  onFeesInfoPress?: () => void;
  /**
   * Fee display format A/B test. `'dollar'` (default)
   * renders `fee`/`originalFee` as today; `'percentage'` renders
   * `takerFeeRate`/`makerFeeRate` as "Taker X.XXX% / Maker Y.YYY%" instead.
   */
  feeDisplayMode?: 'dollar' | 'percentage';
  /** Taker-side combined fee rate as a decimal. Only used in `percentage` mode. */
  takerFeeRate?: number;
  /** Maker-side combined fee rate as a decimal. Only used in `percentage` mode. */
  makerFeeRate?: number;
  /**
   * Present only for TWAP orders. The Figma TWAP summary lists Runtime and Size
   * per suborder in place of Est Liquidation and Slippage.
   */
  twapSummary?: {
    runtime: string;
    sizePerSuborder: string;
  };
}

export interface PerpsProTwapModel {
  days: string;
  hours: string;
  minutes: string;
  randomize: boolean;
  durationError?: string;
  onDaysChange: (value: string) => void;
  onHoursChange: (value: string) => void;
  onMinutesChange: (value: string) => void;
  onRandomizeChange: (value: boolean) => void;
  onRuntimeInfoPress: () => void;
}

export interface PerpsProScaleOrderModel {
  startPrice: string;
  endPrice: string;
  totalOrders: string;
  sizeSkew: string;
  onStartPriceChange: (value: string) => void;
  onStartPriceBlur: () => void;
  onEndPriceChange: (value: string) => void;
  onEndPriceBlur: () => void;
  onTotalOrdersChange: (value: string) => void;
  onTotalOrdersBlur: () => void;
  onSizeSkewChange: (value: string) => void;
  onSizeSkewBlur: () => void;
  onSizeSkewInfoPress: () => void;
  rungs: ScaleOrderRung[];
  margin: string;
  liquidationPrice: string;
  fees: string;
}

export interface PerpsProFieldKeyboardScroll {
  cardRef: Ref<View>;
  onFocus: () => void;
  onBlur: () => void;
  realign: () => void;
}

export interface PerpsProScaleKeyboardScroll {
  startPrice: PerpsProFieldKeyboardScroll;
  endPrice: PerpsProFieldKeyboardScroll;
  totalOrders: PerpsProFieldKeyboardScroll;
  sizeSkew: PerpsProFieldKeyboardScroll;
}

export interface PerpsProOrderFormProps {
  direction: PerpsProOrderDirection;
  onDirectionChange: (direction: PerpsProOrderDirection) => void;
  /**
   * When true, an order-book icon renders beside the direction control to
   * restore the collapsed order-book column (Figma "No Order Book" state).
   */
  isOrderBookCollapsed?: boolean;
  onExpandOrderBook?: () => void;
  marginModeLabel: string;
  /** Optional tag next to the margin mode label, e.g. the cross margin ratio. */
  marginModeTag?: { label: string; severity: TagSeverity };
  /** Called when the user taps the Isolated margin-mode chip. */
  onMarginModePress?: () => void;
  leverageLabel: string;
  onLeveragePress?: () => void;
  orderType: OrderType;
  scaleOrder: PerpsProScaleOrderModel;
  /** Live controller count used by the Chase limit guard. */
  activeChaseCount?: number;
  scaleKeyboardScroll?: PerpsProScaleKeyboardScroll;
  onOrderTypeButtonPress: () => void;
  limitPrice: string;
  onLimitPriceChange: (value: string) => void;
  onLimitPriceFocus?: () => void;
  onLimitPriceBlur?: () => void;
  /**
   * Forwarded to the order-type card — which holds the limit price row, and
   * later the trigger price row — so it can be measured for keyboard clearance.
   */
  orderTypeCardRef?: Ref<View>;
  /** Fires on every limit price field tap, including while already focused. */
  onLimitPriceFieldPress?: () => void;
  onUseMidPricePress?: () => void;
  chaseMaxDistance?: string;
  onChaseMaxDistanceChange?: (value: string) => void;
  onChaseMaxDistanceFocus?: () => void;
  chaseMaxDistanceUnit?: 'usd' | 'percent';
  onChaseMaxDistanceUnitChange?: (unit: 'usd' | 'percent') => void;
  chaseReferencePrice?: string;
  triggerPrice?: string;
  onTriggerPriceChange?: (value: string) => void;
  onTriggerPriceFocus?: () => void;
  onTriggerPriceBlur?: () => void;
  onTriggerPriceFieldPress?: () => void;
  /**
   * Helper or warning shown under the grouped price card after the owning
   * field blurs. Error blocks the CTA before presentation; warning does not.
   */
  priceCardMessage?: {
    severity: 'error' | 'warning';
    message: string;
  };
  sizeInput: PerpsProSizeInputModel;
  sizeSlider: PerpsProSizeSliderModel;
  /** Forwarded to the size card so it can be measured for keyboard clearance. */
  sizeCardRef?: Ref<View>;
  /** Fires on every size-field tap, including while already focused. */
  onSizeFieldPress?: () => void;
  availableBalance: string;
  onAddFundsPress?: () => void;
  reduceOnly: boolean;
  onReduceOnlyChange: (value: boolean) => void;
  twap: PerpsProTwapModel;
  onTwapDurationPress: () => void;
  isTPSLConfigured: boolean;
  onTPSLPress?: () => void;
  notices: PerpsProOrderNotice[];
  summary: PerpsProOrderSummaryProps;
  rebateQuote?: PerpsProRebateQuote;
  placeOrderLabel: string;
  placeOrderIntent: PerpsProOrderDirection;
  isPlaceOrderDisabled?: boolean;
  isPlaceOrderLoading?: boolean;
  onPlaceOrderPress: () => Promise<void>;
}
