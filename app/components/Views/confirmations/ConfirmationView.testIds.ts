import { ApprovalType } from '@metamask/controller-utils';
import enContent from '../../../../locales/languages/en.json';

export const ConfirmationTopSheetSelectorsIDs = {
  SECURITY_ALERT_RESPONSE_FAILED_BANNER:
    'security-alert-response-failed-banner',
  SECURITY_ALERT_BANNER: 'security-alert-banner-0',
} as const;

export const ConfirmationTopSheetSelectorsText = {
  BANNER_FAILED_TITLE: enContent.blockaid_banner.failed_title,
  BANNER_FAILED_DESCRIPTION: enContent.blockaid_banner.failed_description,
  BANNER_MALICIOUS_TITLE: enContent.blockaid_banner.site_flagged_unsafe_title,
  BANNER_MALICIOUS_DESCRIPTION:
    enContent.blockaid_banner.malicious_domain_description,
} as const;

export const ConfirmationRequestTypeIDs = {
  PERSONAL_SIGN_REQUEST: ApprovalType.PersonalSign,
  TYPED_SIGN_REQUEST: ApprovalType.EthSignTypedData,
  TRANSACTION_REQUEST: ApprovalType.Transaction,
} as const;

export const ConfirmationUIType = {
  MODAL: 'modal-confirmation-container',
  FLAT: 'flat-confirmation-container',
} as const;

export const ConfirmationRowComponentIDs = {
  ACCOUNT_NETWORK: 'account-network',
  ADVANCED_DETAILS: 'advanced-details',
  APPROVE_ROW: 'approve-row',
  BRIDGE_TIME: 'bridge-time',
  DEPOSIT_TO: 'deposit-to',
  FROM_TO: 'from-to',
  GAS_FEES_DETAILS: 'gas-fees-details',
  GAS_FEE_TOKEN_PILL: 'selected-gas-fee-token',
  MESSAGE: 'message',
  MONEY_DEPOSIT_TO: 'money-deposit-to',
  NETWORK: 'network',
  ORIGIN_INFO: 'origin-info',
  PAID_BY_METAMASK: 'paid-by-metamask',
  PAY_WITH: 'pay-with',
  SIMULATION_DETAILS: 'simulation-details',
  SIWE_SIGNING_ACCOUNT_INFO: 'siwe-signing-account-info',
  STAKING_DETAILS: 'staking-details',
  TOKEN_HERO: 'token-hero',
  TOTAL: 'total',
  RECEIVE: 'receive',
  RECEIVE_PRESSABLE: 'receive-pressable',
  TRANSACTION_FEE: 'transaction-fee',
  TRANSACTION_FEE_PRESSABLE: 'transaction-fee-pressable',
  AMOUNT: 'amount',
} as const;

export const ConfirmationFooterSelectorIDs = {
  CANCEL_BUTTON: 'cancel-button',
  CONFIRM_BUTTON: 'confirm-button',
  STAKING_TERMS_OF_USE_BUTTON: 'confirm-staking-footer-terms-of-use-button',
  STAKING_RISK_DISCLOSURE_BUTTON:
    'confirm-staking-footer-risk-disclosure-button',
} as const;

export const ConfirmationLoaderSelectorIDs = {
  TRANSFER: 'confirm-loader-transfer',
} as const;

export const ConfirmAlertModalSelectorsIDs = {
  CONFIRM_ALERT_CHECKBOX: 'confirm-alert-checkbox',
  CONFIRM_ALERT_BUTTON: 'confirm-alert-confirm-button',
  CONFIRM_ALERT_CANCEL_BUTTON: 'confirm-alert-cancel-button',
  CONFIRM_ALERT_MODAL: 'confirm-alert-modal',
  REVIEW_ALERTS_BUTTON: 'confirm-alert-review-alerts-button',
} as const;

export const AlertModalSelectorsIDs = {
  ALERT_MODAL_CHECKBOX: 'alert-modal-checkbox',
  ALERT_MODAL_ACKNOWLEDGE_BUTTON: 'alert-modal-acknowledge-button',
  ALERT_MODAL_CLOSE_BUTTON: 'alert-modal-close-button',
  ALERT_MODAL_ACTION_BUTTON: 'alert-modal-action-button',
} as const;

export const AlertModalSelectorsText = {
  ALERT_ORIGIN_MISMATCH_TITLE: enContent.alert_system.domain_mismatch.title,
} as const;

export const AlertTypeIDs = {
  INLINE_ALERT: 'inline-alert',
} as const;

export const ApproveComponentIDs = {
  SPENDING_CAP_VALUE: 'spending-cap-value',
  EDIT_SPENDING_CAP_BUTTON: 'edit-spending-cap-button',
  EDIT_SPENDING_CAP_INPUT: 'edit-spending-cap-input',
  EDIT_SPENDING_CAP_SAVE_BUTTON: 'edit-spending-cap-save-button',
} as const;

