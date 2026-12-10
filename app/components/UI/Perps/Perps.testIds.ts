// ========================================
// PERPS CANDLESTICK CHART SELECTORS
// ========================================

export const PerpsCandlestickChartSelectorsIDs = {
  // Chart components
  PROVIDER: 'candlestick-provider',
  CONTAINER: 'candlestick-chart-container',
  CANDLES: 'candlestick-chart-candles',
  CROSSHAIR: 'candlestick-chart-crosshair',
  TOOLTIP: 'candlestick-chart-tooltip',
  LOADING_SKELETON: 'perps-chart-loading-skeleton',
  SKELETON: 'perps-chart-skeleton',

  // Chart states
  LOADING_STATE: 'chart-loading-state',
  DATA_STATE: 'chart-data-state',
  SELECTED_INTERVAL: 'chart-selected-interval',
  INTERVAL_CHANGE: 'chart-interval-change',

  // Duration selector states
  DURATION_SELECTOR: 'perps-chart-duration-selector',
  DURATION_SELECTOR_LOADING: 'perps-chart-duration-selector-loading',
  DURATION_SELECTOR_NO_DATA: 'perps-chart-duration-selector-no-data',

  // Interval selector states
  INTERVAL_SELECTOR: 'perps-chart-interval-selector',
  INTERVAL_SELECTOR_LOADING: 'perps-chart-interval-selector-loading',
  INTERVAL_SELECTOR_NO_DATA: 'perps-chart-interval-selector-no-data',
};

// Helper functions for dynamic selectors
export const getCandlestickChartSelector = {
  intervalButton: (baseTestID: string, interval: string) =>
    `${baseTestID}-${interval}`,
  chartDataPoint: (index: number) => `candlestick-chart-data-point-${index}`,
  chartCandle: (index: number) => `candlestick-chart-candle-${index}`,
  volumeBar: (index: number) => `candlestick-chart-volume-bar-${index}`,
};

// ========================================
// PERPS OHLCV BAR SELECTORS
// ========================================

export const PerpsOHLCVBarSelectorsIDs = {
  CONTAINER: 'perps-ohlcv-bar',
  VALUES_ROW: 'perps-ohlcv-bar-values-row',
  LABELS_ROW: 'perps-ohlcv-bar-labels-row',
  OPEN_VALUE: 'perps-ohlcv-bar-open-value',
  VOLUME_VALUE: 'perps-ohlcv-bar-volume-value',
};

// ========================================
// PERPS CHART FULLSCREEN MODAL SELECTORS
// ========================================

export const PerpsChartFullscreenModalSelectorsIDs = {
  MODAL: 'modal-container',
  CONTAINER: 'perps-chart-fullscreen-container',
  HEADER: 'perps-chart-fullscreen-header',
  CLOSE_BUTTON: 'perps-chart-fullscreen-close-button',
  CHART: 'fullscreen-chart',
  INTERVAL_SELECTOR: 'perps-chart-fullscreen-interval-selector',
  OHLCV_BAR: 'fullscreen-chart-ohlcv-bar',
} as const;

// ========================================
// PERPS POSITION CARD SELECTORS
// ========================================

export const PerpsPositionCardSelectorsIDs = {
  CARD: 'PerpsPositionCard',
  HEADER: 'position-card-header',
  SHARE_BUTTON: 'position-card-share',
  POST_TO_FEED_BUTTON: 'position-card-post-to-feed',
  PNL_CARD: 'position-card-pnl',
  PNL_VALUE: 'position-card-pnl-value',
  RETURN_CARD: 'position-card-return',
  RETURN_VALUE: 'position-card-return-value',
  SIZE_CONTAINER: 'position-card-size',
  SIZE_VALUE: 'position-card-size-value',
  FLIP_ICON: 'position-card-flip-icon',
  MARGIN_CONTAINER: 'position-card-margin',
  MARGIN_VALUE: 'position-card-margin-value',
  MARGIN_CHEVRON: 'position-card-margin-chevron',
  AUTO_CLOSE_TOGGLE: 'position-card-auto-close-toggle',
  AUTO_CLOSE_VALUE: 'position-card-auto-close-value',
  DETAILS_SECTION: 'position-card-details',
  DIRECTION_VALUE: 'position-card-direction-value',
  ENTRY_VALUE: 'position-card-entry-value',
  LIQUIDATION_PRICE_VALUE: 'position-card-liquidation-price-value',
  LIQUIDATION_DISTANCE_VALUE: 'position-card-liquidation-distance-value',
  FUNDING_PAYMENTS_VALUE: 'position-card-funding-payments-value',
};

export const getPerpsCrossMarginTagSelector = (
  mode: 'lite' | 'pro',
  symbol: string,
) => `cross-margin-tag-${mode}-${symbol}`;

export const getPerpsIsolatedMarginTagSelector = (
  mode: 'lite' | 'pro',
  symbol: string,
) => `isolated-margin-tag-${mode}-${symbol}`;

export const getPerpsCrossLiquidationInfoSelector = (
  mode: 'lite' | 'pro',
  symbol: string,
) => `cross-liquidation-info-${mode}-${symbol}`;

export const getPerpsMarketDetailsTabSelector = (tab: string) =>
  `perps-market-details-tab-${tab}`;

export const getPerpsLiveTradeRowSelector = (postId: string) =>
  `perps-home-live-trade-${postId}`;

export const getPerpsLiveTradeVerifiedBadgeSelector = (postId: string) =>
  `perps-home-live-trade-verified-${postId}`;

// ========================================
// PERPS LOADER SELECTORS
// ========================================

export const PerpsLoaderSelectorsIDs = {
  FULLSCREEN: 'perps-loader-fullscreen',
  INLINE: 'perps-loader-inline',
  SPINNER: 'perps-loader-spinner',
  TEXT: 'perps-loader-text',
};

// ========================================
// PERPS DEPOSIT PROCESSING VIEW SELECTORS
// ========================================

export const PerpsDepositProcessingViewSelectorsIDs = {
  HEADER_TITLE: 'header-title',
  CLOSE_BUTTON: 'close-button',
  STATUS_TITLE: 'status-title',
  STATUS_DESCRIPTION: 'status-description',
  PROCESSING_ANIMATION: 'processing-animation',
  SUCCESS_CHECKMARK: 'success-checkmark',
  PROCESSING_ICON: 'processing-icon',
  VIEW_BALANCE_BUTTON: 'view-balance-button',
  RETRY_BUTTON: 'retry-button',
  GO_BACK_BUTTON: 'go-back-button',
};

// ========================================
// PERPS PAY WITH ROW SELECTORS
// ========================================

export const PerpsPayWithRowSelectorsIDs = {
  MAIN: 'perps-pay-with-row',
  USD_EQUIVALENT: 'perps-pay-with-row-usd-equivalent',
};

// Helper functions for dynamic PerpsPayWithRow selectors
export const getPerpsPayWithRowSelector = {
  usdEquivalent: (baseTestID: string) => `${baseTestID}-usd-equivalent`,
};

// ========================================
// PERPS MARKET LIST VIEW SELECTORS
// ========================================

export const PerpsMarketListViewSelectorsIDs = {
  SEARCH_TOGGLE_BUTTON: 'perps-market-list-search-toggle-button',
  CLOSE_BUTTON: 'perps-market-list-close-button',
  BACK_HEADER_BUTTON: 'perps-market-header-back-button',
  BACK_LIST_BUTTON: 'perps-market-list-back-button',
  BACK_BUTTON: 'perps-market-list-back-button',
  SEARCH_CLEAR_BUTTON: 'perps-market-list-search-bar-clear',
  SEARCH_BAR: 'perps-market-list-search-bar',
  NO_RESULTS: 'perps-market-list-no-results',
  /** CTA button shown in the empty state (clear search or clear filter) */
  EMPTY_STATE_CTA: 'perps-market-list-empty-state-cta',
  /** Empty state shown when a category filter yields no results (no active search) */
  NO_RESULTS_FILTER: 'perps-market-list-no-results-filter',
  SKELETON_ROW: 'perps-market-list-skeleton-row',
  LIST_HEADER: 'perps-market-list-header',
  MARKET_LIST: 'perps-market-list',
  SORT_FILTERS: 'perps-market-list-sort-filters',
  MARKET_COUNT: 'perps-market-list-market-count',
  WATCHLIST_TOGGLE: 'perps-market-list-watchlist-toggle',
  /** Star badge in the category row that filters to watchlisted markets */
  WATCHLIST_FILTER_BADGE: 'perps-market-list-sort-filters-categories-watchlist',
};

// ========================================
// PERPS WATCHLIST SECTION SELECTORS
// ========================================

export const PerpsWatchlistSelectorsIDs = {
  SECTION: 'perps-watchlist-section',
  HEADER: 'perps-watchlist-header',
  EMPTY_STATE: 'perps-watchlist-empty-state',
  SHOW_MORE_BUTTON: 'perps-watchlist-show-more-button',
  SHOW_LESS_BUTTON: 'perps-watchlist-show-less-button',
  SUGGESTED_SECTION: 'perps-watchlist-suggested-section',
  SUGGESTED_HEADER: 'perps-watchlist-suggested-header',
  INLINE_ROWS: 'perps-watchlist-inline-rows',
} as const;

export const PerpsTabSelectorsIDs = {
  FILTERS: 'perps-tab-filters',
  LOADING: 'perps-tab-loading',
  MARKET_LIST: 'perps-tab-market-list',
  SORT_SHEET: 'perps-tab-sort-sheet',
  TRENDING_LISTS_HEADER: 'section-header-perps-trending-lists',
} as const;

// ========================================
// PERPS MARKET ROW ITEM SELECTORS
// ========================================

export const PerpsMarketRowItemSelectorsIDs = {
  ROW_ITEM: 'perps-market-row-item',
};

// Helper functions for dynamic market row selectors
export const getPerpsMarketRowItemSelector = {
  rowItem: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}`,
  tokenLogo: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-token-logo`,
  assetLabel: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-asset-label`,
  tickerSuffix: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-ticker-suffix`,
  badge: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-badge`,
  addButton: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-add-button`,
  removeButton: (symbol: string) =>
    `${PerpsMarketRowItemSelectorsIDs.ROW_ITEM}-${symbol}-remove-button`,
};

// ========================================
// PERPS RELATED MARKETS SELECTORS
// ========================================

export const PerpsRelatedMarketsSelectorsIDs = {
  RAIL: 'perps-related-markets-rail',
  HEADER: 'perps-related-markets-header',
  PILL_GRID: 'perps-related-markets-pill-grid',
};

export const getPerpsRelatedMarketsSelector = {
  tile: (symbol: string) => `perps-market-tile-card-${symbol}`,
};

// ========================================
// PERPS RECENTLY VIEWED RAIL SELECTORS
// ========================================

export const PerpsRecentlyViewedRailSelectorsIDs = {
  RAIL: 'perps-recently-viewed-rail',
  PILL_GRID: 'perps-recently-viewed-pill-grid',
};

// ========================================
// PERPS ORDER HEADER SELECTORS
// ========================================

export const PerpsOrderHeaderSelectorsIDs = {
  HEADER: 'perps-order-header',
  BACK_BUTTON: 'perps-order-header-back-button',
  ASSET_TITLE: 'perps-order-header-asset-title',
  ORDER_TYPE_BUTTON: 'perps-order-header-order-type-button',
};

// ========================================
// PERPS TOKEN SELECTOR SELECTORS
// ========================================

