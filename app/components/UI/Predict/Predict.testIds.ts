import enContent from '../../../../locales/languages/en.json';

// ========================================
// PREDICT MARKET LIST SELECTORS
// ========================================

export const PredictMarketListSelectorsIDs = {
  // Main container
  CONTAINER: 'predict-market-list-container',

  // Categories/Tabs
  CATEGORY_TABS: 'predict-market-list-category-tabs',
  TRENDING_TAB: 'predict-market-list-trending-tab',
  NEW_TAB: 'predict-market-list-new-tab',
  SPORTS_TAB: 'predict-market-list-sports-tab',
  CRYPTO_TAB: 'predict-market-list-crypto-tab',
  POLITICS_TAB: 'predict-market-list-politics-tab',
  BACK_BUTTON: 'back-button',
  TRENDING_MARKET_CARD: 'predict-market-list-trending-card-',
  // Empty state
  EMPTY_STATE: 'predict-market-list-empty-state',
} as const;

// Helper functions for dynamic market list selectors
export const getPredictMarketListSelector = {
  marketCardByCategory: (category: string, index: number) =>
    `predict-market-list-${category}-card-${index}`,
  emptyState: () => 'predict-market-list-empty-state',
};

// ========================================
// PREDICT FEED SELECTORS
// ========================================

export const PredictFeedSelectorsIDs = {
  HEADER: 'predict-feed-header',
  TAB_BAR_CONTAINER: 'predict-feed-tab-bar-container',
  TABS: 'predict-feed-tabs',
  PAGER: 'predict-feed-pager',
} as const;

// ========================================
// PREDICT HOME (REDESIGN SHELL) SELECTORS
// ========================================

export const PredictHomeSelectorsIDs = {
  CONTAINER: 'predict-home-container',
  SCROLL_VIEW: 'predict-home-scroll-view',
  TITLE_SECTION: 'predict-home-title-section',
  TITLE: 'predict-home-title',
  PORTFOLIO_MODULE: 'predict-home-portfolio-module',
  LIVE_NOW_SECTION: 'predict-home-live-now-section',
  CATEGORIES_SECTION: 'predict-home-categories-section',
  POPULAR_TODAY_SECTION: 'predict-home-popular-today-section',
  TRENDING_SECTION: 'predict-home-trending-section',
  // Wrappers that measure each section for scroll-into-view impression tracking.
  LIVE_NOW_IMPRESSION: 'predict-home-live-now-impression',
  CATEGORIES_IMPRESSION: 'predict-home-categories-impression',
  POPULAR_TODAY_IMPRESSION: 'predict-home-popular-today-impression',
  TRENDING_IMPRESSION: 'predict-home-trending-impression',
} as const;

// ========================================
// PREDICT POSITIONS VIEW SELECTORS
// ========================================

export const PredictPositionsViewSelectorsIDs = {
  AVAILABLE_BALANCE_LABEL: 'predict-positions-view-available-balance-label',
  AVAILABLE_BALANCE_SKELETON:
    'predict-positions-view-available-balance-skeleton',
  AVAILABLE_BALANCE_VALUE: 'predict-positions-view-available-balance-value',
  BACK_BUTTON: 'predict-positions-view-back-button',
  CLAIM_CTA: 'predict-positions-view-claim-cta',
  CONTAINER: 'predict-positions-view-container',
  HEADER: 'predict-positions-view-header',
  HISTORY_TAB: 'predict-positions-view-history-tab',
  HISTORY_TAB_CONTENT: 'predict-positions-view-history-tab-content',
  POSITIONS_TAB: 'predict-positions-view-positions-tab',
  POSITIONS_TAB_CONTENT: 'predict-positions-view-positions-tab-content',
  SUMMARY: 'predict-positions-view-summary',
  SUMMARY_CARD: 'predict-positions-view-summary-card',
  TABS: 'predict-positions-view-tabs',
  UNREALIZED_PNL_LABEL: 'predict-positions-view-unrealized-pnl-label',
  UNREALIZED_PNL_ROW: 'predict-positions-view-unrealized-pnl-row',
  UNREALIZED_PNL_SKELETON: 'predict-positions-view-unrealized-pnl-skeleton',
  UNREALIZED_PNL_VALUE: 'predict-positions-view-unrealized-pnl-value',
} as const;

