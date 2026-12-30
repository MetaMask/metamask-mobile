/**
 * Quick Buy analytics — property keys, closed-set values and source unions.
 * Property keys mirror the segment-schema YAMLs in `metamask-mobile-social`
 * (quick-buy-* events). Event names live in `MetaMetrics.events.ts`
 * (see `SOCIAL_QUICK_BUY_*`) as the single source of truth.
 */

/** Property-key constants for Quick Buy analytics property bags. */
export const QuickBuyEventProperties = {
  AMOUNT_SELECTION_METHOD: 'amount_selection_method',
  AMOUNT_TOKEN: 'amount_token',
  AMOUNT_USD: 'amount_usd',
  ASSET_NAME: 'asset_name',
  AUTHOR_TRADER_ID: 'author_trader_id',
  CAIP19: 'caip19',
  DISMISS_STAGE: 'dismiss_stage',
  EXECUTION_TIME_MS: 'execution_time_ms',
  INTERACTION_TYPE: 'interaction_type',
  IS_COPY_TRADE: 'is_copy_trade',
  METAMASK_FEE_USD: 'metamask_fee_usd',
  LATENCY_MS: 'latency_ms',
  MARKET_CAP: 'market_cap',
  ORIGINAL_ENTRY_POINT: 'original_entry_point',
  PAY_WITH_TOKEN: 'pay_with_token',
  POST_ID: 'post_id',
  PRESET_VALUE: 'preset_value',
  SLIDER_PERCENT: 'slider_percent',
  PREVIOUS_PAY_WITH_TOKEN: 'previous_pay_with_token',
  PREVIOUS_RECEIVE_TOKEN: 'previous_receive_token',
  PREVIOUS_SLIPPAGE: 'previous_slippage',
  QUOTE_COUNT: 'quote_count',
  QUOTE_INDEX: 'quote_index',
  RECEIVE_TOKEN: 'receive_token',
  SLIPPAGE: 'slippage',
  SOURCE: 'source',
  STATUS: 'status',
  TRADE_TYPE: 'trade_type',
  TRADER_ADDRESS: 'trader_address',
  TX_HASH: 'tx_hash',
} as const;

/** Closed-set property values used by enum-typed Quick Buy properties. */
export const QuickBuyEventValues = {
  AMOUNT_SELECTION_METHOD: {
    PRESET: 'preset',
    CUSTOM_INPUT: 'custom_input',
    SLIDER: 'slider',
  },
  DISMISS_STAGE: {
    TOKEN_DETAIL: 'token_detail',
    AMOUNT_SELECTION: 'amount_selection',
    CONFIRMATION: 'confirmation',
  },
  INTERACTION_TYPE: {
    QUOTE_SELECTED: 'quote_selected',
    PAY_WITH_SELECTED: 'pay_with_selected',
    RECEIVE_TOKEN_SELECTED: 'receive_token_selected',
    SLIPPAGE_CHANGED: 'slippage_changed',
  },
  STATUS: {
    SUCCESS: 'success',
    FAILED: 'failed',
  },
  TRADE_TYPE: {
    BUY: 'buy',
    SELL: 'sell',
  },
} as const;

/** Surface from which the QuickBuy sheet was opened. */
export type QuickBuySheetSource =
  | 'notification'
  | 'profile_position'
  | 'leaderboard'
  | 'trader_feed'
  | 'token_details_feed'
  | 'social_trending'
  | 'social_following'
  | 'social_live_trades'
  | 'token_details_chart'
  | 'asset_details'
  | 'market_insights'
  | 'security_trust'
  | 'explore_search'
  | 'explore_crypto'
  | 'explore_now'
  | 'explore_rwas'
  | 'explore_trending'
  | 'explore_stocks';

/**
 * How the user reached the follow-trading token (trade) screen before opening
 * Quick Buy. Mirrors `Follow Trading Token Screen Viewed` entry attribution.
 */
export type QuickBuyOriginalEntryPoint =
  | 'leaderboard'
  | 'trader_profile'
  | 'notification'
  | 'deep_link'
  | 'home_carousel'
  | 'trader_feed';