export const PerpsTokenSelectorSelectorsIDs = {
  CONTAINER: 'token-selector',
  MODAL: 'perps-token-selector-modal',
  TITLE: 'token-selector-title',
  CLOSE_BUTTON: 'close-token-selector',
};

// ========================================
// PERPS AMOUNT DISPLAY SELECTORS
// ========================================

export const PerpsAmountDisplaySelectorsIDs = {
  CONTAINER: 'perps-amount-display',
  AMOUNT_ROW: 'perps-amount-display-amount-row',
  AMOUNT_LABEL: 'perps-amount-display-amount',
  AMOUNT_UNIT_LABEL: 'perps-amount-display-amount-unit',
  MAX_LABEL: 'perps-amount-display-max',
  TOUCHABLE: 'perps-amount-display-touchable',
};

// ========================================
// PERPS VIEWS SELECTORS
// ========================================

export const PerpsHomeViewSelectorsIDs = {
  SETTINGS_BUTTON: 'perps-home-settings-button',
  AVAILABLE_BALANCE_BUTTON: 'perps-home-available-balance-button',
  BALANCE_BUTTON: 'perps-home-balance-button',
  AVAILABLE_BALANCE_CHEVRON: 'perps-home-available-balance-chevron',
  CROSS_MARGIN_RATIO_BANNER: 'perps-home-cross-margin-ratio-banner',
  SUPPORT_BUTTON: 'perps-home-support-button',
  LEARN_MORE_BUTTON: 'perps-home-learn-more-button',
  FEEDBACK_BUTTON: 'perps-home-feedback-button',
  BACK_BUTTON: 'back-button',
  BACK_HOME_BUTTON: 'perps-home-back-button',
  SEARCH_TOGGLE: 'perps-home-search-toggle',
  SEARCH_INPUT: 'perps-home-search',
  HOME_HEADING: 'perps-home-heading',
  SCROLL_CONTENT: 'scroll-content',
  FIXED_FOOTER: 'perps-home-fixed-footer',
  BOTTOM_SPACER: 'perps-home-bottom-spacer',
  WITHDRAW_BUTTON: 'perps-home-withdraw-button',
  ADD_FUNDS_BUTTON: 'perps-home-add-funds-button',
  POSITIONS_PNL_VALUE: 'perps-home-positions-pnl-value',
  /** Per-position card; suffixed with the list index, e.g. `perps-home-position-card-0` */
  POSITION_CARD: 'perps-home-position-card',
  /** Per-order card; suffixed with the list index, e.g. `perps-home-order-card-0` */
  ORDER_CARD: 'perps-home-order-card',
  ORDERS_ERROR: 'perps-orders-error',
  ORDERS_RETRY: 'perps-orders-retry',
  ACTIVITY_ERROR: 'perps-activity-error',
  ACTIVITY_RETRY: 'perps-activity-retry',
  SERVICE_INTERRUPTION_BANNER: 'perps-service-interruption-banner',
  COMPETITION_BANNER: 'perps-home-competition-banner',
  PRODUCTS_SECTION: 'perps-products',
  /**
   * Treatment Explore section. Header, tabs, list, and See more derive
   * `perps-home-explore-section-header`, `-tab-{id}`, `-list`, and `-see-more`.
   */
  EXPLORE_SECTION: 'perps-home-explore-section',
  /**
   * Explore crypto section container; PerpsMarketTypeSection derives `-header` and
   * `-list` from it, and PerpsMarketList derives `-list-empty` from the list ID, e.g.
   * `perps-home-explore-crypto-section-header`,
   * `perps-home-explore-crypto-section-list`,
   * `perps-home-explore-crypto-section-list-empty`
   */
  EXPLORE_CRYPTO_SECTION: 'perps-home-explore-crypto-section',
  EXPLORE_COMMODITIES_SECTION: 'perps-home-explore-commodities-section',
  EXPLORE_STOCKS_SECTION: 'perps-home-explore-stocks-section',
  EXPLORE_FOREX_SECTION: 'perps-home-explore-forex-section',
  TOP_MOVERS_SECTION: 'perps-home-top-movers-section',
  TOP_MOVERS_HEADER: 'perps-home-top-movers-header',
  TOP_MOVERS_GAINERS_PILL: 'perps-home-top-movers-gainers',
  TOP_MOVERS_LOSERS_PILL: 'perps-home-top-movers-losers',
  TOP_MOVERS_LIST: 'perps-home-top-movers-list',
  SOCIAL_FEED_SECTION: 'perps-home-social-feed-section',
  SOCIAL_FEED_HEADER: 'perps-home-social-feed-header',
  SOCIAL_FEED_LIVE_TRADES_PILL: 'perps-home-social-feed-live-trades',
  SOCIAL_FEED_TRENDING_PILL: 'perps-home-social-feed-trending',
  SOCIAL_FEED_TOP_TRADERS_PILL: 'perps-home-social-feed-top-traders',
  SOCIAL_FEED_SEE_MORE: 'perps-home-social-feed-see-more',
  LIVE_TRADES_LIST: 'perps-home-live-trades-list',
  RECENTLY_ADDED_SECTION: 'perps-home-recently-added-section',
  RECENTLY_ADDED_HEADER: 'perps-home-recently-added-header',
  RECENTLY_ADDED_SCROLL: 'perps-home-recently-added-scroll',
  // TabBar mock items (for testing)
  TAB_BAR_WALLET: 'tab-bar-item-wallet',
  TAB_BAR_BROWSER: 'tab-bar-item-browser',
  TAB_BAR_ACTIONS: 'tab-bar-item-actions',
  TAB_BAR_ACTIVITY: 'tab-bar-item-activity',
  /** Geo-block eligibility tooltip shown when a restricted user presses Add Funds (footer or card) */
  GEO_BLOCK_TOOLTIP: 'perps-home-geo-block-tooltip',
  /** Separate geo-block tooltip shown when a restricted user presses Close All on the positions section */
  CLOSE_ALL_GEO_BLOCK_TOOLTIP: 'perps-home-close-all-geo-block-tooltip',
};

export const PerpsPositionsViewSelectorsIDs = {
  REFRESH_CONTROL: 'refresh-control',
  BACK_BUTTON: 'back-button',
  POSITION_ITEM: 'perps-positions-item',
  POSITIONS_SECTION: 'perps-positions-section',
  POSITIONS_SECTION_TITLE: 'perps-positions-section-title',
};

// ========================================
// PERPS CLOSE ALL POSITIONS VIEW SELECTORS
// ========================================

export const PerpsCloseAllPositionsViewSelectorsIDs = {
  SHEET: 'perps-close-all-positions-sheet',
  TITLE: 'perps-close-all-positions-title',
  DESCRIPTION: 'perps-close-all-positions-description',
  EMPTY_STATE: 'perps-close-all-positions-empty-state',
  CLOSING_STATE: 'perps-close-all-positions-closing-state',
  KEEP_BUTTON: 'perps-close-all-positions-keep-button',
  CLOSE_ALL_BUTTON: 'perps-close-all-positions-close-all-button',
  MARGIN_VALUE: 'perps-close-all-positions-margin-value',
  RECEIVE_VALUE: 'perps-close-all-positions-receive-value',
  PNL_VALUE: 'perps-close-all-positions-pnl-value',
  PNL_ROW: 'perps-close-all-positions-pnl-row',
} as const;

export const PerpsCancelAllOrdersViewSelectorsIDs = {
  SHEET: 'perps-cancel-all-orders-sheet',
  TITLE: 'perps-cancel-all-orders-title',
  DESCRIPTION: 'perps-cancel-all-orders-description',
  KEEP_BUTTON: 'perps-cancel-all-orders-keep-button',
  CANCEL_ALL_BUTTON: 'perps-cancel-all-orders-cancel-all-button',
} as const;

export const PerpsPositionDetailsViewSelectorsIDs = {
  CANDLESTICK_CHART: 'candlestick-chart',
  TRADINGVIEW_CHART: 'tradingview-chart',
  // Bottom sheets
  TPSL_BOTTOMSHEET: 'perps-tpsl-bottomsheet',
  CLOSE_POSITION_BOTTOMSHEET: 'perps-close-position-bottomsheet',
  CONFIRM_CLOSE_POSITION: 'confirm-close-position',
  CANDLE_PERIOD_BOTTOMSHEET: 'perps-candle-period-bottom-sheet',
  // Chart component mocks (for tests)
  CHART_PROVIDER: 'chart-provider',
  CHART_CANDLES: 'chart-candles',
  CHART_CROSSHAIR: 'chart-crosshair',
  CHART_TOOLTIP: 'chart-tooltip',
};

// ========================================
// PERPS TPSL VIEW SELECTORS
// ========================================

export const PerpsTPSLViewSelectorsIDs = {
  BACK_BUTTON: 'back-button',
  BOTTOM_SHEET: 'perps-tpsl-bottomsheet',
  CANCEL_BUTTON: 'perps-tpsl-cancel-button',
  DONE_BUTTON: 'perps-tpsl-done-button',
  SET_BUTTON: 'perps-tpsl-set-button',
  RECOVERY_REVIEW_EXPIRED: 'perps-tpsl-recovery-review-expired',
  TAKE_PROFIT_CLEAR_BUTTON: 'perps-tpsl-tp-clear-button',
  STOP_LOSS_CLEAR_BUTTON: 'perps-tpsl-sl-clear-button',
  TAKE_PROFIT_PRICE_INPUT: 'perps-tpsl-tp-input',
  TAKE_PROFIT_PERCENTAGE_INPUT: 'perps-tpsl-tp-percentage-input',
  STOP_LOSS_PRICE_INPUT: 'perps-tpsl-sl-input',
  STOP_LOSS_PERCENTAGE_INPUT: 'perps-tpsl-sl-percentage-input',
  LIQUIDATION_DISTANCE: 'perps-tpsl-liquidation-distance',
  TAKE_PROFIT_ERROR: 'perps-tpsl-tp-error',
  STOP_LOSS_ERROR: 'perps-tpsl-sl-error',
  TAKE_PROFIT_ROE_SIGN_BADGE: 'perps-tpsl-tp-roe-sign-badge',
  STOP_LOSS_ROE_SIGN_BADGE: 'perps-tpsl-sl-roe-sign-badge',
  LIQUIDATION_PRICE_ROW: 'perps-tpsl-liquidation-price-row',
  LIQUIDATION_PRICE_VALUE: 'perps-tpsl-liquidation-price-value',
  LIQUIDATION_DISTANCE_VALUE: 'perps-tpsl-liquidation-distance-value',
  LIQUIDATION_TREND_ICON: 'perps-tpsl-liquidation-trend-icon',
} as const;

export const getPerpsTPSLViewSelector = {
  takeProfitPercentageButton: (percentage: number) =>
    `perps-tpsl-take-profit-percentage-button-${percentage}`,
  stopLossPercentageButton: (percentage: number) =>
    `perps-tpsl-stop-loss-percentage-button-${percentage}`,
};

// ========================================
// TRADINGVIEW CHART SELECTORS
// ========================================

export const TradingViewChartSelectorsIDs = {
  // Chart container and webview
  CONTAINER: 'tradingview-chart-container',
  WEBVIEW: 'tradingview-chart-webview',
  ERROR_CONTAINER: 'tradingview-chart-error',
  LOADING: 'tradingview-chart-loading',
};