export const PredictPositionsEmptySelectorsIDs = {
  BROWSE_MARKETS_CTA: 'predict-positions-empty-browse-markets-cta',
  CONTAINER: 'predict-positions-empty',
  DESCRIPTION: 'predict-positions-empty-description',
  ICON: 'predict-positions-empty-icon',
} as const;

export const PredictPositionsListSelectorsIDs = {
  CONTAINER: 'predict-positions-list',
  LOADING_STATE: 'predict-positions-list-loading-state',
  OPEN_POSITIONS_LIST: 'predict-positions-list-open-positions',
  SKELETON_ROW: 'predict-positions-list-skeleton-row',
} as const;

export const PredictPositionsHistoryListSelectorsIDs = {
  CLAIM_PENDING_SECTION: 'predict-positions-history-claim-pending-section',
  CLAIM_PENDING_ROW: 'predict-positions-history-claim-pending-row',
  CONTAINER: 'predict-positions-history-list',
} as const;

export const getPredictPositionsHistoryListSelector = {
  claimPendingRow: (positionId: string) =>
    `${PredictPositionsHistoryListSelectorsIDs.CLAIM_PENDING_ROW}-${positionId}`,
} as const;

export const getPredictFeedSelector = {
  tab: (index: number) => `${PredictFeedSelectorsIDs.TABS}-tab-${index}`,
  tabPage: (key: string) => `predict-feed-tab-page-${key}`,
  emptyState: (category: string) => `predict-empty-state-${category}`,
  skeletonLoading: (category: string, index: number) =>
    `skeleton-loading-${category}-${index}`,
  skeletonFooter: (category: string, index: number) =>
    `skeleton-footer-${category}-${index}`,
  searchSkeleton: (index: number) => `search-skeleton-${index}`,
  marketList: (category: string) => `predict-market-list-${category}`,
};

// ========================================
// PREDICT FEED VIEW (GENERIC, CONFIG-DRIVEN) SELECTORS
// ========================================

export const PredictFeedViewSelectorsIDs = {
  CONTAINER: 'predict-feed-view-container',
  HEADER: 'predict-feed-view-header',
  TABS: 'predict-feed-view-tabs',
  FILTERS: 'predict-feed-view-filters',
  MARKET_LIST: 'predict-feed-view-market-list',
  EMPTY_STATE: 'predict-feed-view-empty-state',
  ERROR_STATE: 'predict-feed-view-error-state',
} as const;

export const getPredictFeedViewSelector = {
  marketCard: (index: number) => `predict-feed-view-market-card-${index}`,
  skeleton: (index: number) => `predict-feed-view-skeleton-${index}`,
  skeletonFooter: (index: number) =>
    `predict-feed-view-skeleton-footer-${index}`,
};

// PredictFeed unit test mock selectors (used by PredictFeed.test.tsx mocks)
export const PredictFeedMockSelectorsIDs = {
  PAGER_VIEW: 'pager-view-mock',
  BALANCE_MOCK: 'predict-balance-mock',
  OFFLINE_MOCK: 'predict-offline-mock',
} as const;

export const getPredictFeedMockSelector = {
  tabKey: (key: string) => `tab-${key}`,
  activeTab: (index: number) => `active-tab-${index}`,
  pagerPage: (index: number) => `pager-page-${index}`,
};

// ========================================
// PREDICT MARKET DETAILS SELECTORS
// ========================================

export type PredictMarketDetailsTabKey = 'positions' | 'outcomes' | 'about';

const PREDICT_MARKET_DETAILS_SELECTOR_BASE = 'predict-market-details';

