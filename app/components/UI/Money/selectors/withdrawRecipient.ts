import { createSelector } from 'reselect';
import { selectSelectedInternalAccountByScope } from '../../../../selectors/multichainAccounts/accounts';
import { EVM_SCOPE } from '../../Earn/constants/networks';

/**
 * Returns the address that receives a Money Account withdrawal: the EVM account
 * of the selected account group.
 *
 * Reads the account group rather than the globally selected account, which can
 * be non-EVM (for example Bitcoin or Solana) and has no EVM address.
 */
export const selectMoneyWithdrawRecipient = createSelector(
  selectSelectedInternalAccountByScope,
  (getAccountByScope): string | undefined =>
    getAccountByScope(EVM_SCOPE)?.address,
);
