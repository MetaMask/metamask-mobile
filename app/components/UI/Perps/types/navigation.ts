import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import {
  type Position,
  type MarginMode,
  type Order,
  type OrderType,
  type PerpsMarketData,
  type TPSLTrackingData,
  type SortDirection,
  type SortOptionId,
  type MarketTypeFilter,
  type PerpsProviderType,
  type PERPS_EVENT_VALUE,
} from '@metamask/perps-controller';
import type {
  PriceAlertRouteParams,
  CreatePriceAlertRouteParams,
} from '../../Assets/PriceAlerts/constants';
import { PerpsTransaction } from './transactionHistory';
import type { DataMonitorParams } from '../hooks/usePerpsDataMonitor';
import type { TransactionActiveAbTestEntry } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import type { Position as SocialPosition } from '@metamask/social-controllers';
import type { PerpsSharePositionSource } from '../Views/PerpsSharePositionView/PerpsSharePositionView.constants';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';
import type { PerpsTooltipViewRouteParams } from '../Views/PerpsTooltipView/PerpsTooltipView';
import type { ConfirmationLaunchSource } from '../../../Views/confirmations/components/confirm/confirm-component';

/**
 * Social entries into Perps. Not in `PERPS_EVENT_VALUE.SOURCE` yet; drop this
 * once the perps-controller version in use ships them.
 */
type PerpsSocialEventSource =
  | 'social_trending'
  | 'social_following'
  | 'social_live_trades'
  | 'trader_feed';

/** `source` values accepted by the Perps interaction and close events. */
export type PerpsEventSource =
  | (typeof PERPS_EVENT_VALUE.SOURCE)[keyof typeof PERPS_EVENT_VALUE.SOURCE]
  | PerpsSocialEventSource;

// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsModalsNavigationParamList = {
  /**
   * Trade sheet entry from outside the Perps stack (e.g. Social copy trade).
   * The modal stack is transparent, so the sheet opens over the calling page.
   */
  PerpsOrderRedirect: PerpsStackParamList['PerpsOrderRedirect'];
  /** Venue-balance order opened in place by the redirect (Lighter). */
  PerpsBalanceOrder: PerpsStackParamList['PerpsBalanceOrder'];
  Confirmations: PerpsStackParamList['Confirmations'];
  PerpsQuoteExpiredModal: undefined;
  PerpsGTMModal: undefined;
  PerpsCloseAllPositions: undefined;
  PerpsCancelAllOrders: undefined;
  PerpsCrossMarginWarning: undefined;
  PerpsModeSelection: undefined;
  PerpsOutreachDetails: undefined;
  PerpsSharePosition: PerpsStackParamList['PerpsPnlHeroCard'] & {
    accountAddress?: string;
    socialPosition?: SocialPosition;
    /** Button that opened the share sheet. Sent as the share events' `source`. */
    source?: PerpsSharePositionSource;
  };
  PerpsSelectModifyAction: PerpsStackParamList['PerpsSelectModifyAction'];
  PerpsSelectAdjustMarginAction: {
    position: Position;
  };
  PerpsSelectOrderType: {
    currentOrderType: OrderType;
    asset: string;
    direction: 'long' | 'short';
  };
  /** Close entry from outside the Perps stack (e.g. Social position sheet). */
  PerpsClosePosition: PerpsStackParamList['PerpsClosePosition'];
};

// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsClosePositionModalsNavigationParamList = {
  PerpsTooltip: PerpsTooltipViewRouteParams;
};