export const getPredictMarketDetailsSelector = {
  tabBar: `${PREDICT_MARKET_DETAILS_SELECTOR_BASE}-tab-bar`,
  tabContent: (tabKey: PredictMarketDetailsTabKey) =>
    `${PREDICT_MARKET_DETAILS_SELECTOR_BASE}-${tabKey}-tab-content`,
  tabBarTab: (tabKey: PredictMarketDetailsTabKey) =>
    `${PREDICT_MARKET_DETAILS_SELECTOR_BASE}-tab-bar-tab-${tabKey}`,
  icon: (name: string) => `icon-${name}`,
} as const;

export const PredictMarketDetailsSelectorsIDs = {
  // Main screen
  SCREEN: 'predict-market-details-screen',
  SCROLLABLE_TAB_VIEW: 'predict-market-details-scrollable-tab-view',

  // Header
  BACK_BUTTON: 'predict-market-details-back-button',
  SHARE_BUTTON: 'predict-market-details-share-button',

  // Tabs
  TAB_BAR: getPredictMarketDetailsSelector.tabBar,
  ABOUT_TAB: getPredictMarketDetailsSelector.tabBarTab('about'),
  POSITIONS_TAB: getPredictMarketDetailsSelector.tabBarTab('positions'),
  OUTCOMES_TAB: getPredictMarketDetailsSelector.tabBarTab('outcomes'),

  // Tab content containers
  ABOUT_TAB_CONTENT: getPredictMarketDetailsSelector.tabContent('about'),
  POSITIONS_TAB_CONTENT:
    getPredictMarketDetailsSelector.tabContent('positions'),
  OUTCOMES_TAB_CONTENT: getPredictMarketDetailsSelector.tabContent('outcomes'),
  MARKET_DETAILS_CASH_OUT_BUTTON: 'predict-market-details-cash-out-button',
  CLAIM_WINNINGS_BUTTON: 'predict-market-details-claim-winnings-button',

  // Chart and content (used by component and tests)
  DETAILS_CHART: 'predict-details-chart',
  GAME_DETAILS_CONTENT: 'predict-game-details-content',

  // Skeleton loaders
  DETAILS_HEADER_SKELETON_BACK_BUTTON:
    'predict-details-header-skeleton-back-button',
  DETAILS_CONTENT_SKELETON_LINE_1: 'predict-details-content-skeleton-line-1',
  DETAILS_BUTTONS_SKELETON_BUTTON_1:
    'predict-details-buttons-skeleton-button-1',

  // Empty / unavailable states
  MARKET_UNAVAILABLE: 'predict-market-details-market-unavailable',

  // BottomSheet wrappers
  BUY_PREVIEW_SHEET: 'predict-buy-preview-sheet',
  SELL_PREVIEW_SHEET: 'predict-sell-preview-sheet',
} as const;

// ========================================
// PREDICT CRYPTO UP/DOWN DETAILS SELECTORS
// ========================================

export const PredictCryptoUpDownDetailsSelectorsIDs = {
  SCREEN: 'predict-crypto-up-down-details-screen',
  HEADER: 'predict-crypto-up-down-details-header',
  BACK_BUTTON: 'predict-crypto-up-down-details-back-button',
  SHARE_BUTTON: 'predict-crypto-up-down-details-share-button',
  SCROLL_VIEW: 'predict-crypto-up-down-details-scroll-view',
  TITLE_SECTION: 'predict-crypto-up-down-details-title-section',
  PRICE_SUMMARY: 'predict-crypto-up-down-details-price-summary',
  MARKET_BREAK: 'predict-crypto-up-down-details-market-break',
  ACTIONS_CONTAINER: 'predict-crypto-up-down-details-actions-container',
  TWAP_INFO_BUTTON: 'predict-crypto-up-down-details-twap-info-button',
  TWAP_INFO_SHEET: 'predict-crypto-up-down-details-twap-info-sheet',
} as const;

