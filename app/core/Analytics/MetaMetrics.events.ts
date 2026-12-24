// This file holds all events that the mobile app is going to
// track if the user has the MetaMetrics option ENABLED.
// In case that the MetaMetrics option is DISABLED, then none
// of these events should be tracked in any kind of service.

import { IMetaMetricsEvent } from './MetaMetrics.types';

export const generateOpt = (
  name: EVENT_NAME,
  action?: ACTIONS,
  description?: DESCRIPTION,
): IMetaMetricsEvent => {
  if (action || description) {
    return {
      category: name,
      properties: {
        ...(action && { action }),
        ...(description && { name: description }),
      },
    };
  }
  return { category: name };
};

/**
 * Analytics Tracking Events
 */
enum EVENT_NAME {
  // App
  APP_OPENED = 'App Opened',
  APP_INSTALLED = 'App Installed',
  APP_UNLOCKED_FAILED = 'App Unlocked Failed',

  // Error
  ERROR = 'Error occurred',
  ERROR_SCREEN_VIEWED = 'Error Screen Viewed',

  // Sample feature
  SETTINGS_SAMPLE_FEATURE = 'Settings Sample Feature',

  // Approval
  APPROVAL_STARTED = 'Approval Started',
  APPROVAL_COMPLETED = 'Approval Completed',
  APPROVAL_CANCELLED = 'Approval Cancelled',
  APPROVAL_PERMISSION_UPDATED = 'Approval Permission Updated',

  // Fee changed
  GAS_ADVANCED_OPTIONS_CLICKED = 'Gas Advanced Options Clicked',

  // Dapp Transaction
  DAPP_TRANSACTION_STARTED = 'Dapp Transaction Started',
  DAPP_TRANSACTION_COMPLETED = 'Dapp Transaction Completed',
  DAPP_TRANSACTION_CANCELLED = 'Dapp Transaction Cancelled',
  CONTRACT_ADDRESS_COPIED = 'Contract Address Copied',
  CONTRACT_ADDRESS_NICKNAME = 'Contract Address Nickname',

  // Sign request
  SIGNATURE_REQUESTED = 'Signature Requested',
  SIGNATURE_APPROVED = 'Signature Approved',
  SIGNATURE_REJECTED = 'Signature Rejected',

  // Connect request
  CONNECT_REQUEST_STARTED = 'Connect Request Started',
  CONNECT_REQUEST_COMPLETED = 'Connect Request Completed',
  CONNECT_REQUEST_OTPFAILURE = 'Connect Request OTP Failure',
  CONNECT_REQUEST_CANCELLED = 'Connect Request Cancelled',

  // Remote connection events (SDK v1 socket relay, MWP, and WalletConnect).
  // RECEIVED is the funnel entry point; exactly one of ESTABLISHED / REJECTED /
  // FAILED is the terminal outcome, which is what makes connection success rate
  // computable per `transport_type`. REJECTED (user declined) is kept separate
  // from FAILED (wallet/transport error) so user intent is not counted as a
  // reliability failure.
  REMOTE_CONNECTION_REQUEST_RECEIVED = 'Remote Connection Request Received',
  REMOTE_CONNECTION_REQUEST_FAILED = 'Remote Connection Request Failed',
  REMOTE_CONNECTION_REQUEST_REJECTED = 'Remote Connection Request Rejected',
  REMOTE_CONNECTION_ESTABLISHED = 'Remote Connection Established',

  // SDK v1 legacy RPC events (socket relay + deeplink protocol only)
  SDK_LEGACY_RPC_REQUEST_RECEIVED = 'SDK Legacy RPC Request Received',
  SDK_LEGACY_RPC_REQUEST_APPROVED = 'SDK Legacy RPC Request Approved',
  SDK_LEGACY_RPC_REQUEST_REJECTED = 'SDK Legacy RPC Request Rejected',

  // Phishing
  PHISHING_PAGE_DISPLAYED = 'Phishing Page Displayed',
  PROCEED_ANYWAY_CLICKED = 'Proceed Anyway Clicked',

  // Wallet
  WALLET_OPENED = 'Wallet Opened',
  ADDRESS_COPIED = 'Address Copied',
  ADDRESS_LIST_VIEWED = 'Address List Viewed',
  QR_CODE_VIEWED = 'QR Code Viewed',
  TOKEN_ADDED = 'Token Added',
  COLLECTIBLE_ADDED = 'Collectible Added',
  NFT_DETAILS_OPENED = 'NFT Details Opened',
  TOKEN_LIST_ITEM_CLICKED = 'Token List Item Clicked',
  TOKEN_DETAILS_OPENED = 'Token Details Opened',
  TOKEN_DETAILS_CLOSED = 'Token Details Closed',
  TOKEN_DETAILS_SHARED = 'Token Details Shared',
  WATCHLIST_TOKEN_ADDED = 'Token Watchlist Token Added',
  WATCHLIST_TOKEN_REMOVED = 'Token Watchlist Token Removed',
  WATCHLIST_PAGE_VIEWED = 'Token Watchlist Page Viewed',
  UNIFIED_WATCHLIST_PAGE_VIEWED = 'Unified Watchlist Page Viewed',
  UNIFIED_WATCHLIST_FILTER_SELECTED = 'Unified Watchlist Filter Selected',
  TOKEN_DETAILS_CTA_CLICKED = 'Token Details CTA Clicked',
  TOKEN_DETAILS_TAB_VIEWED = 'Token Details Tab Viewed',
  TOKEN_DETAILS_SECURITY_PILL_CLICKED = 'Token Details Security Pill Clicked',
  TOKEN_DETAILS_CONTRACT_SECURITY_OPENED = 'Token Details Contract Security Opened',
  TOKEN_DETAILS_ACTION_CLICKED = 'Token Details Action Clicked',
  /**
   * Token overview advanced chart: zoom, pan, tooltip, timeframe change, chart type
   * toggle, or TradingView link (see `interaction_type` and optional properties).
   */
  CHART_INTERACTED = 'chart_interacted',
  /**
   * Token overview advanced chart: empty state shown (no usable chart data).
   * Triggered when no chart data is available.
   */
  CHART_EMPTY_DISPLAYED = 'chart_empty_displayed',
  /** Token details chart: followed-trader markers in view on load or after a timeframe switch. */
  CHART_SOCIAL_MARKERS_VIEWED = 'Chart Social Markers Viewed',
  /**
   * Token details chart: a followed-trader marker tap, the markers sheet
   * opening, or a trade row tap in it (`interaction_type`).
   */
  CHART_SOCIAL_MARKERS_INTERACTED = 'Chart Social Markers Interacted',
  SECURITY_TRUST_BOTTOM_SHEET_OPENED = 'Security Trust BottomSheet Opened',
  SECURITY_TRUST_BOTTOM_SHEET_ACTION_TAKEN = 'Security Trust BottomSheet Action Taken',
  TOKEN_DETAILS_SECURITY_SECTION_VIEWED = 'token_details_security_section_viewed',
  TOKEN_DETAILS_SECURITY_SECTION_CLICKED = 'token_details_security_section_clicked',
  SECURITY_PAGE_VIEWED = 'security_page_viewed',
  SECURITY_PAGE_CTA_CLICKED = 'security_page_cta_clicked',
  SECURITY_PAGE_DISMISSED = 'security_page_dismissed',
  DEFI_TAB_SELECTED = 'DeFi Tab Selected',
  DEFI_PROTOCOL_DETAILS_OPENED = 'DeFi Protocol Details Opened',
  VIEW_ALL_ASSETS_CLICKED = 'View All Assets Clicked',
  HOME_VIEWED = 'Home Viewed',
  /** TMCU-1950 treatment funding list impression. */
  HOME_FUNDING_SHEET_VIEWED = 'Home Funding Sheet Viewed',
  /** TMCU-1950 funding list option tap (Receive / Buy). */
  HOME_FUNDING_OPTION_CLICKED = 'Home Funding Option Clicked',
  POSITION_SCREEN_VIEWED = 'Position Screen Viewed',

  // Price Alerts
  PRICE_ALERT_CREATION_VIEWED = 'Price Alert Creation Viewed',
  PRICE_ALERT_CREATION_INTERACTION = 'Price Alert Creation Interaction',
  PRICE_ALERT_NOTIFICATION_OPENED = 'Price Alert Notification Opened',

  // Network
  NETWORK_SWITCHED = 'Network Switched',
  RPC_ADDED = 'RPC Added',
  RPC_REMOVED = 'RPC Removed',
  NETWORK_REQUESTED = 'Network Requested',
  NETWORK_REQUEST_REJECTED = 'Network Request Rejected',
  NETWORK_SELECTOR = 'Network Menu Opened',

  // Asset Filter
  ASSET_FILTER_SELECTED = 'Default Asset Filter Selected',
  ASSET_FILTER_CUSTOM_SELECTED = 'Custom Asset Filter Selected',

  // Send transaction
  SEND_TRANSACTION_STARTED = 'Send Transaction Started',
  SEND_TRANSACTION_COMPLETED = 'Send Transaction Completed',

  // Portfolio
  PORTFOLIO_LINK_CLICKED = 'Portfolio Link Clicked',

  // Link redirects
  LINK_CLICKED = 'Link Clicked',

  // Wallet Security
  WALLET_SECURITY_STARTED = 'SRP Backup Selected',
  WALLET_SECURITY_MANUAL_BACKUP_INITIATED = 'Manual Backup Initiated',
  WALLET_SECURITY_PHRASE_REVEALED = 'Phrase Revealed',
  WALLET_SECURITY_PHRASE_CONFIRMED = 'Phrase Confirmed',
  WALLET_SECURITY_SKIP_INITIATED = 'SRP Skip Backup Selected',
  WALLET_SECURITY_SKIP_CONFIRMED = 'SRP Backup Skipped',
  WALLET_SECURITY_SKIP_CANCELED = 'SRP Skip Backup Canceled',
  WALLET_SECURITY_RECOVERY_HINT_SAVED = 'Recovery Hint Saved',
  WALLET_SECURITY_COMPLETED = 'SRP Backup Confirmed',
  WALLET_SECURITY_PROTECT_VIEWED = 'Wallet Security Reminder Viewed',
  WALLET_SECURITY_PROTECT_ENGAGED = 'Wallet Security Reminder Engaged',
  WALLET_SECURITY_PROTECT_DISMISSED = 'Wallet Security Reminder Dismissed',
  SRP_DEFINITION_CLICKED = 'SRP Definition Clicked',

  // Analytics
  ANALYTICS_PREFERENCE_SELECTED = 'Analytics Preference Selected',
  METRICS_OPT_IN = 'Metrics Opt In',
  METRICS_OPT_OUT = 'Metrics Opt Out',
  ANALYTICS_REQUEST_DATA_DELETION = 'Delete MetaMetrics Data Request Submitted',
  EXPERIMENT_VIEWED = 'Experiment Viewed',

  // Onboarding questionnaires (generic; discriminated by question_type)
  ONBOARDING_QUESTION_VIEWED = 'Onboarding Question Viewed',
  ONBOARDING_QUESTION_SUBMITTED = 'Onboarding Question Submitted',

  // Onboarding
  ONBOARDING_WELCOME_MESSAGE_VIEWED = 'Welcome Message Viewed',
  ONBOARDING_WELCOME_SCREEN_ENGAGEMENT = 'Welcome Screen Engagement',
  ONBOARDING_STARTED = 'Onboarding Started',
  ONBOARDING_TOUR_STARTED = 'Onboarding Tour Started',
  ONBOARDING_TOUR_SKIPPED = 'Onboarding Tour Skipped',
  ONBOARDING_TOUR_STEP_COMPLETED = 'Onboarding Tour Step Completed',
  ONBOARDING_TOUR_STEP_REVISITED = 'Onboarding Tour Step Completed',
  ONBOARDING_TOUR_COMPLETED = 'Onboarding Tour Completed',
  ONBOARDING_COMPLETED = 'Onboarding Completed',

  // Wallet Setup
  WALLET_SETUP_STARTED = 'Wallet Setup Started',
  WALLET_IMPORT_STARTED = 'Wallet Import Started',
  WALLET_IMPORT_ATTEMPTED = 'Wallet Import Attempted',
  WALLET_IMPORTED = 'Wallet Imported',
  WALLET_CREATION_ATTEMPTED = 'Wallet Creation Attempted',
  WALLET_CREATED = 'Wallet Created',
  WALLET_SETUP_FAILURE = 'Wallet Setup Failure',
  ONBOARDING_LOADING_TIMED_OUT = 'Onboarding Loading Timed Out',
  WALLET_GOOGLE_IOS_WARNING_VIEWED = 'Wallet Google Ios Warning Viewed',
  WALLET_GOOGLE_IOS_ERROR_VIEWED = 'Wallet Google Ios Error Viewed',
  WALLET_CREATION_ERROR_SCREEN_VIEWED = 'Wallet Creation Error Screen Viewed',
  WALLET_CREATION_ERROR_SCREEN_CTA_CLICKED = 'Wallet Creation Error Screen CTA Clicked',
  WALLET_SETUP_COMPLETED = 'Wallet Setup Completed',
  SOCIAL_LOGIN_COMPLETED = 'Social Login Completed',
  SOCIAL_LOGIN_FAILED = 'Social Login Failed',
  SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED = 'Social Login Auth Browser Dismissed',
  SOCIAL_LOGIN_STATUS_UPDATED = 'Social Login Status Updated',
  SOCIAL_LOGIN_IOS_SUCCESS_VIEWED = 'Social Login iOS Success Viewed',
  SOCIAL_LOGIN_IOS_SUCCESS_CTA_CLICKED = 'Social Login iOS Success CTA Clicked',
  ACCOUNT_ALREADY_EXISTS_PAGE_VIEWED = 'Account Already Exists Page Viewed',
  ACCOUNT_NOT_FOUND_PAGE_VIEWED = 'Account Not Found Page Viewed',
  REHYDRATION_PASSWORD_ATTEMPTED = 'Rehydration Password Attempted',
  REHYDRATION_COMPLETED = 'Rehydration Completed',
  REHYDRATION_PASSWORD_FAILED = 'Rehydration Password Failed',
  SEEDLESS_ONBOARDING_MIGRATION_COMPLETED = 'Seedless Onboarding Migration Completed',
  SEEDLESS_ONBOARDING_MIGRATION_FAILED = 'Seedless Onboarding Migration Failed',
  PASSWORD_OUTDATED_MODAL_VIEWED = 'Password Outdated Modal Viewed',
  PASSWORD_CHANGED = 'Password Changed',
  FORGOT_PASSWORD_CLICKED = 'Forgot Password Clicked',
  USE_DIFFERENT_LOGIN_METHOD_CLICKED = 'Use Different Login Method Clicked',
  RESET_WALLET = 'Reset Wallet',

  // Account
  SWITCHED_ACCOUNT = 'Switched Account',
  ACCOUNT_LIST_VIEWED = 'Account List Viewed',
  MANAGE_ACCOUNTS_VIEWED = 'Manage Accounts Viewed',
  SEARCH_INTERACTED = 'Search Interacted',

  // Browser
  BROWSER_OPENED = 'Browser Opened',
  BROWSER_SEARCH_USED = 'Search Used',
  BROWSER_NEW_TAB = 'New Tab Opened',
  BROWSER_OPEN_ACCOUNT_SWITCH = 'Opened Account Switcher',
  BROWSER_NAVIGATION = 'Browser Menu Navigation Used',
  BROWSER_SHARE_SITE = 'Shared A Site',
  BROWSER_RELOAD = 'Reload Browser',
  BROWSER_ADD_FAVORITES = 'Added Site To Favorites',
  BROWSER_SWITCH_TAB = 'Switched tab within Browser',
  BROWSER_OPENED_FULLSCREEN = 'Opened Fullscreen Browser Mode',
  BROWSER_CLOSED_FULLSCREEN = 'Exited Fullscreen Browser Mode',
  DAPP_VIEWED = 'Dapp Viewed',

  // Security & Privacy Settings
  VIEW_SECURITY_SETTINGS = 'Views Security & Privacy',
  BASIC_FUNCTIONALITY_ENABLED = 'Basic Functionality Enabled',
  BASIC_FUNCTIONALITY_DISABLED = 'Basic Functionality Disabled',
  BASIC_FUNCTIONALITY_MIGRATED = 'Basic Functionality Migrated',

  // Settings
  SETTINGS_VIEWED = 'Settings Viewed',
  SETTINGS_UPDATED = 'Settings Updated',
  CURRENCY_CHANGED = 'Selected Currency Changed',
  SETTINGS_ABOUT = 'About MetaMask',
  NAVIGATION_TAPS_GET_HELP = 'Get Help',
  NAVIGATION_TAPS_SEND_FEEDBACK = 'Send Feedback',
  NAVIGATION_TAPS_LOGOUT = 'Logout',

  // Reveal SRP
  REVEAL_SRP_CTA = 'Clicks Reveal Secret Recovery Phrase',
  REVEAL_SRP_SCREEN = 'Views Reveal Secret Recovery Phrase',
  GO_BACK_SRP_SCREEN = 'Clicked Back on Reveal SRP Password Page',
  CANCEL_REVEAL_SRP_CTA = 'Clicks Cancel on Reveal Secret Recovery Phrase Page',
  NEXT_REVEAL_SRP_CTA = 'Clicks Next on Reveal Secret Recovery Phrase',
  VIEW_SRP = 'Views SRP',
  SRP_DISMISS_HOLD_TO_REVEAL_DIALOG = 'Closes Hold To Reveal SRP',
  VIEW_SRP_QR = 'Views SRP QR code',
  COPY_SRP = 'Copies SRP to clipboard',
  SRP_DONE_CTA = 'Clicks Done with SRP',
  REVEAL_SRP_INITIATED = 'Reveal SRP Initiated',
  REVEAL_SRP_CANCELLED = 'Reveal SRP Cancelled',
  REVEAL_SRP_COMPLETED = 'Reveal SRP Completed',

  // Reveal Private Key
  REVEAL_PRIVATE_KEY_INITIATED = 'Reveal Private Key Initiated',
  REVEAL_PRIVATE_KEY_CANCELLED = 'Reveal Private Key Cancelled',
  REVEAL_PRIVATE_KEY_COMPLETED = 'Reveal Private Key Completed',

  // Key Management
  ANDROID_HARDWARE_KEYSTORE = 'Android Hardware Keystore',

  // Common Hardware Wallet
  ADD_HARDWARE_WALLET = 'Add Hardware Wallet Clicked',
  CONNECT_HARDWARE_WALLET = 'Connect Hardware Wallet Clicked',
  HARDWARE_WALLET_FOUND = 'Connect Hardware Wallet Device Found',
  HARDWARE_WALLET_CONTINUE_CONNECTION = 'Connect Hardware Wallet Continue Button Clicked',
  HARDWARE_WALLET_PERMISSION_REQUEST = 'Hardware Wallet Permission Request Clicked',
  HARDWARE_WALLET_ACCOUNT_SELECTOR_OPEN = 'Connect Hardware Wallet Account Selector Viewed',
  HARDWARE_WALLET_MARKETING = 'Hardware Wallet Marketing Button Clicked',
  HARDWARE_WALLET_CONNECT_INSTRUCTIONS = 'Connect Hardware Wallet Instructions Viewed',
  HARDWARE_WALLET_CONNECTION_RETRY = 'Hardware Wallet Connection Error Retry Button Clicked',
  HARDWARE_WALLET_ADD_ACCOUNT = 'Hardware Wallet Account Connected',
  HARDWARE_WALLET_FORGOTTEN = 'Hardware Wallet Forgotten',
  HARDWARE_WALLET_ERROR = 'Hardware Wallet Connection Failed',
  HARDWARE_WALLET_RECOVERY_MODAL_VIEWED = 'Hardware Wallet Recovery Modal Viewed',
  HARDWARE_WALLET_RECOVERY_CTA_CLICKED = 'Hardware Wallet Recovery CTA Clicked',
  HARDWARE_WALLET_RECOVERY_SUCCESS_MODAL_VIEWED = 'Hardware Wallet Recovery Success Modal Viewed',

  // Tokens
  TOKEN_DETECTED = 'Token Detected',
  TOKEN_IMPORT_CLICKED = 'Token Import Clicked',
  TOKEN_IMPORT_CANCELED = 'Token Import Canceled',
  TOKENS_HIDDEN = 'Tokens Hidden',
  TOKEN_LIST_FILTERING_INTERACTED = 'Token List Filtering Interacted',
  EXTERNAL_LINK_CLICKED = 'External Link Clicked',

  // On Ramp
  RAMP_REGION_SELECTED = 'Ramp Region Selected',
  ONRAMP_GET_STARTED_CLICKED = 'On-ramp Get Started Clicked',
  ONRAMP_PAYMENT_METHOD_SELECTED = 'On-ramp Payment Method Selected',
  ONRAMP_CONTINUE_TO_AMOUNT_CLICKED = 'On-ramp Continue To Amount Clicked',
  ONRAMP_QUOTES_REQUESTED = 'On-ramp Quotes Requested',
  ONRAMP_CANCELED = 'On-ramp Canceled',
  ONRAMP_QUOTES_RECEIVED = 'On-ramp Quotes Received',
  ONRAMP_QUOTES_EXPANDED = 'On-ramp Quotes Expanded',
  ONRAMP_PROVIDER_SELECTED = 'On-ramp Provider Selected',
  ONRAMP_PROVIDER_DETAILS_VIEWED = 'On-ramp Provider Details Viewed',
  ONRAMP_DIRECT_PROVIDER_CLICKED = 'On-ramp Provider Custom Action Clicked',
  ONRAMP_PURCHASE_SUBMITTED = 'On-ramp Purchase Submitted',
  ONRAMP_PURCHASE_COMPLETED = 'On-ramp Purchase Completed',
  ONRAMP_PURCHASE_FAILED = 'On-ramp Purchase Failed',
  ONRAMP_PURCHASE_CANCELLED = 'On-ramp Purchase Cancelled',
  ONRAMP_PURCHASE_DETAILS_VIEWED = 'On-ramp Purchase Details Viewed',
  ONRAMP_EXTERNAL_LINK_CLICKED = 'On-ramp External Link Clicked',
  ONRAMP_QUOTE_ERROR = 'On-ramp Quote Error',
  ONRAMP_ERROR = 'On-ramp Error',
  ONRAMP_SETTINGS_CLICKED = 'On-ramp Settings Clicked',
  RAMP_REGION_RESET = 'Ramp Region Reset',

  // Off Ramp
  OFFRAMP_GET_STARTED_CLICKED = 'Off-ramp Get Started Clicked',
  OFFRAMP_PAYMENT_METHOD_SELECTED = 'Off-ramp Payment Method Selected',
  OFFRAMP_CONTINUE_TO_AMOUNT_CLICKED = 'Off-ramp Continue To Amount Clicked',
  OFFRAMP_QUOTES_REQUESTED = 'Off-ramp Quotes Requested',
  OFFRAMP_CANCELED = 'Off-ramp Canceled',
  OFFRAMP_QUOTES_RECEIVED = 'Off-ramp Quotes Received',
  OFFRAMP_QUOTES_EXPANDED = 'Off-ramp Quotes Expanded',
  OFFRAMP_PROVIDER_SELECTED = 'Off-ramp Provider Selected',
  OFFRAMP_PROVIDER_DETAILS_VIEWED = 'Off-ramp Provider Details Viewed',
  OFFRAMP_DIRECT_PROVIDER_CLICKED = 'Off-ramp Provider Custom Action Clicked',
  OFFRAMP_PURCHASE_SUBMITTED = 'Off-ramp Purchase Submitted',
  OFFRAMP_PURCHASE_COMPLETED = 'Off-ramp Purchase Completed',
  OFFRAMP_PURCHASE_FAILED = 'Off-ramp Purchase Failed',
  OFFRAMP_PURCHASE_CANCELLED = 'Off-ramp Purchase Cancelled',
  OFFRAMP_PURCHASE_DETAILS_VIEWED = 'Off-ramp Purchase Details Viewed',
  OFFRAMP_QUOTE_ERROR = 'Off-ramp Quote Error',
  OFFRAMP_ERROR = 'Off-ramp Error',
  OFFRAMP_SEND_CRYPTO_PROMPT_VIEWED = 'Off-ramp Send Crypto Prompt Viewed',
  OFFRAMP_SEND_TRANSACTION_INVOKED = 'Off-ramp Send Transaction Invoked',
  OFFRAMP_SEND_TRANSACTION_CONFIRMED = 'Off-ramp Send Transaction Confirmed',
  OFFRAMP_SEND_TRANSACTION_REJECTED = 'Off-ramp Send Transaction Rejected',

