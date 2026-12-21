/* eslint-disable @typescript-eslint/naming-convention */
export enum SCREEN_NAMES {
  WALLET_HOME = 'wallet_home',
  EXPLORE = 'explore',
  TOKENS_SECTION_FULL_VIEW = 'tokens_section_full_view',
  ASSET_DETAIL = 'asset_detail',
  MONEY_HOME = 'money_home',
  MONEY_SPLASH = 'money_splash',
  CARD_HOME = 'card_home',
  MONEY_DEPOSIT = 'money_deposit',
  // Used for Money account withdrawals
  MONEY_TRANSFER = 'money_transfer',
  MONEY_HOW_IT_WORKS = 'money_how_it_works',
  MONEY_ACTIVITY = 'money_activity',
  MONEY_ACTIVITY_DETAILS = 'money_activity_details',
  MONEY_EARNINGS = 'money_earnings',
  MONEY_POTENTIAL_EARNINGS = 'money_potential_earnings',
  MONEY_FIRST_TIME_DEPOSIT = 'money_first_time_deposit',
  SAVE_SECRET_RECOVERY_PHRASE = 'save_secret_recovery_phrase',
  VBA_ONBOARDING = 'vba_onboarding',
  BANK_WITHDRAW = 'bank_withdraw',
  EARN_SECTION_LIST_VIEW = 'earn_section_list_view',
  PRO_SUBSCRIPTION = 'pro_subscription',
  PRO_HUB = 'pro_hub',
  ACCOUNTS_MENU = 'accounts_menu',
}

export enum BOTTOM_SHEET_NAMES {
  MONEY_ADD_MONEY_SHEET = 'money_add_money_sheet',
  MONEY_TRANSFER_MONEY_SHEET = 'money_transfer_money_sheet',
  CARD_AUTH_SHEET = 'card_auth_sheet',
  CARD_LINK_SHEET = 'card_link_sheet',
  MONEY_APY_INFO_SHEET = 'money_apy_info_sheet',
  MONEY_ESTIMATED_BALANCE_SHEET = 'money_estimated_balance_sheet',
  MONEY_MONTHLY_EARNINGS_INFO_SHEET = 'money_monthly_earnings_info_sheet',
  MONEY_LIFETIME_EARNINGS_INFO_SHEET = 'money_lifetime_earnings_info_sheet',
  MONEY_EARN_CRYPTO_INFO_SHEET = 'money_earn_crypto_info_sheet',
  MONEY_MORE_SHEET = 'money_more_sheet',
  MONEY_BALANCE_INFO_SHEET = 'money_balance_info_sheet',
  MONEY_VAULT_PLATFORM_FEE_SHEET = 'money_vault_platform_fee_sheet',
  MONEY_VAULT_PERFORMANCE_FEE_SHEET = 'money_vault_performance_fee_sheet',
  MONEY_VAULT_INCENTIVES_RATE_SHEET = 'money_vault_incentives_rate_sheet',
  MONEY_GEO_BLOCK_SHEET = 'money_geo_block_sheet',
  MONEY_DEEPLINK_MODAL = 'money_deeplink_modal',
  MONEY_MFA_PROMPT_SHEET = 'money_mfa_prompt_sheet',
  MONEY_MFA_ENABLED_SHEET = 'money_mfa_enabled_sheet',
  MONEY_MFA_SETTING_UP_SHEET = 'money_mfa_setting_up_sheet',
  MONEY_MFA_TURN_OFF_SHEET = 'money_mfa_turn_off_sheet',
}

export enum REDIRECT_TARGETS_TYPES {
  SCREEN = 'screen',
  BOTTOM_SHEET = 'bottom_sheet',
  EXTERNAL_BROWSER = 'external_browser',
}

export enum MONEY_SURFACE_TYPES {
  SCREEN = 'screen',
  BOTTOM_SHEET = 'bottom_sheet',
  COMPONENT = 'component',
}

export enum COMPONENT_NAMES {
  // — Money Balance Summary —
  MONEY_BALANCE_SUMMARY_APY = 'money_balance_summary_apy',

  // — Onboarding card —
  /** The Stepper Card component on Money Home screen (add funds, get/link card). */
  MONEY_ONBOARDING_CARD = 'money_onboarding_card',
  MONEY_BACK_UP_SRP_BANNER = 'money_backup_srp_banner',

