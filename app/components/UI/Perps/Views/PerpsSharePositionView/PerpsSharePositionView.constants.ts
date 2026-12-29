export const PERPS_SHARE_POSITION_INTERACTION_TYPE = {
  SHEET_DISPLAYED: 'share_position_sheet_displayed',
  POST_TO_METAMASK: 'share_position_post_to_metamask',
  SHARE_EXTERNALLY: 'share_position_share_externally',
} as const;

/**
 * Which perps button started a share or post. Sent as `source` on the
 * `share_position_*` Perp UI Interaction events and as `post_trigger` on the
 * Social composer. Additive only: never rename a shipped value.
 */
export const PERPS_SHARE_POSITION_SOURCE = {
  /** Lite market page: "Post to feed" button on the position card. */
  POSITION_CARD_POST_BUTTON: 'position_card_post_button',
  /** Lite market page: share icon on the position card, opens the share sheet. */
  POSITION_CARD_SHARE_ICON: 'position_card_share_icon',
  /** Pro mode: share action in the positions panel, opens the share sheet. */
  PRO_POSITIONS_PANEL: 'pro_positions_panel',
} as const;

export type PerpsSharePositionSource =
  (typeof PERPS_SHARE_POSITION_SOURCE)[keyof typeof PERPS_SHARE_POSITION_SOURCE];
