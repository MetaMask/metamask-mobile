/**
 * Mobile-only Perps analytics property keys that are not yet exported from
 * `@metamask/perps-controller` `PERPS_EVENT_PROPERTY`.
 *
 * Values must match the Segment schema (snake_case). Prefer the controller
 * constant when Core adds it.
 */

/**
 * Prior leverage on Perp UI Interaction `leverage_changed` events.
 * Segment property: `previous_leverage`.
 */
export const PERPS_ANALYTICS_PREVIOUS_LEVERAGE = 'previous_leverage' as const;

/**
 * Order-size denomination on Perp Transaction Considered and Place Order taps.
 * Segment property: `size_unit`. Values are `usd` or `coin`.
 *
 * Not on `PERPS_EVENT_PROPERTY` in `@metamask/perps-controller` 22.0.0 (or core
 * `eventNames.ts` on main). Call sites use this key until that export exists;
 * switch to the controller constant in the same change that consumes it.
 */
export const PERPS_ANALYTICS_SIZE_UNIT = 'size_unit' as const;

/** Perps market-details `source` when opened from Explore omni-search. */
export const PERPS_ANALYTICS_SOURCE_EXPLORE_SEARCH = 'explore_search' as const;

/**
 * Interaction types for the Lite market page's "Trade on" selector.
 * Segment values: `trade_on_sheet_opened`, `trade_on_venue_changed`.
 *
 * TODO: not published in `@metamask/perps-controller`'s
 * `PERPS_EVENT_VALUE` yet; switch to the controller constants in the same
 * change that consumes them.
 */
export const PERPS_TRADE_ON_INTERACTION = {
  SHEET_OPENED: 'trade_on_sheet_opened',
  VENUE_CHANGED: 'trade_on_venue_changed',
} as const;

/**
 * `surface` values on cross margin explainer and margin ratio alert events.
 * The controller publishes the `surface` key but no values.
 */
export const PERPS_CROSS_MARGIN_SURFACE = {
  PERPS_HOME: 'perps_home',
  MARGIN_MODE_SHEET: 'margin_mode_sheet',
  POSITION_CARD: 'position_card',
  PRO_POSITION_CARD: 'pro_position_card',
} as const;

export type PerpsCrossMarginSurface =
  (typeof PERPS_CROSS_MARGIN_SURFACE)[keyof typeof PERPS_CROSS_MARGIN_SURFACE];
