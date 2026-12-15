import React, { memo, useMemo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { useSelector } from 'react-redux';

import {
  Icon,
  IconName,
  IconSize,
  IconColor,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../../hooks';
import AnimatedSpinner, {
  SpinnerSize,
} from '../../../../../components/UI/AnimatedSpinner';
import { strings } from '../../../../../../locales/i18n';
import { selectWalletsMap } from '../../../../../selectors/multichainAccounts/accountTreeController';
import { useWalletInfo } from '../../../../../components/Views/MultichainAccounts/WalletDetails/hooks/useWalletInfo';
import { AccountWalletId, AccountWalletType } from '@metamask/account-api';
import { AccountListBottomSheetSelectorsIDs } from '../../../../../components/Views/AccountSelector/AccountListBottomSheet.testIds';
import createStyles from './AccountListFooter.styles';
import type { useCreateMultichainAccount } from './useCreateMultichainAccount';
import { useAccountWalletOperationsLoadingStates } from '../../../../../util/accounts/useAccountWalletOperationsLoadingStates';

interface AccountListFooterProps {
  walletId: AccountWalletId;
  onAccountCreated: (newAccountId: string) => void;
  createAccount: ReturnType<typeof useCreateMultichainAccount>['createAccount'];
  isLoading: boolean;
}

const AccountListFooter = memo(
  ({
    walletId,
    onAccountCreated,
    createAccount,
    isLoading,
  }: AccountListFooterProps) => {
    const { styles } = useStyles(createStyles, {});
    const {
      areAnyOperationsLoading,
      loadingMessage: accountOperationLoadingMessage,
    } = useAccountWalletOperationsLoadingStates(walletId);

    const isLoadingState = isLoading || areAnyOperationsLoading;

    const actionLabel = useMemo(() => {
      if (areAnyOperationsLoading) {
        return accountOperationLoadingMessage;
      }

      if (isLoadingState) {
        return strings('multichain_accounts.wallet_details.creating_account');
      }

      return strings('multichain_accounts.wallet_details.create_account');
    }, [
      isLoadingState,
      areAnyOperationsLoading,
      accountOperationLoadingMessage,
    ]);

    // Get wallet information to find the keyringId
    const walletsMap = useSelector(selectWalletsMap);
    const wallet = walletsMap?.[walletId];
    const walletInfo = useWalletInfo(wallet);

    const handlePress = () => {
      if (!isLoadingState && walletInfo?.keyringId) {
        createAccount(walletId, walletInfo.keyringId, onAccountCreated);
      }
    };

    if (!wallet || wallet.type !== AccountWalletType.Entropy) {
      return null;
    }

    return (
      <View style={styles.container}>
        <TouchableOpacity
          style={[
            styles.button,
            (isLoadingState || !walletInfo?.keyringId) && styles.buttonDisabled,
          ]}
          onPress={handlePress}
          disabled={isLoadingState || !walletInfo?.keyringId}
          activeOpacity={0.7}
        >
          <View style={styles.iconContainer}>
            {isLoadingState ? (
              <AnimatedSpinner size={SpinnerSize.SM} />
            ) : (
              <Icon
                name={IconName.Add}
                size={IconSize.Md}
                color={IconColor.PrimaryDefault}
              />
            )}
          </View>
          <Text
            variant={TextVariant.BodyMd}
            style={styles.buttonText}
            testID={AccountListBottomSheetSelectorsIDs.CREATE_ACCOUNT}
          >
            {actionLabel}
          </Text>
        </TouchableOpacity>
      </View>
    );
  },
);

AccountListFooter.displayName = 'AccountListFooter';

export default AccountListFooter;
