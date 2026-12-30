import {
  getWithdrawableAccounts,
  type NeoBankPayoutCurrency,
  type WithdrawalAccount,
  type WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import type { BankWithdrawRecipient } from './routes';

/**
 * Whether a saved account can be picked.
 *
 * - `ready`: money can be sent to it now.
 * - `pending`: MoonPay is still setting it up.
 * - `failed`: MoonPay refused it for good.
 */
export type BankWithdrawAccountStatus = 'ready' | 'pending' | 'failed';

export interface BankWithdrawAccount {
  account: WithdrawalAccount;
  status: BankWithdrawAccountStatus;
}

const FAILED_REGISTRATIONS: ReadonlySet<string> = new Set([
  'RegistrationFailed',
  'AuthorizationFailed',
]);

/**
 * Lists the saved accounts of a recipient, with whether each can be picked.
 *
 * @param options - The saved state and what to list.
 * @param options.accounts - `withdrawalAccounts` of `RampsController`.
 * @param options.autoramps - `withdrawalAutoramps` of `RampsController`.
 * @param options.currency - The payout currency of the user's market.
 * @param options.recipient - Whose accounts to list.
 * @returns The accounts, in saved order.
 */
export const getBankWithdrawAccounts = ({
  accounts,
  autoramps,
  currency,
  recipient,
}: {
  accounts: readonly WithdrawalAccount[];
  autoramps: readonly WithdrawalAutoramp[];
  currency: NeoBankPayoutCurrency;
  recipient: BankWithdrawRecipient;
}): BankWithdrawAccount[] => {
  const readyIds = new Set(
    getWithdrawableAccounts(accounts, autoramps).map(
      ({ account }) => account.id,
    ),
  );
  // A rejected autoramp is final: the controller does not create another.
  const rejectedIds = new Set(
    autoramps
      .filter(({ status }) => status === 'Rejected')
      .map(({ accountId }) => accountId),
  );
  const getStatus = ({
    id,
    status,
  }: WithdrawalAccount): BankWithdrawAccountStatus => {
    if (readyIds.has(id)) {
      return 'ready';
    }
    return FAILED_REGISTRATIONS.has(status) || rejectedIds.has(id)
      ? 'failed'
      : 'pending';
  };
  return accounts
    .filter(
      (account) =>
        account.currency === currency &&
        account.isThirdParty === (recipient === 'someone_else'),
    )
    .map((account) => ({ account, status: getStatus(account) }));
};