// Helper functions for dynamic view selectors
export const getPerpsViewSelector = {
  buttonIcon: (iconName: string) => `button-icon-${iconName.toLowerCase()}`,
  chartDurationButton: (duration: string) =>
    `perps-chart-duration-selector-duration-${duration}`,
};

// ========================================
// PERPS WITHDRAW VIEW SELECTORS
// ========================================

export const PerpsWithdrawViewSelectorsIDs = {
  BACK_BUTTON: 'withdraw-back-button',
  SOURCE_TOKEN_AREA: 'source-token-area',
  DEST_TOKEN_AREA: 'dest-token-area',
  CONTINUE_BUTTON: 'continue-button',
  BOTTOM_SHEET_TOOLTIP: 'withdraw-bottom-sheet-tooltip',
  RECEIVE_VALUE: 'perps-withdraw-receive-value',
  FEE_VALUE: 'perps-withdraw-fee-value',
  TIME_VALUE: 'perps-withdraw-time-value',
  // Renders withdrawableBalance (provider handles any spot→perps sweep
  // internally, so the field already reflects the max that can exit).
  AVAILABLE_BALANCE_TEXT: 'perps-withdraw-available-balance-text',
};

// ========================================
// PERPS MARKET DETAILS VIEW SELECTORS
// ========================================

export const PerpsMarketDetailsViewSelectorsIDs = {
  CONTAINER: 'perps-market-details-view',
  SCROLL_VIEW: 'perps-market-details-scroll-view',
  HEADER_SPACER: 'perps-market-details-header-spacer',
  BOTTOM_INSET_SPACER: 'perps-market-details-bottom-inset-spacer',
  LOADING: 'perps-market-details-loading',
  ERROR: 'perps-market-details-error',
  HEADER: 'perps-market-header',
  MARKET_SUMMARY: 'perps-market-details-market-summary',
  FULLSCREEN_CHART_BUTTON: 'perps-market-details-fullscreen-chart-button',
  PRICE_ALERTS_BUTTON: 'perps-market-details-price-alerts-button',
  CHART_EDGE_GUARD: 'perps-market-details-chart-edge-guard',
  STATISTICS_HIGH_24H: 'perps-statistics-high-24h',
  STATISTICS_LOW_24H: 'perps-statistics-low-24h',
  STATISTICS_VOLUME_24H: 'perps-statistics-volume-24h',
  STATISTICS_OPEN_INTEREST: 'perps-statistics-open-interest',
  STATISTICS_FUNDING_RATE: 'perps-statistics-funding-rate',
  STATISTICS_FUNDING_COUNTDOWN: 'perps-statistics-funding-countdown',
  STATISTICS_ORACLE_PRICE: 'perps-statistics-oracle-price',
  ADD_FUNDS_BUTTON: 'perps-market-details-add-funds-button',
  LONG_BUTTON: 'perps-market-details-long-button',
  SHORT_BUTTON: 'perps-market-details-short-button',
  CLOSE_BUTTON: 'perps-market-details-close-button',
  MODIFY_BUTTON: 'perps-market-details-modify-button',
  SHARE_BUTTON: 'perps-market-details-share-button',
  ADD_TPSL_BUTTON: 'perps-market-details-add-tpsl-button',
  MODIFY_ACTION_SHEET: 'perps-market-details-modify-action-sheet',
  ADJUST_MARGIN_ACTION_SHEET: 'perps-market-details-adjust-margin-action-sheet',
  CANDLE_PERIOD_BOTTOM_SHEET: 'perps-market-candle-period-bottom-sheet',
  OPEN_INTEREST_INFO_ICON: 'perps-market-details-open-interest-info-icon',
  FUNDING_RATE_INFO_ICON: 'perps-market-details-funding-rate-info-icon',
  BOTTOM_SHEET_TOOLTIP: 'perps-market-details-bottom-sheet-tooltip',
  MORE_SECTION: 'perps-market-details-more-section',
  SOCIAL_TABS: 'perps-market-details-social-tabs',
  RISK_DISCLAIMER: 'perps-market-details-risk-disclaimer',
  TOP_TRADERS_TAB_CONTENT: 'perps-market-details-top-traders-tab-content',
  ABOUT_SECTION: 'perps-market-details-about-section',
  ABOUT_DESCRIPTION: 'perps-market-details-about-description',
  ABOUT_READ_MORE: 'perps-market-details-about-read-more',
  GEO_BLOCK_BOTTOM_SHEET_TOOLTIP:
    'perps-market-details-geo-block-bottom-sheet-tooltip',
  MARKET_HOURS_BANNER: 'perps-market-hours-banner',
  MARKET_HOURS_INFO_BUTTON: 'perps-market-hours-banner-info-button',
  MARKET_HOURS_BOTTOM_SHEET_TOOLTIP:
    'perps-market-details-market-hours-bottom-sheet-tooltip',
  STOP_LOSS_PROMPT_BANNER: 'perps-market-details-stop-loss-prompt-banner',
  SERVICE_INTERRUPTION_BANNER:
    'perps-market-details-service-interruption-banner',
};

// ========================================
// PERPS PRO MARKET VIEW SELECTORS
// ========================================

export const PerpsProMarketViewSelectorsIDs = {
  CONTAINER: 'perps-pro-market-view',
  ERROR: 'perps-pro-market-error',
  SCROLL_VIEW: 'perps-pro-market-scroll-view',
  HEADER_SPACER: 'perps-pro-market-header-spacer',
  BOTTOM_INSET_SPACER: 'perps-pro-market-bottom-inset-spacer',
  HEADER: 'perps-pro-market-header',
  HEADER_SYMBOL: 'perps-pro-market-header-symbol',
  HEADER_BACK_BUTTON: 'perps-pro-market-header-back-button',
  HEADER_ASSET_ICON: 'perps-pro-market-header-asset-icon',
  HEADER_SUBTITLE: 'perps-pro-market-header-subtitle',
  HEADER_MARKET_LIST_BUTTON: 'perps-pro-market-header-market-list-button',
  HEADER_WALLET_BUTTON: 'perps-pro-market-header-wallet-button',
  HEADER_FAVORITE_BUTTON: 'perps-pro-market-header-favorite-button',
  HEADER_PRICE: 'perps-pro-market-header-price',
  HEADER_PRICE_CHANGE: 'perps-pro-market-header-price-change',
  MARKET_SUMMARY: 'perps-pro-market-summary',
  MARKET_PRICE: 'perps-pro-market-price',
  MARKET_PRICE_CHANGE: 'perps-pro-market-price-change',
  CHART_PANEL: 'perps-pro-market-chart-panel',
  CHART_CONTENT: 'perps-pro-market-chart-content',
  CHART_OHLCV: 'perps-pro-market-chart-ohlcv',
  CHART_SKELETON: 'perps-pro-market-chart-skeleton',
  CHART_LIGHTWEIGHT: 'perps-pro-market-chart-lightweight',
  CHART_NAV: 'perps-pro-market-chart-nav',
  CHART_PERIOD_SELECTOR: 'perps-pro-market-chart-period-selector',
  CHART_MORE_PERIODS_SHEET: 'perps-pro-market-chart-more-periods-sheet',
  CHART_FULLSCREEN_BUTTON: 'perps-pro-market-chart-fullscreen-button',
  CHART_PRICE_ALERTS_BUTTON: 'perps-pro-market-chart-price-alerts-button',
  CHART_TOGGLE_BUTTON: 'perps-pro-market-chart-toggle-button',
  CHART_PRICE_DEVIATION_WARNING:
    'perps-pro-market-chart-price-deviation-warning',
  SERVICE_INTERRUPTION_BANNER: 'perps-pro-market-service-interruption-banner',
  STATS_BAR: 'perps-pro-market-stats-bar',
  STATS_BAR_SCROLL: 'perps-pro-market-stats-bar-scroll',
  STATS_BAR_FUNDING_RATE: 'perps-pro-market-stats-funding-rate',
  STATS_BAR_FUNDING_COUNTDOWN: 'perps-pro-market-stats-funding-countdown',
  STATS_BAR_VOLUME: 'perps-pro-market-stats-volume',
  STATS_BAR_OPEN_INTEREST: 'perps-pro-market-stats-open-interest',
  STATS_BAR_MARK_PRICE: 'perps-pro-market-stats-mark-price',
  STATS_BAR_ORACLE_PRICE: 'perps-pro-market-stats-oracle-price',
  LAYOUT: 'perps-pro-market-layout',
  ORDER_FORM_COLUMN: 'perps-pro-market-order-form-column',
  ORDER_BOOK_COLUMN: 'perps-pro-market-order-book-column',
  VERTICAL_DIVIDER: 'perps-pro-market-vertical-divider',
  ORDER_FORM_PANEL: 'perps-pro-market-order-form-panel',
  ORDER_BOOK_PANEL: 'perps-pro-market-order-book-panel',
  ORDER_BOOK_COLLAPSE_BUTTON: 'perps-pro-market-order-book-collapse',
  ORDER_BOOK_EXPAND_BUTTON: 'perps-pro-market-order-book-expand',
  ORDER_BOOK_SIZE_ON_CLICK_SWITCH:
    'perps-pro-market-order-book-panel-config-sheet-size-on-click',
  POSITIONS_PANEL: 'perps-pro-market-positions-panel',
  POSITIONS_PANEL_TABS: 'perps-pro-market-positions-panel-tabs',
  POSITIONS_HISTORY_BUTTON: 'perps-pro-market-positions-history',
  POSITIONS_PANEL_TAB_POSITIONS:
    'perps-pro-market-positions-panel-tab-positions',
  POSITIONS_PANEL_TAB_ORDERS: 'perps-pro-market-positions-panel-tab-orders',
  POSITIONS_PANEL_TAB_CHASE: 'perps-pro-market-positions-panel-tab-chase',
  CHASE_SIDE_FILTER_BUTTON: 'perps-chase-side-filter-button',
  CHASE_SIDE_FILTER_SHEET: 'perps-chase-side-filter',
  CHASE_FILLED_ONLY: 'perps-chase-filled-only',
  CHASE_EMPTY_STATE: 'perps-chase-empty-state',
  CHASE_FOREGROUND_WARNING: 'perps-chase-foreground-warning',
  POSITIONS_TICKER_ONLY: 'perps-pro-market-positions-ticker-only',
  POSITIONS_SIDE_FILTER_BUTTON: 'perps-pro-market-positions-side-filter-button',
  POSITIONS_SIDE_FILTER_SHEET: 'perps-pro-market-positions-side-filter-sheet',
  POSITIONS_FILTER_ROW: 'perps-pro-market-positions-filter-row',
  HIDDEN_BY_FILTERS_CAPTION: 'perps-pro-market-hidden-by-filters-caption',
  POSITIONS_SORT_BUTTON: 'perps-pro-market-positions-sort-button',
  POSITIONS_SORT_SHEET: 'perps-pro-market-positions-sort-sheet',
  ORDERS_SORT_SHEET: 'perps-pro-market-orders-sort-sheet',
  POSITIONS_LIST: 'perps-pro-market-positions-list',
  POSITIONS_CLOSE_ALL: 'perps-pro-market-positions-close-all',
  POSITION_CLOSE: 'perps-pro-market-position-close',
  POSITION_REVERSE: 'perps-pro-market-position-reverse',
  POSITION_SHARE: 'perps-pro-market-position-share',
  POSITION_EDIT_TPSL: 'perps-pro-market-position-edit-tpsl',
  POSITION_TPSL_VALUE: 'perps-pro-market-position-tpsl-value',
  POSITION_EDIT_MARGIN: 'perps-pro-market-position-edit-margin',
  POSITION_PNL_TEXT: 'perps-pro-market-position-pnl-text',
  POSITION_LIQ_PRICE: 'perps-pro-market-position-liq-price',
  POSITION_LIQ_DISTANCE: 'perps-pro-market-position-liq-distance',
  POSITION_LIQ_TREND: 'perps-pro-market-position-liq-trend',
  POSITION_ROW: 'perps-pro-market-position-row',
  ORDERS_LIST: 'perps-pro-market-orders-list',
  ORDERS_SUMMARY: 'perps-pro-market-orders-summary',
  ORDERS_CANCEL_ALL: 'perps-pro-market-orders-cancel-all',
  ORDER_CANCEL: 'perps-pro-market-order-cancel',
  ORDER_EDIT: 'perps-pro-market-order-edit',
  ORDER_PRICE_EDIT: 'perps-pro-market-order-price-edit',
  ORDER_SIZE_EDIT: 'perps-pro-market-order-size-edit',
  ORDER_ROW: 'perps-pro-market-order-row',
  ORDER_DIRECTION_TAG: 'perps-pro-market-order-direction-tag',
  ORDER_TYPE: 'perps-pro-market-order-type',
  GEO_BLOCK_TOOLTIP: 'perps-pro-positions-panel-geo-block-tooltip',
  POSITIONS_PANEL_TAB_TWAP: 'perps-pro-market-positions-panel-tab-twap',
  TWAP_LIST: 'perps-pro-market-twap-list',
  TWAP_TAB_BODY: 'perps-pro-market-twap-tab-body',
  TWAP_EMPTY_STATE: 'perps-pro-market-twap-empty-state',
  ACTIVITY_VIEW_TOGGLE: 'perps-pro-market-activity-view-toggle',
  ACTIVITY_FILTER_SHEET: 'perps-pro-market-activity-filter-sheet',
  TWAP_SIDE_FILTER_BUTTON: 'perps-pro-market-twap-side-filter-button',
  TWAP_SIDE_FILTER_SHEET: 'perps-pro-market-twap-side-filter-sheet',
  TWAP_SIDE_FILTER_SHEET_CLOSE: 'perps-pro-market-twap-side-filter-sheet-close',
  TWAP_ROW: 'perps-pro-market-twap-row',
  TWAP_FILL_ROW: 'perps-pro-market-twap-fill-row',
  TWAP_FILL_MARKET: 'perps-pro-market-twap-fill-market',
  TWAP_FILL_DIRECTION: 'perps-pro-market-twap-fill-direction',
  TWAP_FILL_PRICE: 'perps-pro-market-twap-fill-price',
  TWAP_FILL_TIME: 'perps-pro-market-twap-fill-time',
  TWAP_FILL_SIZE: 'perps-pro-market-twap-fill-size',
  TWAP_MARKET_BUTTON: 'perps-pro-market-twap-market-button',
  TWAP_MARKET: 'perps-pro-market-twap-market',
  TWAP_DIRECTION_TAG: 'perps-pro-market-twap-direction-tag',
  TWAP_SIZE: 'perps-pro-market-twap-size',
  TWAP_FILLED_SIZE: 'perps-pro-market-twap-filled-size',
  TWAP_AVERAGE_PRICE: 'perps-pro-market-twap-average-price',
  TWAP_PROGRESS: 'perps-pro-market-twap-progress',
  TWAP_ELAPSED: 'perps-pro-market-twap-elapsed',
  TWAP_RANDOMIZE: 'perps-pro-market-twap-randomize',
  TWAP_REDUCE_ONLY_TAG: 'perps-pro-market-twap-reduce-only-tag',
  TWAP_CREATED_AT: 'perps-pro-market-twap-created-at',
  TWAP_STATUS_TAG: 'perps-pro-market-twap-status-tag',
  TWAP_TERMINATE: 'perps-pro-market-twap-terminate',
  TWAP_TERMINATE_SHEET: 'perps-pro-market-twap-terminate-sheet',
  TWAP_TERMINATE_CONFIRM: 'perps-pro-market-twap-terminate-confirm',
  TWAP_TERMINATE_CANCEL: 'perps-pro-market-twap-terminate-cancel',
  TWAP_TERMINATE_CLOSE: 'perps-pro-market-twap-terminate-close',
  TWAP_ERROR: 'perps-pro-market-twap-error',
  TWAP_RETRY: 'perps-pro-market-twap-retry',
  TWAP_LOADING: 'perps-pro-market-twap-loading',
  TWAP_FILL_PREVIOUS: 'perps-pro-market-twap-fill-previous',
  TWAP_FILL_NEXT: 'perps-pro-market-twap-fill-next',
  TWAP_FILL_PAGE_LABEL: 'perps-pro-market-twap-fill-page-label',
  TWAP_HISTORY_PREVIOUS: 'perps-pro-market-twap-history-previous',
  TWAP_HISTORY_NEXT: 'perps-pro-market-twap-history-next',
  TWAP_HISTORY_PAGE_LABEL: 'perps-pro-market-twap-history-page-label',
};