  // Deposit
  RAMP_PAYMENT_METHOD_CLICKED = 'Ramp Payment Method Clicked',
  RAMPS_BUTTON_CLICKED = 'Ramps Button Clicked',
  RAMPS_DEPOSIT_CASH_BUTTON_CLICKED = 'Ramps Deposit Cash Button Clicked',
  RAMPS_PAYMENT_METHOD_SELECTED = 'Ramps Payment Method Selected',
  RAMPS_TOKEN_SELECTOR_CLICKED = 'Ramps Token Selector Clicked',
  RAMPS_TOKEN_SELECTED = 'Ramps Token Selected',
  RAMPS_REGION_SELECTED = 'Ramps Region Selected',
  RAMPS_ORDER_PROPOSED = 'Ramps Order Proposed',
  RAMPS_ORDER_SELECTED = 'Ramps Order Selected',
  RAMPS_ORDER_FAILED = 'Ramps Order Failed',
  RAMPS_EMAIL_SUBMITTED = 'Ramps Email Submitted',
  RAMPS_OTP_CONFIRMED = 'Ramps OTP Confirmed',
  RAMPS_OTP_FAILED = 'Ramps OTP Failed',
  RAMPS_OTP_RESENT = 'Ramps OTP Resent',
  RAMPS_KYC_STARTED = 'Ramps KYC Started',
  RAMPS_BASIC_INFO_ENTERED = 'Ramps Basic Info Entered',
  RAMPS_ADDRESS_ENTERED = 'Ramps Address Entered',
  RAMPS_TRANSACTION_CONFIRMED = 'Ramps Transaction Confirmed',
  RAMPS_TRANSACTION_COMPLETED = 'Ramps Transaction Completed',
  RAMPS_TRANSACTION_FAILED = 'Ramps Transaction Failed',
  RAMPS_KYC_APPLICATION_FAILED = 'Ramps KYC Application Failed',
  RAMPS_KYC_APPLICATION_APPROVED = 'Ramps KYC Application Approved',
  RAMPS_PAYMENT_METHOD_ADDED = 'Ramps Payment Method Added',
  RAMPS_USER_DETAILS_FETCHED = 'Ramps User Details Fetched',

  // Unified Buy v2
  RAMPS_SCREEN_VIEWED = 'Ramps Screen Viewed',
  RAMPS_BACK_BUTTON_CLICKED = 'Ramps Back Button Clicked',
  RAMPS_NETWORK_FILTER_CLICKED = 'Ramps Network Filter Clicked',
  RAMPS_TOKEN_SEARCHED = 'Ramps Token Searched',
  RAMPS_SETTINGS_CLICKED = 'Ramps Settings Clicked',
  RAMPS_SETTING_OPTION_CLICKED = 'Ramps Setting Option Clicked',
  RAMPS_PAYMENT_METHOD_SELECTOR_CLICKED = 'Ramps Payment Method Selector Clicked',
  RAMPS_QUICK_AMOUNT_CLICKED = 'Ramps Quick Amount Clicked',
  RAMPS_CHANGE_PROVIDER_BUTTON_CLICKED = 'Ramps Change Provider Button Clicked',
  RAMPS_CHANGE_TOKEN_BUTTON_CLICKED = 'Ramps Change Token Button Clicked',
  RAMPS_PROVIDER_SELECTED = 'Ramps Provider Selected',
  RAMPS_CONTINUE_BUTTON_CLICKED = 'Ramps Continue Button Clicked',
  RAMPS_TERMS_CONSENT_CLICKED = 'Ramps Terms Consent Clicked',
  RAMPS_EXTERNAL_LINK_CLICKED = 'Ramps External Link Clicked',
  RAMPS_CLOSE_BUTTON_CLICKED = 'Ramps Close Button Clicked',
  RAMPS_QUOTE_ERROR = 'Ramps Quote Error',
  RAMPS_QUOTE_ERROR_TOOLTIP_CLICKED = 'Ramps Quote Error Tooltip Clicked',
  RAMPS_UNSUPPORTED_TOKEN_TOOLTIP_CLICKED = 'Ramps Unsupported Token Tooltip Clicked',
  RAMPS_INFO_TOOLTIP_CLICKED = 'Ramps Info Tooltip Clicked',
  RAMPS_TOAST_BUTTON_CLICKED = 'Ramps Toast Button Clicked',
  RAMPS_CHECKOUT_OPENED = 'Ramps Checkout Opened',
  RAMPS_CHECKOUT_URL_CHANGED = 'Ramps Checkout URL Changed',
  RAMPS_CHECKOUT_LOAD_COMPLETED = 'Ramps Checkout Load Completed',
  RAMPS_CHECKOUT_HTTP_ERROR_RECEIVED = 'Ramps Checkout HTTP Error Received',
  RAMPS_CHECKOUT_PROVIDER_EVENT_RECEIVED = 'Ramps Checkout Provider Event Received',
  RAMPS_CHECKOUT_FALLBACK_OPENED = 'Ramps Checkout Fallback Opened',
  RAMPS_CHECKOUT_CALLBACK_DETECTED = 'Ramps Checkout Callback Detected',
  RAMPS_CHECKOUT_CLOSED = 'Ramps Checkout Closed',

  NETWORK_USAGE_NOTICE_TOAST_VIEWED = 'Network Usage Notice Toast Viewed',
  NETWORK_USAGE_NOTICE_TOAST_INTERACTED = 'Network Usage Notice Toast Interacted',

  ACCOUNTS = 'Accounts',
  DAPP_VIEW = 'Dapp View',
  NAVIGATION_DRAWER = 'Navigation Drawer',
  ONBOARDING = 'Onboarding',
  SETTINGS = 'Settings',
  TRANSACTIONS = 'Transactions',
  WALLET_VIEW = 'Wallet View',
  RECEIVE_OPTIONS = 'Receive Options',
  SEND_FLOW = 'Send Flow',
  SEND = 'Send',
  DAPP_INTERACTIONS = 'Dapp Interactions',
  NOTICE_UPDATE_DISPLAYED = 'Notice Update Displayed',

  // Send Flow
  SEND_ASSET_SELECTED = 'Send Asset Selected',
  SEND_STARTED = 'Send Started',
  SEND_AMOUNT_SELECTED = 'Send Amount Selected',
  SEND_RECIPIENT_SELECTED = 'Send Recipient Selected',
  SEND_EXIT = 'Send Flow Exited',
  SEND_FAILED = 'Send Failed',

  // Swaps
  SWAPS_OPENED = 'Swaps Opened',
  SWAP_TRACKING_FAILED = 'Swap Tracking Failed',
  QUOTES_REQUESTED = 'Quotes Requested',
  QUOTES_RECEIVED = 'Quotes Received',
  QUOTES_REQUEST_CANCELLED = 'Quotes Request Cancelled',
  ALL_AVAILABLE_QUOTES_OPENED = 'All Available Quotes Opened',
  SWAP_STARTED = 'Swap Started',
  SWAP_COMPLETED = 'Swap Completed',
  SWAP_FAILED = 'Swap Failed',
  QUOTES_TIMED_OUT = 'Quotes Timed Out',
  NO_QUOTES_AVAILABLE = 'No Quotes Available',
  GAS_FEES_CHANGED = 'Gas Fees Changed',
  EDIT_SPEND_LIMIT_OPENED = 'Edit Spend Limit Opened',
  TOKEN_IMPORTED = 'Custom Token Imported',

  // Limit/Recurring Swaps
  ADVANCED_ORDER_PAGE_VIEWED = 'Advanced Order Page Viewed',
  ADVANCED_ORDER_ASSET_SEARCH_EMPTY_RESULTS = 'Advanced Order Asset Search Empty Results Displayed',
  ADVANCED_ORDER_SUBMITTED = 'Advanced Order Submitted',
  ADVANCED_ORDER_COMPLETED = 'Advanced Order Completed',
  ADVANCED_ORDER_FAILED = 'Advanced Order Failed',

  // Bridge
  BRIDGE_LINK_CLICKED = 'Bridge Linked Clicked',
  SWAP_PAGE_VIEWED = 'Unified SwapBridge Page Viewed',
  SWAPBRIDGE_STATUS_MODAL_VIEWED = 'Unified SwapBridge Status Modal Viewed',
  SWAPBRIDGE_STATUS_MODAL_DISMISSED = 'Unified SwapBridge Status Modal Dismissed',
  SWAPBRIDGE_STATUS_MODAL_BUTTON_CLICKED = 'Unified SwapBridge Status Modal Button Clicked',
  /** Unified funnel: Predict / Perps / Swaps screen views (alongside legacy events). */
  ASSET_VIEWED = 'Asset Viewed',

  // Earn
  EARN_LEARN_MORE_CLICKED = 'Earn Learn More Clicked',
  EARN_DEPOSIT_REVIEW_CANCEL_CLICKED = 'Earn Deposit Review Cancel Clicked',
  EARN_DEPOSIT_REVIEW_CONFIRM_CLICKED = 'Earn Deposit Review Confirm Clicked',
  EARN_ACTION_BUTTON_CLICKED = 'Earn Action button clicked',
  EARN_INPUT_OPENED = 'Earn input opened',
  EARN_INPUT_BACK_BUTTON_CLICKED = 'Earn Input Back Button Clicked',
  EARN_INPUT_VALUE_CHANGED = 'Input value changed',
  EARN_REVIEW_BUTTON_CLICKED = 'Earn Review button clicked',
  EARN_CONFIRMATION_PAGE_VIEWED = 'Earn confirmation page viewed',
  EARN_ACTION_SUBMITTED = 'Earn Action submitted',
  EARN_TRANSACTION_INITIATED = 'Earn Transaction Initiated',
  EARN_TRANSACTION_APPROVED = 'Earn Transaction Approved',
  EARN_TRANSACTION_REJECTED = 'Earn Transaction Rejected',
  EARN_TRANSACTION_SUBMITTED = 'Earn Transaction Submitted',
  EARN_TRANSACTION_CONFIRMED = 'Earn Transaction Confirmed',
  EARN_TRANSACTION_FAILED = 'Earn Transaction Failed',
  EARN_TRANSACTION_DROPPED = 'Earn Transaction Dropped',
  EARN_WITHDRAWAL_REVIEW_CANCEL_CLICKED = 'Earn Withdrawal Review Cancel Clicked',
  EARN_LENDING_FAQ_LINK_OPENED = 'Earn Lending FAQ Link Opened',
  EARN_INPUT_INSUFFICIENT_BALANCE = 'Earn Input Insufficient Balance',
  EARN_INPUT_CURRENCY_SWITCH_CLICKED = 'Earn Input Currency Switch Clicked',
  EARN_LENDING_DEPOSIT_MORE_BUTTON_CLICKED = 'Earn Lending Deposit More Button Clicked',
  EARN_LENDING_WITHDRAW_BUTTON_CLICKED = 'Earn Lending Withdraw Button Clicked',
  EARN_LENDING_WITHDRAW_CONFIRMATION_BACK_CLICKED = 'Earn Lending Withdraw Confirmation Back Clicked',
  // Earn Module
  EARN_MODULE_SURFACE_VIEWED = 'Earn Module Surface Viewed',
  EARN_MODULE_SURFACE_CLICKED = 'Earn Module Surface Clicked',
  EARN_MODULE_BUTTON_CLICKED = 'Earn Module Button Clicked',

  // Stake
  STAKE_BUTTON_CLICKED = 'Stake Button Clicked',
  REVIEW_STAKE_BUTTON_CLICKED = 'Review Stake Button Clicked',
  REVIEW_UNSTAKE_BUTTON_CLICKED = 'Review Unstake Button Clicked',
  STAKE_INPUT_QUICK_AMOUNT_CLICKED = 'Stake Input Quick Amount Clicked',
  UNSTAKE_INPUT_QUICK_AMOUNT_CLICKED = 'Unstake Input Quick Amount Clicked',
  STAKE_WITHDRAW_BUTTON_CLICKED = 'Stake Withdraw Button Clicked',
  STAKE_CLAIM_BUTTON_CLICKED = 'Stake Claim Button Clicked',
  STAKE_LEARN_MORE_CLICKED = 'Stake Learn More Clicked',
  STAKE_CANCEL_CLICKED = 'Stake Cancel Clicked',
  STAKE_CONFIRMATION_BACK_CLICKED = 'Stake Confirmation Back Clicked',
  STAKE_TRANSACTION_INITIATED = 'Stake Transaction Initiated',
  STAKE_TRANSACTION_APPROVED = 'Stake Transaction Approved',
  STAKE_TRANSACTION_REJECTED = 'Stake Transaction Rejected',
  STAKE_TRANSACTION_FAILED = 'Stake Transaction Failed',
  STAKE_TRANSACTION_SUBMITTED = 'Stake Transaction Submitted',
  STAKE_TRANSACTION_CONFIRMED = 'Stake Transaction Confirmed',
  STAKE_GAS_COST_IMPACT_WARNING_TRIGGERED = 'Stake Gas Cost Impact Warning Triggered',
  STAKE_GAS_COST_IMPACT_CANCEL_CLICKED = 'Stake Gas Cost Impact Cancel Clicked',
  STAKE_GAS_COST_IMPACT_PROCEEDED_CLICKED = 'Stake Gas Cost Impact Proceeded Clicked',
  UNSTAKE_INPUT_CURRENCY_SWITCH_CLICKED = 'Unstake Input Currency Switch Clicked',
  UNSTAKE_CANCEL_CLICKED = 'Unstake Cancel Clicked',
  UNSTAKE_TRANSACTION_INITIATED = 'Unstake Transaction Initiated',
  UNSTAKE_CONFIRMATION_BACK_CLICKED = 'Unstake Confirmation Back Clicked',
  UNSTAKE_TRANSACTION_APPROVED = 'Unstake Transaction Approved',
  UNSTAKE_TRANSACTION_REJECTED = 'Unstake Transaction Rejected',
  UNSTAKE_TRANSACTION_FAILED = 'Unstake Transaction Failed',
  UNSTAKE_TRANSACTION_CONFIRMED = 'Unstake Transaction Confirmed',
  UNSTAKE_TRANSACTION_SUBMITTED = 'Unstake Transaction Submitted',
  VISITED_ETH_OVERVIEW_WITH_STAKED_POSITIONS = 'Visited ETH Overview with Staked Positions',
  EARN_TOKEN_LIST_ITEM_CLICKED = 'Earn Token List Item Clicked',

  // Force Upgrade | Automatic Security Checks
  FORCE_UPGRADE_UPDATE_NEEDED_PROMPT_VIEWED = 'Force Upgrade Update Needed Prompt Viewed',
  FORCE_UPGRADE_UPDATE_TO_THE_LATEST_VERSION_CLICKED = 'Force Upgrade Clicked Update to Latest Version',
  FORCE_UPGRADE_REMIND_ME_LATER_CLICKED = 'Force Upgrade Clicked Remind Me Later',
  AUTOMATIC_SECURITY_CHECKS_PROMPT_VIEWED = 'Automatic Security Checks Prompt Viewed',
  AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_PROMPT = 'Automatic Security Checks Enabled From Prompt',
  AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_PROMPT = 'Automatic Security Checks Disabled From Prompt',
  AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_SETTINGS = 'Automatic Security Checks Enabled From Settings',
  AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_SETTINGS = 'Automatic Security Checks Disabled From Settings',

  // Screenshots Deterrent
  SCREENSHOT_WARNING = 'Screenshot Warning Displayed',
  SCREENSHOT_LEARN_MORE = 'Clicked Screenshot Warning Learn More',
  SCREENSHOT_OK = 'Clicked Screenshot Warning OK',
  SRP_SCREENSHOT_ATTEMPTED = 'SRP Screenshot Attempted',

  //Terms of Use
  USER_TERMS_SHOWN = 'Terms of Use Shown',
  USER_TERMS_ACCEPTED = 'Terms of Use Accepted',
  // Reveal SRP Quiz
  SRP_REVEAL_QUIZ_PROMPT_SEEN = 'SRP reveal quiz prompt seen',
  SRP_REVEAL_START_CTA_SELECTED = 'SRP reveal get started CTA selected',
  SRP_REVEAL_FIRST_QUESTION_SEEN = 'SRP reveal first question seen',
  SRP_REVEAL_FIRST_QUESTION_WRONG_ANSWER = 'SRP reveal first question answered incorrectly',
  SRP_REVEAL_FIRST_QUESTION_RIGHT_ASNWER = 'SRP reveal first question answered correctly',
  SRP_REVEAL_SECOND_QUESTION_SEEN = 'SRP reveal second question seen',
  SRP_REVEAL_SECOND_QUESTION_WRONG_ANSWER = 'SRP reveal second question answered incorrectly',
  SRP_REVEAL_SECOND_QUESTION_RIGHT_ASNWER = 'SRP reveal second question answered correctly',

  OPEN_DAPP_PERMISSIONS = 'Viewed dapp permissions',
  CHANGE_DAPP_PERMISSIONS = 'Changed dapp permissions',

  // Vault Corruption
  VAULT_CORRUPTION_DETECTED = 'Vault Corruption Detected',
  VAULT_CORRUPTION_RESTORE_WALLET_SCREEN_VIEWED = 'Vault Corruption Restore Wallet Screen Viewed',
  VAULT_CORRUPTION_RESTORE_WALLET_BUTTON_PRESSED = 'Vault Corruption Restore Wallet Button Pressed',
  VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_SCREEN_VIEWED = 'Vault Corruption Wallet Successfully Restored Screen Viewed',
  VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_CONTINUE_BUTTON_PRESSED = 'Vault Corruption Wallet Successfully Restored Continue To Wallet Button Pressed',
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_SCREEN_VIEWED = 'Vault Corruption Wallet Reset Needed Screen Viewed',
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_TRY_AGAIN_BUTTON_PRESSED = 'Vault Corruption Wallet Reset Needed Try Again Button Pressed',
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_CREATE_NEW_WALLET_BUTTON_PRESSED = 'Vault Corruption Wallet Reset Needed Create A New Wallet Button Pressed',

  // Login screen
  LOGIN_SCREEN_VIEWED = 'Login Screen Viewed',
  APP_UNLOCKED = 'App Unlocked',

  // Reset Wallet Confirmed Modal
  RESET_WALLET_CONFIRMED = 'Reset Wallet Confirmed',

  // Tab Bar Actions
  ACTIONS_BUTTON_CLICKED = 'Global Actions Button Clicked',
  RECEIVE_BUTTON_CLICKED = 'Receive Button Clicked',
  SWAP_BUTTON_CLICKED = 'Unified SwapBridge Button Clicked',
  SEND_BUTTON_CLICKED = 'Send Button Clicked',
  ACTION_BUTTON_CLICKED = 'Action Button Clicked',
  EARN_BUTTON_CLICKED = 'Earn Button Clicked',

  // Notifications Settings
  NOTIFICATIONS_SETTINGS_UPDATED = 'Notifications Settings Updated',

  // Edit account name
  ACCOUNT_RENAMED = 'Account Renamed',

  // Remove an account
  ACCOUNT_REMOVED = 'Account removed',
  ACCOUNT_REMOVE_FAILED = 'Account remove failed',
  // Account added
  ACCOUNT_ADDED = 'Account Added',
  // Multi SRP
  IMPORT_SECRET_RECOVERY_PHRASE_CLICKED = 'Import Secret Recovery Phrase Clicked',
  IMPORT_SECRET_RECOVERY_PHRASE_COMPLETED = 'Import Secret Recovery Phrase Completed',
  CREATE_SECRET_RECOVERY_PHRASE_CLICKED = 'Create Secret Recovery Phrase Clicked',
  CREATE_SECRET_RECOVERY_PHRASE_COMPLETED = 'Create Secret Recovery Phrase Completed',
  CREATE_SECRET_RECOVERY_PHRASE_FAILED = 'Create Secret Recovery Phrase Failed',
  SECRET_RECOVERY_PHRASE_PICKER_CLICKED = 'Secret Recovery Phrase Picker Clicked',

  // Notifications
  ALL_NOTIFICATIONS = 'All Notifications',
  WALLET_NOTIFICATIONS = 'Wallet Notifications',
  ANNOUCEMENTS_NOTIFICATIONS = 'Annoucements Notifications',
  NOTIFICATIONS_MENU_OPENED = 'InApp Notifications Menu Opened',
  NOTIFICATION_CLICKED = 'InApp Notification Clicked',
  NOTIFICATIONS_MARKED_ALL_AS_READ = 'InApp Notifications Marked All as Read',
  NOTIFICATION_DETAIL_ITEM_CLICKED = 'InApp Notification Detail Item Clicked',

  // Push Notifications
  PUSH_NOTIFICATION_PRE_PROMPT_VIEWED = 'Push Notification Pre-prompt Viewed',
  PUSH_NOTIFICATION_PRE_PROMPT_BUTTON_CLICKED = 'Push Notification Pre-prompt Button Clicked',
  OS_PUSH_NOTIFICATION_BUTTON_CLICKED = 'OS Push Notification Button Clicked',
  PUSH_NOTIFICATION_CLICKED = 'Push Notification Clicked',
  PUSH_NOTIFICATIONS_DISABLED = 'Push Notifications Disabled',

  // Smart transactions
  SMART_TRANSACTION_OPT_IN = 'Smart Transaction Opt In',

  // Dismiss smart account upgrade suggestion
  DISMISS_SMART_ACCOUNT_SUGGESTION_ENABLED = 'Dismiss smart account suggestion enabled',

  // Simulations
  INCOMPLETE_ASSET_DISPLAYED = 'Incomplete Asset Displayed',

  LOGIN_DOWNLOAD_LOGS = 'Download State Logs Button Clicked',

  // Backup and sync
  ACCOUNTS_SYNC_ADDED = 'Accounts Sync Added',
  ACCOUNTS_SYNC_NAME_UPDATED = 'Accounts Sync Name Updated',
  ACCOUNTS_SYNC_ERRONEOUS_SITUATION = 'Accounts Sync Erroneous Situation',
  PROFILE_ACTIVITY_UPDATED = 'Profile Activity Updated',
  // Profile metrics (proof of ownership)
  PROFILE_METRICS_SYNC_QUEUE_PROCESSED = 'Profile Metrics Sync Queue Processed',
  PROFILE_METRICS_PROOF_RECONCILIATION_COMPLETED = 'Profile Metrics Proof Reconciliation Completed',
  // network
  MULTI_RPC_MIGRATION_MODAL_ACCEPTED = 'multi_rpc_migration_modal_accepted',

  // Connection
  CONNECTION_DROPPED = 'Connection dropped',
  CONNECTION_RESTORED = 'Connection restored',

  // Tooltip
  TOOLTIP_OPENED = 'Tooltip Opened',

  // RPC Failover
  RPC_SERVICE_UNAVAILABLE = 'RPC Service Unavailable',
  RPC_SERVICE_DEGRADED = 'RPC Service Degraded',

