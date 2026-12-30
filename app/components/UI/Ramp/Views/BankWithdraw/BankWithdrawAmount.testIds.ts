export const BankWithdrawAmountTestIds = {
  BACK_BUTTON: 'bank-withdraw-amount-back-button',
  AMOUNT: 'bank-withdraw-amount-value',
  SWITCH_CURRENCY: 'bank-withdraw-amount-switch-currency',
  ACCOUNT_ROW: 'bank-withdraw-amount-account-row',
  CONTINUE_BUTTON: 'bank-withdraw-amount-continue-button',
  RETRY_BUTTON: 'bank-withdraw-amount-retry-button',
} as const;

export const BankWithdrawAccountSheetTestIds = {
  SHEET: 'bank-withdraw-account-sheet',
  ADD_ROW: 'bank-withdraw-account-sheet-add-row',
  row: (accountId: string) => `bank-withdraw-account-sheet-row-${accountId}`,
} as const;