// Helper for dynamic Pro position row test IDs
export const getPerpsProPositionRowSelector = (symbol: string) =>
  `${PerpsProMarketViewSelectorsIDs.POSITION_ROW}-${symbol}`;

export const getPerpsProOrderRowSelector = (symbol: string, index: number) =>
  `${PerpsProMarketViewSelectorsIDs.ORDER_ROW}-${symbol}-${index}`;

export const getPerpsProChaseRowSelector = (
  symbol: string,
  handle: string,
  isPrimary = false,
) => `perps-chase-running-row-${symbol}${isPrimary ? '' : `-${handle}`}`;

export const getPerpsProChaseSideFilterOptionSelector = (
  side: 'long' | 'short' | 'all',
) => `${PerpsProMarketViewSelectorsIDs.CHASE_SIDE_FILTER_SHEET}-option-${side}`;

export const getPerpsProTwapSideFilterOptionSelector = (
  side: 'long' | 'short' | 'all',
) => `${PerpsProMarketViewSelectorsIDs.TWAP_SIDE_FILTER_SHEET}-option-${side}`;

/**
 * Which view the Chase/TWAP activity toggle is currently showing. The toggle
 * itself keeps a stable testID so a recipe can press it without knowing the
 * state; this selector is on its label so the same recipe can assert the state.
 */
export const getPerpsProActivityViewSelector = (view: string) =>
  `perps-pro-market-activity-view-${view.replace(/_/gu, '-')}`;

export const getPerpsProChaseFormActiveCountSelector = (count: number) =>
  `perps-pro-chase-active-count-${count}`;

export const getPerpsProChaseStatusSelector = (
  status: string,
  symbol: string,
  handle: string,
  isPrimary = false,
) => `perps-chase-status-${status}-${symbol}${isPrimary ? '' : `-${handle}`}`;

export const getPerpsProChaseRepriceSelector = (
  symbol: string,
  handle: string,
  isPrimary = false,
) => `perps-chase-reprice-observed-${symbol}${isPrimary ? '' : `-${handle}`}`;

export const getPerpsProChaseDistanceSelector = (
  symbol: string,
  handle: string,
  isPrimary = false,
) => `perps-chase-distance-${symbol}${isPrimary ? '' : `-${handle}`}`;

export const getPerpsProChaseTerminateSelector = (
  status: string,
  symbol: string,
  handle: string,
  isPrimary = false,
) =>
  `perps-chase-terminate-${status}-${symbol}${isPrimary ? '' : `-${handle}`}`;

/** Exact row identity, including the primary row's compatible market-only controls. */
export const getPerpsProChaseHandleSelector = (
  symbol: string,
  handle: string,
) => `perps-chase-handle-${symbol}-${handle}`;

const getPerpsProTwapIdentitySelectorSuffix = (
  providerId: string,
  orderId: string,
) => `${providerId}-${orderId}`;

export const getPerpsProTwapValueSelector = (
  baseTestID: string,
  providerId: string,
  orderId: string,
) =>
  `${baseTestID}-${getPerpsProTwapIdentitySelectorSuffix(providerId, orderId)}`;

export const getPerpsProTwapRowSelector = (
  providerId: string,
  orderId: string,
) =>
  getPerpsProTwapValueSelector(
    PerpsProMarketViewSelectorsIDs.TWAP_ROW,
    providerId,
    orderId,
  );

export const getPerpsProTwapMarketSelector = (symbol: string) =>
  `${PerpsProMarketViewSelectorsIDs.TWAP_MARKET}-${symbol}`;

export const getPerpsProTwapTerminateSelector = (
  providerId: string,
  orderId: string,
) =>
  getPerpsProTwapValueSelector(
    PerpsProMarketViewSelectorsIDs.TWAP_TERMINATE,
    providerId,
    orderId,
  );

export const getPerpsProTwapFillValueSelector = (
  baseTestID: string,
  providerId: string,
  orderId: string,
  fillId: string,
) =>
  `${getPerpsProTwapValueSelector(baseTestID, providerId, orderId)}-${fillId}`;

export const getPerpsProTwapFillRowSelector = (
  providerId: string,
  orderId: string,
  fillId: string,
) =>
  getPerpsProTwapFillValueSelector(
    PerpsProMarketViewSelectorsIDs.TWAP_FILL_ROW,
    providerId,
    orderId,
    fillId,
  );

// Retired panel identifiers retained to guard the established layout.
export const PerpsScaleOrderGroupsSelectorsIDs = {
  PANEL: 'perps-scale-groups',
} as const;