  // NETWORK CONNECTION BANNER
  NETWORK_CONNECTION_BANNER_SHOWN = 'Network Connection Banner Shown',
  NETWORK_CONNECTION_BANNER_HIDDEN = 'Network Connection Banner Hidden',
  NETWORK_CONNECTION_BANNER_UPDATE_RPC_CLICKED = 'Network Connection Banner Update RPC Clicked',
  NETWORK_CONNECTION_BANNER_SWITCH_TO_METAMASK_DEFAULT_RPC_CLICKED = 'Network Connection Banner Switch To MetaMask Default RPC Clicked',
  NetworkConnectionBannerRpcUpdated = 'Network Connection Banner RPC Updated',

  // Deep Link Analytics - Consolidated Event
  DEEP_LINK_USED = 'Deep Link Used',

  // What's New Link Clicked
  WHATS_NEW_LINK_CLICKED = "What's New Link Clicked",

  // Perps Trading
  // Perps Events - Consolidated
  PERPS_WITHDRAWAL_TRANSACTION = 'Perp Withdrawal Transaction',
  PERPS_TRADE_TRANSACTION = 'Perp Trade Transaction',
  PERPS_POSITION_CLOSE_TRANSACTION = 'Perp Position Close Transaction',
  PERPS_MARGIN_ADJUSTMENT_TRANSACTION = 'Perp Margin Adjustment Transaction',
  PERPS_ORDER_CANCEL_TRANSACTION = 'Perp Order Cancel Transaction',
  PERPS_SCREEN_VIEWED = 'Perp Screen Viewed',
  PERPS_UI_INTERACTION = 'Perp UI Interaction',
  PERPS_CHART_INDICATOR_INTERACTED = 'Perp Chart Indicator Interacted',
  PERPS_RISK_MANAGEMENT = 'Perp Risk Management',
  PERPS_ERROR = 'Perp Error',
  PERPS_ACCOUNT_SETUP = 'Perp Account Setup',
  // controller contract additions (PerpsAnalyticsEvent)
  PERPS_TRANSACTION_CONSIDERED = 'Perp Transaction Considered',
  PERPS_TRADE_QUOTE_RECEIVED = 'Perp Trade Quote Received',
  PERPS_SEARCH_QUERY = 'Perp Search Query',
  PERPS_SEARCH_RESULT_TAPPED = 'Perp Search Result Tapped',
  PERPS_SEARCH_ABANDONED = 'Perp Search Abandoned',

  // Card
  CARD_BUTTON_VIEWED = 'Card Button Viewed',
  CARD_HOME_CLICKED = 'Card Home Clicked',
  CARD_HOME_VIEWED = 'Card Home Viewed',
  CARD_HOME_ERROR = 'Card Home Error',
  CARD_ADD_FUNDS_CLICKED = 'Card Add Funds Clicked',
  CARD_ADD_FUNDS_SWAPS_CLICKED = 'Card Add Funds Swaps Clicked',
  CARD_ADD_FUNDS_DEPOSIT_CLICKED = 'Card Add Funds Deposit Clicked',
  CARD_VIEWED = 'Card Viewed',
  CARD_BUTTON_CLICKED = 'Card Button Clicked',
  CARD_PASSWORD_RESET_COMPLETED = 'Card Password Reset Completed',
  CARD_DELEGATION_PROCESS_STARTED = 'Card Delegation Process Started',
  CARD_DELEGATION_PROCESS_COMPLETED = 'Card Delegation Process Completed',
  CARD_DELEGATION_PROCESS_FAILED = 'Card Delegation Process Failed',
  CARD_DELEGATION_PROCESS_USER_CANCELED = 'Card Delegation Process User Canceled',
  CARD_SIWE_AUTH_STARTED = 'Card SIWE Auth Started',
  CARD_SIWE_AUTH_COMPLETED = 'Card SIWE Auth Completed',
  CARD_SIWE_AUTH_FAILED = 'Card SIWE Auth Failed',
  CARD_SIGN_IN_RESOLVED = 'Card Sign In Resolved',
  CARD_FUNDING_PROCESS_STARTED = 'Card Funding Process Started',
  CARD_FUNDING_PROCESS_COMPLETED = 'Card Funding Process Completed',
  CARD_FUNDING_PROCESS_FAILED = 'Card Funding Process Failed',
  CARD_FUNDING_PROCESS_USER_CANCELED = 'Card Funding Process User Canceled',
  CARD_MONEY_ACCOUNT_LINKING_STARTED = 'Card Money Account Linking Started',
  CARD_MONEY_ACCOUNT_LINKING_COMPLETED = 'Card Money Account Linking Completed',
  CARD_MONEY_ACCOUNT_LINKING_FAILED = 'Card Money Account Linking Failed',
  CARD_PUSH_PROVISIONING_STARTED = 'Card Push Provisioning Started',
  CARD_PUSH_PROVISIONING_COMPLETED = 'Card Push Provisioning Completed',
  CARD_PUSH_PROVISIONING_FAILED = 'Card Push Provisioning Failed',
  CARD_PUSH_PROVISIONING_CANCELED = 'Card Push Provisioning Canceled',
  CARD_METAL_CHECKOUT_VIEWED = 'Card Metal Checkout Viewed',
  CARD_METAL_CHECKOUT_STARTED = 'Card Metal Checkout Started',
  CARD_METAL_CHECKOUT_COMPLETED = 'Card Metal Checkout Completed',
  CARD_METAL_CHECKOUT_FAILED = 'Card Metal Checkout Failed',
  CARD_METAL_CHECKOUT_USER_CANCELED = 'Card Metal Checkout User Canceled',
  CARD_TRANSACTION_HISTORY_OPENED = 'Card Transaction History Opened',
  CARD_TRANSACTION_DETAILS_OPENED = 'Card Transaction Details Opened',
  CARD_TRANSACTION_REPORT_STARTED = 'Card Transaction Report Started',
  CARD_REDEEM_PROCESS_STARTED = 'Card Redeem Process Started',
  CARD_REDEEM_PROCESS_COMPLETED = 'Card Redeem Process Completed',
  CARD_REDEEM_PROCESS_FAILED = 'Card Redeem Process Failed',
  CARD_LINK_SEEDED = 'Card Link Seeded',
  CARD_LINK_MISSED_AT_LOGIN = 'Card Link Missed At Login',
  // Rewards
  REWARDS_ACCOUNT_LINKING_STARTED = 'Rewards Account Linking Started',
  REWARDS_ACCOUNT_LINKING_COMPLETED = 'Rewards Account Linking Completed',
  REWARDS_ACCOUNT_LINKING_FAILED = 'Rewards Account Linking Failed',
  REWARDS_ACTIVE_BOOST_CLICKED = 'Rewards Active Boost Clicked',
  REWARDS_BENEFIT_BUTTON_CLICKED = 'Rewards Benefit Button Clicked',
  REWARDS_BENEFIT_DETAIL_VIEWED = 'Rewards Benefit Detail Viewed',
  REWARDS_DASHBOARD_VIEWED = 'Rewards Dashboard Viewed',
  REWARDS_OPT_IN_STARTED = 'Rewards Opt In Started',
  REWARDS_OPT_IN_COMPLETED = 'Rewards Opt In Completed',
  REWARDS_OPT_IN_FAILED = 'Rewards Opt In Failed',
  REWARDS_OPT_OUT_STARTED = 'Rewards Opt Out Started',
  REWARDS_OPT_OUT_COMPLETED = 'Rewards Opt Out Completed',
  REWARDS_OPT_OUT_FAILED = 'Rewards Opt Out Failed',
  REWARDS_PAGE_BUTTON_CLICKED = 'Rewards Page Button Clicked',
  REWARDS_MONEY_REFERRAL_CODE_SHARED = 'Rewards Money Referral Code Shared',
  REWARDS_MONEY_REFERRAL_OFFER_INTERACTED = 'Rewards Money Referral Offer Interacted',
  REWARDS_REWARD_CLAIMED = 'Rewards Reward Claimed',
  REWARDS_REWARD_VIEWED = 'Rewards Reward Viewed',
  REWARDS_SETTINGS_VIEWED = 'Rewards Settings Viewed',
  REWARDS_WAYS_TO_EARN_CTA_CLICKED = 'Rewards Ways to Earn CTA Clicked',
  REWARDS_VERSION_GUARD_VIEWED = 'Rewards Version Guard Viewed',
  REWARDS_VERSION_GUARD_UPDATE_CLICKED = 'Rewards Version Guard Update Clicked',
  REWARDS_CAMPAIGN_OPT_IN_COMPLETED = 'Rewards Campaign Opt In Completed',
  REWARDS_CAMPAIGN_OPT_IN_FAILED = 'Rewards Campaign Opt In Failed',
  REWARDS_CAMPAIGN_REMINDER_SUBSCRIBED = 'Rewards Campaign Reminder Subscribed',
  REWARDS_PAGE_VIEWED = 'Rewards Page Viewed',
  REWARDS_MONEY_CLAIM_COMPLETED = 'Rewards Money Claim Completed',
  REWARDS_MONEY_CLAIM_FAILED = 'Rewards Money Claim Failed',

  // Predict
  PREDICT_TRADE_TRANSACTION = 'Predict Trade Transaction',
  TRADE_CONSIDERED = 'Trade Considered',
  TRADE_COMPLETED = 'Trade Completed',
  PREDICT_BETSLIP_DISMISSED = 'Predict Betslip Dismissed',
  PREDICT_MARKET_DETAILS_OPENED = 'Predict Market Details Opened',
  PREDICT_EMPTY_STATE_VIEWED = 'Empty State Viewed',
  PREDICT_EMPTY_STATE_CTA_CLICKED = 'Empty State CTA Clicked',
  PREDICT_POSITION_VIEWED = 'Predict Position Viewed',
  PREDICT_ACTIVITY_VIEWED = 'Predict Activity Viewed',
  PREDICT_PORTFOLIO_INTERACTED = 'Predict Portfolio Interacted',
  PREDICT_CLAIM = 'Predict Claim',
  PREDICT_GEO_BLOCKED_TRIGGERED = 'Geo Blocked Triggered',
  PREDICT_BLOCKED = 'Predict Blocked',
  PREDICT_VENUE_SELECTION_CHANGED = 'Predict Venue Selection Changed',
  PREDICT_VENUE_UNAVAILABLE = 'Predict Venue Unavailable',
  PREDICT_FEED_VIEWED = 'Predict Feed Viewed',
  PREDICT_CATEGORY_CLICKED = 'Predict Category Clicked',
  PREDICT_BANNER_ACTION = 'Predict Banner Action',
  PREDICT_SEARCH_INTERACTED = 'Predict Search Interacted',
  PREDICT_HOME_VIEWED = 'Predict Home Viewed',
  PREDICT_HOME_SECTION_INTERACTION = 'Predict Home Section Interaction',
  PREDICT_FEED_TAB_CHANGED = 'Predict Feed Tab Changed',
  PREDICT_FEED_FILTER_CHANGED = 'Predict Feed Filter Changed',
  PREDICT_DEPOSIT = 'Predict Deposit',
  PREDICT_WITHDRAW = 'Predict Withdraw',
  PREDICT_BALANCE_VIEWED = 'Predict Balance Viewed',
  PREDICT_FEED_INTERACTED = 'Predict Feed Interacted',
  PREDICT_EVENT_VIEWED = 'Predict Event Viewed',
  PREDICT_ASSET_VIEWED = 'Predict Asset Viewed',
  PREDICT_TRADE_CONSIDERED = 'Predict Trade Considered',
  PREDICT_TRADE_COMPLETED = 'Predict Trade Completed',
  PREDICT_EVENT_INTERACTED = 'Predict Event Interacted',
  PREDICT_SHARE = 'Predict Share',
  PREDICT_ORDER = 'Predict Order',
  PREDICT_ORDER_SHEET_INTERACTED = 'Predict Order Sheet Interacted',
  PREDICT_ACCOUNT_SETUP = 'Predict Account Setup',
  PREDICT_ACCOUNT_READINESS_CHANGED = 'Predict Account Readiness Changed',

  // Trending
  TRENDING_FEED_VIEWED = 'Trending Feed Viewed',

  // Explore Search
  EXPLORE_SEARCH_INTERACTED = 'Explore Search Interacted',

  // Explore
  EXPLORE_INTERACTED = 'Explore Page Interacted',

  // Market Insights
  MARKET_INSIGHTS_CARD_SCROLLED_TO_VIEW = 'Market Insights Card Scrolled to View',
  MARKET_INSIGHTS_OPENED = 'Market Insights Opened',
  MARKET_INSIGHTS_VIEWED = 'Market Insights Viewed',
  MARKET_INSIGHTS_INTERACTION = 'Market Insights Interaction',
  MARKET_INSIGHTS_CLOSED = 'Market Insights Closed',

  // Whats Happening
  WHATS_HAPPENING_CARD_SCROLLED_TO_VIEW = 'Whats Happening Card Scrolled to View',
  WHATS_HAPPENING_DETAILS_OPENED = 'Whats Happening Details Opened',
  WHATS_HAPPENING_DETAILS_VIEWED = 'Whats Happening Details Viewed',
  WHATS_HAPPENING_INTERACTED = 'Whats Happening Interacted',
  WHATS_HAPPENING_DETAILS_CLOSED = 'Whats Happening Details Closed',

  // Share
  SHARE_ACTION = 'Share Action',

  // QR Scanner
  QR_SCANNER_OPENED = 'QR Scanner Opened',
  QR_SCANNED = 'QR Scanned',

  // OTA Updates Modal
  OTA_UPDATES_MODAL_VIEWED = 'OTA Updates Modal Viewed',
  OTA_UPDATES_MODAL_PRIMARY_ACTION_CLICKED = 'OTA Updates Modal Primary Action Clicked',

  // mUSD
  MUSD_CONVERSION_CTA_CLICKED = 'mUSD Conversion CTA Clicked',
  MUSD_FULLSCREEN_ANNOUNCEMENT_DISPLAYED = 'mUSD Fullscreen Announcement Displayed',
  MUSD_FULLSCREEN_ANNOUNCEMENT_BUTTON_CLICKED = 'mUSD Fullscreen Announcement Button Clicked',
  MUSD_CONVERSION_STATUS_UPDATED = 'mUSD Conversion Status Updated',
  MUSD_BONUS_TERMS_OF_USE_PRESSED = 'mUSD Bonus Terms of Use Pressed',

  // Money Hub
  MONEY_HUB_SCREEN_VIEWED = 'Money Hub Screen Viewed',
  MONEY_HUB_TOKEN_ROW_CONVERT_CLICKED = 'Money Hub Token Row Convert Clicked',
  MONEY_HUB_CONVERT_BUTTON_CLICKED = 'Money Hub Convert Button Clicked',
  MONEY_HUB_SWAP_BUTTON_CLICKED = 'Money Hub Swap Button Clicked',
  MONEY_HUB_BUY_BUTTON_CLICKED = 'Money Hub Buy Button Clicked',

  // Money
  MONEY_BUTTON_CLICKED = 'Money Button Clicked',
  MONEY_SURFACE_CLICKED = 'Money Surface Clicked',
  MONEY_SURFACE_VIEWED = 'Money Surface Viewed',
  MONEY_ACCOUNT_CAMPAIGN_TRIGGERED = 'Money Account Campaign Triggered',
  MONEY_ONBOARDING_EVENT = 'Money Onboarding Event',
  MONEY_TOOLTIP_CLICKED = 'Money Tooltip Clicked',
  MONEY_MFA_SETUP_STATUS_UPDATED = 'Money MFA Setup Status Updated',
  MONEY_VBA_TRANSACTION_UPDATED = 'Money VBA Transaction Updated',

  // KYC (virtual bank account onboarding)
  KYC_VERIFICATION_UPDATED = 'KYC Verification Updated',
  KYC_STATUS_UPDATED = 'KYC Status Updated',

  // MFA kit
  MFA_FLOW_STATUS_UPDATED = 'MFA Flow Status Updated',
  MFA_STEP_VIEWED = 'MFA Step Viewed',
  MFA_ERROR_VIEWED = 'MFA Error Viewed',
  MFA_ERROR_CTA_CLICKED = 'MFA Error CTA Clicked',
  MFA_METHOD_SELECTED = 'MFA Method Selected',
  MFA_CODE_RESENT = 'MFA Code Resent',

  // Money VBA and KYC onboarding
  MONEY_VBA_VENDOR_TERMS_UPDATED = 'Money VBA Vendor Terms Updated',
  MONEY_VBA_AUTORAMP_CREATE_UPDATED = 'Money VBA Autoramp Create Updated',
  MONEY_VBA_ERROR_VIEWED = 'Money VBA Error Viewed',
  MONEY_VBA_DETAILS_VIEWED = 'Money VBA Details Viewed',
  KYC_IDENTITY_TERMS_UPDATED = 'KYC Identity Terms Updated',
  KYC_RESULT_VIEWED = 'KYC Result Viewed',

  // Assets
  ASSETS_FIRST_INIT_FETCH_COMPLETED = 'Assets First Init Fetch Completed',

  // Social Leaderboard (follow trading)
  SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED = 'Trader Leaderboard Screen Viewed',
  SOCIAL_TRADER_LEADERBOARD_CHAIN_FILTER_CHANGED = 'Trader Leaderboard Chain Filter Changed',
  SOCIAL_TRADER_LEADERBOARD_TRADER_CLICKED = 'Trader Leaderboard Trader Clicked',
  SOCIAL_TRADER_PROFILE_SCREEN_VIEWED = 'Trader Profile Screen Viewed',
  SOCIAL_TRADER_PROFILE_TAB_CHANGED = 'Trader Profile Tab Changed',
  SOCIAL_TRADER_PROFILE_POSITION_CLICKED = 'Trader Profile Position Clicked',
  SOCIAL_TRADER_FOLLOW_INTERACTION = 'Trader Follow Interaction',
  SOCIAL_FOLLOW_TRADING_TOKEN_SCREEN_VIEWED = 'Follow Trading Token Screen Viewed',
  SOCIAL_FOLLOW_TRADING_TOKEN_CTA_CLICKED = 'Follow Trading Token CTA Clicked',
  SOCIAL_FOLLOW_TRADING_TOKEN_DISMISSED = 'Follow Trading Token Dismissed',
  SOCIAL_QUICK_BUY_SHEET_VIEWED = 'Quick Buy Sheet Viewed',
  SOCIAL_QUICK_BUY_AMOUNT_SELECTED = 'Quick Buy Amount Selected',
  SOCIAL_QUICK_BUY_QUOTES_REQUESTED = 'Quick Buy Quotes Requested',
  SOCIAL_QUICK_BUY_QUOTES_RECEIVED = 'Quick Buy Quotes Received',
  SOCIAL_QUICK_BUY_TRADE_SUBMITTED = 'Quick Buy Trade Submitted',
  SOCIAL_QUICK_BUY_TRADE_COMPLETED = 'Quick Buy Trade Completed',
  SOCIAL_QUICK_BUY_DISMISSED = 'Quick Buy Dismissed',
  SOCIAL_QUICK_BUY_INTERACTED = 'Quick Buy Interacted',
  SOCIAL_QUICK_TRADE_MODE_TOGGLED = 'Quick Trade Mode Toggled',
  SOCIAL_FOLLOW_TRADING_NOTIFICATION_CLICKED = 'Follow Trading Notification Clicked',
  SOCIAL_TRADER_LEADERBOARD_VISIBILITY_TOGGLED = 'Trader Leaderboard Visibility Toggled',
  SOCIAL_FOLLOW_TRADING_INTERACTION = 'Follow Trading Interaction',
  SOCIAL_TRADER_FEED_SCREEN_VIEWED = 'Trader Feed Screen Viewed',
  SOCIAL_TRADER_FEED_INTERACTION = 'Trader Feed Interaction',
  SOCIAL_TRADER_FEED_ITEM_TRADE_CLICKED = 'Trader Feed Item Trade Clicked',
  SOCIAL_UI_INTERACTION = 'Social UI Interaction',
  SOCIAL_SCREEN_VIEWED = 'Social Screen Viewed',
  /**
   * One Social feed session: sent on feed open (`is_session_end: false`) and
   * on leaving the feed or backgrounding the app (`is_session_end: true`).
   */
  SOCIAL_FEED_VIEWED = 'Social Feed Viewed',
  // Social V1 milestone events (TSA-1860). Emitted alongside the legacy
  // generic events above. TODO(TSA-1860): remove the legacy events once
  // dashboards and funnels read these.
  SOCIAL_ONBOARDING_VIEWED = 'Social Onboarding Viewed',
  SOCIAL_ONBOARDING_STEP_VIEWED = 'Social Onboarding Step Viewed',
  SOCIAL_ONBOARDING_DISMISSED = 'Social Onboarding Dismissed',
  SOCIAL_TERMS_ACCEPTED = 'Social Terms Accepted',
  SOCIAL_X_SIGN_IN_STARTED = 'Social X Sign In Started',
  SOCIAL_X_SIGN_IN_COMPLETED = 'Social X Sign In Completed',
  SOCIAL_X_SIGN_IN_CANCELLED = 'Social X Sign In Cancelled',
  SOCIAL_X_SIGN_IN_FAILED = 'Social X Sign In Failed',
  SOCIAL_PROFILE_CREATED = 'Social Profile Created',
  SOCIAL_PROFILE_CREATION_FAILED = 'Social Profile Creation Failed',
  SOCIAL_POST_SUBMITTED = 'Social Post Submitted',
  SOCIAL_POST_VIEWED = 'Social Post Viewed',
  SOCIAL_COPY_TRADE_TAPPED = 'Social Copy Trade Tapped',
  SOCIAL_COPY_TRADE_SUBMITTED = 'Social Copy Trade Submitted',
  SOCIAL_TRADER_FOLLOWED = 'Social Trader Followed',
  SOCIAL_TRADER_UNFOLLOWED = 'Social Trader Unfollowed',
  SOCIAL_ERROR_OCCURRED = 'Social Error Occurred',
  // Activity
  ACTIVITY_CLICKED = 'Activity Clicked',
}

export enum HARDWARE_WALLET_BUTTON_TYPE {
  TUTORIAL = 'Tutorial',
  PICKER = 'Picker',
  BUY_NOW = 'Buy Now',
  LEARN_MORE = 'Learn More',
}

export enum HARDWARE_WALLET_DEVICE_TYPE {
  LEDGER = 'Ledger',
  Keystone = 'Keystone',
  NgraveZero = 'Ngrave Zero',
  AIRGAP_VAULT = 'AirGap Vault',
  COOL_WALLET = 'Cool Wallet',
  DCENT = 'DCent',
  GRID_PLUS = 'Grid Plus',
  IMToken = 'IMToken',
}

enum ACTIONS {
  // Navigation Drawer
  NAVIGATION_DRAWER = 'Navigation Drawer',
  // Dapp
  DAPP_VIEW = 'Dapp View',
  // Wallet
  WALLET_VIEW = 'Wallet View',
  //Transactions
  CONFIRM_SCREEN = 'Confirm Screen',
  SIGN_SCREEN = 'Sign Request',
  // Accounts
  ACCOUNTS_MODAL = 'Account Modal',
  // Authentication
  CONNECT = 'Connect',
  // Settings
  SETTINGS = 'Settings',
  // Receive Options
  RECEIVE_OPTIONS = 'Receive Options',
  // Send Flow
  SEND_FLOW = 'Send Flow',
  // Re-designed send
  SEND = 'Send',
  // Dapp Interactions
  APPROVE_REQUEST = 'Approve Request',
  // Swaps
  QUOTE = 'Quote',
  SWAP = 'Swap',
  BRIDGE = 'Bridge',
  PERMISSION_NEW_ACCOUNT = 'Connected new account(s)',
  PERMISSION_REVOKE_ACCOUNT = 'Revoked account(s)',
  STAKE = 'Stake',
  ASSETS = 'Assets',
  // Notifications
  SELECTS_ALL_NOTIFICATIONS = 'Selects All Notifications',
  SELECTS_WALLET_NOTIFICATIONS = 'Selects Wallet Notifications',
  SELECTS_ANNOUCEMENTS_NOTIFICATIONS = 'Selects Annoucements Notifications',
}

