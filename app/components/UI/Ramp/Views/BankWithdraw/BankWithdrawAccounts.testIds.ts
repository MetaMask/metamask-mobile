export const BankWithdrawAccountsTestIds = {
  BACK_BUTTON: 'bank-withdraw-accounts-back-button',
  LOADING: 'bank-withdraw-accounts-loading',
  RETRY_BUTTON: 'bank-withdraw-accounts-retry-button',
  ADD_ROW: 'bank-withdraw-accounts-add-row',
  row: (accountId: string) => `bank-withdraw-accounts-row-${accountId}`,
} as const;
