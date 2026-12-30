import { useSelector } from 'react-redux';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import { selectRampsControllerState } from '../../../../../selectors/rampsController';
import type { BankWithdrawRecipient } from './routes';
import { getBankWithdrawAccounts } from './savedWithdrawAccounts';

export interface SelectedWithdrawAccount {
  account: WithdrawalAccount;
  recipient: BankWithdrawRecipient;
  /** Whether money can be sent to it now. */
  isReady: boolean;
}

/**
 * The saved account a withdrawal goes to.
 *
 * @param accountId - Id of the account.
 * @returns The account, or undefined when it is not saved.
 */
export const useSelectedWithdrawAccount = (
  accountId: string,
): SelectedWithdrawAccount | undefined => {
  const rampsState = useSelector(selectRampsControllerState);
  const account = rampsState?.withdrawalAccounts?.find(
    ({ id }) => id === accountId,
  );
  if (!account) {
    return undefined;
  }
  const recipient = account.isThirdParty ? 'someone_else' : 'own';
  const isReady = getBankWithdrawAccounts({
    accounts: [account],
    autoramps: rampsState?.withdrawalAutoramps ?? [],
    currency: account.currency,
    recipient,
  }).some(({ status }) => status === 'ready');
  return { account, recipient, isReady };
};