export enum PERMISSION_RESULT {
  GRANTED = 'granted',
  DENIED = 'denied',
  BLOCKED = 'blocked',
  LIMITED = 'limited',
  UNAVAILABLE = 'unavailable',
}

export enum PERMISSION_TYPE {
  CAMERA = 'Camera',
  BLUETOOTH = 'Bluetooth',
}

const events = {
  APP_OPENED: generateOpt(EVENT_NAME.APP_OPENED),
  APP_INSTALLED: generateOpt(EVENT_NAME.APP_INSTALLED),
  APP_UNLOCKED_FAILED: generateOpt(EVENT_NAME.APP_UNLOCKED_FAILED),
  ERROR_SCREEN_VIEWED: generateOpt(EVENT_NAME.ERROR_SCREEN_VIEWED),

  // Sample feature
  SETTINGS_SAMPLE_FEATURE: generateOpt(EVENT_NAME.SETTINGS_SAMPLE_FEATURE),

  // Approval
  APPROVAL_STARTED: generateOpt(EVENT_NAME.APPROVAL_STARTED),
  APPROVAL_COMPLETED: generateOpt(EVENT_NAME.APPROVAL_COMPLETED),
  APPROVAL_CANCELLED: generateOpt(EVENT_NAME.APPROVAL_CANCELLED),
  APPROVAL_PERMISSION_UPDATED: generateOpt(
    EVENT_NAME.APPROVAL_PERMISSION_UPDATED,
  ),
  GAS_FEE_CHANGED: generateOpt(EVENT_NAME.GAS_FEES_CHANGED),
  GAS_ADVANCED_OPTIONS_CLICKED: generateOpt(
    EVENT_NAME.GAS_ADVANCED_OPTIONS_CLICKED,
  ),
  DAPP_TRANSACTION_STARTED: generateOpt(EVENT_NAME.DAPP_TRANSACTION_STARTED),
  DAPP_TRANSACTION_COMPLETED: generateOpt(
    EVENT_NAME.DAPP_TRANSACTION_COMPLETED,
  ),
  DAPP_TRANSACTION_CANCELLED: generateOpt(
    EVENT_NAME.DAPP_TRANSACTION_CANCELLED,
  ),
  CONTRACT_ADDRESS_COPIED: generateOpt(EVENT_NAME.CONTRACT_ADDRESS_COPIED),
  CONTRACT_ADDRESS_NICKNAME: generateOpt(EVENT_NAME.CONTRACT_ADDRESS_NICKNAME),
  SIGNATURE_REQUESTED: generateOpt(EVENT_NAME.SIGNATURE_REQUESTED),
  SIGNATURE_APPROVED: generateOpt(EVENT_NAME.SIGNATURE_APPROVED),
  SIGNATURE_REJECTED: generateOpt(EVENT_NAME.SIGNATURE_REJECTED),
  CONNECT_REQUEST_STARTED: generateOpt(EVENT_NAME.CONNECT_REQUEST_STARTED),
  CONNECT_REQUEST_COMPLETED: generateOpt(EVENT_NAME.CONNECT_REQUEST_COMPLETED),
  CONNECT_REQUEST_OTPFAILURE: generateOpt(
    EVENT_NAME.CONNECT_REQUEST_OTPFAILURE,
  ),
  CONNECT_REQUEST_CANCELLED: generateOpt(EVENT_NAME.CONNECT_REQUEST_CANCELLED),

  // Remote connection events (SDK v1 socket relay, MWP, and WalletConnect)
  REMOTE_CONNECTION_REQUEST_RECEIVED: generateOpt(
    EVENT_NAME.REMOTE_CONNECTION_REQUEST_RECEIVED,
  ),
  REMOTE_CONNECTION_REQUEST_FAILED: generateOpt(
    EVENT_NAME.REMOTE_CONNECTION_REQUEST_FAILED,
  ),
  REMOTE_CONNECTION_REQUEST_REJECTED: generateOpt(
    EVENT_NAME.REMOTE_CONNECTION_REQUEST_REJECTED,
  ),
  REMOTE_CONNECTION_ESTABLISHED: generateOpt(
    EVENT_NAME.REMOTE_CONNECTION_ESTABLISHED,
  ),

  // SDK v1 legacy RPC events (socket relay + deeplink protocol only)
  SDK_LEGACY_RPC_REQUEST_RECEIVED: generateOpt(
    EVENT_NAME.SDK_LEGACY_RPC_REQUEST_RECEIVED,
  ),
  SDK_LEGACY_RPC_REQUEST_APPROVED: generateOpt(
    EVENT_NAME.SDK_LEGACY_RPC_REQUEST_APPROVED,
  ),
  SDK_LEGACY_RPC_REQUEST_REJECTED: generateOpt(
    EVENT_NAME.SDK_LEGACY_RPC_REQUEST_REJECTED,
  ),

  // Phishing events
  PHISHING_PAGE_DISPLAYED: generateOpt(EVENT_NAME.PHISHING_PAGE_DISPLAYED),
  PROCEED_ANYWAY_CLICKED: generateOpt(EVENT_NAME.PROCEED_ANYWAY_CLICKED),

  WALLET_OPENED: generateOpt(EVENT_NAME.WALLET_OPENED),
  ADDRESS_COPIED: generateOpt(EVENT_NAME.ADDRESS_COPIED),
  ADDRESS_LIST_VIEWED: generateOpt(EVENT_NAME.ADDRESS_LIST_VIEWED),
  QR_CODE_VIEWED: generateOpt(EVENT_NAME.QR_CODE_VIEWED),
  TOKEN_ADDED: generateOpt(EVENT_NAME.TOKEN_ADDED),
  TOKEN_LIST_ITEM_CLICKED: generateOpt(EVENT_NAME.TOKEN_LIST_ITEM_CLICKED),
  COLLECTIBLE_ADDED: generateOpt(EVENT_NAME.COLLECTIBLE_ADDED),
  NFT_DETAILS_OPENED: generateOpt(EVENT_NAME.NFT_DETAILS_OPENED),
  DEFI_TAB_SELECTED: generateOpt(EVENT_NAME.DEFI_TAB_SELECTED),
  DEFI_PROTOCOL_DETAILS_OPENED: generateOpt(
    EVENT_NAME.DEFI_PROTOCOL_DETAILS_OPENED,
  ),
  VIEW_ALL_ASSETS_CLICKED: generateOpt(EVENT_NAME.VIEW_ALL_ASSETS_CLICKED),
  HOME_VIEWED: generateOpt(EVENT_NAME.HOME_VIEWED),
  HOME_FUNDING_SHEET_VIEWED: generateOpt(EVENT_NAME.HOME_FUNDING_SHEET_VIEWED),
  HOME_FUNDING_OPTION_CLICKED: generateOpt(
    EVENT_NAME.HOME_FUNDING_OPTION_CLICKED,
  ),
  POSITION_SCREEN_VIEWED: generateOpt(EVENT_NAME.POSITION_SCREEN_VIEWED),

  // Price Alerts
  PRICE_ALERT_CREATION_INTERACTION: generateOpt(
    EVENT_NAME.PRICE_ALERT_CREATION_INTERACTION,
  ),
  PRICE_ALERT_NOTIFICATION_OPENED: generateOpt(
    EVENT_NAME.PRICE_ALERT_NOTIFICATION_OPENED,
  ),
  PRICE_ALERT_CREATION_VIEWED: generateOpt(
    EVENT_NAME.PRICE_ALERT_CREATION_VIEWED,
  ),
  CURRENCY_CHANGED: generateOpt(EVENT_NAME.CURRENCY_CHANGED),
  NETWORK_SWITCHED: generateOpt(EVENT_NAME.NETWORK_SWITCHED),
  RPC_ADDED: generateOpt(EVENT_NAME.RPC_ADDED),
  RPC_REMOVED: generateOpt(EVENT_NAME.RPC_REMOVED),
  NETWORK_REQUESTED: generateOpt(EVENT_NAME.NETWORK_REQUESTED),
  NETWORK_REQUEST_REJECTED: generateOpt(EVENT_NAME.NETWORK_REQUEST_REJECTED),
  SEND_TRANSACTION_STARTED: generateOpt(EVENT_NAME.SEND_TRANSACTION_STARTED),
  SEND_TRANSACTION_COMPLETED: generateOpt(
    EVENT_NAME.SEND_TRANSACTION_COMPLETED,
  ),
  EXTERNAL_LINK_CLICKED: generateOpt(EVENT_NAME.EXTERNAL_LINK_CLICKED),

  PORTFOLIO_LINK_CLICKED: generateOpt(EVENT_NAME.PORTFOLIO_LINK_CLICKED),
  LINK_CLICKED: generateOpt(EVENT_NAME.LINK_CLICKED),
  WALLET_SECURITY_STARTED: generateOpt(EVENT_NAME.WALLET_SECURITY_STARTED),
  WALLET_SECURITY_MANUAL_BACKUP_INITIATED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_MANUAL_BACKUP_INITIATED,
  ),
  WALLET_SECURITY_PHRASE_REVEALED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_PHRASE_REVEALED,
  ),
  WALLET_SECURITY_PHRASE_CONFIRMED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_PHRASE_CONFIRMED,
  ),
  WALLET_SECURITY_SKIP_INITIATED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_SKIP_INITIATED,
  ),
  WALLET_SECURITY_SKIP_CONFIRMED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_SKIP_CONFIRMED,
  ),
  WALLET_SECURITY_SKIP_CANCELED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_SKIP_CANCELED,
  ),
  WALLET_SECURITY_RECOVERY_HINT_SAVED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_RECOVERY_HINT_SAVED,
  ),
  WALLET_SECURITY_COMPLETED: generateOpt(EVENT_NAME.WALLET_SECURITY_COMPLETED),
  WALLET_SECURITY_PROTECT_VIEWED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_PROTECT_VIEWED,
  ),
  WALLET_SECURITY_PROTECT_ENGAGED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_PROTECT_ENGAGED,
  ),
  WALLET_SECURITY_PROTECT_DISMISSED: generateOpt(
    EVENT_NAME.WALLET_SECURITY_PROTECT_DISMISSED,
  ),
  SRP_DEFINITION_CLICKED: generateOpt(EVENT_NAME.SRP_DEFINITION_CLICKED),

  // Analytics
  ANALYTICS_PREFERENCE_SELECTED: generateOpt(
    EVENT_NAME.ANALYTICS_PREFERENCE_SELECTED,
  ),
  METRICS_OPT_IN: generateOpt(EVENT_NAME.METRICS_OPT_IN),
  METRICS_OPT_OUT: generateOpt(EVENT_NAME.METRICS_OPT_OUT),
  ANALYTICS_REQUEST_DATA_DELETION: generateOpt(
    EVENT_NAME.ANALYTICS_REQUEST_DATA_DELETION,
  ),
  EXPERIMENT_VIEWED: generateOpt(EVENT_NAME.EXPERIMENT_VIEWED),
  ONBOARDING_QUESTION_VIEWED: generateOpt(
    EVENT_NAME.ONBOARDING_QUESTION_VIEWED,
  ),
  ONBOARDING_QUESTION_SUBMITTED: generateOpt(
    EVENT_NAME.ONBOARDING_QUESTION_SUBMITTED,
  ),
  ONBOARDING_WELCOME_MESSAGE_VIEWED: generateOpt(
    EVENT_NAME.ONBOARDING_WELCOME_MESSAGE_VIEWED,
  ),
  ONBOARDING_WELCOME_SCREEN_ENGAGEMENT: generateOpt(
    EVENT_NAME.ONBOARDING_WELCOME_SCREEN_ENGAGEMENT,
  ),
  ONBOARDING_STARTED: generateOpt(EVENT_NAME.ONBOARDING_STARTED),
  ONBOARDING_TOUR_STARTED: generateOpt(EVENT_NAME.ONBOARDING_TOUR_STARTED),
  ONBOARDING_TOUR_SKIPPED: generateOpt(EVENT_NAME.ONBOARDING_TOUR_SKIPPED),
  ONBOARDING_TOUR_STEP_COMPLETED: generateOpt(
    EVENT_NAME.ONBOARDING_TOUR_STEP_COMPLETED,
  ),
  ONBOARDING_TOUR_STEP_REVISITED: generateOpt(
    EVENT_NAME.ONBOARDING_TOUR_STEP_REVISITED,
  ),
  ONBOARDING_TOUR_COMPLETED: generateOpt(EVENT_NAME.ONBOARDING_TOUR_COMPLETED),
  ONBOARDING_COMPLETED: generateOpt(EVENT_NAME.ONBOARDING_COMPLETED),
  WALLET_SETUP_STARTED: generateOpt(EVENT_NAME.WALLET_SETUP_STARTED),
  WALLET_IMPORT_STARTED: generateOpt(EVENT_NAME.WALLET_IMPORT_STARTED),
  WALLET_IMPORT_ATTEMPTED: generateOpt(EVENT_NAME.WALLET_IMPORT_ATTEMPTED),
  WALLET_IMPORTED: generateOpt(EVENT_NAME.WALLET_IMPORTED),
  WALLET_CREATION_ATTEMPTED: generateOpt(EVENT_NAME.WALLET_CREATION_ATTEMPTED),
  WALLET_CREATED: generateOpt(EVENT_NAME.WALLET_CREATED),
  WALLET_SETUP_FAILURE: generateOpt(EVENT_NAME.WALLET_SETUP_FAILURE),
  ONBOARDING_LOADING_TIMED_OUT: generateOpt(
    EVENT_NAME.ONBOARDING_LOADING_TIMED_OUT,
  ),
  WALLET_GOOGLE_IOS_WARNING_VIEWED: generateOpt(
    EVENT_NAME.WALLET_GOOGLE_IOS_WARNING_VIEWED,
  ),
  WALLET_GOOGLE_IOS_ERROR_VIEWED: generateOpt(
    EVENT_NAME.WALLET_GOOGLE_IOS_ERROR_VIEWED,
  ),
  WALLET_CREATION_ERROR_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.WALLET_CREATION_ERROR_SCREEN_VIEWED,
  ),
  WALLET_CREATION_ERROR_SCREEN_CTA_CLICKED: generateOpt(
    EVENT_NAME.WALLET_CREATION_ERROR_SCREEN_CTA_CLICKED,
  ),
  WALLET_SETUP_COMPLETED: generateOpt(EVENT_NAME.WALLET_SETUP_COMPLETED),
  SOCIAL_LOGIN_COMPLETED: generateOpt(EVENT_NAME.SOCIAL_LOGIN_COMPLETED),
  SOCIAL_LOGIN_FAILED: generateOpt(EVENT_NAME.SOCIAL_LOGIN_FAILED),
  SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED: generateOpt(
    EVENT_NAME.SOCIAL_LOGIN_AUTH_BROWSER_DISMISSED,
  ),
  SOCIAL_LOGIN_STATUS_UPDATED: generateOpt(
    EVENT_NAME.SOCIAL_LOGIN_STATUS_UPDATED,
  ),
  SOCIAL_LOGIN_IOS_SUCCESS_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_LOGIN_IOS_SUCCESS_VIEWED,
  ),
  SOCIAL_LOGIN_IOS_SUCCESS_CTA_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_LOGIN_IOS_SUCCESS_CTA_CLICKED,
  ),
  ACCOUNT_ALREADY_EXISTS_PAGE_VIEWED: generateOpt(
    EVENT_NAME.ACCOUNT_ALREADY_EXISTS_PAGE_VIEWED,
  ),
  ACCOUNT_NOT_FOUND_PAGE_VIEWED: generateOpt(
    EVENT_NAME.ACCOUNT_NOT_FOUND_PAGE_VIEWED,
  ),
  WHATS_NEW_LINK_CLICKED: generateOpt(EVENT_NAME.WHATS_NEW_LINK_CLICKED),
  REHYDRATION_PASSWORD_ATTEMPTED: generateOpt(
    EVENT_NAME.REHYDRATION_PASSWORD_ATTEMPTED,
  ),
  REHYDRATION_COMPLETED: generateOpt(EVENT_NAME.REHYDRATION_COMPLETED),
  REHYDRATION_PASSWORD_FAILED: generateOpt(
    EVENT_NAME.REHYDRATION_PASSWORD_FAILED,
  ),
  SEEDLESS_ONBOARDING_MIGRATION_COMPLETED: generateOpt(
    EVENT_NAME.SEEDLESS_ONBOARDING_MIGRATION_COMPLETED,
  ),
  SEEDLESS_ONBOARDING_MIGRATION_FAILED: generateOpt(
    EVENT_NAME.SEEDLESS_ONBOARDING_MIGRATION_FAILED,
  ),
  PASSWORD_OUTDATED_MODAL_VIEWED: generateOpt(
    EVENT_NAME.PASSWORD_OUTDATED_MODAL_VIEWED,
  ),
  PASSWORD_CHANGED: generateOpt(EVENT_NAME.PASSWORD_CHANGED),
  FORGOT_PASSWORD_CLICKED: generateOpt(EVENT_NAME.FORGOT_PASSWORD_CLICKED),
  USE_DIFFERENT_LOGIN_METHOD_CLICKED: generateOpt(
    EVENT_NAME.USE_DIFFERENT_LOGIN_METHOD_CLICKED,
  ),
  RESET_WALLET: generateOpt(EVENT_NAME.RESET_WALLET),
  SWITCHED_ACCOUNT: generateOpt(EVENT_NAME.SWITCHED_ACCOUNT),
  ACCOUNT_LIST_VIEWED: generateOpt(EVENT_NAME.ACCOUNT_LIST_VIEWED),
  MANAGE_ACCOUNTS_VIEWED: generateOpt(EVENT_NAME.MANAGE_ACCOUNTS_VIEWED),
  SEARCH_INTERACTED: generateOpt(EVENT_NAME.SEARCH_INTERACTED),
  // Bare form, for callers that supply `action` and `name` themselves; the
  // legacy NAVIGATION_TAPS_* entries below bake in the old drawer values.
  NAVIGATION_DRAWER: generateOpt(EVENT_NAME.NAVIGATION_DRAWER),
  BROWSER_OPENED: generateOpt(EVENT_NAME.BROWSER_OPENED),
  BROWSER_SEARCH_USED: generateOpt(EVENT_NAME.BROWSER_SEARCH_USED),
  BROWSER_NEW_TAB: generateOpt(EVENT_NAME.BROWSER_NEW_TAB),
  BROWSER_OPEN_ACCOUNT_SWITCH: generateOpt(
    EVENT_NAME.BROWSER_OPEN_ACCOUNT_SWITCH,
  ),
  BROWSER_NAVIGATION: generateOpt(EVENT_NAME.BROWSER_NAVIGATION),
  BROWSER_SHARE_SITE: generateOpt(EVENT_NAME.BROWSER_SHARE_SITE),
  BROWSER_RELOAD: generateOpt(EVENT_NAME.BROWSER_RELOAD),
  BROWSER_ADD_FAVORITES: generateOpt(EVENT_NAME.BROWSER_ADD_FAVORITES),
  BROWSER_OPENED_FULLSCREEN: generateOpt(EVENT_NAME.BROWSER_OPENED_FULLSCREEN),
  BROWSER_CLOSED_FULLSCREEN: generateOpt(EVENT_NAME.BROWSER_CLOSED_FULLSCREEN),
  DAPP_VIEWED: generateOpt(EVENT_NAME.DAPP_VIEWED),
  TOOLTIP_OPENED: generateOpt(EVENT_NAME.TOOLTIP_OPENED),
  // Security & Privacy Settings
  VIEW_SECURITY_SETTINGS: generateOpt(EVENT_NAME.VIEW_SECURITY_SETTINGS),
  BASIC_FUNCTIONALITY_ENABLED: generateOpt(
    EVENT_NAME.BASIC_FUNCTIONALITY_ENABLED,
  ),
  BASIC_FUNCTIONALITY_DISABLED: generateOpt(
    EVENT_NAME.BASIC_FUNCTIONALITY_DISABLED,
  ),
  BASIC_FUNCTIONALITY_MIGRATED: generateOpt(
    EVENT_NAME.BASIC_FUNCTIONALITY_MIGRATED,
  ),
  // Reveal SRP
  REVEAL_SRP_CTA: generateOpt(EVENT_NAME.REVEAL_SRP_CTA),
  REVEAL_SRP_SCREEN: generateOpt(EVENT_NAME.REVEAL_SRP_SCREEN),
  GO_BACK_SRP_SCREEN: generateOpt(EVENT_NAME.GO_BACK_SRP_SCREEN),
  CANCEL_REVEAL_SRP_CTA: generateOpt(EVENT_NAME.CANCEL_REVEAL_SRP_CTA),
  NEXT_REVEAL_SRP_CTA: generateOpt(EVENT_NAME.NEXT_REVEAL_SRP_CTA),
  VIEW_SRP: generateOpt(EVENT_NAME.VIEW_SRP),
  SRP_DISMISS_HOLD_TO_REVEAL_DIALOG: generateOpt(
    EVENT_NAME.SRP_DISMISS_HOLD_TO_REVEAL_DIALOG,
  ),
  VIEW_SRP_QR: generateOpt(EVENT_NAME.VIEW_SRP_QR),
  COPY_SRP: generateOpt(EVENT_NAME.COPY_SRP),
  SRP_DONE_CTA: generateOpt(EVENT_NAME.SRP_DONE_CTA),
  REVEAL_SRP_INITIATED: generateOpt(EVENT_NAME.REVEAL_SRP_INITIATED),
  REVEAL_SRP_CANCELLED: generateOpt(EVENT_NAME.REVEAL_SRP_CANCELLED),
  REVEAL_SRP_COMPLETED: generateOpt(EVENT_NAME.REVEAL_SRP_COMPLETED),
  REVEAL_PRIVATE_KEY_INITIATED: generateOpt(
    EVENT_NAME.REVEAL_PRIVATE_KEY_INITIATED,
  ),
  REVEAL_PRIVATE_KEY_CANCELLED: generateOpt(
    EVENT_NAME.REVEAL_PRIVATE_KEY_CANCELLED,
  ),
  REVEAL_PRIVATE_KEY_COMPLETED: generateOpt(
    EVENT_NAME.REVEAL_PRIVATE_KEY_COMPLETED,
  ),
  ANDROID_HARDWARE_KEYSTORE: generateOpt(EVENT_NAME.ANDROID_HARDWARE_KEYSTORE),

  // Hardware Wallet
  ADD_HARDWARE_WALLET: generateOpt(EVENT_NAME.ADD_HARDWARE_WALLET),
  CONNECT_HARDWARE_WALLET: generateOpt(EVENT_NAME.CONNECT_HARDWARE_WALLET),

  HARDWARE_WALLET_MARKETING: generateOpt(EVENT_NAME.HARDWARE_WALLET_MARKETING),
  HARDWARE_WALLET_PERMISSION_REQUEST: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_PERMISSION_REQUEST,
  ),
  HARDWARE_WALLET_CONNECT_INSTRUCTIONS: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_CONNECT_INSTRUCTIONS,
  ),
  HARDWARE_WALLET_FOUND: generateOpt(EVENT_NAME.HARDWARE_WALLET_FOUND),
  HARDWARE_WALLET_CONTINUE_CONNECTION: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_CONTINUE_CONNECTION,
  ),
  HARDWARE_WALLET_CONNECTION_RETRY: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_CONNECTION_RETRY,
  ),
  HARDWARE_WALLET_ACCOUNT_SELECTOR_OPEN: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_ACCOUNT_SELECTOR_OPEN,
  ),
  HARDWARE_WALLET_ADD_ACCOUNT: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_ADD_ACCOUNT,
  ),
  HARDWARE_WALLET_FORGOTTEN: generateOpt(EVENT_NAME.HARDWARE_WALLET_FORGOTTEN),
  HARDWARE_WALLET_ERROR: generateOpt(EVENT_NAME.HARDWARE_WALLET_ERROR),
  HARDWARE_WALLET_RECOVERY_MODAL_VIEWED: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_RECOVERY_MODAL_VIEWED,
  ),
  HARDWARE_WALLET_RECOVERY_CTA_CLICKED: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_RECOVERY_CTA_CLICKED,
  ),
  HARDWARE_WALLET_RECOVERY_SUCCESS_MODAL_VIEWED: generateOpt(
    EVENT_NAME.HARDWARE_WALLET_RECOVERY_SUCCESS_MODAL_VIEWED,
  ),

  TOKEN_DETECTED: generateOpt(EVENT_NAME.TOKEN_DETECTED),
  TOKEN_IMPORT_CLICKED: generateOpt(EVENT_NAME.TOKEN_IMPORT_CLICKED),
  TOKEN_IMPORT_CANCELED: generateOpt(EVENT_NAME.TOKEN_IMPORT_CANCELED),
  TOKENS_HIDDEN: generateOpt(EVENT_NAME.TOKENS_HIDDEN),
  TOKEN_LIST_FILTERING_INTERACTED: generateOpt(
    EVENT_NAME.TOKEN_LIST_FILTERING_INTERACTED,
  ),

  // ONRAMP
  RAMP_REGION_SELECTED: generateOpt(EVENT_NAME.RAMP_REGION_SELECTED),
  ONRAMP_GET_STARTED_CLICKED: generateOpt(
    EVENT_NAME.ONRAMP_GET_STARTED_CLICKED,
  ),
  ONRAMP_PAYMENT_METHOD_SELECTED: generateOpt(
    EVENT_NAME.ONRAMP_PAYMENT_METHOD_SELECTED,
  ),
  ONRAMP_CONTINUE_TO_AMOUNT_CLICKED: generateOpt(
    EVENT_NAME.ONRAMP_CONTINUE_TO_AMOUNT_CLICKED,
  ),
  ONRAMP_QUOTES_REQUESTED: generateOpt(EVENT_NAME.ONRAMP_QUOTES_REQUESTED),
  ONRAMP_CANCELED: generateOpt(EVENT_NAME.ONRAMP_CANCELED),
  ONRAMP_QUOTES_RECEIVED: generateOpt(EVENT_NAME.ONRAMP_QUOTES_RECEIVED),
  ONRAMP_QUOTES_EXPANDED: generateOpt(EVENT_NAME.ONRAMP_QUOTES_EXPANDED),
  ONRAMP_PROVIDER_SELECTED: generateOpt(EVENT_NAME.ONRAMP_PROVIDER_SELECTED),
  ONRAMP_PROVIDER_DETAILS_VIEWED: generateOpt(
    EVENT_NAME.ONRAMP_PROVIDER_DETAILS_VIEWED,
  ),
  ONRAMP_DIRECT_PROVIDER_CLICKED: generateOpt(
    EVENT_NAME.ONRAMP_DIRECT_PROVIDER_CLICKED,
  ),
  ONRAMP_PURCHASE_SUBMITTED: generateOpt(EVENT_NAME.ONRAMP_PURCHASE_SUBMITTED),
  ONRAMP_PURCHASE_COMPLETED: generateOpt(EVENT_NAME.ONRAMP_PURCHASE_COMPLETED),
  ONRAMP_PURCHASE_FAILED: generateOpt(EVENT_NAME.ONRAMP_PURCHASE_FAILED),
  ONRAMP_PURCHASE_CANCELLED: generateOpt(EVENT_NAME.ONRAMP_PURCHASE_CANCELLED),
  ONRAMP_PURCHASE_DETAILS_VIEWED: generateOpt(
    EVENT_NAME.ONRAMP_PURCHASE_DETAILS_VIEWED,
  ),
  ONRAMP_EXTERNAL_LINK_CLICKED: generateOpt(
    EVENT_NAME.ONRAMP_EXTERNAL_LINK_CLICKED,
  ),
  ONRAMP_QUOTE_ERROR: generateOpt(EVENT_NAME.ONRAMP_QUOTE_ERROR),
  ONRAMP_ERROR: generateOpt(EVENT_NAME.ONRAMP_ERROR),
  ONRAMP_SETTINGS_CLICKED: generateOpt(EVENT_NAME.ONRAMP_SETTINGS_CLICKED),
  RAMP_REGION_RESET: generateOpt(EVENT_NAME.RAMP_REGION_RESET),

  // OFFRAMP
  OFFRAMP_GET_STARTED_CLICKED: generateOpt(
    EVENT_NAME.OFFRAMP_GET_STARTED_CLICKED,
  ),
  OFFRAMP_PAYMENT_METHOD_SELECTED: generateOpt(
    EVENT_NAME.OFFRAMP_PAYMENT_METHOD_SELECTED,
  ),
  OFFRAMP_CONTINUE_TO_AMOUNT_CLICKED: generateOpt(
    EVENT_NAME.OFFRAMP_CONTINUE_TO_AMOUNT_CLICKED,
  ),
  OFFRAMP_QUOTES_REQUESTED: generateOpt(EVENT_NAME.OFFRAMP_QUOTES_REQUESTED),
  OFFRAMP_CANCELED: generateOpt(EVENT_NAME.OFFRAMP_CANCELED),
  OFFRAMP_QUOTES_RECEIVED: generateOpt(EVENT_NAME.OFFRAMP_QUOTES_RECEIVED),
  OFFRAMP_QUOTES_EXPANDED: generateOpt(EVENT_NAME.OFFRAMP_QUOTES_EXPANDED),
  OFFRAMP_PROVIDER_SELECTED: generateOpt(EVENT_NAME.OFFRAMP_PROVIDER_SELECTED),
  OFFRAMP_PROVIDER_DETAILS_VIEWED: generateOpt(
    EVENT_NAME.OFFRAMP_PROVIDER_DETAILS_VIEWED,
  ),
  OFFRAMP_DIRECT_PROVIDER_CLICKED: generateOpt(
    EVENT_NAME.OFFRAMP_DIRECT_PROVIDER_CLICKED,
  ),
  OFFRAMP_PURCHASE_SUBMITTED: generateOpt(
    EVENT_NAME.OFFRAMP_PURCHASE_SUBMITTED,
  ),
  OFFRAMP_PURCHASE_COMPLETED: generateOpt(
    EVENT_NAME.OFFRAMP_PURCHASE_COMPLETED,
  ),
  OFFRAMP_PURCHASE_FAILED: generateOpt(EVENT_NAME.OFFRAMP_PURCHASE_FAILED),
  OFFRAMP_PURCHASE_CANCELLED: generateOpt(
    EVENT_NAME.OFFRAMP_PURCHASE_CANCELLED,
  ),
  OFFRAMP_PURCHASE_DETAILS_VIEWED: generateOpt(
    EVENT_NAME.OFFRAMP_PURCHASE_DETAILS_VIEWED,
  ),
  OFFRAMP_QUOTE_ERROR: generateOpt(EVENT_NAME.OFFRAMP_QUOTE_ERROR),
  OFFRAMP_ERROR: generateOpt(EVENT_NAME.OFFRAMP_ERROR),
  OFFRAMP_SEND_CRYPTO_PROMPT_VIEWED: generateOpt(
    EVENT_NAME.OFFRAMP_SEND_CRYPTO_PROMPT_VIEWED,
  ),
  OFFRAMP_SEND_TRANSACTION_INVOKED: generateOpt(
    EVENT_NAME.OFFRAMP_SEND_TRANSACTION_INVOKED,
  ),
  OFFRAMP_SEND_TRANSACTION_CONFIRMED: generateOpt(
    EVENT_NAME.OFFRAMP_SEND_TRANSACTION_CONFIRMED,
  ),
  OFFRAMP_SEND_TRANSACTION_REJECTED: generateOpt(
    EVENT_NAME.OFFRAMP_SEND_TRANSACTION_REJECTED,
  ),

  // Deposit
  RAMP_PAYMENT_METHOD_CLICKED: generateOpt(
    EVENT_NAME.RAMP_PAYMENT_METHOD_CLICKED,
  ),
  RAMPS_BUTTON_CLICKED: generateOpt(EVENT_NAME.RAMPS_BUTTON_CLICKED),
  RAMPS_DEPOSIT_CASH_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_DEPOSIT_CASH_BUTTON_CLICKED,
  ),
  RAMPS_PAYMENT_METHOD_SELECTED: generateOpt(
    EVENT_NAME.RAMPS_PAYMENT_METHOD_SELECTED,
  ),
  RAMPS_TOKEN_SELECTOR_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_TOKEN_SELECTOR_CLICKED,
  ),
  RAMPS_TOKEN_SELECTED: generateOpt(EVENT_NAME.RAMPS_TOKEN_SELECTED),
  RAMPS_REGION_SELECTED: generateOpt(EVENT_NAME.RAMPS_REGION_SELECTED),
  RAMPS_ORDER_PROPOSED: generateOpt(EVENT_NAME.RAMPS_ORDER_PROPOSED),
  RAMPS_ORDER_SELECTED: generateOpt(EVENT_NAME.RAMPS_ORDER_SELECTED),
  RAMPS_ORDER_FAILED: generateOpt(EVENT_NAME.RAMPS_ORDER_FAILED),
  RAMPS_EMAIL_SUBMITTED: generateOpt(EVENT_NAME.RAMPS_EMAIL_SUBMITTED),
  RAMPS_OTP_CONFIRMED: generateOpt(EVENT_NAME.RAMPS_OTP_CONFIRMED),
  RAMPS_OTP_FAILED: generateOpt(EVENT_NAME.RAMPS_OTP_FAILED),
  RAMPS_OTP_RESENT: generateOpt(EVENT_NAME.RAMPS_OTP_RESENT),
  RAMPS_KYC_STARTED: generateOpt(EVENT_NAME.RAMPS_KYC_STARTED),
  RAMPS_BASIC_INFO_ENTERED: generateOpt(EVENT_NAME.RAMPS_BASIC_INFO_ENTERED),
  RAMPS_ADDRESS_ENTERED: generateOpt(EVENT_NAME.RAMPS_ADDRESS_ENTERED),
  RAMPS_TRANSACTION_CONFIRMED: generateOpt(
    EVENT_NAME.RAMPS_TRANSACTION_CONFIRMED,
  ),
  RAMPS_TRANSACTION_COMPLETED: generateOpt(
    EVENT_NAME.RAMPS_TRANSACTION_COMPLETED,
  ),
  RAMPS_TRANSACTION_FAILED: generateOpt(EVENT_NAME.RAMPS_TRANSACTION_FAILED),
  RAMPS_KYC_APPLICATION_FAILED: generateOpt(
    EVENT_NAME.RAMPS_KYC_APPLICATION_FAILED,
  ),
  RAMPS_KYC_APPLICATION_APPROVED: generateOpt(
    EVENT_NAME.RAMPS_KYC_APPLICATION_APPROVED,
  ),
  RAMPS_PAYMENT_METHOD_ADDED: generateOpt(
    EVENT_NAME.RAMPS_PAYMENT_METHOD_ADDED,
  ),
  RAMPS_USER_DETAILS_FETCHED: generateOpt(
    EVENT_NAME.RAMPS_USER_DETAILS_FETCHED,
  ),
  RAMPS_SCREEN_VIEWED: generateOpt(EVENT_NAME.RAMPS_SCREEN_VIEWED),
  RAMPS_BACK_BUTTON_CLICKED: generateOpt(EVENT_NAME.RAMPS_BACK_BUTTON_CLICKED),
  RAMPS_NETWORK_FILTER_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_NETWORK_FILTER_CLICKED,
  ),
  RAMPS_TOKEN_SEARCHED: generateOpt(EVENT_NAME.RAMPS_TOKEN_SEARCHED),
  RAMPS_SETTINGS_CLICKED: generateOpt(EVENT_NAME.RAMPS_SETTINGS_CLICKED),
  RAMPS_SETTING_OPTION_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_SETTING_OPTION_CLICKED,
  ),
  RAMPS_PAYMENT_METHOD_SELECTOR_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_PAYMENT_METHOD_SELECTOR_CLICKED,
  ),
  RAMPS_QUICK_AMOUNT_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_QUICK_AMOUNT_CLICKED,
  ),
  RAMPS_CHANGE_PROVIDER_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_CHANGE_PROVIDER_BUTTON_CLICKED,
  ),
  RAMPS_CHANGE_TOKEN_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_CHANGE_TOKEN_BUTTON_CLICKED,
  ),
  RAMPS_PROVIDER_SELECTED: generateOpt(EVENT_NAME.RAMPS_PROVIDER_SELECTED),
  RAMPS_CONTINUE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_CONTINUE_BUTTON_CLICKED,
  ),
  RAMPS_TERMS_CONSENT_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_TERMS_CONSENT_CLICKED,
  ),
  RAMPS_EXTERNAL_LINK_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_EXTERNAL_LINK_CLICKED,
  ),
  RAMPS_CLOSE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_CLOSE_BUTTON_CLICKED,
  ),
  RAMPS_QUOTE_ERROR: generateOpt(EVENT_NAME.RAMPS_QUOTE_ERROR),
  RAMPS_QUOTE_ERROR_TOOLTIP_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_QUOTE_ERROR_TOOLTIP_CLICKED,
  ),
  RAMPS_UNSUPPORTED_TOKEN_TOOLTIP_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_UNSUPPORTED_TOKEN_TOOLTIP_CLICKED,
  ),
  RAMPS_INFO_TOOLTIP_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_INFO_TOOLTIP_CLICKED,
  ),
  RAMPS_TOAST_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.RAMPS_TOAST_BUTTON_CLICKED,
  ),
  RAMPS_CHECKOUT_OPENED: generateOpt(EVENT_NAME.RAMPS_CHECKOUT_OPENED),
  RAMPS_CHECKOUT_URL_CHANGED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_URL_CHANGED,
  ),
  RAMPS_CHECKOUT_LOAD_COMPLETED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_LOAD_COMPLETED,
  ),
  RAMPS_CHECKOUT_HTTP_ERROR_RECEIVED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_HTTP_ERROR_RECEIVED,
  ),
  RAMPS_CHECKOUT_PROVIDER_EVENT_RECEIVED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_PROVIDER_EVENT_RECEIVED,
  ),
  RAMPS_CHECKOUT_FALLBACK_OPENED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_FALLBACK_OPENED,
  ),
  RAMPS_CHECKOUT_CALLBACK_DETECTED: generateOpt(
    EVENT_NAME.RAMPS_CHECKOUT_CALLBACK_DETECTED,
  ),
  RAMPS_CHECKOUT_CLOSED: generateOpt(EVENT_NAME.RAMPS_CHECKOUT_CLOSED),

  NETWORK_USAGE_NOTICE_TOAST_VIEWED: generateOpt(
    EVENT_NAME.NETWORK_USAGE_NOTICE_TOAST_VIEWED,
  ),
  NETWORK_USAGE_NOTICE_TOAST_INTERACTED: generateOpt(
    EVENT_NAME.NETWORK_USAGE_NOTICE_TOAST_INTERACTED,
  ),

  FORCE_UPGRADE_UPDATE_NEEDED_PROMPT_VIEWED: generateOpt(
    EVENT_NAME.FORCE_UPGRADE_UPDATE_NEEDED_PROMPT_VIEWED,
  ),
  FORCE_UPGRADE_UPDATE_TO_THE_LATEST_VERSION_CLICKED: generateOpt(
    EVENT_NAME.FORCE_UPGRADE_UPDATE_TO_THE_LATEST_VERSION_CLICKED,
  ),
  FORCE_UPGRADE_REMIND_ME_LATER_CLICKED: generateOpt(
    EVENT_NAME.FORCE_UPGRADE_REMIND_ME_LATER_CLICKED,
  ),
  AUTOMATIC_SECURITY_CHECKS_PROMPT_VIEWED: generateOpt(
    EVENT_NAME.AUTOMATIC_SECURITY_CHECKS_PROMPT_VIEWED,
  ),
  AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_PROMPT: generateOpt(
    EVENT_NAME.AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_PROMPT,
  ),
  AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_PROMPT: generateOpt(
    EVENT_NAME.AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_PROMPT,
  ),
  AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_SETTINGS: generateOpt(
    EVENT_NAME.AUTOMATIC_SECURITY_CHECKS_ENABLED_FROM_SETTINGS,
  ),
  AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_SETTINGS: generateOpt(
    EVENT_NAME.AUTOMATIC_SECURITY_CHECKS_DISABLED_FROM_SETTINGS,
  ),
  SCREENSHOT_WARNING: generateOpt(EVENT_NAME.SCREENSHOT_WARNING),
  SCREENSHOT_LEARN_MORE: generateOpt(EVENT_NAME.SCREENSHOT_LEARN_MORE),
  SCREENSHOT_OK: generateOpt(EVENT_NAME.SCREENSHOT_OK),
  SRP_SCREENSHOT_ATTEMPTED: generateOpt(EVENT_NAME.SRP_SCREENSHOT_ATTEMPTED),
  USER_TERMS_SHOWN: generateOpt(EVENT_NAME.USER_TERMS_SHOWN),
  USER_TERMS_ACCEPTED: generateOpt(EVENT_NAME.USER_TERMS_ACCEPTED),
  NOTIFICATIONS_SETTINGS_UPDATED: generateOpt(
    EVENT_NAME.NOTIFICATIONS_SETTINGS_UPDATED,
  ),
  SRP_REVEAL_QUIZ_PROMPT_SEEN: generateOpt(
    EVENT_NAME.SRP_REVEAL_QUIZ_PROMPT_SEEN,
  ),
  SRP_REVEAL_START_CTA_SELECTED: generateOpt(
    EVENT_NAME.SRP_REVEAL_START_CTA_SELECTED,
  ),
  SRP_REVEAL_FIRST_QUESTION_SEEN: generateOpt(
    EVENT_NAME.SRP_REVEAL_FIRST_QUESTION_SEEN,
  ),
  SRP_REVEAL_FIRST_QUESTION_WRONG_ANSWER: generateOpt(
    EVENT_NAME.SRP_REVEAL_FIRST_QUESTION_WRONG_ANSWER,
  ),
  SRP_REVEAL_FIRST_QUESTION_RIGHT_ASNWER: generateOpt(
    EVENT_NAME.SRP_REVEAL_FIRST_QUESTION_RIGHT_ASNWER,
  ),
  SRP_REVEAL_SECOND_QUESTION_SEEN: generateOpt(
    EVENT_NAME.SRP_REVEAL_SECOND_QUESTION_SEEN,
  ),
  SRP_REVEAL_SECOND_QUESTION_WRONG_ANSWER: generateOpt(
    EVENT_NAME.SRP_REVEAL_SECOND_QUESTION_WRONG_ANSWER,
  ),
  SRP_REVEAL_SECOND_QUESTION_RIGHT_ASNWER: generateOpt(
    EVENT_NAME.SRP_REVEAL_SECOND_QUESTION_RIGHT_ASNWER,
  ),
  OPEN_DAPP_PERMISSIONS: generateOpt(EVENT_NAME.OPEN_DAPP_PERMISSIONS),
  REVOKE_ACCOUNT_DAPP_PERMISSIONS: generateOpt(
    EVENT_NAME.CHANGE_DAPP_PERMISSIONS,
    ACTIONS.PERMISSION_REVOKE_ACCOUNT,
  ),
  ADD_ACCOUNT_DAPP_PERMISSIONS: generateOpt(
    EVENT_NAME.CHANGE_DAPP_PERMISSIONS,
    ACTIONS.PERMISSION_NEW_ACCOUNT,
  ),
  BROWSER_SWITCH_TAB: generateOpt(EVENT_NAME.BROWSER_SWITCH_TAB),

  // Vault corruption
  VAULT_CORRUPTION_DETECTED: generateOpt(EVENT_NAME.VAULT_CORRUPTION_DETECTED),
  VAULT_CORRUPTION_RESTORE_WALLET_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.VAULT_CORRUPTION_RESTORE_WALLET_SCREEN_VIEWED,
  ),
  VAULT_CORRUPTION_RESTORE_WALLET_BUTTON_PRESSED: generateOpt(
    EVENT_NAME.VAULT_CORRUPTION_RESTORE_WALLET_BUTTON_PRESSED,
  ),
  VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_SCREEN_VIEWED,
  ),
  VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_CONTINUE_BUTTON_PRESSED:
    generateOpt(
      EVENT_NAME.VAULT_CORRUPTION_WALLET_SUCCESSFULLY_RESTORED_CONTINUE_BUTTON_PRESSED,
    ),
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.VAULT_CORRUPTION_WALLET_RESET_NEEDED_SCREEN_VIEWED,
  ),
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_TRY_AGAIN_BUTTON_PRESSED: generateOpt(
    EVENT_NAME.VAULT_CORRUPTION_WALLET_RESET_NEEDED_TRY_AGAIN_BUTTON_PRESSED,
  ),
  VAULT_CORRUPTION_WALLET_RESET_NEEDED_CREATE_NEW_WALLET_BUTTON_PRESSED:
    generateOpt(
      EVENT_NAME.VAULT_CORRUPTION_WALLET_RESET_NEEDED_CREATE_NEW_WALLET_BUTTON_PRESSED,
    ),

  // Login screen
  LOGIN_SCREEN_VIEWED: generateOpt(EVENT_NAME.LOGIN_SCREEN_VIEWED),
  APP_UNLOCKED: generateOpt(EVENT_NAME.APP_UNLOCKED),

  // Delete Wallet Modal
  RESET_WALLET_CONFIRMED: generateOpt(EVENT_NAME.RESET_WALLET_CONFIRMED),

  // Tab Bar Actions
  ACTIONS_BUTTON_CLICKED: generateOpt(EVENT_NAME.ACTIONS_BUTTON_CLICKED),
  RECEIVE_BUTTON_CLICKED: generateOpt(EVENT_NAME.RECEIVE_BUTTON_CLICKED),
  SWAP_BUTTON_CLICKED: generateOpt(EVENT_NAME.SWAP_BUTTON_CLICKED),
  SEND_BUTTON_CLICKED: generateOpt(EVENT_NAME.SEND_BUTTON_CLICKED),
  ACTION_BUTTON_CLICKED: generateOpt(EVENT_NAME.ACTION_BUTTON_CLICKED),
  EARN_BUTTON_CLICKED: generateOpt(EVENT_NAME.EARN_BUTTON_CLICKED),
  NETWORK_SELECTOR_PRESSED: generateOpt(EVENT_NAME.NETWORK_SELECTOR),

  // Edit account name
  ACCOUNT_RENAMED: generateOpt(EVENT_NAME.ACCOUNT_RENAMED),

  // Settings
  SETTINGS_UPDATED: generateOpt(EVENT_NAME.SETTINGS_UPDATED),

  // Experimental Settings
  SETTINGS_SECURITY_ALERTS_ENABLED: generateOpt(EVENT_NAME.SETTINGS_UPDATED),

  // Remove an account
  ACCOUNT_REMOVED: generateOpt(EVENT_NAME.ACCOUNT_REMOVED),
  ACCOUNT_REMOVE_FAILED: generateOpt(EVENT_NAME.ACCOUNT_REMOVE_FAILED),
  ACCOUNT_ADDED: generateOpt(EVENT_NAME.ACCOUNT_ADDED),

  // Smart transactions
  SMART_TRANSACTION_OPT_IN: generateOpt(EVENT_NAME.SMART_TRANSACTION_OPT_IN),

  // Dismiss smart account upgrade suggestion
  DISMISS_SMART_ACCOUNT_SUGGESTION_ENABLED: generateOpt(
    EVENT_NAME.DISMISS_SMART_ACCOUNT_SUGGESTION_ENABLED,
  ),

  // Notifications
  ALL_NOTIFICATIONS: generateOpt(
    EVENT_NAME.ALL_NOTIFICATIONS,
    ACTIONS.SELECTS_ALL_NOTIFICATIONS,
  ),
  WALLET_NOTIFICATIONS: generateOpt(
    EVENT_NAME.WALLET_NOTIFICATIONS,
    ACTIONS.SELECTS_WALLET_NOTIFICATIONS,
  ),
  ANNOUCEMENTS_NOTIFICATIONS: generateOpt(
    EVENT_NAME.ANNOUCEMENTS_NOTIFICATIONS,
    ACTIONS.SELECTS_ANNOUCEMENTS_NOTIFICATIONS,
  ),
  NOTIFICATIONS_MENU_OPENED: generateOpt(EVENT_NAME.NOTIFICATIONS_MENU_OPENED),
  NOTIFICATION_CLICKED: generateOpt(EVENT_NAME.NOTIFICATION_CLICKED),
  NOTIFICATIONS_MARKED_ALL_AS_READ: generateOpt(
    EVENT_NAME.NOTIFICATIONS_MARKED_ALL_AS_READ,
  ),
  NOTIFICATION_DETAIL_ITEM_CLICKED: generateOpt(
    EVENT_NAME.NOTIFICATION_DETAIL_ITEM_CLICKED,
  ),

  // Push Notifications Flow
  PUSH_NOTIFICATION_PRE_PROMPT_VIEWED: generateOpt(
    EVENT_NAME.PUSH_NOTIFICATION_PRE_PROMPT_VIEWED,
  ),
  PUSH_NOTIFICATION_PRE_PROMPT_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.PUSH_NOTIFICATION_PRE_PROMPT_BUTTON_CLICKED,
  ),
  OS_PUSH_NOTIFICATION_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.OS_PUSH_NOTIFICATION_BUTTON_CLICKED,
  ),
  PUSH_NOTIFICATION_CLICKED: generateOpt(EVENT_NAME.PUSH_NOTIFICATION_CLICKED),
  PUSH_NOTIFICATIONS_DISABLED: generateOpt(
    EVENT_NAME.PUSH_NOTIFICATIONS_DISABLED,
  ),

  // Simulations
  INCOMPLETE_ASSET_DISPLAYED: generateOpt(
    EVENT_NAME.INCOMPLETE_ASSET_DISPLAYED,
  ),
  // Nft auto detection modal
  MULTI_RPC_MIGRATION_MODAL_ACCEPTED: generateOpt(
    EVENT_NAME.MULTI_RPC_MIGRATION_MODAL_ACCEPTED,
  ),
  LOGIN_DOWNLOAD_LOGS: generateOpt(EVENT_NAME.LOGIN_DOWNLOAD_LOGS),
  // Backup and sync
  ACCOUNTS_SYNC_ADDED: generateOpt(EVENT_NAME.ACCOUNTS_SYNC_ADDED),
  ACCOUNTS_SYNC_NAME_UPDATED: generateOpt(
    EVENT_NAME.ACCOUNTS_SYNC_NAME_UPDATED,
  ),
  ACCOUNTS_SYNC_ERRONEOUS_SITUATION: generateOpt(
    EVENT_NAME.ACCOUNTS_SYNC_ERRONEOUS_SITUATION,
  ),
  PROFILE_ACTIVITY_UPDATED: generateOpt(EVENT_NAME.PROFILE_ACTIVITY_UPDATED),
  // Profile metrics (proof of ownership)
  PROFILE_METRICS_SYNC_QUEUE_PROCESSED: generateOpt(
    EVENT_NAME.PROFILE_METRICS_SYNC_QUEUE_PROCESSED,
  ),
  PROFILE_METRICS_PROOF_RECONCILIATION_COMPLETED: generateOpt(
    EVENT_NAME.PROFILE_METRICS_PROOF_RECONCILIATION_COMPLETED,
  ),
  // Connection
  CONNECTION_DROPPED: generateOpt(EVENT_NAME.CONNECTION_DROPPED),
  CONNECTION_RESTORED: generateOpt(EVENT_NAME.CONNECTION_RESTORED),
  // Earn
  EARN_LEARN_MORE_CLICKED: generateOpt(EVENT_NAME.EARN_LEARN_MORE_CLICKED),
  EARN_DEPOSIT_REVIEW_CANCEL_CLICKED: generateOpt(
    EVENT_NAME.EARN_DEPOSIT_REVIEW_CANCEL_CLICKED,
  ),
  EARN_DEPOSIT_REVIEW_CONFIRM_CLICKED: generateOpt(
    EVENT_NAME.EARN_DEPOSIT_REVIEW_CONFIRM_CLICKED,
  ),
  EARN_ACTION_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_ACTION_BUTTON_CLICKED,
  ),
  EARN_INPUT_OPENED: generateOpt(EVENT_NAME.EARN_INPUT_OPENED),
  EARN_INPUT_BACK_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_INPUT_BACK_BUTTON_CLICKED,
  ),
  EARN_INPUT_VALUE_CHANGED: generateOpt(EVENT_NAME.EARN_INPUT_VALUE_CHANGED),
  EARN_REVIEW_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_REVIEW_BUTTON_CLICKED,
  ),
  EARN_CONFIRMATION_PAGE_VIEWED: generateOpt(
    EVENT_NAME.EARN_CONFIRMATION_PAGE_VIEWED,
  ),
  EARN_ACTION_SUBMITTED: generateOpt(EVENT_NAME.EARN_ACTION_SUBMITTED),
  EARN_TRANSACTION_INITIATED: generateOpt(
    EVENT_NAME.EARN_TRANSACTION_INITIATED,
  ),
  EARN_TRANSACTION_APPROVED: generateOpt(EVENT_NAME.EARN_TRANSACTION_APPROVED),
  EARN_TRANSACTION_REJECTED: generateOpt(EVENT_NAME.EARN_TRANSACTION_REJECTED),
  EARN_TRANSACTION_SUBMITTED: generateOpt(
    EVENT_NAME.EARN_TRANSACTION_SUBMITTED,
  ),
  EARN_TRANSACTION_CONFIRMED: generateOpt(
    EVENT_NAME.EARN_TRANSACTION_CONFIRMED,
  ),
  EARN_TRANSACTION_FAILED: generateOpt(EVENT_NAME.EARN_TRANSACTION_FAILED),
  EARN_TRANSACTION_DROPPED: generateOpt(EVENT_NAME.EARN_TRANSACTION_DROPPED),
  EARN_WITHDRAWAL_REVIEW_CANCEL_CLICKED: generateOpt(
    EVENT_NAME.EARN_WITHDRAWAL_REVIEW_CANCEL_CLICKED,
  ),
  EARN_LENDING_FAQ_LINK_OPENED: generateOpt(
    EVENT_NAME.EARN_LENDING_FAQ_LINK_OPENED,
  ),
  EARN_INPUT_INSUFFICIENT_BALANCE: generateOpt(
    EVENT_NAME.EARN_INPUT_INSUFFICIENT_BALANCE,
  ),
  EARN_INPUT_CURRENCY_SWITCH_CLICKED: generateOpt(
    EVENT_NAME.EARN_INPUT_CURRENCY_SWITCH_CLICKED,
  ),
  EARN_LENDING_DEPOSIT_MORE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_LENDING_DEPOSIT_MORE_BUTTON_CLICKED,
  ),
  EARN_LENDING_WITHDRAW_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_LENDING_WITHDRAW_BUTTON_CLICKED,
  ),
  EARN_LENDING_WITHDRAW_CONFIRMATION_BACK_CLICKED: generateOpt(
    EVENT_NAME.EARN_LENDING_WITHDRAW_CONFIRMATION_BACK_CLICKED,
  ),
  EARN_MODULE_SURFACE_VIEWED: generateOpt(
    EVENT_NAME.EARN_MODULE_SURFACE_VIEWED,
  ),
  EARN_MODULE_SURFACE_CLICKED: generateOpt(
    EVENT_NAME.EARN_MODULE_SURFACE_CLICKED,
  ),
  EARN_MODULE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.EARN_MODULE_BUTTON_CLICKED,
  ),
  // Stake
  REVIEW_STAKE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.REVIEW_STAKE_BUTTON_CLICKED,
  ),
  REVIEW_UNSTAKE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.REVIEW_UNSTAKE_BUTTON_CLICKED,
  ),
  STAKE_INPUT_QUICK_AMOUNT_CLICKED: generateOpt(
    EVENT_NAME.STAKE_INPUT_QUICK_AMOUNT_CLICKED,
  ),
  UNSTAKE_INPUT_QUICK_AMOUNT_CLICKED: generateOpt(
    EVENT_NAME.UNSTAKE_INPUT_QUICK_AMOUNT_CLICKED,
  ),
  STAKE_WITHDRAW_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.STAKE_WITHDRAW_BUTTON_CLICKED,
  ),
  STAKE_CLAIM_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.STAKE_CLAIM_BUTTON_CLICKED,
  ),
  STAKE_LEARN_MORE_CLICKED: generateOpt(EVENT_NAME.STAKE_LEARN_MORE_CLICKED),
  STAKE_CANCEL_CLICKED: generateOpt(EVENT_NAME.STAKE_CANCEL_CLICKED),
  STAKE_CONFIRMATION_BACK_CLICKED: generateOpt(
    EVENT_NAME.STAKE_CONFIRMATION_BACK_CLICKED,
  ),
  STAKE_TRANSACTION_INITIATED: generateOpt(
    EVENT_NAME.STAKE_TRANSACTION_INITIATED,
  ),
  STAKE_TRANSACTION_APPROVED: generateOpt(
    EVENT_NAME.STAKE_TRANSACTION_APPROVED,
  ),
  STAKE_TRANSACTION_REJECTED: generateOpt(
    EVENT_NAME.STAKE_TRANSACTION_REJECTED,
  ),
  STAKE_TRANSACTION_FAILED: generateOpt(EVENT_NAME.STAKE_TRANSACTION_FAILED),
  STAKE_TRANSACTION_CONFIRMED: generateOpt(
    EVENT_NAME.STAKE_TRANSACTION_CONFIRMED,
  ),
  STAKE_TRANSACTION_SUBMITTED: generateOpt(
    EVENT_NAME.STAKE_TRANSACTION_SUBMITTED,
  ),
  STAKE_GAS_COST_IMPACT_WARNING_TRIGGERED: generateOpt(
    EVENT_NAME.STAKE_GAS_COST_IMPACT_WARNING_TRIGGERED,
  ),
  STAKE_GAS_COST_IMPACT_CANCEL_CLICKED: generateOpt(
    EVENT_NAME.STAKE_GAS_COST_IMPACT_CANCEL_CLICKED,
  ),
  STAKE_GAS_COST_IMPACT_PROCEEDED_CLICKED: generateOpt(
    EVENT_NAME.STAKE_GAS_COST_IMPACT_PROCEEDED_CLICKED,
  ),
  UNSTAKE_INPUT_CURRENCY_SWITCH_CLICKED: generateOpt(
    EVENT_NAME.UNSTAKE_INPUT_CURRENCY_SWITCH_CLICKED,
  ),
  UNSTAKE_CANCEL_CLICKED: generateOpt(EVENT_NAME.UNSTAKE_CANCEL_CLICKED),
  UNSTAKE_CONFIRMATION_BACK_CLICKED: generateOpt(
    EVENT_NAME.UNSTAKE_CONFIRMATION_BACK_CLICKED,
  ),
  UNSTAKE_TRANSACTION_INITIATED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_INITIATED,
  ),
  UNSTAKE_TRANSACTION_APPROVED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_APPROVED,
  ),
  UNSTAKE_TRANSACTION_REJECTED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_REJECTED,
  ),
  UNSTAKE_TRANSACTION_FAILED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_FAILED,
  ),
  UNSTAKE_TRANSACTION_CONFIRMED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_CONFIRMED,
  ),
  UNSTAKE_TRANSACTION_SUBMITTED: generateOpt(
    EVENT_NAME.UNSTAKE_TRANSACTION_SUBMITTED,
  ),
  VISITED_ETH_OVERVIEW_WITH_STAKED_POSITIONS: generateOpt(
    EVENT_NAME.VISITED_ETH_OVERVIEW_WITH_STAKED_POSITIONS,
  ),
  EARN_TOKEN_LIST_ITEM_CLICKED: generateOpt(
    EVENT_NAME.EARN_TOKEN_LIST_ITEM_CLICKED,
  ),
  TOKEN_DETAILS_OPENED: generateOpt(EVENT_NAME.TOKEN_DETAILS_OPENED),
  TOKEN_DETAILS_CLOSED: generateOpt(EVENT_NAME.TOKEN_DETAILS_CLOSED),
  TOKEN_DETAILS_SHARED: generateOpt(EVENT_NAME.TOKEN_DETAILS_SHARED),
  WATCHLIST_TOKEN_ADDED: generateOpt(EVENT_NAME.WATCHLIST_TOKEN_ADDED),
  WATCHLIST_TOKEN_REMOVED: generateOpt(EVENT_NAME.WATCHLIST_TOKEN_REMOVED),
  WATCHLIST_PAGE_VIEWED: generateOpt(EVENT_NAME.WATCHLIST_PAGE_VIEWED),
  UNIFIED_WATCHLIST_PAGE_VIEWED: generateOpt(
    EVENT_NAME.UNIFIED_WATCHLIST_PAGE_VIEWED,
  ),
  UNIFIED_WATCHLIST_FILTER_SELECTED: generateOpt(
    EVENT_NAME.UNIFIED_WATCHLIST_FILTER_SELECTED,
  ),
  TOKEN_DETAILS_CTA_CLICKED: generateOpt(EVENT_NAME.TOKEN_DETAILS_CTA_CLICKED),
  TOKEN_DETAILS_TAB_VIEWED: generateOpt(EVENT_NAME.TOKEN_DETAILS_TAB_VIEWED),
  TOKEN_DETAILS_SECURITY_PILL_CLICKED: generateOpt(
    EVENT_NAME.TOKEN_DETAILS_SECURITY_PILL_CLICKED,
  ),
  TOKEN_DETAILS_CONTRACT_SECURITY_OPENED: generateOpt(
    EVENT_NAME.TOKEN_DETAILS_CONTRACT_SECURITY_OPENED,
  ),
  TOKEN_DETAILS_ACTION_CLICKED: generateOpt(
    EVENT_NAME.TOKEN_DETAILS_ACTION_CLICKED,
  ),
  CHART_INTERACTED: generateOpt(EVENT_NAME.CHART_INTERACTED),
  CHART_EMPTY_DISPLAYED: generateOpt(EVENT_NAME.CHART_EMPTY_DISPLAYED),
  CHART_SOCIAL_MARKERS_VIEWED: generateOpt(
    EVENT_NAME.CHART_SOCIAL_MARKERS_VIEWED,
  ),
  CHART_SOCIAL_MARKERS_INTERACTED: generateOpt(
    EVENT_NAME.CHART_SOCIAL_MARKERS_INTERACTED,
  ),
  SECURITY_TRUST_BOTTOM_SHEET_OPENED: generateOpt(
    EVENT_NAME.SECURITY_TRUST_BOTTOM_SHEET_OPENED,
  ),
  SECURITY_TRUST_BOTTOM_SHEET_ACTION_TAKEN: generateOpt(
    EVENT_NAME.SECURITY_TRUST_BOTTOM_SHEET_ACTION_TAKEN,
  ),
  TOKEN_DETAILS_SECURITY_SECTION_VIEWED: generateOpt(
    EVENT_NAME.TOKEN_DETAILS_SECURITY_SECTION_VIEWED,
  ),
  TOKEN_DETAILS_SECURITY_SECTION_CLICKED: generateOpt(
    EVENT_NAME.TOKEN_DETAILS_SECURITY_SECTION_CLICKED,
  ),
  SECURITY_PAGE_VIEWED: generateOpt(EVENT_NAME.SECURITY_PAGE_VIEWED),
  SECURITY_PAGE_CTA_CLICKED: generateOpt(EVENT_NAME.SECURITY_PAGE_CTA_CLICKED),
  SECURITY_PAGE_DISMISSED: generateOpt(EVENT_NAME.SECURITY_PAGE_DISMISSED),

  // Limit/Recurring Swaps
  ADVANCED_ORDER_PAGE_VIEWED: generateOpt(
    EVENT_NAME.ADVANCED_ORDER_PAGE_VIEWED,
  ),
  ADVANCED_ORDER_ASSET_SEARCH_EMPTY_RESULTS: generateOpt(
    EVENT_NAME.ADVANCED_ORDER_ASSET_SEARCH_EMPTY_RESULTS,
  ),
  ADVANCED_ORDER_SUBMITTED: generateOpt(EVENT_NAME.ADVANCED_ORDER_SUBMITTED),
  ADVANCED_ORDER_COMPLETED: generateOpt(EVENT_NAME.ADVANCED_ORDER_COMPLETED),
  ADVANCED_ORDER_FAILED: generateOpt(EVENT_NAME.ADVANCED_ORDER_FAILED),

  // Bridge
  SWAP_PAGE_VIEWED: generateOpt(EVENT_NAME.SWAP_PAGE_VIEWED),
  SWAPBRIDGE_STATUS_MODAL_VIEWED: generateOpt(
    EVENT_NAME.SWAPBRIDGE_STATUS_MODAL_VIEWED,
  ),
  SWAPBRIDGE_STATUS_MODAL_DISMISSED: generateOpt(
    EVENT_NAME.SWAPBRIDGE_STATUS_MODAL_DISMISSED,
  ),
  SWAPBRIDGE_STATUS_MODAL_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.SWAPBRIDGE_STATUS_MODAL_BUTTON_CLICKED,
  ),
  ASSET_VIEWED: generateOpt(EVENT_NAME.ASSET_VIEWED),

  // RPC Failover
  RPC_SERVICE_UNAVAILABLE: generateOpt(EVENT_NAME.RPC_SERVICE_UNAVAILABLE),
  RPC_SERVICE_DEGRADED: generateOpt(EVENT_NAME.RPC_SERVICE_DEGRADED),

  // NETWORK CONNECTION BANNER
  NETWORK_CONNECTION_BANNER_SHOWN: generateOpt(
    EVENT_NAME.NETWORK_CONNECTION_BANNER_SHOWN,
  ),
  NETWORK_CONNECTION_BANNER_HIDDEN: generateOpt(
    EVENT_NAME.NETWORK_CONNECTION_BANNER_HIDDEN,
  ),
  NETWORK_CONNECTION_BANNER_UPDATE_RPC_CLICKED: generateOpt(
    EVENT_NAME.NETWORK_CONNECTION_BANNER_UPDATE_RPC_CLICKED,
  ),
  NETWORK_CONNECTION_BANNER_SWITCH_TO_METAMASK_DEFAULT_RPC_CLICKED: generateOpt(
    EVENT_NAME.NETWORK_CONNECTION_BANNER_SWITCH_TO_METAMASK_DEFAULT_RPC_CLICKED,
  ),
  NetworkConnectionBannerRpcUpdated: generateOpt(
    EVENT_NAME.NetworkConnectionBannerRpcUpdated,
  ),

  // Multi SRP
  IMPORT_SECRET_RECOVERY_PHRASE_CLICKED: generateOpt(
    EVENT_NAME.IMPORT_SECRET_RECOVERY_PHRASE_CLICKED,
  ),
  IMPORT_SECRET_RECOVERY_PHRASE_COMPLETED: generateOpt(
    EVENT_NAME.IMPORT_SECRET_RECOVERY_PHRASE_COMPLETED,
  ),
  CREATE_SECRET_RECOVERY_PHRASE_CLICKED: generateOpt(
    EVENT_NAME.CREATE_SECRET_RECOVERY_PHRASE_CLICKED,
  ),
  CREATE_SECRET_RECOVERY_PHRASE_COMPLETED: generateOpt(
    EVENT_NAME.CREATE_SECRET_RECOVERY_PHRASE_COMPLETED,
  ),
  CREATE_SECRET_RECOVERY_PHRASE_FAILED: generateOpt(
    EVENT_NAME.CREATE_SECRET_RECOVERY_PHRASE_FAILED,
  ),
  SECRET_RECOVERY_PHRASE_PICKER_CLICKED: generateOpt(
    EVENT_NAME.SECRET_RECOVERY_PHRASE_PICKER_CLICKED,
  ),

  // Deep Link Analytics
  DEEP_LINK_USED: generateOpt(EVENT_NAME.DEEP_LINK_USED),

  // Perps Events - Consolidated
  PERPS_WITHDRAWAL_TRANSACTION: generateOpt(
    EVENT_NAME.PERPS_WITHDRAWAL_TRANSACTION,
  ),
  PERPS_TRADE_TRANSACTION: generateOpt(EVENT_NAME.PERPS_TRADE_TRANSACTION),
  PERPS_POSITION_CLOSE_TRANSACTION: generateOpt(
    EVENT_NAME.PERPS_POSITION_CLOSE_TRANSACTION,
  ),
  PERPS_MARGIN_ADJUSTMENT_TRANSACTION: generateOpt(
    EVENT_NAME.PERPS_MARGIN_ADJUSTMENT_TRANSACTION,
  ),
  PERPS_ORDER_CANCEL_TRANSACTION: generateOpt(
    EVENT_NAME.PERPS_ORDER_CANCEL_TRANSACTION,
  ),
  PERPS_SCREEN_VIEWED: generateOpt(EVENT_NAME.PERPS_SCREEN_VIEWED),
  PERPS_UI_INTERACTION: generateOpt(EVENT_NAME.PERPS_UI_INTERACTION),
  PERPS_CHART_INDICATOR_INTERACTED: generateOpt(
    EVENT_NAME.PERPS_CHART_INDICATOR_INTERACTED,
  ),
  PERPS_RISK_MANAGEMENT: generateOpt(EVENT_NAME.PERPS_RISK_MANAGEMENT),
  PERPS_ERROR: generateOpt(EVENT_NAME.PERPS_ERROR),
  PERPS_ACCOUNT_SETUP: generateOpt(EVENT_NAME.PERPS_ACCOUNT_SETUP),
  PERPS_TRANSACTION_CONSIDERED: generateOpt(
    EVENT_NAME.PERPS_TRANSACTION_CONSIDERED,
  ),
  PERPS_TRADE_QUOTE_RECEIVED: generateOpt(
    EVENT_NAME.PERPS_TRADE_QUOTE_RECEIVED,
  ),
  PERPS_SEARCH_QUERY: generateOpt(EVENT_NAME.PERPS_SEARCH_QUERY),
  PERPS_SEARCH_RESULT_TAPPED: generateOpt(
    EVENT_NAME.PERPS_SEARCH_RESULT_TAPPED,
  ),
  PERPS_SEARCH_ABANDONED: generateOpt(EVENT_NAME.PERPS_SEARCH_ABANDONED),

  // Asset Filter
  ASSET_FILTER_SELECTED: generateOpt(EVENT_NAME.ASSET_FILTER_SELECTED),
  ASSET_FILTER_CUSTOM_SELECTED: generateOpt(
    EVENT_NAME.ASSET_FILTER_CUSTOM_SELECTED,
  ),
  // Market Insights
  MARKET_INSIGHTS_CARD_SCROLLED_TO_VIEW: generateOpt(
    EVENT_NAME.MARKET_INSIGHTS_CARD_SCROLLED_TO_VIEW,
  ),
  MARKET_INSIGHTS_OPENED: generateOpt(EVENT_NAME.MARKET_INSIGHTS_OPENED),
  MARKET_INSIGHTS_VIEWED: generateOpt(EVENT_NAME.MARKET_INSIGHTS_VIEWED),
  MARKET_INSIGHTS_INTERACTION: generateOpt(
    EVENT_NAME.MARKET_INSIGHTS_INTERACTION,
  ),
  MARKET_INSIGHTS_CLOSED: generateOpt(EVENT_NAME.MARKET_INSIGHTS_CLOSED),
  // Whats Happening
  WHATS_HAPPENING_CARD_SCROLLED_TO_VIEW: generateOpt(
    EVENT_NAME.WHATS_HAPPENING_CARD_SCROLLED_TO_VIEW,
  ),
  WHATS_HAPPENING_DETAILS_OPENED: generateOpt(
    EVENT_NAME.WHATS_HAPPENING_DETAILS_OPENED,
  ),
  WHATS_HAPPENING_DETAILS_VIEWED: generateOpt(
    EVENT_NAME.WHATS_HAPPENING_DETAILS_VIEWED,
  ),
  WHATS_HAPPENING_INTERACTED: generateOpt(
    EVENT_NAME.WHATS_HAPPENING_INTERACTED,
  ),
  WHATS_HAPPENING_DETAILS_CLOSED: generateOpt(
    EVENT_NAME.WHATS_HAPPENING_DETAILS_CLOSED,
  ),
  // Card
  CARD_BUTTON_VIEWED: generateOpt(EVENT_NAME.CARD_BUTTON_VIEWED),
  CARD_HOME_CLICKED: generateOpt(EVENT_NAME.CARD_HOME_CLICKED),
  CARD_HOME_VIEWED: generateOpt(EVENT_NAME.CARD_HOME_VIEWED),
  CARD_HOME_ERROR: generateOpt(EVENT_NAME.CARD_HOME_ERROR),
  CARD_ADD_FUNDS_CLICKED: generateOpt(EVENT_NAME.CARD_ADD_FUNDS_CLICKED),
  CARD_ADD_FUNDS_SWAPS_CLICKED: generateOpt(
    EVENT_NAME.CARD_ADD_FUNDS_SWAPS_CLICKED,
  ),
  CARD_ADD_FUNDS_DEPOSIT_CLICKED: generateOpt(
    EVENT_NAME.CARD_ADD_FUNDS_DEPOSIT_CLICKED,
  ),
  CARD_VIEWED: generateOpt(EVENT_NAME.CARD_VIEWED),
  CARD_BUTTON_CLICKED: generateOpt(EVENT_NAME.CARD_BUTTON_CLICKED),
  CARD_PASSWORD_RESET_COMPLETED: generateOpt(
    EVENT_NAME.CARD_PASSWORD_RESET_COMPLETED,
  ),
  CARD_DELEGATION_PROCESS_STARTED: generateOpt(
    EVENT_NAME.CARD_DELEGATION_PROCESS_STARTED,
  ),
  CARD_DELEGATION_PROCESS_COMPLETED: generateOpt(
    EVENT_NAME.CARD_DELEGATION_PROCESS_COMPLETED,
  ),
  CARD_DELEGATION_PROCESS_FAILED: generateOpt(
    EVENT_NAME.CARD_DELEGATION_PROCESS_FAILED,
  ),
  CARD_DELEGATION_PROCESS_USER_CANCELED: generateOpt(
    EVENT_NAME.CARD_DELEGATION_PROCESS_USER_CANCELED,
  ),
  CARD_SIWE_AUTH_STARTED: generateOpt(EVENT_NAME.CARD_SIWE_AUTH_STARTED),
  CARD_SIWE_AUTH_COMPLETED: generateOpt(EVENT_NAME.CARD_SIWE_AUTH_COMPLETED),
  CARD_SIWE_AUTH_FAILED: generateOpt(EVENT_NAME.CARD_SIWE_AUTH_FAILED),
  CARD_SIGN_IN_RESOLVED: generateOpt(EVENT_NAME.CARD_SIGN_IN_RESOLVED),
  CARD_FUNDING_PROCESS_STARTED: generateOpt(
    EVENT_NAME.CARD_FUNDING_PROCESS_STARTED,
  ),
  CARD_FUNDING_PROCESS_COMPLETED: generateOpt(
    EVENT_NAME.CARD_FUNDING_PROCESS_COMPLETED,
  ),
  CARD_FUNDING_PROCESS_FAILED: generateOpt(
    EVENT_NAME.CARD_FUNDING_PROCESS_FAILED,
  ),
  CARD_FUNDING_PROCESS_USER_CANCELED: generateOpt(
    EVENT_NAME.CARD_FUNDING_PROCESS_USER_CANCELED,
  ),
  CARD_MONEY_ACCOUNT_LINKING_STARTED: generateOpt(
    EVENT_NAME.CARD_MONEY_ACCOUNT_LINKING_STARTED,
  ),
  CARD_MONEY_ACCOUNT_LINKING_COMPLETED: generateOpt(
    EVENT_NAME.CARD_MONEY_ACCOUNT_LINKING_COMPLETED,
  ),
  CARD_MONEY_ACCOUNT_LINKING_FAILED: generateOpt(
    EVENT_NAME.CARD_MONEY_ACCOUNT_LINKING_FAILED,
  ),
  CARD_PUSH_PROVISIONING_STARTED: generateOpt(
    EVENT_NAME.CARD_PUSH_PROVISIONING_STARTED,
  ),
  CARD_PUSH_PROVISIONING_COMPLETED: generateOpt(
    EVENT_NAME.CARD_PUSH_PROVISIONING_COMPLETED,
  ),
  CARD_PUSH_PROVISIONING_FAILED: generateOpt(
    EVENT_NAME.CARD_PUSH_PROVISIONING_FAILED,
  ),
  CARD_PUSH_PROVISIONING_CANCELED: generateOpt(
    EVENT_NAME.CARD_PUSH_PROVISIONING_CANCELED,
  ),
  CARD_METAL_CHECKOUT_VIEWED: generateOpt(
    EVENT_NAME.CARD_METAL_CHECKOUT_VIEWED,
  ),
  CARD_METAL_CHECKOUT_STARTED: generateOpt(
    EVENT_NAME.CARD_METAL_CHECKOUT_STARTED,
  ),
  CARD_METAL_CHECKOUT_COMPLETED: generateOpt(
    EVENT_NAME.CARD_METAL_CHECKOUT_COMPLETED,
  ),
  CARD_METAL_CHECKOUT_FAILED: generateOpt(
    EVENT_NAME.CARD_METAL_CHECKOUT_FAILED,
  ),
  CARD_METAL_CHECKOUT_USER_CANCELED: generateOpt(
    EVENT_NAME.CARD_METAL_CHECKOUT_USER_CANCELED,
  ),
  CARD_TRANSACTION_HISTORY_OPENED: generateOpt(
    EVENT_NAME.CARD_TRANSACTION_HISTORY_OPENED,
  ),
  CARD_TRANSACTION_DETAILS_OPENED: generateOpt(
    EVENT_NAME.CARD_TRANSACTION_DETAILS_OPENED,
  ),
  CARD_TRANSACTION_REPORT_STARTED: generateOpt(
    EVENT_NAME.CARD_TRANSACTION_REPORT_STARTED,
  ),
  CARD_REDEEM_PROCESS_STARTED: generateOpt(
    EVENT_NAME.CARD_REDEEM_PROCESS_STARTED,
  ),
  CARD_REDEEM_PROCESS_COMPLETED: generateOpt(
    EVENT_NAME.CARD_REDEEM_PROCESS_COMPLETED,
  ),
  CARD_REDEEM_PROCESS_FAILED: generateOpt(
    EVENT_NAME.CARD_REDEEM_PROCESS_FAILED,
  ),
  CARD_LINK_SEEDED: generateOpt(EVENT_NAME.CARD_LINK_SEEDED),
  CARD_LINK_MISSED_AT_LOGIN: generateOpt(EVENT_NAME.CARD_LINK_MISSED_AT_LOGIN),
  // Rewards
  REWARDS_ACCOUNT_LINKING_STARTED: generateOpt(
    EVENT_NAME.REWARDS_ACCOUNT_LINKING_STARTED,
  ),
  REWARDS_ACCOUNT_LINKING_COMPLETED: generateOpt(
    EVENT_NAME.REWARDS_ACCOUNT_LINKING_COMPLETED,
  ),
  REWARDS_ACCOUNT_LINKING_FAILED: generateOpt(
    EVENT_NAME.REWARDS_ACCOUNT_LINKING_FAILED,
  ),
  REWARDS_ACTIVE_BOOST_CLICKED: generateOpt(
    EVENT_NAME.REWARDS_ACTIVE_BOOST_CLICKED,
  ),
  REWARDS_BENEFIT_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.REWARDS_BENEFIT_BUTTON_CLICKED,
  ),
  REWARDS_BENEFIT_DETAIL_VIEWED: generateOpt(
    EVENT_NAME.REWARDS_BENEFIT_DETAIL_VIEWED,
  ),
  REWARDS_DASHBOARD_VIEWED: generateOpt(EVENT_NAME.REWARDS_DASHBOARD_VIEWED),
  REWARDS_OPT_IN_STARTED: generateOpt(EVENT_NAME.REWARDS_OPT_IN_STARTED),
  REWARDS_OPT_IN_COMPLETED: generateOpt(EVENT_NAME.REWARDS_OPT_IN_COMPLETED),
  REWARDS_OPT_IN_FAILED: generateOpt(EVENT_NAME.REWARDS_OPT_IN_FAILED),
  REWARDS_OPT_OUT_STARTED: generateOpt(EVENT_NAME.REWARDS_OPT_OUT_STARTED),
  REWARDS_OPT_OUT_COMPLETED: generateOpt(EVENT_NAME.REWARDS_OPT_OUT_COMPLETED),
  REWARDS_OPT_OUT_FAILED: generateOpt(EVENT_NAME.REWARDS_OPT_OUT_FAILED),
  REWARDS_PAGE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.REWARDS_PAGE_BUTTON_CLICKED,
  ),
  REWARDS_MONEY_REFERRAL_CODE_SHARED: generateOpt(
    EVENT_NAME.REWARDS_MONEY_REFERRAL_CODE_SHARED,
  ),
  REWARDS_MONEY_REFERRAL_OFFER_INTERACTED: generateOpt(
    EVENT_NAME.REWARDS_MONEY_REFERRAL_OFFER_INTERACTED,
  ),
  REWARDS_REWARD_CLAIMED: generateOpt(EVENT_NAME.REWARDS_REWARD_CLAIMED),
  REWARDS_REWARD_VIEWED: generateOpt(EVENT_NAME.REWARDS_REWARD_VIEWED),
  REWARDS_SETTINGS_VIEWED: generateOpt(EVENT_NAME.REWARDS_SETTINGS_VIEWED),
  REWARDS_WAYS_TO_EARN_CTA_CLICKED: generateOpt(
    EVENT_NAME.REWARDS_WAYS_TO_EARN_CTA_CLICKED,
  ),
  REWARDS_VERSION_GUARD_VIEWED: generateOpt(
    EVENT_NAME.REWARDS_VERSION_GUARD_VIEWED,
  ),
  REWARDS_VERSION_GUARD_UPDATE_CLICKED: generateOpt(
    EVENT_NAME.REWARDS_VERSION_GUARD_UPDATE_CLICKED,
  ),
  REWARDS_CAMPAIGN_OPT_IN_COMPLETED: generateOpt(
    EVENT_NAME.REWARDS_CAMPAIGN_OPT_IN_COMPLETED,
  ),
  REWARDS_CAMPAIGN_OPT_IN_FAILED: generateOpt(
    EVENT_NAME.REWARDS_CAMPAIGN_OPT_IN_FAILED,
  ),
  REWARDS_CAMPAIGN_REMINDER_SUBSCRIBED: generateOpt(
    EVENT_NAME.REWARDS_CAMPAIGN_REMINDER_SUBSCRIBED,
  ),
  REWARDS_PAGE_VIEWED: generateOpt(EVENT_NAME.REWARDS_PAGE_VIEWED),
  REWARDS_MONEY_CLAIM_COMPLETED: generateOpt(
    EVENT_NAME.REWARDS_MONEY_CLAIM_COMPLETED,
  ),
  REWARDS_MONEY_CLAIM_FAILED: generateOpt(
    EVENT_NAME.REWARDS_MONEY_CLAIM_FAILED,
  ),
  // Predict
  PREDICT_TRADE_TRANSACTION: generateOpt(EVENT_NAME.PREDICT_TRADE_TRANSACTION),
  TRADE_CONSIDERED: generateOpt(EVENT_NAME.TRADE_CONSIDERED),
  TRADE_COMPLETED: generateOpt(EVENT_NAME.TRADE_COMPLETED),
  PREDICT_BETSLIP_DISMISSED: generateOpt(EVENT_NAME.PREDICT_BETSLIP_DISMISSED),
  PREDICT_MARKET_DETAILS_OPENED: generateOpt(
    EVENT_NAME.PREDICT_MARKET_DETAILS_OPENED,
  ),
  PREDICT_EMPTY_STATE_VIEWED: generateOpt(
    EVENT_NAME.PREDICT_EMPTY_STATE_VIEWED,
  ),
  PREDICT_EMPTY_STATE_CTA_CLICKED: generateOpt(
    EVENT_NAME.PREDICT_EMPTY_STATE_CTA_CLICKED,
  ),
  PREDICT_POSITION_VIEWED: generateOpt(EVENT_NAME.PREDICT_POSITION_VIEWED),
  PREDICT_ACTIVITY_VIEWED: generateOpt(EVENT_NAME.PREDICT_ACTIVITY_VIEWED),
  PREDICT_PORTFOLIO_INTERACTED: generateOpt(
    EVENT_NAME.PREDICT_PORTFOLIO_INTERACTED,
  ),
  PREDICT_CLAIM: generateOpt(EVENT_NAME.PREDICT_CLAIM),
  PREDICT_GEO_BLOCKED_TRIGGERED: generateOpt(
    EVENT_NAME.PREDICT_GEO_BLOCKED_TRIGGERED,
  ),
  PREDICT_BLOCKED: generateOpt(EVENT_NAME.PREDICT_BLOCKED),
  PREDICT_VENUE_SELECTION_CHANGED: generateOpt(
    EVENT_NAME.PREDICT_VENUE_SELECTION_CHANGED,
  ),
  PREDICT_VENUE_UNAVAILABLE: generateOpt(EVENT_NAME.PREDICT_VENUE_UNAVAILABLE),
  PREDICT_FEED_VIEWED: generateOpt(EVENT_NAME.PREDICT_FEED_VIEWED),
  PREDICT_CATEGORY_CLICKED: generateOpt(EVENT_NAME.PREDICT_CATEGORY_CLICKED),
  PREDICT_BANNER_ACTION: generateOpt(EVENT_NAME.PREDICT_BANNER_ACTION),
  PREDICT_SEARCH_INTERACTED: generateOpt(EVENT_NAME.PREDICT_SEARCH_INTERACTED),
  PREDICT_HOME_VIEWED: generateOpt(EVENT_NAME.PREDICT_HOME_VIEWED),
  PREDICT_HOME_SECTION_INTERACTION: generateOpt(
    EVENT_NAME.PREDICT_HOME_SECTION_INTERACTION,
  ),
  PREDICT_FEED_TAB_CHANGED: generateOpt(EVENT_NAME.PREDICT_FEED_TAB_CHANGED),
  PREDICT_FEED_FILTER_CHANGED: generateOpt(
    EVENT_NAME.PREDICT_FEED_FILTER_CHANGED,
  ),
  PREDICT_DEPOSIT: generateOpt(EVENT_NAME.PREDICT_DEPOSIT),
  PREDICT_WITHDRAW: generateOpt(EVENT_NAME.PREDICT_WITHDRAW),
  PREDICT_BALANCE_VIEWED: generateOpt(EVENT_NAME.PREDICT_BALANCE_VIEWED),
  PREDICT_FEED_INTERACTED: generateOpt(EVENT_NAME.PREDICT_FEED_INTERACTED),
  PREDICT_EVENT_VIEWED: generateOpt(EVENT_NAME.PREDICT_EVENT_VIEWED),
  PREDICT_ASSET_VIEWED: generateOpt(EVENT_NAME.PREDICT_ASSET_VIEWED),
  PREDICT_TRADE_CONSIDERED: generateOpt(EVENT_NAME.PREDICT_TRADE_CONSIDERED),
  PREDICT_TRADE_COMPLETED: generateOpt(EVENT_NAME.PREDICT_TRADE_COMPLETED),
  PREDICT_EVENT_INTERACTED: generateOpt(EVENT_NAME.PREDICT_EVENT_INTERACTED),
  PREDICT_SHARE: generateOpt(EVENT_NAME.PREDICT_SHARE),
  PREDICT_ORDER: generateOpt(EVENT_NAME.PREDICT_ORDER),
  PREDICT_ORDER_SHEET_INTERACTED: generateOpt(
    EVENT_NAME.PREDICT_ORDER_SHEET_INTERACTED,
  ),
  PREDICT_ACCOUNT_SETUP: generateOpt(EVENT_NAME.PREDICT_ACCOUNT_SETUP),
  PREDICT_ACCOUNT_READINESS_CHANGED: generateOpt(
    EVENT_NAME.PREDICT_ACCOUNT_READINESS_CHANGED,
  ),

  TRENDING_FEED_VIEWED: generateOpt(EVENT_NAME.TRENDING_FEED_VIEWED),

  EXPLORE_SEARCH_INTERACTED: generateOpt(EVENT_NAME.EXPLORE_SEARCH_INTERACTED),

  EXPLORE_INTERACTED: generateOpt(EVENT_NAME.EXPLORE_INTERACTED),

  // Share
  SHARE_ACTION: generateOpt(EVENT_NAME.SHARE_ACTION),

  // QR Scanner
  QR_SCANNER_OPENED: generateOpt(EVENT_NAME.QR_SCANNER_OPENED),
  QR_SCANNED: generateOpt(EVENT_NAME.QR_SCANNED),

  // Privacy Notice
  NOTICE_UPDATE_DISPLAYED: generateOpt(EVENT_NAME.NOTICE_UPDATE_DISPLAYED),

  // OTA Updates Modal
  OTA_UPDATES_MODAL_VIEWED: generateOpt(EVENT_NAME.OTA_UPDATES_MODAL_VIEWED),
  OTA_UPDATES_MODAL_PRIMARY_ACTION_CLICKED: generateOpt(
    EVENT_NAME.OTA_UPDATES_MODAL_PRIMARY_ACTION_CLICKED,
  ),

  // mUSD
  MUSD_CONVERSION_CTA_CLICKED: generateOpt(
    EVENT_NAME.MUSD_CONVERSION_CTA_CLICKED,
  ),
  MUSD_FULLSCREEN_ANNOUNCEMENT_DISPLAYED: generateOpt(
    EVENT_NAME.MUSD_FULLSCREEN_ANNOUNCEMENT_DISPLAYED,
  ),
  MUSD_FULLSCREEN_ANNOUNCEMENT_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.MUSD_FULLSCREEN_ANNOUNCEMENT_BUTTON_CLICKED,
  ),
  MUSD_CONVERSION_STATUS_UPDATED: generateOpt(
    EVENT_NAME.MUSD_CONVERSION_STATUS_UPDATED,
  ),
  MUSD_BONUS_TERMS_OF_USE_PRESSED: generateOpt(
    EVENT_NAME.MUSD_BONUS_TERMS_OF_USE_PRESSED,
  ),

  // Money Hub
  MONEY_HUB_SCREEN_VIEWED: generateOpt(EVENT_NAME.MONEY_HUB_SCREEN_VIEWED),
  MONEY_HUB_TOKEN_ROW_CONVERT_CLICKED: generateOpt(
    EVENT_NAME.MONEY_HUB_TOKEN_ROW_CONVERT_CLICKED,
  ),
  MONEY_HUB_CONVERT_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.MONEY_HUB_CONVERT_BUTTON_CLICKED,
  ),
  MONEY_HUB_SWAP_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.MONEY_HUB_SWAP_BUTTON_CLICKED,
  ),
  MONEY_HUB_BUY_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.MONEY_HUB_BUY_BUTTON_CLICKED,
  ),

  // Money
  MONEY_BUTTON_CLICKED: generateOpt(EVENT_NAME.MONEY_BUTTON_CLICKED),
  MONEY_SURFACE_CLICKED: generateOpt(EVENT_NAME.MONEY_SURFACE_CLICKED),
  MONEY_SURFACE_VIEWED: generateOpt(EVENT_NAME.MONEY_SURFACE_VIEWED),
  MONEY_ACCOUNT_CAMPAIGN_TRIGGERED: generateOpt(
    EVENT_NAME.MONEY_ACCOUNT_CAMPAIGN_TRIGGERED,
  ),
  MONEY_ONBOARDING_EVENT: generateOpt(EVENT_NAME.MONEY_ONBOARDING_EVENT),
  MONEY_TOOLTIP_CLICKED: generateOpt(EVENT_NAME.MONEY_TOOLTIP_CLICKED),
  MONEY_MFA_SETUP_STATUS_UPDATED: generateOpt(
    EVENT_NAME.MONEY_MFA_SETUP_STATUS_UPDATED,
  ),
  MONEY_VBA_TRANSACTION_UPDATED: generateOpt(
    EVENT_NAME.MONEY_VBA_TRANSACTION_UPDATED,
  ),

  // KYC (virtual bank account onboarding)
  KYC_VERIFICATION_UPDATED: generateOpt(EVENT_NAME.KYC_VERIFICATION_UPDATED),
  KYC_STATUS_UPDATED: generateOpt(EVENT_NAME.KYC_STATUS_UPDATED),

  // MFA kit
  MFA_FLOW_STATUS_UPDATED: generateOpt(EVENT_NAME.MFA_FLOW_STATUS_UPDATED),
  MFA_STEP_VIEWED: generateOpt(EVENT_NAME.MFA_STEP_VIEWED),
  MFA_ERROR_VIEWED: generateOpt(EVENT_NAME.MFA_ERROR_VIEWED),
  MFA_ERROR_CTA_CLICKED: generateOpt(EVENT_NAME.MFA_ERROR_CTA_CLICKED),
  MFA_METHOD_SELECTED: generateOpt(EVENT_NAME.MFA_METHOD_SELECTED),
  MFA_CODE_RESENT: generateOpt(EVENT_NAME.MFA_CODE_RESENT),

  // Money VBA and KYC onboarding
  MONEY_VBA_VENDOR_TERMS_UPDATED: generateOpt(
    EVENT_NAME.MONEY_VBA_VENDOR_TERMS_UPDATED,
  ),
  MONEY_VBA_AUTORAMP_CREATE_UPDATED: generateOpt(
    EVENT_NAME.MONEY_VBA_AUTORAMP_CREATE_UPDATED,
  ),
  MONEY_VBA_ERROR_VIEWED: generateOpt(EVENT_NAME.MONEY_VBA_ERROR_VIEWED),
  MONEY_VBA_DETAILS_VIEWED: generateOpt(EVENT_NAME.MONEY_VBA_DETAILS_VIEWED),
  KYC_IDENTITY_TERMS_UPDATED: generateOpt(
    EVENT_NAME.KYC_IDENTITY_TERMS_UPDATED,
  ),
  KYC_RESULT_VIEWED: generateOpt(EVENT_NAME.KYC_RESULT_VIEWED),

  // Social Leaderboard (follow trading)
  SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_LEADERBOARD_SCREEN_VIEWED,
  ),
  SOCIAL_TRADER_LEADERBOARD_CHAIN_FILTER_CHANGED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_LEADERBOARD_CHAIN_FILTER_CHANGED,
  ),
  SOCIAL_TRADER_LEADERBOARD_TRADER_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_LEADERBOARD_TRADER_CLICKED,
  ),
  SOCIAL_TRADER_PROFILE_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_PROFILE_SCREEN_VIEWED,
  ),
  SOCIAL_TRADER_PROFILE_TAB_CHANGED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_PROFILE_TAB_CHANGED,
  ),
  SOCIAL_TRADER_PROFILE_POSITION_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_PROFILE_POSITION_CLICKED,
  ),
  SOCIAL_TRADER_FOLLOW_INTERACTION: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_FOLLOW_INTERACTION,
  ),
  SOCIAL_FOLLOW_TRADING_TOKEN_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_FOLLOW_TRADING_TOKEN_SCREEN_VIEWED,
  ),
  SOCIAL_FOLLOW_TRADING_TOKEN_CTA_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_FOLLOW_TRADING_TOKEN_CTA_CLICKED,
  ),
  SOCIAL_FOLLOW_TRADING_TOKEN_DISMISSED: generateOpt(
    EVENT_NAME.SOCIAL_FOLLOW_TRADING_TOKEN_DISMISSED,
  ),
  SOCIAL_QUICK_BUY_SHEET_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_SHEET_VIEWED,
  ),
  SOCIAL_QUICK_BUY_AMOUNT_SELECTED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_AMOUNT_SELECTED,
  ),
  SOCIAL_QUICK_BUY_QUOTES_REQUESTED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_QUOTES_REQUESTED,
  ),
  SOCIAL_QUICK_BUY_QUOTES_RECEIVED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_QUOTES_RECEIVED,
  ),
  SOCIAL_QUICK_BUY_TRADE_SUBMITTED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_TRADE_SUBMITTED,
  ),
  SOCIAL_QUICK_BUY_TRADE_COMPLETED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_TRADE_COMPLETED,
  ),
  SOCIAL_QUICK_BUY_DISMISSED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_DISMISSED,
  ),
  SOCIAL_QUICK_BUY_INTERACTED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_BUY_INTERACTED,
  ),
  SOCIAL_QUICK_TRADE_MODE_TOGGLED: generateOpt(
    EVENT_NAME.SOCIAL_QUICK_TRADE_MODE_TOGGLED,
  ),
  SOCIAL_FOLLOW_TRADING_NOTIFICATION_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_FOLLOW_TRADING_NOTIFICATION_CLICKED,
  ),

  SOCIAL_TRADER_LEADERBOARD_VISIBILITY_TOGGLED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_LEADERBOARD_VISIBILITY_TOGGLED,
  ),
  SOCIAL_FOLLOW_TRADING_INTERACTION: generateOpt(
    EVENT_NAME.SOCIAL_FOLLOW_TRADING_INTERACTION,
  ),
  SOCIAL_TRADER_FEED_SCREEN_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_FEED_SCREEN_VIEWED,
  ),
  SOCIAL_TRADER_FEED_INTERACTION: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_FEED_INTERACTION,
  ),
  SOCIAL_TRADER_FEED_ITEM_TRADE_CLICKED: generateOpt(
    EVENT_NAME.SOCIAL_TRADER_FEED_ITEM_TRADE_CLICKED,
  ),
  SOCIAL_UI_INTERACTION: generateOpt(EVENT_NAME.SOCIAL_UI_INTERACTION),
  SOCIAL_SCREEN_VIEWED: generateOpt(EVENT_NAME.SOCIAL_SCREEN_VIEWED),
  SOCIAL_FEED_VIEWED: generateOpt(EVENT_NAME.SOCIAL_FEED_VIEWED),
  // Social V1 milestone events (TSA-1860)
  SOCIAL_ONBOARDING_VIEWED: generateOpt(EVENT_NAME.SOCIAL_ONBOARDING_VIEWED),
  SOCIAL_ONBOARDING_STEP_VIEWED: generateOpt(
    EVENT_NAME.SOCIAL_ONBOARDING_STEP_VIEWED,
  ),
  SOCIAL_ONBOARDING_DISMISSED: generateOpt(
    EVENT_NAME.SOCIAL_ONBOARDING_DISMISSED,
  ),
  SOCIAL_TERMS_ACCEPTED: generateOpt(EVENT_NAME.SOCIAL_TERMS_ACCEPTED),
  SOCIAL_X_SIGN_IN_STARTED: generateOpt(EVENT_NAME.SOCIAL_X_SIGN_IN_STARTED),
  SOCIAL_X_SIGN_IN_COMPLETED: generateOpt(
    EVENT_NAME.SOCIAL_X_SIGN_IN_COMPLETED,
  ),
  SOCIAL_X_SIGN_IN_CANCELLED: generateOpt(
    EVENT_NAME.SOCIAL_X_SIGN_IN_CANCELLED,
  ),
  SOCIAL_X_SIGN_IN_FAILED: generateOpt(EVENT_NAME.SOCIAL_X_SIGN_IN_FAILED),
  SOCIAL_PROFILE_CREATED: generateOpt(EVENT_NAME.SOCIAL_PROFILE_CREATED),
  SOCIAL_PROFILE_CREATION_FAILED: generateOpt(
    EVENT_NAME.SOCIAL_PROFILE_CREATION_FAILED,
  ),
  SOCIAL_POST_SUBMITTED: generateOpt(EVENT_NAME.SOCIAL_POST_SUBMITTED),
  SOCIAL_POST_VIEWED: generateOpt(EVENT_NAME.SOCIAL_POST_VIEWED),
  SOCIAL_COPY_TRADE_TAPPED: generateOpt(EVENT_NAME.SOCIAL_COPY_TRADE_TAPPED),
  SOCIAL_COPY_TRADE_SUBMITTED: generateOpt(
    EVENT_NAME.SOCIAL_COPY_TRADE_SUBMITTED,
  ),
  SOCIAL_TRADER_FOLLOWED: generateOpt(EVENT_NAME.SOCIAL_TRADER_FOLLOWED),
  SOCIAL_TRADER_UNFOLLOWED: generateOpt(EVENT_NAME.SOCIAL_TRADER_UNFOLLOWED),
  SOCIAL_ERROR_OCCURRED: generateOpt(EVENT_NAME.SOCIAL_ERROR_OCCURRED),
  ACTIVITY_CLICKED: generateOpt(EVENT_NAME.ACTIVITY_CLICKED),
};