export const PerpsProOrderFormSelectorsIDs = {
  CONTAINER: 'perps-pro-order-form',
  DIRECTION_CONTROL: 'perps-pro-order-form-direction-control',
  DIRECTION_LONG: 'perps-pro-order-form-direction-long',
  DIRECTION_SHORT: 'perps-pro-order-form-direction-short',
  LEVERAGE_BUTTON: 'perps-pro-order-form-leverage',
  MARGIN_MODE_BUTTON: 'perps-pro-order-form-margin-mode',
  MARGIN_MODE_TAG: 'perps-pro-order-form-margin-mode-tag',
  ORDER_TYPE_CARD: 'perps-pro-order-form-order-type-card',
  ORDER_TYPE_BUTTON: 'perps-pro-order-form-order-type',
  LIMIT_PRICE_INPUT: 'perps-pro-order-form-limit-price-input',
  LIMIT_PRICE_PREFIX: 'perps-pro-order-form-limit-price-prefix',
  MID_PRICE_BUTTON: 'perps-pro-order-form-mid-price',
  TRIGGER_PRICE_INPUT: 'perps-pro-order-form-trigger-price-input',
  TRIGGER_PRICE_PREFIX: 'perps-pro-order-form-trigger-price-prefix',
  PRICE_CARD_MESSAGE: 'perps-pro-order-form-price-card-message',
  MARGIN_SETTINGS_ROW: 'perps-pro-order-form-margin-settings',
  SIZE_CARD: 'perps-pro-order-form-size-card',
  SIZE_FIELD: 'perps-pro-order-form-size-field',
  SIZE_INPUT: 'perps-pro-order-form-size-input',
  SIZE_PREFIX: 'perps-pro-order-form-size-prefix',
  SIZE_SLIDER: 'perps-pro-order-form-size-slider',
  SIZE_SLIDER_SECTION: 'perps-pro-order-form-size-slider-section',
  SIZE_UNIT_BUTTON: 'perps-pro-order-form-size-unit',
  SIZE_UNIT_LABEL: 'perps-pro-order-form-size-unit-label',
  KEYBOARD_PREVIOUS: 'perps-pro-order-form-keyboard-previous',
  KEYBOARD_NEXT: 'perps-pro-order-form-keyboard-next',
  KEYBOARD_DONE: 'perps-pro-order-form-keyboard-done',
  AVAILABLE_BALANCE: 'perps-pro-order-form-available-balance',
  ADD_FUNDS_BUTTON: 'perps-pro-order-form-add-funds',
  REDUCE_ONLY_CONTAINER: 'perps-pro-order-form-reduce-only-container',
  REDUCE_ONLY: 'perps-pro-order-form-reduce-only',
  TWAP_DURATION_SECTION: 'perps-pro-order-form-twap-duration-section',
  TWAP_DURATION_BUTTON: 'perps-pro-order-form-twap-duration-button',
  TWAP_DURATION_LABEL: 'perps-pro-order-form-twap-duration-label',
  TWAP_DURATION_INFO: 'perps-pro-order-form-twap-duration-info',
  TWAP_DURATION_VALUE: 'perps-pro-order-form-twap-duration-value',
  TWAP_DURATION_SHEET: 'perps-pro-order-form-twap-duration-sheet',
  TWAP_DURATION_SHEET_CLOSE: 'perps-pro-order-form-twap-duration-sheet-close',
  TWAP_DURATION_ERROR: 'perps-pro-order-form-twap-duration-error',
  TWAP_DURATION_PICKER: 'perps-pro-order-form-twap-duration-picker',
  TWAP_RANDOMIZE: 'perps-pro-order-form-twap-randomize',
  TPSL: 'perps-pro-order-form-tpsl',
  NOTICE: 'perps-pro-order-form-notice',
  PLACE_ORDER_BUTTON: 'perps-pro-order-form-place-order',
  SUMMARY: 'perps-pro-order-form-summary',
  SUMMARY_MARGIN: 'perps-pro-order-form-summary-margin',
  SUMMARY_LIQUIDATION: 'perps-pro-order-form-summary-liquidation',
  SUMMARY_SLIPPAGE: 'perps-pro-order-form-summary-slippage',
  SUMMARY_SLIPPAGE_BUTTON: 'perps-pro-order-form-summary-slippage-button',
  SUMMARY_FEES: 'perps-pro-order-form-summary-fees',
  SUMMARY_FEES_BUTTON: 'perps-pro-order-form-summary-fees-button',
  SUMMARY_FEES_VALUE: 'perps-pro-order-form-summary-fees-value',
  // Percentage mode: `PerpsFeesDisplay` derives these as
  // `${SUMMARY_FEES_VALUE}-taker`/`-maker`.
  SUMMARY_FEES_VALUE_TAKER: 'perps-pro-order-form-summary-fees-value-taker',
  SUMMARY_FEES_VALUE_MAKER: 'perps-pro-order-form-summary-fees-value-maker',
  SUMMARY_TWAP_RUNTIME: 'perps-pro-order-form-summary-twap-runtime',
  SUMMARY_TWAP_RUNTIME_VALUE: 'perps-pro-order-form-summary-twap-runtime-value',
  SUMMARY_TWAP_SIZE_PER_SUBORDER:
    'perps-pro-order-form-summary-twap-size-per-suborder',
  SUMMARY_TWAP_SIZE_PER_SUBORDER_VALUE:
    'perps-pro-order-form-summary-twap-size-per-suborder-value',
  SCALE_FIELDS: 'perps-pro-order-form-scale-fields',
  SCALE_START_PRICE: 'perps-pro-order-form-scale-start-price',
  SCALE_END_PRICE: 'perps-pro-order-form-scale-end-price',
  SCALE_TOTAL_ORDERS: 'perps-pro-order-form-scale-total-orders',
  SCALE_SIZE_SKEW: 'perps-pro-order-form-scale-size-skew',
  SCALE_SKEW_INFO: 'perps-pro-order-form-scale-skew-info',
  SCALE_PREVIEW: 'perps-pro-order-form-scale-preview',
  SCALE_PREVIEW_START_VALUE: 'perps-pro-order-form-scale-preview-start-value',
  SCALE_PREVIEW_END_VALUE: 'perps-pro-order-form-scale-preview-end-value',
  SCALE_PREVIEW_MARGIN_VALUE: 'perps-pro-order-form-scale-preview-margin-value',
  SCALE_PREVIEW_LIQUIDATION_VALUE:
    'perps-pro-order-form-scale-preview-liquidation-value',
  SCALE_PREVIEW_FEES_VALUE: 'perps-pro-order-form-scale-preview-fees-value',
  CHASE_FORM: 'perps-pro-chase-order-form',
  CHASE_MAX_DISTANCE_INPUT: 'perps-pro-chase-max-distance-field',
  CHASE_MAX_DISTANCE_PREFIX: 'perps-pro-chase-max-distance-prefix',
  CHASE_MAX_DISTANCE_UNIT: 'perps-pro-chase-max-distance-unit',
  CHASE_REFERENCE_PRICE: 'perps-pro-chase-reference-price',
};

export const getPerpsProOrderFormNoticeTestId = (noticeId: string): string =>
  `${PerpsProOrderFormSelectorsIDs.NOTICE}-${noticeId}`;

export const getPerpsProCompactInputLabelContainerTestId = (
  testID: string,
): string => `${testID}-label-container`;

export const getPerpsProCompactInputRowTestId = (testID: string): string =>
  `${testID}-input-row`;

// ========================================
// PERPS MARKET HEADER SELECTORS
// ========================================

export const PerpsMarketHeaderSelectorsIDs = {
  CONTAINER: 'perps-market-header',
  BACK_BUTTON: 'perps-market-header-back-button',
  ASSET_ICON: 'perps-market-header-asset-icon',
  ASSET_NAME: 'perps-market-header-asset-name',
  /** Compact header price shown while scrolling (distinct from summary row). */
  COMPACT_PRICE: 'perps-market-header-compact-price',
  COMPACT_PRICE_CHANGE: 'perps-market-header-compact-price-change',
  PRICE: 'perps-market-header-price',
  PRICE_CHANGE: 'perps-market-header-price-change',
  MORE_BUTTON: 'perps-market-header-more-button',
  FAVORITE_BUTTON: 'perps-market-header-favorite-button',
  MARKET_LIST_BUTTON: 'perps-market-header-market-list-button',
  SUBTITLE: 'perps-market-header-subtitle',
};

// ========================================
// PERPS TESTNET TOGGLE SELECTORS
// ========================================

export const PerpsTestnetToggleSelectorsIDs = {
  ROOT: 'perps-testnet-toggle-root',
  SWITCH: 'perps-testnet-toggle-switch',
  LOADING_INDICATOR: 'perps-testnet-toggle-loading-indicator',
};

// ========================================
// PERPS TRANSACTION SELECTORS
// ========================================

export const PerpsTransactionSelectorsIDs = {
  // Transaction Detail Asset Hero
  TRANSACTION_DETAIL_ASSET_HERO: 'perps-transaction-detail-asset-hero',
  ASSET_ICON_CONTAINER: 'asset-icon-container',

  // Transaction Item
  TRANSACTION_ITEM: 'transaction-item',
  TRANSACTION_ITEM_AVATAR: 'transaction-item-avatar',

  // Transaction Views
  POSITION_TRANSACTION_VIEW: 'perps-position-transaction-view',
  FUNDING_TRANSACTION_VIEW: 'perps-funding-transaction-view',
  ORDER_TRANSACTION_VIEW: 'perps-order-transaction-view',

  // FlashList
  FLASH_LIST: 'perps-transactions-flash-list',

  // Fill tags
  FILL_TAG_TAKE_PROFIT: 'perps-fill-tag-take-profit',
  FILL_TAG_STOP_LOSS: 'perps-fill-tag-stop-loss',
  FILL_TAG_LIQUIDATED: 'perps-fill-tag-liquidated',
  FILL_TAG_ADL: 'perps-fill-tag-adl',

  // Common buttons
  BLOCK_EXPLORER_BUTTON: 'block-explorer-button',
  LIMIT_PRICE_ROW: 'perps-order-transaction-limit-price-row',
  TRIGGER_PRICE_ROW: 'perps-order-transaction-trigger-price-row',
};

export const PerpsChartGridLinesSelectorsIDs = {
  // Chart grid lines container
  CHART_GRID_LINES: 'chart-grid-lines',
  // Dynamic grid line selectors (use with index)
  GRID_LINE: 'grid-line', // Use as `grid-line-${index}`
  GRID_LINE_BAR: 'grid-line-bar', // Use as `grid-line-bar-${index}`
  GRID_PRICE_LABEL: 'grid-price-label', // Use as `grid-price-label-${index}`
};

// ========================================
// PERPS MARKET BALANCE ACTIONS SELECTORS
// ========================================

export const PerpsProviderLogosSelectorsIDs = {
  CONTAINER: 'perps-provider-logos',
  HYPERLIQUID: 'perps-provider-logos-hyperliquid',
  LIGHTER: 'perps-provider-logos-lighter',
};

export const PerpsMarketBalanceActionsSelectorsIDs = {
  CONTAINER: 'perps-market-balance-actions',
  TITLE_SECTION: 'perps-market-balance-title-section',
  BALANCE_VALUE: 'perps-market-balance-value',
  AVAILABLE_BALANCE_ROW: 'perps-market-available-balance-row',
  AVAILABLE_BALANCE_TEXT: 'perps-market-available-balance-text',
  AVAILABLE_BALANCE_SUFFIX: 'perps-market-available-balance-suffix',
  PNL_VALUE: 'perps-market-pnl-value',
  ADD_FUNDS_BUTTON: 'perps-market-add-funds-button',
  WITHDRAW_BUTTON: 'perps-market-withdraw-button',
  GEO_BLOCK_BOTTOM_SHEET_TOOLTIP: 'perps-market-balance-geo-block-tooltip',
  LEARN_MORE_BUTTON: 'perps-market-balance-learn-more-button',
  EMPTY_STATE_TITLE: 'perps-market-empty-state-title',
  EMPTY_STATE_DESCRIPTION: 'perps-market-empty-state-description',
};

// ========================================
// PERPS BALANCE BOTTOM SHEET SELECTORS
// ========================================

export const PerpsBalanceBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-balance-bottom-sheet',
  CLOSE_BUTTON: 'perps-balance-bottom-sheet-close-button',
  HISTORY_BUTTON: 'perps-balance-bottom-sheet-history-button',
  BALANCE_VALUE: 'perps-balance-bottom-sheet-balance-value',
  AVAILABLE_VALUE: 'perps-balance-bottom-sheet-available-value',
  PNL_VALUE: 'perps-balance-bottom-sheet-pnl-value',
  WITHDRAW_BUTTON: 'perps-balance-bottom-sheet-withdraw-button',
  ADD_FUNDS_BUTTON: 'perps-balance-bottom-sheet-add-funds-button',
  GEO_BLOCK_BOTTOM_SHEET_TOOLTIP:
    'perps-balance-bottom-sheet-geo-block-tooltip',
  CROSS_MARGIN_SUMMARY: 'perps-balance-bottom-sheet-cross-margin-summary',
  ACCOUNT_RATIO_VALUE: 'perps-balance-bottom-sheet-account-ratio-value',
  MAINTENANCE_MARGIN_VALUE:
    'perps-balance-bottom-sheet-maintenance-margin-value',
  ACCOUNT_LEVERAGE_VALUE: 'perps-balance-bottom-sheet-account-leverage-value',
  CROSS_MARGIN_USAGE_VALUE:
    'perps-balance-bottom-sheet-cross-margin-usage-value',
};

