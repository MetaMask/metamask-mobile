import type { UsBankAccountField } from './usBankAccountForm';

export const BankWithdrawAddUsAccountTestIds = {
  BACK_BUTTON: 'bank-withdraw-add-us-account-back-button',
  SUGGESTED_NAME: 'bank-withdraw-add-us-account-suggested-name',
  CONTINUE_BUTTON: 'bank-withdraw-add-us-account-continue-button',
  field: (field: UsBankAccountField) => `bank-withdraw-add-us-account-${field}`,
} as const;