/**
 * Legacy Analytics Tracking Events
 */

enum DESCRIPTION {
  // Navigation Drawer
  NAVIGATION_TAPS_ACCOUNT_NAME = 'Tapped Account Name / Profile',
  NAVIGATION_TAPS_SEND = "Taps on 'Send'",
  NAVIGATION_TAPS_RECEIVE = "Taps on 'Receive'",
  NAVIGATION_TAPS_BROWSER = 'Taps Browser',
  NAVIGATION_TAPS_TRANSACTION_HISTORY = 'Transaction History',
  NAVIGATION_TAPS_SHARE_PUBLIC_ADDRESS = 'Share my Public address',
  NAVIGATION_TAPS_VIEW_ETHERSCAN = 'View on Etherscan',
  NAVIGATION_TAPS_GET_HELP = 'Get Help',
  NAVIGATION_TAPS_SEND_FEEDBACK = 'Send Feedback',
  NAVIGATION_TAPS_SETTINGS = 'Settings',
  NAVIGATION_TAPS_REWARDS = 'Rewards',
  NAVIGATION_TAPS_TRENDING = 'Trending',
  NAVIGATION_TAPS_LOGOUT = 'Logout',
  // Dapp
  DAPP_BROWSER_OPTIONS = 'More Browser Options',
  DAPP_HOME = 'Home',
  DAPP_ADD_TO_FAVORITE = 'Add to Favorites',
  DAPP_OPEN_IN_BROWSER = 'Open in Browser',
  BROWSER_SWIPE_BACK = 'Browser Swipe Back',
  BROWSER_SWIPE_FORWARD = 'Browser Swipe Forward',
  BROWSER_PULL_REFRESH = 'Browser Pull Refresh',
  // Wallet
  WALLET_TOKENS = 'Tokens',
  WALLET_COLLECTIBLES = 'Collectibles',
  WALLET_QR_SCANNER = 'QR scanner',
  WALLET_COPIED_ADDRESS = 'Copied Address',
  WALLET_ADD_COLLECTIBLES = 'Add Collectibles',