/**
 * Shared order / confirmation params for the Perps trade flow.
 *
 * Declared as an object-literal `type` (not `interface`) so it keeps an implicit
 * index signature and stays assignable to `Record<string, unknown>` (e.g. when
 * passed as tutorial `redirectParams`). The eslint-disable mirrors
 * `PerpsStackParamList` below, whose auto-fix would otherwise convert this to an
 * `interface` and drop the implicit index signature.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsOrderRouteParams = {
  direction: 'long' | 'short';
  asset: string;
  providerId?: PerpsProviderType;
  defaultSzDecimals?: number;
  defaultMaxLeverage?: number;
  leverage?: number;
  amount?: string;
  price?: string;
  orderType?: OrderType;
  existingPosition?: Position; // Pass existing position for leverage consistency when adding to position
  hideTPSL?: boolean; // Hide TP/SL row when modifying existing position
  fromTokenDetails?: boolean;
  /** When false, confirmation screen uses header: () => null; when true/undefined uses headerLeft/title options */
  showPerpsHeader?: boolean;
  /**
   * Where the confirmation was opened from. Adjust-margin deposits use this
   * so the confirmation covers that sheet and returns to it when finished.
   */
  launchedFrom?: ConfirmationLaunchSource;
  /** Analytics: how the user got to the order screen (e.g. trade_action, order_book_long_button, asset_detail_screen) */
  source?: string;
  /** Analytics: market-list discovery section (search, watchlist, category, all_markets) */
  source_section?: string;
  /** Analytics: chart library active when the order flow started */
  chartLibrary?: string;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  /** Resolved bottom-sheet assignment forwarded to confirmation routing. */
  useBottomSheet?: boolean;
  /**
   * Read by the shared `Confirm` screen: while the Trade sheet variant has no
   * approval (before it attaches, and after Place order removes it), show the
   * loader inside a bottom sheet instead of a full-screen spinner.
   */
  forceBottomSheet?: boolean;
  /**
   * After submit, dismiss back to the presenting screen instead of opening
   * market details. The order still places and the same submitted / confirmed
   * / failed toasts still fire.
   */
  stayOnCurrentScreen?: boolean;
  /** Social post being copied; a matching order records a copy-trade intent. */
  copyTradeOrigin?: CopyTradeOrigin;
  isCopyTrade?: boolean;
};

// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsStackParamList = {
  // Order flow routes
  PerpsOrder: PerpsOrderRouteParams;
  PerpsBalanceOrder: PerpsOrderRouteParams;

  PerpsOrderSuccess: {
    orderId: string;
    direction: 'long' | 'short';
    asset: string;
    size: string;
    price?: string;
    leverage?: number;
  };

  // Deposit flow routes
  PerpsDeposit: undefined;

  PerpsDepositPreview: {
    amount: string;
    fromToken: string;
    toToken?: string;
    exchangeRate?: string;
    fees?: string;
    estimatedGas?: string;
  };

  PerpsDepositProcessing: {
    amount: string;
    fromToken: string;
    toToken?: string;
    transactionHash?: string;
  };

  PerpsDepositSuccess: {
    amount: string;
    fromToken: string;
    toToken?: string;
    transactionHash: string;
    finalBalance?: string;
  };

  // Withdrawal flow routes
  PerpsWithdraw: undefined;

  // Market and position management routes
  PerpsMarketList: undefined;

  PerpsMarketListView:
    | {
        source?: string;
        variant?: 'full' | 'minimal';
        title?: string;
        showBalanceActions?: boolean;
        showBottomNav?: boolean;
        showWatchlistOnly?: boolean;
        defaultMarketTypeFilter?: MarketTypeFilter;
        defaultSortOptionId?: SortOptionId;
        defaultSortDirection?: SortDirection;
        fromHome?: boolean;
        button_clicked?: string;
        button_location?: string;
        transactionActiveAbTests?: TransactionActiveAbTestEntry[];
        animation?: NativeStackNavigationOptions['animation'];
        animationDuration?: NativeStackNavigationOptions['animationDuration'];
        /**
         * When true, selecting a market replaces the underlying MARKET_DETAILS
         * (and dismisses this list) instead of pushing another details screen.
         * Used by the header slide-up picker.
         */
        replaceOnSelect?: boolean;
        /**
         * When true, fires selection haptics on market row taps.
         * Defaults off so Lite entry points stay silent.
         */
        enableHaptics?: boolean;
        /**
         * Stamped when Perps Home is removed from this stack. Extra params
         * otherwise compile, which is how earlier resets dropped it.
         */
        homeDroppedFromHistory?: true;
      }
    | undefined;

  PerpsMarketDetails: {
    /** Full market when available; Partial is accepted for trade-details deep entries. */
    market: PerpsMarketData | Partial<PerpsMarketData>;
    /**
     * Preselects a side in Pro mode's inline order form. Set by entry points
     * that already express a trade intent, e.g. the spot token details
     * Long/Short buttons. Ignored by the Lite market screen.
     */
    direction?: 'long' | 'short';
    initialTab?: 'position' | 'orders' | 'info';
    monitoringIntent?: Partial<DataMonitorParams>;
    source?: string;
    source_section?: string;
    /** Venue to preselect for this order; falls back to the saved default. */
    providerId?: PerpsProviderType;
    /** Telemetry-only reason when the header picker replaces the active market. */
    detailGenerationTrigger?: 'market_switch';
    button_clicked?: string;
    button_location?: string;
    transactionActiveAbTests?: TransactionActiveAbTestEntry[];
    /**
     * Stamped when Perps Home is removed from this stack. Extra params
     * otherwise compile, which is how earlier resets dropped it.
     */
    homeDroppedFromHistory?: true;
  };

  PerpsPositions: undefined;

  PerpsPositionDetails: {
    position: Position;
    action?: 'view' | 'edit' | 'close';
  };

  PerpsClosePosition: {
    position: Position;
    source?: PerpsEventSource;
    buttonClicked?: string;
    buttonLocation?: string;
    enableHaptics?: boolean;
  };

  PerpsAdjustMargin: {
    position: Position;
    mode: 'add' | 'remove';
    enableHaptics?: boolean;
    /** Resolved bottom-sheet assignment for the amount-entry experience. */
    useBottomSheet?: boolean;
  };

  // Action selection routes
  PerpsSelectModifyAction: {
    position: Position;
    useBottomSheet?: boolean;
    /** Analytics `source` for the chosen action. Defaults to the position screen. */
    source?: PerpsEventSource;
    /** After an add or flip order is submitted, dismiss back to the presenting screen. */
    stayOnCurrentScreen?: boolean;
  };

  PerpsSelectAdjustMarginAction: {
    position: Position;
  };

  PerpsSelectOrderType: {
    currentOrderType: OrderType;
    asset: string;
    direction: 'long' | 'short';
  };

  // Order history routes
  PerpsOrderHistory: undefined;

  PerpsOrderDetails: {
    order: Order;
    action?: 'view' | 'edit' | 'cancel';
  };

  // Main trading view
  PerpsTradingView: undefined;

  PerpsPositionTransaction: {
    transaction: PerpsTransaction;
  };

  PerpsOrderTransaction: {
    transaction: PerpsTransaction;
  };

  PerpsFundingTransaction: {
    transaction: PerpsTransaction;
  };

  PerpsTutorial:
    | {
        isFromDeeplink?: boolean;
        isFromGTMModal?: boolean;
        /** Analytics: how the user got to the tutorial (e.g. homescreen_tab, main_action_button) */
        source?: string;
        /** Screen to navigate to after tutorial completion instead of the default PerpsHome */
        redirectScreen?: string;
        /** Params to pass to the redirect screen */
        redirectParams?: Record<string, unknown>;
      }
    | undefined;

  // TP/SL screen
  PerpsTPSL: {
    asset: string;
    currentPrice?: number;
    direction?: 'long' | 'short';
    position?: Position;
    initialTakeProfitPrice?: string;
    initialStopLossPrice?: string;
    leverage?: number;
    /** Collateral mode for a new order; existing positions report their own liquidation price. */
    marginMode?: MarginMode;
    orderType?: OrderType;
    limitPrice?: string;
    amount?: string; // For new orders - USD amount to calculate position size for P&L
    szDecimals?: number; // For new orders - asset decimal precision for P&L
    /**
     * When true, fires catalog haptics for meaningful TP/SL gestures.
     * Defaults off so Lite entry points stay silent.
     */
    enableHaptics?: boolean;
    /**
     * Screen-vs-bottom-sheet treatment, resolved by the caller. Only the
     * position-edit entry points pass it; the order flow keeps the full screen
     * either way and must not read the experiment.
     *
     * The navigator needs the arm before the screen mounts, so it cannot be
     * resolved inside the view: screen `options` is a plain function and the
     * sheet must skip the stack animation that would otherwise slide its
     * backdrop in.
     */
    useBottomSheet?: boolean;
    /**
     * Claims the recovery owner's current reviewed action before dismissal.
     * When supplied, must return true to submit. The owner must still fence
     * forwarding in onConfirm after the editor has dismissed.
     */
    onBeforeConfirm?: () => boolean;
    /**
     * Validates the recovery owner's exact authoritative position review when
     * ordinary position streams are unavailable. Without this callback, the
     * view uses its existing live-position guard. The owner must also fence
     * forwarding after dismissal; the provider rechecks size and entry price.
     */
    isPositionReviewCurrent?: (position: Position) => boolean;
    /**
     * Called when user confirms TP/SL. First arg is position when editing existing position (avoids "No position found" from stale ref).
     * Signature: (position?, takeProfitPrice?, stopLossPrice?, trackingData?) so both edit-flow and order-flow can use it.
     */
    onConfirm: (
      position?: Position,
      takeProfitPrice?: string,
      stopLossPrice?: string,
      trackingData?: TPSLTrackingData,
    ) => Promise<{ success: boolean } | void>;
  };

  // PnL Hero Card screen
  PerpsPnlHeroCard: {
    position: Position;
    marketPrice?: string;
    source?: string;
  };

  // Order Book view - Full depth order book display
  PerpsOrderBook: {
    symbol: string;
    marketData?: PerpsMarketData;
  };

  // Settings shell for More links. Preferences are added above More.
  PerpsSettings: undefined;

  // Activity view - Stack-based for proper back navigation
  // Uses the same redirect params as the tab-based TRANSACTIONS_VIEW
  PerpsActivity: {
    /**
     * Redirect to Perps transactions tab
     */
    redirectToPerpsTransactions?: boolean;
    /**
     * Redirect to Orders tab
     */
    redirectToOrders?: boolean;
    /**
     * Show back button in header for stack navigation
     */
    showBackButton?: boolean;
  };

  /**
   * Params for Confirmations when opened from Perps order flow.
   * Partial so header-option helpers can take only `showPerpsHeader`.
   */
  Confirmations: Partial<PerpsOrderRouteParams> | undefined;

  /** Params for PerpsOrderRedirect - handles one-click trade from token details */
  PerpsOrderRedirect: {
    direction: 'long' | 'short';
    asset: string;
    leverage?: number;
    /** When true, the order was initiated from the token details screen */
    fromTokenDetails?: boolean;
    /**
     * Analytics source for the order. Token details omit this and the redirect
     * defaults to the asset-detail screen. The Social feed passes `trader_feed`.
     */
    source?: string;
    transactionActiveAbTests?: TransactionActiveAbTestEntry[];
    /**
     * Forces the trade bottom sheet and renders the redirect transparent.
     * Meant for the `PerpsModals` entry, where the page beneath should stay
     * visible. Omitted entries keep the screen-vs-sheet experiment assignment.
     */
    useBottomSheet?: boolean;
    /**
     * After submit, stay on the presenting screen (e.g. Social feed) instead
     * of opening market details.
     */
    stayOnCurrentScreen?: boolean;
    /** Social post being copied, forwarded to the order view. */
    copyTradeOrigin?: CopyTradeOrigin;
    isCopyTrade?: boolean;
  };

  // Screen names registered in the Perps stack (may differ from legacy aliases above)
  PerpsTrendingView:
    | {
        source?: string;
        variant?: 'full' | 'minimal';
        title?: string;
        showBalanceActions?: boolean;
        showBottomNav?: boolean;
        showWatchlistOnly?: boolean;
        defaultMarketTypeFilter?: MarketTypeFilter;
        defaultSortOptionId?: SortOptionId;
        defaultSortDirection?: SortDirection;
        fromHome?: boolean;
        button_clicked?: string;
        button_location?: string;
        transactionActiveAbTests?: TransactionActiveAbTestEntry[];
        animation?: NativeStackNavigationOptions['animation'];
        animationDuration?: NativeStackNavigationOptions['animationDuration'];
        /**
         * Stamped when Perps Home is removed from this stack.
         * `MARKET_LIST` is `PerpsTrendingView`; drop-Home remaining routes include it.
         */
        homeDroppedFromHistory?: true;
      }
    | undefined;
  PerpsOrderDetailsView: {
    order: Order;
    action?: 'view' | 'edit' | 'cancel';
  };
  PerpsHIP3Debug: undefined;
  PerpsClosePositionModals:
    | NavigatorScreenParams<PerpsClosePositionModalsNavigationParamList>
    | undefined;
  PerpsModals:
    | NavigatorScreenParams<PerpsModalsNavigationParamList>
    | undefined;
  PerpsQuoteExpiredModal: undefined;
  PerpsGTMModal: undefined;
  PerpsCloseAllPositions: undefined;
  PerpsCancelAllOrders: undefined;
  PerpsTooltip: undefined;
  PerpsCrossMarginWarning: undefined;
  ConfirmationPayWithModal: undefined;
  ConfirmationPayWithBottomSheet: undefined;

  // Price alert routes (perps variants of the shared alert UI)
  PerpsPriceAlerts: PriceAlertRouteParams;
  PerpsCreatePriceAlert: CreatePriceAlertRouteParams;
};

/** Screens inside the Perps stack plus the root `Perps` entry for cross-stack navigation. */
// Intersection (`&`) requires `type`; `interface` cannot express this.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsNavigationParamList = PerpsStackParamList & {
  Perps: NavigatorScreenParams<PerpsStackParamList> | undefined;
};

/**
 * Type helper for PERPS route parameters
 */
export type PerpsRouteParams<T extends keyof PerpsNavigationParamList> =
  PerpsNavigationParamList[T];