export const PredictCryptoUpDownPositionsSelectorsIDs = {
  SECTION: 'predict-crypto-up-down-positions-section',
  SECTION_HEADER: 'predict-crypto-up-down-positions-section-header',
  LIST: 'predict-crypto-up-down-positions-list',
  POSITION_ROW: 'predict-crypto-up-down-positions-row',
  CASH_OUT_BUTTON: 'predict-crypto-up-down-positions-cash-out-button',
  CLAIM_BUTTON: 'predict-crypto-up-down-positions-claim-button',
} as const;

export const getPredictCryptoUpDownPositionSelector = {
  row: (positionId: string) =>
    `${PredictCryptoUpDownPositionsSelectorsIDs.POSITION_ROW}-${positionId}`,
  cashOutButton: (positionId: string) =>
    `${PredictCryptoUpDownPositionsSelectorsIDs.CASH_OUT_BUTTON}-${positionId}`,
  claimButton: (positionId: string) =>
    `${PredictCryptoUpDownPositionsSelectorsIDs.CLAIM_BUTTON}-${positionId}`,
};

export const PredictCryptoUpDownMarketCardSelectorsIDs = {
  CARD: 'predict-crypto-up-down-market-card',
  SKELETON: 'predict-crypto-up-down-market-card-skeleton',
  LIVE_BADGE: 'predict-crypto-up-down-market-card-live-badge',
  PROBABILITY: 'predict-crypto-up-down-market-card-probability',
  SPARKLINE: 'predict-crypto-up-down-market-card-sparkline',
  SPARKLINE_EMPTY: 'predict-crypto-up-down-market-card-sparkline-empty',
  UP_BUTTON: 'predict-crypto-up-down-market-card-up-button',
  DOWN_BUTTON: 'predict-crypto-up-down-market-card-down-button',
} as const;

export const PredictMarketDetailsSelectorsText = {
  // Tab content containers
  ABOUT_TAB_TEXT: 'About',
  POSITIONS_TAB_TEXT: 'Positions',
  OUTCOMES_TAB_TEXT: 'Outcomes',
} as const;

// ========================================
// PREDICT POSITIONS HEADER SELECTORS
// ========================================

export const PredictPositionsHeaderSelectorsIDs = {
  // Claim button
  CLAIM_BUTTON: 'predict-claim-button',
} as const;

// ========================================
// PREDICT POSITIONS SELECTORS
// ========================================

export const PredictPositionsSelectorsIDs = {
  // Lists
  ACTIVE_POSITIONS_LIST: 'predict-active-positions-list',
  CLAIMABLE_POSITIONS_LIST: 'predict-claimable-positions-list',

  // Section headers
  RESOLVED_MARKETS_HEADER: 'predict-resolved-markets-header',
} as const;

// Predict position selectors
export const PredictPositionSelectorsIDs = {
  CURRENT_POSITION_CARD: 'predict-current-position-card',
  RESOLVED_POSITION_CARD: 'predict-resolved-position-card',
} as const;

// ========================================
// PREDICT BUY PREVIEW SELECTORS
// ========================================

export const PredictBuyPreviewSelectorsIDs = {
  // Buy/Place bet button
  PLACE_BET_BUTTON: 'predict-buy-preview-place-bet-button',

  // Inline error banners (sheet mode)
  PRICE_CHANGED_BANNER: 'predict-buy-preview-price-changed-banner',
  ORDER_FAILED_BANNER: 'predict-buy-preview-order-failed-banner',
  PAYMENT_FAILED_BANNER: 'predict-buy-preview-payment-failed-banner',
  PAYMENT_FAILED_ADD_FUNDS_BUTTON:
    'predict-buy-preview-payment-failed-add-funds',
} as const;

// ========================================
// PREDICT CASH OUT SELECTORS
// ========================================