  // Transactions
  TRANSACTIONS_CONFIRM_STARTED = 'Confirm Started',
  TRANSACTIONS_EDIT_TRANSACTION = 'Edit Transaction',
  TRANSACTIONS_CANCEL_TRANSACTION = 'Cancel',
  TRANSACTIONS_COMPLETED_TRANSACTION = 'Transaction Completed',
  TRANSACTIONS_CONFIRM_SIGNATURE = 'Confirm',
  TRANSACTIONS_CANCEL_SIGNATURE = 'Cancel',
  // Accounts
  ACCOUNTS_ADDED_NEW_ACCOUNT = 'Added New Account',
  ACCOUNTS_IMPORTED_NEW_ACCOUNT = 'Imported New Account',
  // Settings
  SETTINGS_GENERAL = 'General',
  SETTINGS_ADVANCED = 'Advanced',
  SETTINGS_NOTIFICATIONS = 'Notifications',
  SETTINGS_BACKUP_AND_SYNC = 'Backup & Sync',
  SETTINGS_SECURITY_AND_PRIVACY = 'Security & Privacy',
  SETTINGS_PRIVACY = 'Settings Privacy',
  SETTINGS_TRANSACTIONS = 'Settings Transactions',
  SETTINGS_ABOUT = 'About MetaMask',
  SETTINGS_EXPERIMENTAL = 'Experimental',
  // Receive Options
  RECEIVE_OPTIONS_SHARE_ADDRESS = 'Share address',
  RECEIVE_OPTIONS_QR_CODE = 'QR Code',
  RECEIVE_OPTIONS_PAYMENT_REQUEST = 'Payment Request',
  // Re-designed send
  SEND_STARTED = 'Send flow started',
  SEND_ASSET_SELECTED = 'Send asset selected',
  SEND_AMOUNT_SELECTED = 'Send amount selected',
  SEND_RECIPIENT_SELECTED = 'Send recipient selected',
  SEND_EXIT = 'Send flow exited',
  // Send flow
  SEND_FLOW_ADDS_RECIPIENT = `Adds recipient address 'Send to'`,
  SEND_FLOW_ADDS_AMOUNT = `Adds Amount`,
  SEND_FLOW_ADJUSTS_TRANSACTION_FEE = `Adjusts transaction fee`,
  SEND_FLOW_SELECT_DUPLICATE_ADDRESS = `Select duplicate address`,
  SEND_FLOW_CANCEL = `Cancel`,
  // Dapp Interactions
  DAPP_APPROVE_SCREEN_VIEW_DETAILS = 'View tx details',
  SWAPS = 'Swaps',
  BRIDGE = 'Bridge',
  STAKE = 'Stake',
  ASSETS_FIRST_INIT_FETCH_COMPLETED = 'Assets First Init Fetch Completed',
  NOTIFICATIONS = 'Notifications',
}