/** Per-exchange row of the balance breakdown sheet, keyed by provider id. */
export const getPerpsBalanceVenueSelector = {
  row: (providerId: string) => `perps-balance-venue-row-${providerId}`,
  defaultTag: (providerId: string) =>
    `perps-balance-venue-default-${providerId}`,
  balance: (providerId: string) => `perps-balance-venue-balance-${providerId}`,
  error: (providerId: string) => `perps-balance-venue-error-${providerId}`,
  withdraw: (providerId: string) =>
    `perps-balance-venue-withdraw-${providerId}`,
  deposit: (providerId: string) => `perps-balance-venue-deposit-${providerId}`,
};

/** Venue badge on the Perps home position card at `index`. */
export const getPerpsHomePositionCardVenueBadgeSelector = (index: number) =>
  `${PerpsHomeViewSelectorsIDs.POSITION_CARD}-${index}-logo-venue-badge`;

/** Tappable label of a cross margin summary row, keyed by its tooltip key. */
export const getPerpsCrossMarginSummaryLabelSelector = (tooltipKey: string) =>
  `perps-balance-bottom-sheet-${tooltipKey}-label`;

export const PerpsChartAuxiliaryLinesSelectorsIDs = {
  // Auxiliary lines container (TP/SL lines)
  AUXILIARY_LINES: 'auxiliary-lines',
};

export const PerpsChartAdditionalSelectorsIDs = {
  // Chart axis and components
  CANDLESTICK_X_AXIS: 'chart-x-axis',
  CHART_GRID: 'chart-grid',
  CANDLESTICK_AUXILIARY_LINES: 'candlestick-auxiliary-lines',
};
// ========================================
// PERPS BOTTOM SHEET TOOLTIP SELECTORS
// ========================================

export const PerpsBottomSheetTooltipSelectorsIDs = {
  TOOLTIP: 'perps-bottom-sheet-tooltip',
  TITLE: 'perps-bottom-sheet-tooltip-title',
  TITLE_TAG: 'perps-bottom-sheet-tooltip-title-tag',
  CONTENT: 'perps-bottom-sheet-tooltip-content',
  GOT_IT_BUTTON: 'perps-bottom-sheet-tooltip-got-it-button',
};

// ========================================
// PERPS TUTORIAL SELECTORS
// ========================================

export const PerpsTutorialSelectorsIDs = {
  CONTINUE_BUTTON: 'perps-tutorial-continue-button',
  SKIP_BUTTON: 'perps-tutorial-skip-button',
  LEARN_MORE_BUTTON: 'perps-tutorial-learn-more-button',
  SELECT_DEFAULT_EXCHANGE: 'perps-tutorial-select-default-exchange',
  NOT_NOW: 'perps-tutorial-not-now',
  CAROUSEL: 'perps-tutorial-carousel',
  CHARACTER_IMAGE: 'perps-tutorial-character-image',
  TUTORIAL_CARD: 'perps-tutorial-card',
} as const;

// ========================================
// PERPS STOP LOSS PROMPT BANNER SELECTORS
// ========================================

export const PerpsStopLossPromptSelectorsIDs = {
  CONTAINER: 'perps-stop-loss-prompt-container',
  ADD_MARGIN_BUTTON: 'perps-stop-loss-prompt-add-margin-button',
  SET_STOP_LOSS_BUTTON: 'perps-stop-loss-prompt-set-button',
  SUCCESS_ICON: 'perps-stop-loss-prompt-success-icon',
  LOADING: 'perps-stop-loss-prompt-loading',
} as const;

// ========================================
// PERPS GTM MODAL SELECTORS
// ========================================

export const PerpsGTMModalSelectorsIDs = {
  PERPS_GTM_MODAL: 'perps-gtm-modal',
  PERPS_GTM_TITLE: 'perps-gtm-title',
  PERPS_GTM_DESCRIPTION: 'perps-gtm-description',
  PERPS_GTM_IMAGE: 'perps-gtm-image',
  PERPS_LEARN_MORE_BUTTON: 'perps-learn-more-button',
  PERPS_TRY_NOW_BUTTON: 'perps-try-now-button',
  PERPS_NOT_NOW_BUTTON: 'perps-not-now-button',
};

// ========================================
// PERPS ORDER VIEW SELECTORS
// ========================================

export const PerpsOrderViewSelectorsIDs = {
  BOTTOM_SHEET_TOOLTIP: 'perps-order-view-bottom-sheet-tooltip',
  NOTIFICATION_TOOLTIP: 'perps-order-view-notification-tooltip',
  TURN_ON_NOTIFICATION_BUTTON:
    'perps-order-view-notification-tooltip-turn-on-button',
  LEVERAGE_INFO_ICON: 'perps-order-view-leverage-info-icon',
  LIMIT_PRICE_INFO_ICON: 'perps-order-view-limit-price-info-icon',
  MARGIN_INFO_ICON: 'perps-order-view-margin-info-icon',
  LIQUIDATION_PRICE_INFO_ICON: 'perps-order-view-liquidation-price-info-icon',
  FEES_INFO_ICON: 'perps-order-view-fees-info-icon',
  MARGIN_VALUE: 'perps-order-view-margin-value',
  LIQUIDATION_PRICE_VALUE: 'perps-order-view-liquidation-price-value',
  FEES_VALUE: 'perps-order-view-fees-value',
  ORIGINAL_FEES_VALUE: 'perps-order-view-fees-value-original',
  // Percentage mode: `PerpsFeesDisplay` derives these as
  // `${FEES_VALUE}-taker`/`-maker`.
  FEES_VALUE_TAKER: 'perps-order-view-fees-value-taker',
  FEES_VALUE_MAKER: 'perps-order-view-fees-value-maker',
  TP_SL_INFO_ICON: 'perps-order-view-tp-sl-info-icon',
  // Buttons present in PerpsOrderView (TouchableOpacity with testID)
  TAKE_PROFIT_BUTTON: 'perps-order-view-take-profit-button',
  STOP_LOSS_BUTTON: 'perps-order-view-stop-loss-button',
  PLACE_ORDER_BUTTON: 'perps-order-view-place-order-button',
  FOOTER: 'perps-order-view-footer',
  SCROLL_VIEW: 'perps-order-view-scroll-view',
  AMOUNT_SLIDER: 'perps-order-view-amount-slider',
  AMOUNT_SLIDER_LAYOUT: 'perps-order-view-amount-slider-layout',
  KEYPAD: 'perps-order-view-keypad',
  // Keypad action buttons
  KEYPAD_25_PCT: 'perps-order-view-keypad-25pct',
  KEYPAD_50_PCT: 'perps-order-view-keypad-50pct',
  KEYPAD_MAX: 'perps-order-view-keypad-max',
  KEYPAD_DONE: 'perps-order-view-keypad-done',
  // Row touchables that open bottom sheets
  LEVERAGE_ROW: 'perps-order-view-leverage-row',
  LIMIT_PRICE_ROW: 'perps-order-view-limit-price-row',
  // Slippage
  SLIPPAGE_ROW: 'perps-order-view-slippage-row',
  SLIPPAGE_VALUE: 'perps-order-view-slippage-value',
  SERVICE_INTERRUPTION_BANNER: 'perps-order-view-service-interruption-banner',
};

export const PerpsTradeSheetSelectorsIDs = {
  SHEET: 'perps-trade-sheet',
  CONTENT: 'perps-trade-sheet-content',
  PLACEHOLDER: 'perps-trade-sheet-placeholder',
  HEADER_PRICE: 'perps-trade-sheet-header-price',
  HEADER_CHANGE: 'perps-trade-sheet-header-change',
  HEADER_SKELETON: 'perps-trade-sheet-header-skeleton',
  PAY_WITH_SKELETON: 'perps-trade-sheet-pay-with-skeleton',
  MARGIN_SKELETON: 'perps-trade-sheet-margin-skeleton',
  FEE_SKELETON: 'perps-trade-sheet-fee-skeleton',
  FEE_TEXT: 'perps-trade-sheet-fee-text',
  ORDER_TYPE_BUTTON: 'perps-trade-sheet-order-type-button',
  MAX_LEVERAGE_TAG: 'perps-trade-sheet-max-leverage-tag',
  AMOUNT_TOGGLE: 'perps-trade-sheet-amount-toggle',
  AMOUNT_SLIDER: 'perps-trade-sheet-amount-slider',
  AMOUNT_SLIDER_LAYOUT: 'perps-trade-sheet-amount-slider-layout',
  LEVERAGE_ROW: 'perps-trade-sheet-leverage-row',
  LIMIT_PRICE_ROW: 'perps-trade-sheet-limit-price-row',
  AUTO_CLOSE_ROW: 'perps-trade-sheet-auto-close-row',
  PAY_WITH_ROW: 'perps-trade-sheet-pay-with-row',
  MARGIN_ROW: 'perps-trade-sheet-margin-row',
  MARGIN_MODE_TAG: 'perps-trade-sheet-margin-mode-tag',
  LIQUIDATION_PRICE_ROW: 'perps-trade-sheet-liquidation-price-row',
  LIQUIDATION_PRICE_SKELETON: 'perps-trade-sheet-liquidation-price-skeleton',
  LIQUIDATION_PRICE_VALUE: 'perps-trade-sheet-liquidation-price-value',
  LIQUIDATION_DISTANCE_VALUE: 'perps-trade-sheet-liquidation-distance-value',
  LIQUIDATION_TREND_ICON: 'perps-trade-sheet-liquidation-trend-icon',
  INFO_SCREEN: 'perps-trade-sheet-info-screen',
  INFO_BACK_BUTTON: 'perps-trade-sheet-info-back-button',
  INFO_GOT_IT_BUTTON: 'perps-trade-sheet-info-got-it-button',
  PAY_WITH_SCREEN: 'perps-trade-sheet-pay-with-screen',
  PAY_WITH_BACK_BUTTON: 'perps-trade-sheet-pay-with-back-button',
  LIMIT_PRICE_PRESET_MID: 'perps-trade-sheet-limit-price-preset-mid',
  LIMIT_PRICE_PRESET_BOOK: 'perps-trade-sheet-limit-price-preset-book',
  LIMIT_PRICE_PRESET_PERCENTAGE_1:
    'perps-trade-sheet-limit-price-preset-percentage-1',
  LIMIT_PRICE_PRESET_PERCENTAGE_2:
    'perps-trade-sheet-limit-price-preset-percentage-2',
  KEYPAD_25_PERCENT_BUTTON: 'perps-trade-sheet-keypad-25-percent-button',
  KEYPAD_50_PERCENT_BUTTON: 'perps-trade-sheet-keypad-50-percent-button',
  KEYPAD_MAX_BUTTON: 'perps-trade-sheet-keypad-max-button',
  AMOUNT_KEYPAD_DONE_BUTTON: 'perps-trade-sheet-amount-keypad-done-button',
  KEYPAD_DONE_BUTTON: 'perps-trade-sheet-keypad-done-button',
  PLACE_ORDER_BUTTON: 'perps-trade-sheet-place-order-button',
  AMOUNT_SECTION_DISABLED: 'perps-trade-sheet-amount-section-disabled',
};

