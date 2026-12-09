/** DESIGN PROTOTYPE ONLY: inner screens of the mocked bank withdraw flow. */

/** Whose bank account: the user's own, or someone else's. */
export type AccountOwner = 'self' | 'other';

export const BANK_WITHDRAW_SCREENS = {
  ACCOUNTS: 'BankWithdrawAccounts',
  ADD_ACCOUNT: 'BankWithdrawAddAccount',
  AMOUNT: 'BankWithdrawAmount',
  REVIEW: 'BankWithdrawReview',
  SUBMITTED: 'BankWithdrawSubmitted',
} as const;

export interface BankWithdrawStackParamList {
  [key: string]: object | undefined;
  BankWithdrawAccounts: { owner?: AccountOwner } | undefined;
  BankWithdrawAddAccount:
    | { market?: 'US' | 'BR'; owner?: AccountOwner }
    | undefined;
  BankWithdrawAmount: undefined;
  BankWithdrawReview: undefined;
  BankWithdrawSubmitted: { withdrawalId: string };
}