const legacyMetaMetricsEvents = {
  // Navigation Drawer
  NAVIGATION_TAPS_ACCOUNT_NAME: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_ACCOUNT_NAME,
  ),
  NAVIGATION_TAPS_SEND: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_SEND,
  ),
  NAVIGATION_TAPS_RECEIVE: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_RECEIVE,
  ),
  NAVIGATION_TAPS_BROWSER: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_BROWSER,
  ),
  NAVIGATION_TAPS_TRANSACTION_HISTORY: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_TRANSACTION_HISTORY,
  ),
  NAVIGATION_TAPS_SHARE_PUBLIC_ADDRESS: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_SHARE_PUBLIC_ADDRESS,
  ),
  NAVIGATION_TAPS_VIEW_ETHERSCAN: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_VIEW_ETHERSCAN,
  ),
  NAVIGATION_TAPS_GET_HELP: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_GET_HELP,
  ),
  NAVIGATION_TAPS_SEND_FEEDBACK: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_SEND_FEEDBACK,
  ),
  NAVIGATION_TAPS_SETTINGS: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_SETTINGS,
  ),
  NAVIGATION_TAPS_REWARDS: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_REWARDS,
  ),
  NAVIGATION_TAPS_TRENDING: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_TRENDING,
  ),
  NAVIGATION_TAPS_LOGOUT: generateOpt(
    EVENT_NAME.NAVIGATION_DRAWER,
    ACTIONS.NAVIGATION_DRAWER,
    DESCRIPTION.NAVIGATION_TAPS_LOGOUT,
  ),
  // Dapp
  DAPP_BROWSER_OPTIONS: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.DAPP_BROWSER_OPTIONS,
  ),
  DAPP_HOME: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.DAPP_HOME,
  ),
  DAPP_ADD_TO_FAVORITE: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.DAPP_ADD_TO_FAVORITE,
  ),
  DAPP_OPEN_IN_BROWSER: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.DAPP_OPEN_IN_BROWSER,
  ),
  BROWSER_SWIPE_BACK: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.BROWSER_SWIPE_BACK,
  ),
  BROWSER_SWIPE_FORWARD: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.BROWSER_SWIPE_FORWARD,
  ),
  BROWSER_PULL_REFRESH: generateOpt(
    EVENT_NAME.DAPP_VIEW,
    ACTIONS.DAPP_VIEW,
    DESCRIPTION.BROWSER_PULL_REFRESH,
  ),
  // Wallet
  WALLET_TOKENS: generateOpt(
    EVENT_NAME.WALLET_VIEW,
    ACTIONS.WALLET_VIEW,
    DESCRIPTION.WALLET_TOKENS,
  ),
  WALLET_COLLECTIBLES: generateOpt(
    EVENT_NAME.WALLET_VIEW,
    ACTIONS.WALLET_VIEW,
    DESCRIPTION.WALLET_COLLECTIBLES,
  ),
  WALLET_QR_SCANNER: generateOpt(
    EVENT_NAME.WALLET_VIEW,
    ACTIONS.WALLET_VIEW,
    DESCRIPTION.WALLET_QR_SCANNER,
  ),
  WALLET_COPIED_ADDRESS: generateOpt(
    EVENT_NAME.WALLET_VIEW,
    ACTIONS.WALLET_VIEW,
    DESCRIPTION.WALLET_COPIED_ADDRESS,
  ),
  WALLET_ADD_COLLECTIBLES: generateOpt(
    EVENT_NAME.WALLET_VIEW,
    ACTIONS.WALLET_VIEW,
    DESCRIPTION.WALLET_ADD_COLLECTIBLES,
  ),

  // Transactions
  TRANSACTIONS_CONFIRM_STARTED: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.CONFIRM_SCREEN,
    DESCRIPTION.TRANSACTIONS_CONFIRM_STARTED,
  ),
  TRANSACTIONS_EDIT_TRANSACTION: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.CONFIRM_SCREEN,
    DESCRIPTION.TRANSACTIONS_EDIT_TRANSACTION,
  ),
  TRANSACTIONS_CANCEL_TRANSACTION: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.CONFIRM_SCREEN,
    DESCRIPTION.TRANSACTIONS_CANCEL_TRANSACTION,
  ),
  TRANSACTIONS_COMPLETED_TRANSACTION: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.CONFIRM_SCREEN,
    DESCRIPTION.TRANSACTIONS_COMPLETED_TRANSACTION,
  ),
  TRANSACTIONS_CONFIRM_SIGNATURE: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.SIGN_SCREEN,
    DESCRIPTION.TRANSACTIONS_CONFIRM_SIGNATURE,
  ),
  TRANSACTIONS_CANCEL_SIGNATURE: generateOpt(
    EVENT_NAME.TRANSACTIONS,
    ACTIONS.SIGN_SCREEN,
    DESCRIPTION.TRANSACTIONS_CANCEL_SIGNATURE,
  ),
  // Accounts
  ACCOUNTS_ADDED_NEW_ACCOUNT: generateOpt(
    EVENT_NAME.ACCOUNTS,
    ACTIONS.ACCOUNTS_MODAL,
    DESCRIPTION.ACCOUNTS_ADDED_NEW_ACCOUNT,
  ),
  ACCOUNTS_IMPORTED_NEW_ACCOUNT: generateOpt(
    EVENT_NAME.ACCOUNTS,
    ACTIONS.ACCOUNTS_MODAL,
    DESCRIPTION.ACCOUNTS_IMPORTED_NEW_ACCOUNT,
  ),
  // Settings
  SETTINGS_GENERAL: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_GENERAL,
  ),
  SETTINGS_ADVANCED: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_ADVANCED,
  ),
  SETTINGS_SECURITY_AND_PRIVACY: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_SECURITY_AND_PRIVACY,
  ),
  SETTINGS_PRIVACY: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_PRIVACY,
  ),
  SETTINGS_TRANSACTIONS: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_TRANSACTIONS,
  ),
  SETTINGS_ABOUT: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_ABOUT,
  ),
  SETTINGS_EXPERIMENTAL: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_EXPERIMENTAL,
  ),
  SETTINGS_NOTIFICATIONS: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_NOTIFICATIONS,
  ),
  SETTINGS_BACKUP_AND_SYNC: generateOpt(
    EVENT_NAME.SETTINGS,
    ACTIONS.SETTINGS,
    DESCRIPTION.SETTINGS_BACKUP_AND_SYNC,
  ),
  // Receive Options
  RECEIVE_OPTIONS_SHARE_ADDRESS: generateOpt(
    EVENT_NAME.RECEIVE_OPTIONS,
    ACTIONS.RECEIVE_OPTIONS,
    DESCRIPTION.RECEIVE_OPTIONS_SHARE_ADDRESS,
  ),
  RECEIVE_OPTIONS_QR_CODE: generateOpt(
    EVENT_NAME.RECEIVE_OPTIONS,
    ACTIONS.RECEIVE_OPTIONS,
    DESCRIPTION.RECEIVE_OPTIONS_QR_CODE,
  ),
  RECEIVE_OPTIONS_PAYMENT_REQUEST: generateOpt(
    EVENT_NAME.RECEIVE_OPTIONS,
    ACTIONS.RECEIVE_OPTIONS,
    DESCRIPTION.RECEIVE_OPTIONS_PAYMENT_REQUEST,
  ),
  // Re-designed send
  SEND_STARTED: generateOpt(
    EVENT_NAME.SEND_STARTED,
    ACTIONS.SEND,
    DESCRIPTION.SEND_STARTED,
  ),
  SEND_ASSET_SELECTED: generateOpt(
    EVENT_NAME.SEND_ASSET_SELECTED,
    ACTIONS.SEND,
    DESCRIPTION.SEND_ASSET_SELECTED,
  ),
  SEND_AMOUNT_SELECTED: generateOpt(
    EVENT_NAME.SEND_AMOUNT_SELECTED,
    ACTIONS.SEND,
    DESCRIPTION.SEND_AMOUNT_SELECTED,
  ),
  SEND_RECIPIENT_SELECTED: generateOpt(
    EVENT_NAME.SEND_RECIPIENT_SELECTED,
    ACTIONS.SEND,
    DESCRIPTION.SEND_RECIPIENT_SELECTED,
  ),
  SEND_EXIT: generateOpt(
    EVENT_NAME.SEND_EXIT,
    ACTIONS.SEND,
    DESCRIPTION.SEND_EXIT,
  ),
  SEND_FAILED: generateOpt(EVENT_NAME.SEND_FAILED),
  SEND_FLOW_ADDS_RECIPIENT: generateOpt(
    EVENT_NAME.SEND_FLOW,
    ACTIONS.SEND_FLOW,
    DESCRIPTION.SEND_FLOW_ADDS_RECIPIENT,
  ),
  SEND_FLOW_ADDS_AMOUNT: generateOpt(
    EVENT_NAME.SEND_FLOW,
    ACTIONS.SEND_FLOW,
    DESCRIPTION.SEND_FLOW_ADDS_AMOUNT,
  ),
  SEND_FLOW_ADJUSTS_TRANSACTION_FEE: generateOpt(
    EVENT_NAME.SEND_FLOW,
    ACTIONS.SEND_FLOW,
    DESCRIPTION.SEND_FLOW_ADJUSTS_TRANSACTION_FEE,
  ),
  SEND_FLOW_CANCEL: generateOpt(
    EVENT_NAME.SEND_FLOW,
    ACTIONS.SEND_FLOW,
    DESCRIPTION.SEND_FLOW_CANCEL,
  ),
  SEND_FLOW_SELECT_DUPLICATE_ADDRESS: generateOpt(
    EVENT_NAME.SEND_FLOW,
    ACTIONS.SEND_FLOW,
    DESCRIPTION.SEND_FLOW_SELECT_DUPLICATE_ADDRESS,
  ),
  // Dapp Interactions
  DAPP_APPROVE_SCREEN_VIEW_DETAILS: generateOpt(
    EVENT_NAME.DAPP_INTERACTIONS,
    ACTIONS.APPROVE_REQUEST,
    DESCRIPTION.DAPP_APPROVE_SCREEN_VIEW_DETAILS,
  ),
  // Swaps
  SWAPS_OPENED: generateOpt(
    EVENT_NAME.SWAPS_OPENED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  QUOTES_REQUESTED: generateOpt(
    EVENT_NAME.QUOTES_REQUESTED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  QUOTES_RECEIVED: generateOpt(
    EVENT_NAME.QUOTES_RECEIVED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  QUOTES_REQUEST_CANCELLED: generateOpt(
    EVENT_NAME.QUOTES_REQUEST_CANCELLED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  ALL_AVAILABLE_QUOTES_OPENED: generateOpt(
    EVENT_NAME.ALL_AVAILABLE_QUOTES_OPENED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  SWAP_STARTED: generateOpt(
    EVENT_NAME.SWAP_STARTED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  SWAP_COMPLETED: generateOpt(
    EVENT_NAME.SWAP_COMPLETED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  SWAP_FAILED: generateOpt(
    EVENT_NAME.SWAP_FAILED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  SWAP_TRACKING_FAILED: generateOpt(
    EVENT_NAME.SWAP_TRACKING_FAILED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  QUOTES_TIMED_OUT: generateOpt(
    EVENT_NAME.QUOTES_TIMED_OUT,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  NO_QUOTES_AVAILABLE: generateOpt(
    EVENT_NAME.NO_QUOTES_AVAILABLE,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  GAS_FEES_CHANGED: generateOpt(
    EVENT_NAME.GAS_FEES_CHANGED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  EDIT_SPEND_LIMIT_OPENED: generateOpt(
    EVENT_NAME.EDIT_SPEND_LIMIT_OPENED,
    ACTIONS.QUOTE,
    DESCRIPTION.SWAPS,
  ),
  CUSTOM_TOKEN_IMPORTED: generateOpt(
    EVENT_NAME.TOKEN_IMPORTED,
    ACTIONS.SWAP,
    DESCRIPTION.SWAPS,
  ),
  BRIDGE_LINK_CLICKED: generateOpt(
    EVENT_NAME.BRIDGE_LINK_CLICKED,
    ACTIONS.BRIDGE,
    DESCRIPTION.BRIDGE,
  ),
  STAKE_BUTTON_CLICKED: generateOpt(
    EVENT_NAME.STAKE_BUTTON_CLICKED,
    ACTIONS.STAKE,
    DESCRIPTION.STAKE,
  ),
  ASSETS_FIRST_INIT_FETCH_COMPLETED: generateOpt(
    EVENT_NAME.ASSETS_FIRST_INIT_FETCH_COMPLETED,
    ACTIONS.ASSETS,
    DESCRIPTION.ASSETS_FIRST_INIT_FETCH_COMPLETED,
  ),
};

const MetaMetricsEvents = { ...events, ...legacyMetaMetricsEvents };

export { MetaMetricsEvents, EVENT_NAME };