export const PerpsFeeDiscountLabelSelectorsIDs = {
  LABEL: 'perps-fee-discount-label',
} as const;

export const PerpsFeesTooltipSelectorsIDs = {
  PROMOTIONAL_BANNER_SEAL: 'perps-fees-tooltip-promotional-banner-seal',
} as const;

// ========================================
// PERPS SLIPPAGE CONFIG BOTTOM SHEET SELECTORS
// ========================================

export const PerpsSlippageConfigSelectorsIDs = {
  BOTTOM_SHEET: 'perps-slippage-config-bottom-sheet',
  SET: 'perps-slippage-config-set',
  EDIT_CHIP: 'perps-slippage-config-edit-chip',
} as const;

export const getPerpsSlippageConfigSelector = {
  preset: (pct: number) => `perps-slippage-config-preset-${pct}`,
};

// ========================================
// PERPS CUSTOM SLIPPAGE BOTTOM SHEET SELECTORS
// ========================================

export const PerpsCustomSlippageBottomSheetSelectorsIDs = {
  CLOSE: 'perps-custom-slippage-close',
  DISPLAY: 'perps-custom-slippage-display',
  DECREMENT: 'perps-custom-slippage-decrement',
  INCREMENT: 'perps-custom-slippage-increment',
  KEYPAD: 'perps-custom-slippage-keypad',
  CANCEL: 'perps-custom-slippage-cancel',
  SET: 'perps-custom-slippage-set',
  ERROR: 'perps-custom-slippage-error',
} as const;

// ========================================
// PERPS LIMIT PRICE BOTTOM SHEET SELECTORS
// ========================================

export const PerpsLimitPriceBottomSheetSelectorsIDs = {
  PRICE_DISPLAY: 'perps-limit-price-display',
  CONFIRM_BUTTON: 'perps-limit-price-confirm-button',
  PRESET_MID: 'perps-limit-price-preset-mid',
  PRESET_BID: 'perps-limit-price-preset-bid',
  PRESET_ASK: 'perps-limit-price-preset-ask',
  PRESET_PERCENT: 'perps-limit-price-preset-',
};

export const PerpsOrderSizeBottomSheetSelectorsIDs = {
  SIZE_DISPLAY: 'perps-order-size-display',
  CONFIRM_BUTTON: 'perps-order-size-confirm-button',
};

// ========================================
// PERPS CLOSE POSITION VIEW SELECTORS
// ========================================

export const PerpsClosePositionViewSelectorsIDs = {
  DISPLAY_TOGGLE_BUTTON: 'display-toggle-button',
  CLOSE_POSITION_CONFIRM_BUTTON: 'close-position-confirm-button',
  CLOSE_POSITION_CANCEL_BUTTON: 'close-position-cancel-button',
  LIMIT_PRICE_ROW: 'close-position-limit-price-row',
  FEES_TOOLTIP_BUTTON: 'close-position-fees-tooltip-button',
  POINTS_TOOLTIP_BUTTON: 'close-position-points-tooltip-button',
  YOU_RECEIVE_TOOLTIP_BUTTON: 'close-position-you-receive-tooltip-button',
  MARGIN_VALUE: 'close-position-margin-value',
  FEES_VALUE: 'close-position-fees-value',
  RECEIVE_VALUE: 'close-position-receive-value',
};

export const PerpsClosePositionBottomSheetSelectorsIDs = {
  CONTAINER: 'close-position-bottom-sheet',
  HEADER_TITLE: 'close-position-bottom-sheet-header-title',
  AMOUNT_DISPLAY_TOGGLE: 'close-position-bottom-sheet-amount-display-toggle',
  ORDER_TYPE_CONTROL: 'close-position-bottom-sheet-order-type',
  ORDER_TYPE_MARKET: 'close-position-bottom-sheet-order-type-market',
  ORDER_TYPE_LIMIT: 'close-position-bottom-sheet-order-type-limit',
  LIMIT_PRICE_INPUT: 'close-position-bottom-sheet-limit-price-input',
  LIMIT_PRICE_ROW: 'close-position-bottom-sheet-limit-price-row',
  LIMIT_PRICE_CURSOR: 'close-position-bottom-sheet-limit-price-cursor',
  LIMIT_PRESET_MID: 'close-position-bottom-sheet-limit-preset-mid',
  LIMIT_PRESET_TOP_OF_BOOK:
    'close-position-bottom-sheet-limit-preset-top-of-book',
  LIMIT_PRESET_PERCENT: 'close-position-bottom-sheet-limit-preset-percent-',
  HEADER_LEVERAGE: 'close-position-bottom-sheet-header-leverage',
  HEADER_PRICE: 'close-position-bottom-sheet-header-price',
  HEADER_CHANGE: 'close-position-bottom-sheet-header-change',
  ORDER_TYPE_BUTTON: 'close-position-bottom-sheet-order-type-button',
  MARGIN_VALUE: 'close-position-bottom-sheet-margin-value',
  MARGIN_MODE_TAG: 'close-position-bottom-sheet-margin-mode-tag',
  TOTAL_VALUE: 'close-position-bottom-sheet-total-value',
  TOTAL_PNL: 'close-position-bottom-sheet-total-pnl',
  TOTAL_PNL_ROW: 'close-position-bottom-sheet-total-pnl-row',
  TOTAL_TOOLTIP_BUTTON: 'close-position-bottom-sheet-total-tooltip-button',
  CONFIRM_BUTTON: 'close-position-bottom-sheet-confirm-button',
  FEE_DISCLAIMER: 'close-position-bottom-sheet-fee-disclaimer',
};

// ========================================
// PERPS MARKET TABS SELECTORS
// ========================================

export const PerpsOrderTypeBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-order-type-bottom-sheet',
  CLOSE_BUTTON: 'perps-order-type-bottom-sheet-close',
  MARKET_OPTION: 'perps-order-type-market',
  LIMIT_OPTION: 'perps-order-type-limit',
  SCALE_OPTION: 'perps-order-type-scale',
  CHASE_OPTION: 'perps-order-type-chase',
  STOP_LIMIT_OPTION: 'perps-order-type-stop-limit',
  STOP_MARKET_OPTION: 'perps-order-type-stop-market',
  TAKE_PROFIT_LIMIT_OPTION: 'perps-order-type-take-profit-limit',
  TAKE_PROFIT_MARKET_OPTION: 'perps-order-type-take-profit-market',
  TWAP_OPTION: 'perps-order-type-twap',
  TABS: 'perps-order-type-tabs',
  BASIC_TAB: 'perps-order-type-tab-basic',
  TRIGGERED_TAB: 'perps-order-type-tab-triggered',
  ADVANCED_TAB: 'perps-order-type-tab-advanced',
} as const;

export const PerpsMarginModeBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-margin-mode-bottom-sheet',
  CLOSE_BUTTON: 'perps-margin-mode-bottom-sheet-close',
  ISOLATED_OPTION: 'perps-margin-mode-isolated',
  CROSS_OPTION: 'perps-margin-mode-cross',
  LOCK_NOTICE: 'perps-margin-mode-lock-notice',
  RATIO_BANNER: 'perps-margin-mode-ratio-banner',
} as const;

export const PerpsCrossMarginConfirmBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-cross-margin-confirm-bottom-sheet',
  CLOSE_BUTTON: 'perps-cross-margin-confirm-bottom-sheet-close',
  COLLATERAL_ITEM: 'perps-cross-margin-confirm-collateral',
  LIQUIDATION_ITEM: 'perps-cross-margin-confirm-liquidation',
  MARGIN_ITEM: 'perps-cross-margin-confirm-margin',
  GO_BACK_BUTTON: 'perps-cross-margin-confirm-go-back',
  CONFIRM_BUTTON: 'perps-cross-margin-confirm-confirm',
} as const;

export const PerpsLeverageBottomSheetSelectorsIDs = {
  PICKER: 'perps-leverage-picker',
  PICKER_ITEM: 'perps-leverage-picker-item',
  CURRENT_PRICE_VALUE: 'perps-leverage-current-price-value',
  LIQUIDATION_PRICE_VALUE: 'perps-leverage-liquidation-price-value',
  LIQUIDATION_PRICE_SKELETON: 'perps-leverage-liquidation-price-skeleton',
  LIQUIDATION_DISTANCE_VALUE: 'perps-leverage-liquidation-distance-value',
  LIQUIDATION_TREND_ICON: 'perps-leverage-liquidation-trend-icon',
  DESCRIPTION: 'perps-leverage-description',
  SET_BUTTON: 'perps-leverage-set-button',
} as const;

export const getPerpsLeveragePickerItemTestId = (leverage: number): string =>
  `${PerpsLeverageBottomSheetSelectorsIDs.PICKER_ITEM}-${leverage}`;

export const PerpsAdjustMarginActionSheetSelectorsIDs = {
  ADD_MARGIN_OPTION: 'perps-adjust-margin-add-btn',
  REDUCE_MARGIN_OPTION: 'perps-adjust-margin-reduce-btn',
} as const;

export const PerpsAdjustMarginViewSelectorsIDs = {
  CONFIRM_BUTTON: 'perps-adjust-margin-confirm-button',
  DONE_BUTTON: 'perps-adjust-margin-done-button',
  SLIDER: 'perps-adjust-margin-slider',
  AVAILABLE_VALUE: 'perps-adjust-margin-available-value',
  LIQUIDATION_PRICE_VALUE: 'perps-adjust-margin-liquidation-price-value',
  LIQUIDATION_DISTANCE_VALUE: 'perps-adjust-margin-liquidation-distance-value',
  NO_REMOVABLE_MARGIN: 'perps-adjust-margin-no-removable-margin',
} as const;

export const PerpsAdjustMarginBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-adjust-margin-bottom-sheet',
  HEADER_PRICE: 'perps-adjust-margin-bottom-sheet-header-price',
  HEADER_CHANGE: 'perps-adjust-margin-bottom-sheet-header-change',
  HEADER_SKELETON: 'perps-adjust-margin-bottom-sheet-header-skeleton',
  MODE_TOGGLE: 'perps-adjust-margin-bottom-sheet-mode-toggle',
  ADD_MODE_BUTTON: 'perps-adjust-margin-bottom-sheet-add-mode',
  REMOVE_MODE_BUTTON: 'perps-adjust-margin-bottom-sheet-remove-mode',
  CONFIRM_BUTTON: 'perps-adjust-margin-bottom-sheet-confirm-button',
  DONE_BUTTON: 'perps-adjust-margin-bottom-sheet-done-button',
  SLIDER: 'perps-adjust-margin-bottom-sheet-slider',
  ERROR: 'perps-adjust-margin-bottom-sheet-error',
  MARGIN_VALUE: 'perps-adjust-margin-bottom-sheet-margin-value',
  MARGIN_MODE_TAG: 'perps-adjust-margin-bottom-sheet-margin-mode-tag',
  AVAILABLE_VALUE: 'perps-adjust-margin-bottom-sheet-available-value',
  ADD_FUNDS_BUTTON: 'perps-adjust-margin-bottom-sheet-add-funds-button',
  GEO_BLOCK_BOTTOM_SHEET_TOOLTIP:
    'perps-adjust-margin-bottom-sheet-geo-block-tooltip',
  LIQUIDATION_PRICE_VALUE:
    'perps-adjust-margin-bottom-sheet-liquidation-price-value',
  LIQUIDATION_PRICE_INFO:
    'perps-adjust-margin-bottom-sheet-liquidation-price-info',
  LIQUIDATION_DISTANCE_VALUE:
    'perps-adjust-margin-bottom-sheet-liquidation-distance-value',
  LIQUIDATION_DISTANCE_INFO:
    'perps-adjust-margin-bottom-sheet-liquidation-distance-info',
  NO_REMOVABLE_MARGIN: 'perps-adjust-margin-bottom-sheet-no-removable-margin',
} as const;