export const PredictCashOutSelectorsIDs = {
  // Container
  CONTAINER: 'predict-cash-out-container',

  // Cash out buttons
  SELL_PREVIEW_CASH_OUT_BUTTON: 'predict-sell-preview-cash-out-button',
} as const;

export const PredictOrderRetrySheetSelectorsIDs = {
  CONTAINER: 'predict-order-retry-sheet-container',
  RETRY_BUTTON: 'predict-order-retry-sheet-retry-button',
  TRY_LATER_BUTTON: 'predict-order-retry-sheet-try-later-button',
  CLOSE_BUTTON: 'predict-order-retry-sheet-close-button',
} as const;

// ========================================
// PREDICT CLAIM CONFIRMATION SELECTORS
// ========================================

export const PredictClaimConfirmationSelectorsIDs = {
  // Claim amount container
  CLAIM_BACKGROUND_CONTAINER: 'predict-claim-background',
  CLAIM_AMOUNT_CONTAINER: 'predict-claim-amount-container',

  // Claim confirm button
  CLAIM_CONFIRM_BUTTON: 'predict-claim-confirm-button',

  // PREDICT UNAVAILABLE (GEO-BLOCK) SELECTORS
  // ========================================
} as const;

export const PredictUnavailableSelectorsIDs = {
  TITLE_TEXT: enContent.predict.unavailable.title,
  DESCRIPTION_TEXT: enContent.predict.unavailable.description,
  LINK_TEXT: enContent.predict.unavailable.link,
  BUTTON_TEXT: enContent.predict.unavailable.button,
} as const;

export const PredictConnectionErrorSelectorsIDs = {
  // Regex avoids the XPath text lookup, which cannot handle the apostrophe in the title.
  TITLE_TEXT: /Couldn.t connect to Predictions/,
  DESCRIPTION_TEXT: enContent.predict.error.description,
  RETRY_TEXT: enContent.predict.error.retry,
} as const;

// ========================================
// PREDICT ACTIVITY DETAILS SELECTORS
// ========================================

export const PredictActivityDetailsSelectorsIDs = {
  BACK_BUTTON: 'predict-activity-details-back-button',
  CONTAINER: 'predict-activity-details-container',
  TITLE_TEXT: 'predict-activity-details-title',
  AMOUNT_SECTION: 'predict-activity-details-amount-section',
  AMOUNT_DISPLAY: 'predict-activity-details-amount',
  MARKET_SECTION: 'predict-activity-details-market-section',
  SECTION_DIVIDER: 'predict-activity-details-section-divider',
  TRANSACTION_SECTION: 'predict-activity-details-transaction-section',
  NET_PNL_DIVIDER: 'predict-activity-details-net-pnl-divider',
  MARKET_LABEL: 'predict-activity-details-market-label',
  MARKET_VALUE: 'predict-activity-details-market-value',
} as const;

// ========================================
// PREDICT SEARCH SELECTORS
// ========================================

export const PredictSearchSelectorsIDs = {
  SEARCH_BUTTON: 'predict-search-button',
  CLEAR_BUTTON: 'predict-clear-button',
  ERROR_STATE: 'predict-error-state',
} as const;

export const getPredictSearchSelector = {
  resultCard: (index: number) => `predict-search-result-${index}`,
};

// ========================================
// PREDICT BALANCE SELECTORS
// ========================================

export const PredictBalanceSelectorsIDs = {
  BALANCE_CARD: 'predict-balance-card',
  POSITIONS_BUTTON: 'predict-balance-positions-button',
  WITHDRAW_BUTTON: 'predict-balance-withdraw-button',
} as const;

export const PredictBalanceSelectorsText = {
  AVAILABLE_BALANCE: enContent.predict.available_balance,
  WITHDRAW: enContent.predict.deposit.withdraw,
} as const;

// ========================================
// PREDICT ADD FUNDS SELECTORS
// ========================================
export const PredictAddFundsSelectorText = {
  ADD_FUNDS: enContent.predict.deposit.add_funds,
} as const;
