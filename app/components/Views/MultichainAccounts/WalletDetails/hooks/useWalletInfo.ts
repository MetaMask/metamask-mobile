import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { AccountWalletObject } from '@metamask/account-tree-controller';
import { getInternalAccountsFromWallet } from '../utils/getInternalAccountsFromWallet';
import { useHdKeyringsWithSnapAccounts } from '../../../../hooks/useHdKeyringsWithSnapAccounts';
import { areAddressesEqual } from '../../../../../util/address';
import {
  selectSeedphraseBackedUp,
  selectSrpBackupState,
} from '../../../../../reducers/user/selectors';

/**
 * Hook that provides comprehensive wallet information including accounts, keyring ID, SRP index, and backup status
 * @param wallet - The AccountWallet object
 * @returns Object containing accounts, keyringId, srpIndex, and isSRPBackedUp
 */
export const useWalletInfo = (wallet: AccountWalletObject) => {
  const hdKeyringsWithSnapAccounts = useHdKeyringsWithSnapAccounts();
  const globalSRPBackedUp = useSelector(selectSeedphraseBackedUp);
  const srpBackupState = useSelector(selectSrpBackupState);

  const accounts = useMemo(
    () => (wallet ? getInternalAccountsFromWallet(wallet) : []),
    [wallet],
  );

  return useMemo(() => {
    if (accounts.length === 0) {
      return {
        accounts,
        keyringId: null,
        srpIndex: null,
      };
    }

    // Find which HD keyring this wallet belongs to using the first account
    // This follows the same pattern as ExportCredentials.tsx
    const keyringIndex = hdKeyringsWithSnapAccounts.findIndex((keyring) =>
      keyring.accounts.find((address) =>
        areAddressesEqual(address, accounts[0].address),
      ),
    );

    if (keyringIndex === -1) {
      return {
        accounts,
        keyringId: null,
        srpIndex: null,
      };
    }

    const keyring = hdKeyringsWithSnapAccounts[keyringIndex];
    const keyringId = keyring.metadata.id;

    const srpIndex = keyringIndex + 1;

    // The primary SRP (index 1) uses the legacy global backup flag. Additional
    // SRPs are tracked per keyring id, but only when generated: imported SRPs
    // have no entry, so `isSRPBackedUp` stays `undefined` (status unknown) and
    // no backup reminder is shown for them. The explicit annotation keeps the
    // `undefined` case in the type, since `Record<string, boolean>` indexing
    // would otherwise widen the missing-entry value to a non-nullable `boolean`.
    const isSRPBackedUp: boolean | undefined =
      srpIndex === 1 ? globalSRPBackedUp : srpBackupState[keyringId];

    return {
      accounts,
      keyringId,
      srpIndex,
      isSRPBackedUp,
    };
  }, [accounts, hdKeyringsWithSnapAccounts, globalSRPBackedUp, srpBackupState]);
};