  // — VBA Home Cards —
  /** GET_STARTED VBA identity-status card on Money Home (Figma node 2267-17522). */
  MONEY_VBA_GET_STARTED_CARD = 'money_vba_get_started_card',
  /** ACCOUNT_IS_READY VBA identity-status card on Money Home (Figma node 2158-5306). */
  MONEY_VBA_ACCOUNT_READY_CARD = 'money_vba_account_ready_card',
  /** IDENTITY_VERIFIED VBA card on Money Home: KYC approved, account not started (TRAM-4429). */
  MONEY_VBA_IDENTITY_VERIFIED_CARD = 'money_vba_identity_verified_card',
  /** KYC_PENDING VBA identity-status card on Money Home (Figma node 2254-13372). */
  MONEY_VBA_KYC_PENDING_CARD = 'money_vba_kyc_pending_card',
  /** FINISH_VERIFICATION VBA identity-status card on Money Home (Figma node 2267-18364). */
  MONEY_VBA_FINISH_VERIFICATION_CARD = 'money_vba_finish_verification_card',
  /** KYC_DECISION VBA card on Money Home: terminal KYC rejection (Figma node 3841-39885, main file). */
  MONEY_VBA_KYC_DECISION_CARD = 'money_vba_kyc_decision_card',
  /**
   * KYC_RETRY VBA card on Money Home: non-terminal retry, the user can still
   * resubmit. Visible copy reuses finish_verification.
   */
  MONEY_VBA_KYC_RETRY_CARD = 'money_vba_kyc_retry_card',

  // — Earnings —
  MONEY_EARNINGS_SECTION = 'money_earnings_section',
  MONEY_EARNINGS_SECTION_HEADER = 'money_earnings_section_header',
  MONEY_POTENTIAL_EARNINGS_SECTION = 'money_potential_earnings_section',
  MONEY_POTENTIAL_EARNINGS_SECTION_HEADER = 'money_potential_earnings_section_header',
  MONEY_POTENTIAL_EARNINGS_VIEW_HEADER = 'money_potential_earnings_view_header',
  MONEY_POTENTIAL_EARNINGS_SECTION_TOKEN_ROW = 'money_potential_earnings_section_token_row',
  MONEY_POTENTIAL_EARNINGS_TOKEN_ROW = 'money_potential_earnings_token_row',
  MONEY_POTENTIAL_EARNINGS_PROJECTED_AMOUNT = 'money_earn_crypto_projected_amount',

  // — MetaMask Card —
  MONEY_METAMASK_CARD_SECTION_HEADER = 'money_metamask_card_section_header',

  // — Activity —
  MONEY_ACTIVITY_SECTION_HEADER = 'money_activity_section_header',
  MONEY_ACTIVITY_LIST_ITEM = 'money_activity_list_item',

  // — Activity Filter Buttons —
  MONEY_ACTIVITY_FILTER_ALL = 'money_activity_filter_all',
  MONEY_ACTIVITY_FILTER_DEPOSITS = 'money_activity_filter_deposits',
  MONEY_ACTIVITY_FILTER_TRANSFERS = 'money_activity_filter_transfers',
  MONEY_ACTIVITY_FILTER_PURCHASES = 'money_activity_filter_purchases',

  // — Condensed Info Cards —
  MONEY_CONDENSED_INFO_CARDS_HOW_IT_WORKS = 'money_condensed_info_cards_how_it_works',
  MONEY_CONDENSED_INFO_CARDS_MUSD = 'money_condensed_info_cards_musd',
  MONEY_CONDENSED_INFO_CARDS_WHAT_YOU_GET = 'money_condensed_info_cards_what_you_get',

  // — Add Money Sheet —
  MONEY_ADD_MONEY_SHEET_CONVERT_CRYPTO = 'money_add_money_sheet_convert_crypto',
  MONEY_ADD_MONEY_SHEET_DEPOSIT_FUNDS = 'money_add_money_sheet_deposit_funds',
  MONEY_ADD_MONEY_SHEET_MOVE_STABLECOIN = 'money_add_money_sheet_move_stablecoin',
  MONEY_ADD_MONEY_SHEET_BANK_ACCOUNT = 'money_add_money_sheet_bank_account',

