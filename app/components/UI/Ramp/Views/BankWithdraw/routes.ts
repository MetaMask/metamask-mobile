/** Screens of the bank withdrawal stack, hosted by `Routes.RAMP.BANK_WITHDRAW`. */
export const BankWithdrawRoutes = {
  ACCOUNTS: 'BankWithdrawAccounts',
  ADD_US_ACCOUNT: 'BankWithdrawAddUsAccount',
  ADD_PIX_RECIPIENT: 'BankWithdrawAddPixRecipient',
  AMOUNT: 'BankWithdrawAmount',
  REVIEW: 'BankWithdrawReview',
  SUBMITTED: 'BankWithdrawSubmitted',
} as const;

/** Whose bank account a withdrawal goes to. */
export type BankWithdrawRecipient = 'own' | 'someone_else';

export interface BankWithdrawRecipientParams {
  recipient: BankWithdrawRecipient;
}

export interface BankWithdrawAccountParams {
  /** Id of a saved withdrawal account from `RampsController`. */
  accountId: string;
}

export interface BankWithdrawSelectionParams extends BankWithdrawAccountParams {
  /** mUSD to withdraw, as a decimal string. */
  musdAmount: string;
}

// React Navigation param lists must remain type aliases for strict route keys.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type BankWithdrawParamList = {
  BankWithdrawAccounts: BankWithdrawRecipientParams;
  BankWithdrawAddUsAccount: BankWithdrawRecipientParams;
  BankWithdrawAddPixRecipient: BankWithdrawRecipientParams;
  BankWithdrawAmount: BankWithdrawAccountParams;
  BankWithdrawReview: BankWithdrawSelectionParams;
  BankWithdrawSubmitted: BankWithdrawSelectionParams;
};