export const GasFeeTokenSelectorIDs = {
  SELECTED_GAS_FEE_TOKEN_SYMBOL: 'selected-gas-fee-token-symbol',
  SELECTED_GAS_FEE_TOKEN_ARROW: 'selected-gas-fee-token-arrow',
} as const;

export const GasFeeTokenModalSelectorsText = {
  GAS_FEE_TOKEN_ITEM: 'gas-fee-token-list-item',
  GAS_FEE_TOKEN_AMOUNT: 'gas-fee-token-list-item-amount-token',
  GAS_FEE_TOKEN_BALANCE: 'gas-fee-token-list-item-balance',
  GAS_FEE_TOKEN_SYMBOL: 'gas-fee-token-list-item-symbol',
  GAS_FEE_TOKEN_AMOUNT_FIAT: 'gas-fee-token-list-item-amount-fiat',
} as const;

export const PerpsAccountPickerSelectorsIDs = {
  ROW: 'perps-account-picker-row',
  SHEET: 'perps-account-picker-sheet',
  SEARCH_INPUT: 'perps-account-picker-search',
  ACCOUNT_ITEM: 'perps-account-picker-item',
} as const;

export const PerpsReceiveToSelectorsIDs = {
  ROW: 'perps-receive-to-row',
  SHEET: 'perps-receive-to-sheet',
  OPTION: 'perps-receive-to-option',
} as const;

export const PerpsWithdrawFromSelectorsIDs = {
  ROW: 'perps-withdraw-from-row',
  SHEET: 'perps-withdraw-from-sheet',
  OPTION: 'perps-withdraw-from-option',
} as const;

export const PredictAccountPickerSelectorsIDs = {
  ROW: 'predict-account-picker-row',
  SHEET: 'predict-account-picker-sheet',
  SEARCH_INPUT: 'predict-account-picker-search',
  ACCOUNT_ITEM: 'predict-account-picker-item',
} as const;

export const TransactionPayComponentIDs = {
  CLOSE_MODAL_BUTTON: 'bridge-token-selector-close-button',
  KEYBOARD_CONTINUE_BUTTON: 'deposit-keyboard-done-button',
  KEYPAD: 'deposit-keyboard',
  PAY_WITH_FIAT: 'pay-with-fiat',
  PAY_WITH_BALANCE: 'pay-with-balance',
  PAY_WITH_SYMBOL: 'pay-with-symbol',
  PAY_WITH_TOKEN_LIST: 'pay-with-token-list',
  PAY_WITH_TOKEN_LIST_SKELETON: 'pay-with-token-list-skeleton',
  KEYBOARD_CONTAINER: 'custom-amount-input',
  AMOUNT_VALUE: 'custom-amount-input-value',
};

export const PayWithBottomSheetIDs = {
  BOTTOM_SHEET: 'pay-with-bottom-sheet',
  CRYPTO_SECTION: 'pay-with-section-crypto',
  CRYPTO_PREFERRED_TOKEN_ROW: 'pay-with-crypto-section-preferred-token-row',
  CRYPTO_SELECTED_TOKEN_ROW: 'pay-with-crypto-section-selected-token-row',
  CRYPTO_NO_FEE_TOKEN_ROW: 'pay-with-crypto-section-no-fee-token-row',
  CRYPTO_OTHER_ASSETS_ROW: 'pay-with-crypto-section-other-assets-row',
  MONEY_ACCOUNT_SECTION: 'pay-with-section-money-account',
  MONEY_ACCOUNT_ROW: 'pay-with-money-account-row',
  PERPS_SECTION: 'pay-with-section-perps',
  PERPS_BALANCE_ROW: 'pay-with-perps-section-balance-row',
  PERPS_ACCOUNT_SECTION: 'pay-with-section-perps-account',
  PERPS_ACCOUNT_ROW: 'pay-with-perps-account-row',
  PREDICT_SECTION: 'pay-with-section-predict',
  PREDICT_BALANCE_ROW: 'pay-with-predict-section-balance-row',
  BANK_CARD_SECTION: 'pay-with-section-bank-card',
};

export const GasModalSelectorsIDs = {
  GAS_INPUT: 'gas-input',
  GAS_OPTION_LOW: 'gas-option-low',
  GAS_OPTION_MEDIUM: 'gas-option-medium',
  GAS_OPTION_HIGH: 'gas-option-high',
  GAS_OPTION_ADVANCED: 'gas-option-advanced',
  SAVE_GAS_PRICE_BUTTON: 'save-gas-price-button',
} as const;