  // — Transfer Money Sheet —
  MONEY_TRANSFER_MONEY_SHEET_BETWEEN_ACCOUNTS = 'money_transfer_money_sheet_between_accounts',
  MONEY_TRANSFER_MONEY_SHEET_PERPS_ACCOUNT = 'money_transfer_money_sheet_perps_account',
  MONEY_TRANSFER_MONEY_SHEET_PREDICTIONS_ACCOUNT = 'money_transfer_money_sheet_predictions_account',
  MONEY_TRANSFER_MONEY_SHEET_SEND_EXTERNAL = 'money_transfer_money_sheet_send_external',
  MONEY_TRANSFER_MONEY_SHEET_WITHDRAW_TO_BANK = 'money_transfer_money_sheet_withdraw_to_bank',

  // — More Sheet —
  MONEY_MORE_SHEET_HOW_IT_WORKS = 'money_more_sheet_how_it_works',
  MONEY_MORE_SHEET_WHAT_YOU_GET = 'money_more_sheet_what_you_get',
  MONEY_MORE_SHEET_CONTACT_SUPPORT = 'money_more_sheet_contact_support',
  MONEY_MORE_SHEET_MFA_TOGGLE = 'money_more_sheet_mfa_toggle',

  // — 2-step verification —
  MONEY_MFA_INTRO = 'money_mfa_intro',
  MONEY_MFA_PASSKEY_INTRO = 'money_mfa_passkey_intro',
  MONEY_MFA_SETUP_CARD = 'money_mfa_setup_card',
  MONEY_MFA_STATUS_BANNER = 'money_mfa_status_banner',
  MONEY_MFA_HEADER_BADGE = 'money_mfa_header_badge',

  // — Miscellaneous —
  MONEY_HOW_IT_WORKS_SECTION_HEADER = 'money_how_it_works_section_header',
  MONEY_WHAT_YOU_GET_SECTION = 'money_what_you_get_section',
  MONEY_BALANCE_CARD = 'money_balance_card',
  MONEY_BALANCE_SUMMARY = 'money_balance_summary',
  MONEY_BALANCE_PROJECTION = 'money_balance_projection',
  MONEY_HOME_TAB = 'money_home_tab',
  MONEY_ACTION_BUTTON_ROW = 'money_action_button_row',
  MONEY_CONVERT_CRYPTO_BUTTON = 'money_convert_crypto_button',
  MONEY_TOKEN_LIST_ITEM_CTA = 'money_token_list_item_cta',
  MONEY_ASSET_OVERVIEW_FOOTER_CTA = 'money_asset_overview_footer_cta',
  MONEY_ASSET_OVERVIEW_BALANCE_CTA = 'money_asset_overview_balance_cta',
  MONEY_EARN_BANNER = 'money_earn_banner',
  MONEY_MORE = 'money_more',
  MONEY_HEADER = 'money_header',
  ACCOUNTS_MENU_ORANGE = 'accounts_menu_orange',

  // — How It Works / FAQ —
  FAQ_ITEM = 'money_faq_item',

  // — EarnSection —
  EXPLORE_EARN_SECTION = 'explore_earn_section',
  EARN_SECTION_MONEY_CARD = 'earn_section_money_card',

  // — EarnSectionListView —
  MONEY_ACCOUNT_ROW = 'money_account_row',

  // - Homepage Balance Breakdown -
  MONEY_ROW_BALANCE_BREAKDOWN = 'money_row_balance_breakdown',

  // — Earnings View —
  MONEY_EARNINGS_VIEW_TAB_EARNINGS = 'money_earnings_view_tab_earnings',
  MONEY_EARNINGS_VIEW_TAB_APY = 'money_earnings_view_tab_apy',
  MONEY_EARNINGS_VIEW_TAB_ALLOCATION = 'money_earnings_view_tab_allocation',
  MONEY_EARNINGS_VIEW_FOOTER = 'money_earnings_view_footer',

  // — Earnings Tab —
  MONEY_EARNINGS_HISTORY_CHART = 'money_earnings_history_chart',
  MONEY_EARNINGS_HISTORY_RANGE_SELECTOR = 'money_earnings_history_range_selector',

  // — APY Tab —
  MONEY_APY_CHART = 'money_apy_chart',
  MONEY_APY_RANGE_SELECTOR = 'money_apy_range_selector',

  // — Allocation Tab —
  MONEY_VAULT_COMPOSITION_CHART = 'money_vault_composition_chart',
}
