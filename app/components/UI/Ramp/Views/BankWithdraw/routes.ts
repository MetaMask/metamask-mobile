import type { NeoBankPayoutCurrency } from '@metamask/ramps-controller';
import type { OptionSelectorModalParams } from '../Modals/OptionSelectorModal/OptionSelectorModal';

/** Screens of the bank withdrawal stack, hosted by `Routes.RAMP.BANK_WITHDRAW`. */
export const BankWithdrawRoutes = {
  ACCOUNTS: 'BankWithdrawAccounts',
  ADD_US_ACCOUNT: 'BankWithdrawAddUsAccount',
  ADD_PIX_RECIPIENT: 'BankWithdrawAddPixRecipient',
  AMOUNT: 'BankWithdrawAmount',
  REVIEW: 'BankWithdrawReview',
  SUBMITTED: 'BankWithdrawSubmitted',
} as const;

/**
 * The form that adds an account in a payout currency.
 *
 * @param currency - The payout currency.
 * @returns The screen name.
 */
export const getAddAccountRoute = (currency: NeoBankPayoutCurrency) =>
  currency === 'BRL'
    ? BankWithdrawRoutes.ADD_PIX_RECIPIENT
    : BankWithdrawRoutes.ADD_US_ACCOUNT;

/** The sheet over the add US account form that picks a state. */
export const BANK_WITHDRAW_STATE_SELECTOR = 'BankWithdrawStateSelector';

/** The sheet over the amount that switches the account. */
export const BANK_WITHDRAW_ACCOUNT_SELECTOR = 'BankWithdrawAccountSelector';

/** Whose bank account a withdrawal goes to. */
export type BankWithdrawRecipient = 'own' | 'someone_else';

export interface BankWithdrawRecipientParams {
  recipient: BankWithdrawRecipient;
}

export interface BankWithdrawAccountParams {
  /** Id of a saved withdrawal account from `RampsController`. */
  accountId: string;
}

export interface BankWithdrawAccountSheetParams
  extends BankWithdrawRecipientParams,
    BankWithdrawAccountParams {
  currency: NeoBankPayoutCurrency;
  onSelect: (accountId: string) => void;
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
  BankWithdrawStateSelector: OptionSelectorModalParams;
  BankWithdrawAccountSelector: BankWithdrawAccountSheetParams;
};