// ========================================
// PERPS HERO CARD VIEW SELECTORS
// ========================================

export const PerpsHeroCardViewSelectorsIDs = {
  CONTAINER: 'perps-hero-card-view-container',
  HEADER: 'perps-hero-card-view-header',
  HEADER_TITLE: 'perps-hero-card-view-header-title',
  CLOSE_BUTTON: 'perps-hero-card-view-close-button',
  CAROUSEL_WRAPPER: 'perps-hero-card-view-carousel-wrapper',
  CAROUSEL: 'perps-hero-card-view-carousel',
  CARD_CONTAINER: 'perps-hero-card-view-card-container',
  QR_CODE: 'perps-hero-card-view-qr-code',
  ASSET_SYMBOL: 'perps-hero-card-view-asset-symbol',
  DIRECTION_BADGE: 'perps-hero-card-view-direction-badge',
  DIRECTION_BADGE_TEXT: 'perps-hero-card-view-direction-badge-text',
  PNL_TEXT: 'perps-hero-card-view-pnl-text',
  SHARE_BUTTON: 'perps-hero-card-view-share-button',
  DOT_INDICATOR: 'perps-hero-card-view-dot-indicator',
} as const;

// Helper functions for dynamic hero card selectors
export const getPerpsHeroCardViewSelector = {
  cardContainer: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.CARD_CONTAINER}-${index}`,
  qrCode: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.QR_CODE}-${index}`,
  assetSymbol: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.ASSET_SYMBOL}-${index}`,
  directionBadge: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.DIRECTION_BADGE}-${index}`,
  directionBadgeText: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.DIRECTION_BADGE_TEXT}-${index}`,
  pnlText: (index: number) =>
    `${PerpsHeroCardViewSelectorsIDs.PNL_TEXT}-${index}`,
};

// ========================================
// PERPS GENERAL (CROSS-COMPONENT) SELECTORS
// ========================================

export const PerpsGeneralSelectorsIDs = {
  // TPSL screen primary action ("Set" / "Updating"); same id as PerpsTPSLViewSelectorsIDs.SET_BUTTON
  BOTTOM_SHEET_FOOTER_BUTTON: 'perps-tpsl-set-button',
  // Order success toast dismiss button on PerpsOrderView
  ORDER_SUCCESS_TOAST_DISMISS_BUTTON:
    'perps-order-success-toast-dismiss-button',
  // Common action buttons that may appear in flows (keep for E2E compatibility)
  CONTINUE_BUTTON: 'continue-button',
  DONE_BUTTON: 'done-button',
} as const;

// ========================================
// PERPS ORDER BOOK VIEW SELECTORS
// ========================================

export const PerpsOrderBookViewSelectorsIDs = {
  CONTAINER: 'perps-order-book-view',
  BACK_BUTTON: 'perps-order-book-back-button',
  SCROLL_VIEW: 'perps-order-book-scroll-view',
  DEPTH_CHART: 'perps-order-book-depth-chart',
  TABLE: 'perps-order-book-table',
  LONG_BUTTON: 'perps-order-book-long-button',
  SHORT_BUTTON: 'perps-order-book-short-button',
  MODIFY_BUTTON: 'perps-order-book-modify-button',
  MODIFY_ACTION_SHEET: 'perps-order-book-modify-action-sheet',
  CLOSE_BUTTON: 'perps-order-book-close-button',
  DEPTH_BAND_BUTTON: 'perps-order-book-depth-band-button',
  DEPTH_BAND_SHEET: 'perps-order-book-depth-band-sheet',
  DEPTH_BAND_SHEET_CLOSE: 'perps-order-book-depth-band-sheet-close',
  DEPTH_BAND_OPTION: 'perps-order-book-depth-band-option',
  UNIT_TOGGLE: 'perps-order-book-unit-toggle',
  UNIT_TOGGLE_BASE: 'perps-order-book-unit-toggle-base',
  UNIT_TOGGLE_USD: 'perps-order-book-unit-toggle-usd',
  SPREAD_INFO_BUTTON: 'perps-order-book-spread-info-button',
  BOTTOM_SHEET_TOOLTIP: 'perps-order-book-tooltip',
} as const;

// ========================================
// PERPS ORDER BOOK TABLE SELECTORS
// ========================================

export const PerpsOrderBookTableSelectorsIDs = {
  CONTAINER: 'perps-order-book-table',
  UNIT_TOGGLE: 'perps-order-book-unit-toggle',
  BID_ROW: 'perps-order-book-bid-row',
  ASK_ROW: 'perps-order-book-ask-row',
  SPREAD: 'perps-order-book-spread',
} as const;

// ========================================
// PERPS ORDER BOOK DEPTH CHART SELECTORS
// ========================================

export const PerpsOrderBookDepthChartSelectorsIDs = {
  CONTAINER: 'perps-order-book-depth-chart',
} as const;

// ========================================
// PERPS WEBSOCKET HEALTH TOAST SELECTORS
// ========================================

export const PerpsWebSocketHealthToastSelectorsIDs = {
  TOAST: 'perps-websocket-health-toast',
  RETRY_BUTTON: 'perps-websocket-health-toast-retry-button',
} as const;

// ========================================
// PERPS ORDER DETAILS VIEW SELECTORS
// ========================================

export const PerpsOrderDetailsViewSelectorsIDs = {
  CANCEL_BUTTON: 'perps-order-details-cancel-button',
  SCROLL_VIEW: 'perps-order-details-scroll-view',
  FOOTER: 'perps-order-details-footer',
} as const;

// ========================================
// PERPS COMPACT ORDER ROW SELECTORS
// ========================================

export const PerpsCompactOrderRowSelectorsIDs = {
  FIRST_ROW: 'perps-compact-order-row-first',
} as const;

export const PerpsTransactionsViewSelectorsIDs = {
  TAB_TRADES: 'perps-transactions-tab-trades',
  TAB_ORDERS: 'perps-transactions-tab-orders',
  TAB_FUNDING: 'perps-transactions-tab-funding',
  TAB_DEPOSITS: 'perps-transactions-tab-deposits',
  AGGREGATED_CHECKBOX: 'perps-transactions-aggregated-checkbox',
  FUNDING_LOAD_MORE_SPINNER: 'perps-transactions-funding-load-more-spinner',
} as const;

// ========================================
// PERPS MODIFY ACTION SHEET SELECTORS
// ========================================

export const PerpsModifyActionSheetSelectorsIDs = {
  SHEET: 'perps-modify-action-sheet',
  ADD_TO_POSITION: 'perps-modify-action-sheet-add_to_position',
  REDUCE_POSITION: 'perps-modify-action-sheet-reduce_position',
  FLIP_POSITION: 'perps-modify-action-sheet-flip_position',
} as const;

// ========================================
// PERPS SHARE POSITION SHEET SELECTORS
// ========================================

export const PerpsSharePositionSheetSelectorsIDs = {
  SHEET: 'perps-share-position-sheet',
  POST_TO_METAMASK: 'perps-share-position-sheet-post_to_metamask',
  SHARE_EXTERNALLY: 'perps-share-position-sheet-share_externally',
} as const;

// ========================================
// PERPS FLIP POSITION CONFIRM SHEET SELECTORS
// ========================================

export const PerpsFlipPositionConfirmSheetSelectorsIDs = {
  SHEET: 'perps-flip-position-confirm-sheet',
  CANCEL_BUTTON: 'perps-flip-position-cancel-button',
  FLIP_BUTTON: 'perps-flip-position-flip-button',
  EST_SIZE_VALUE: 'perps-flip-position-est-size-value',
  FEES_VALUE: 'perps-flip-position-fees-value',
  MINIMUM_ERROR: 'perps-flip-position-minimum-error',
} as const;

// ========================================
// PERPS MODE TOGGLE SELECTORS
// ========================================

export const PerpsModeToggleSelectorsIDs = {
  LITE_SEGMENT: 'perps-mode-toggle-lite',
  PRO_SEGMENT: 'perps-mode-toggle-pro',
} as const;

export const PerpsModeSelectionBottomSheetSelectorsIDs = {
  CONTAINER: 'perps-mode-selection-bottom-sheet',
  TITLE: 'perps-mode-selection-bottom-sheet-title',
  SUBTITLE: 'perps-mode-selection-bottom-sheet-subtitle',
  LITE_OPTION: 'perps-mode-selection-lite-option',
  PRO_OPTION: 'perps-mode-selection-pro-option',
  LITE_ICON: 'perps-mode-selection-lite-icon',
  PRO_ICON: 'perps-mode-selection-pro-icon',
  PRO_ICON_TILE: 'perps-mode-selection-pro-icon-tile',
  SELECTED_INDICATOR: 'perps-mode-selection-selected-indicator',
} as const;

export const PerpsTooltipViewSelectorsIDs = {
  BOTTOM_SHEET: 'perps-tooltip-bottom-sheet',
  HEADER: 'perps-tooltip-bottom-sheet-header',
  FOOTER: 'perps-tooltip-bottom-sheet-footer',
  GOT_IT_BUTTON: 'perps-tooltip-bottom-sheet-footer-got-it-button',
} as const;

// ========================================
// PERPS MODE FLASH SELECTORS
// ========================================

// ========================================
// PERPS TRADE ACTIVITY LIST SELECTORS
// ========================================

export const PerpsMarketTradesListSelectorsIDs = {
  LIST: 'perps-market-trades-list',
  ROW: (index: number) => `perps-market-trades-row-${index}`,
} as const;

export const PerpsRecentActivityListSelectorsIDs = {
  LIST: 'perps-recent-activity-list',
  ROW: (index: number) => `perps-recent-activity-row-${index}`,
} as const;
export const PerpsRecoveryPanelTestIds = {
  PANEL: 'perps-recovery-panel',
} as const;

// ========================================
// PERPS TRADE ON SELECTOR SELECTORS
// ========================================

export const PerpsTradeOnSelectorsIDs = {
  /** "Trade on" trigger row on the Lite market page. */
  ROW: 'perps-trade-on-row',
  SHEET: 'perps-trade-on-sheet',
  SHEET_OPTION: 'perps-trade-on-sheet-option',
} as const;

export const PerpsSettingsViewSelectorsIDs = {
  CONTAINER: 'perps-settings',
  BACK: 'perps-settings-back',
  DEFAULT_EXCHANGE: 'perps-settings-default-exchange',
  DEFAULT_EXCHANGE_CHEVRON: 'perps-settings-default-exchange-chevron',
  SUPPORT_BUTTON: 'perps-settings-support-button',
  FEEDBACK_BUTTON: 'perps-settings-feedback-button',
  LEARN_MORE_BUTTON: 'perps-settings-learn-more-button',
} as const;

export const PerpsDefaultExchangeSheetSelectorsIDs = {
  SHEET: 'perps-default-exchange-sheet',
  CLOSE: 'perps-default-exchange-close',
  TABLE: 'perps-default-exchange-table',
  COLUMN: 'perps-default-exchange-column',
  RADIO: 'perps-default-exchange-radio',
  STAT: 'perps-default-exchange-stat',
  SAVE: 'perps-default-exchange-save',
} as const;
