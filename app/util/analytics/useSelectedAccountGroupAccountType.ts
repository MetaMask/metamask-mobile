import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { selectInternalAccountsByGroupId } from '../../selectors/multichainAccounts/accounts';
import { selectSelectedAccountGroupId } from '../../selectors/multichainAccounts/accountTreeController';
import { getAddressListViewedAccountType } from './addressListViewedTracking';

/**
 * Resolves `account_type` for analytics from the selected account group's
 * internal accounts (Address List Viewed / funding-list events).
 */
export function useSelectedAccountGroupAccountType(): string {
  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);
  const selectInternalAccountsByGroup = useSelector(
    selectInternalAccountsByGroupId,
  );

  return useMemo(() => {
    const accounts = selectedAccountGroupId
      ? selectInternalAccountsByGroup(selectedAccountGroupId)
      : [];
    return getAddressListViewedAccountType(accounts);
  }, [selectInternalAccountsByGroup, selectedAccountGroupId]);
}
