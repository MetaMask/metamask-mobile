import React, { useCallback, useEffect, useMemo } from 'react';
import { BackHandler, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { strings } from '../../../../../locales/i18n';
import styleSheet from './AccountGroupDetails.styles';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { AccountGroupObject } from '@metamask/account-tree-controller';
import {
  AvatarAccount,
  AvatarAccountSize,
  AvatarAccountVariant,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useStyles } from '../../../hooks/useStyles';
import { AccountDetailsIds } from '../AccountDetails.testIds';
import { useSelector } from 'react-redux';
import { RootState } from '../../../../reducers';
import {
  selectWalletById,
  selectAccountGroupById,
} from '../../../../selectors/multichainAccounts/accountTreeController';
import {
  selectInternalAccountListSpreadByScopesByGroupId,
  getWalletIdFromAccountGroup,
  selectIconSeedAddressByAccountGroupId,
} from '../../../../selectors/multichainAccounts/accounts';
import { AccountGroupType } from '@metamask/account-api';
import {
  isHDOrFirstPartySnapAccount,
  isHardwareAccount,
} from '../../../../util/address';
import { selectInternalAccountsById } from '../../../../selectors/accountsController';
import { SecretRecoveryPhrase, Wallet, RemoveAccount } from './components';
import { createAddressListNavigationDetails } from '../AddressList';
import { AddressListViewedSource } from '../../../../util/analytics/addressListViewedTracking';
import { createPrivateKeyListNavigationDetails } from '../PrivateKeyList/PrivateKeyList';
import { navigateWithDetails } from '../../../../util/navigation/navUtils';
import { selectSeedlessOnboardingLoginFlow } from '../../../../selectors/seedlessOnboardingController';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import Routes from '../../../../constants/navigation/Routes';
import { selectAvatarAccountType } from '../../../../selectors/settings';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';
import {
  getAvatarAccountVariant,
  type AccountAvatarVariant,
} from '../../../../component-library/components-temp/MultichainAccounts/avatarAccountVariant';
import HeaderBaseGlass from '../../../../component-library/components-temp/HeaderBaseGlass';

interface AccountGroupDetailsRouteParams {
  accountGroup: AccountGroupObject;
}

const HEADER_BASE_TITLE_TEST_ID = 'header-title';

export interface AccountGroupDetailsProps {
  /**
   * When provided, the screen renders from this group instead of route params.
   * Used when the screen is embedded (e.g. slid over the open account-selector
   * sheet) rather than pushed onto a navigation stack.
   */
  accountGroup?: AccountGroupObject;
  /** Back override; defaults to `navigation.goBack()`. */
  onBack?: () => void;
  /**
   * Suppresses the internal header (used when embedded inside a host that
   * already renders its own header/back control).
   */
  hideHeader?: boolean;
}

export const AccountGroupDetails = ({
  accountGroup: accountGroupProp,
  onBack,
  hideHeader = false,
}: AccountGroupDetailsProps = {}) => {
  const route =
    useRoute<RouteProp<{ params: AccountGroupDetailsRouteParams }, 'params'>>();
  const navigation = useNavigation<AppNavigationProp>();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const routeAccountGroup = route.params?.accountGroup;
  const initialAccountGroup = accountGroupProp ?? routeAccountGroup;
  const { id } = initialAccountGroup;

  // Use selector to get current account group data from Redux store
  const accountGroup =
    useSelector((state: RootState) => selectAccountGroupById(state, id)) ||
    initialAccountGroup;

  const { metadata, type, accounts } = accountGroup;
  const groupName = useMemo(() => metadata.name, [metadata.name]);
  const walletId = useMemo(() => getWalletIdFromAccountGroup(id), [id]);
  const { styles } = useStyles(styleSheet, {});
  const accountAvatarType = useSelector(selectAvatarAccountType);
  const accountAvatarVariant = useMemo(
    () => getAvatarAccountVariant(accountAvatarType as AccountAvatarVariant),
    [accountAvatarType],
  );
  const selectIconSeedAddress = React.useMemo(
    () => selectIconSeedAddressByAccountGroupId(id),
    [id],
  );
  const iconSeedAddress = useSelector(selectIconSeedAddress);

  const selectWallet = useSelector(selectWalletById);
  const wallet = selectWallet?.(walletId);
  const internalAccountsById = useSelector(selectInternalAccountsById);

  /**
   * Seedless onboarding flow does not support removing private key accounts
   */
  const isSeedlessOnboardingLoginFlow = useSelector(
    selectSeedlessOnboardingLoginFlow,
  );

  const selectInternalAccountsSpreadByScopes = useSelector(
    selectInternalAccountListSpreadByScopesByGroupId,
  );
  const internalAccountsSpreadByScopes =
    selectInternalAccountsSpreadByScopes(id);

  const account = useMemo(
    () => internalAccountsById[accounts[0]],
    [accounts, internalAccountsById],
  );

  const canExportMnemonic = useMemo(
    () => (account ? isHDOrFirstPartySnapAccount(account) : false),
    [account],
  );

  const isHardwareWallet = useMemo(
    () => (account ? isHardwareAccount(account.address) : false),
    [account],
  );

  const endShowAccountAddressListTrace = useCallback(() => {
    endTrace({ name: TraceName.ShowAccountAddressList });
  }, []);

  const navigateToAddressList = useCallback(() => {
    // Start the trace before navigating to the address list to include the
    // navigation and render times in the trace.
    trace({
      name: TraceName.ShowAccountAddressList,
      op: TraceOperation.AccountUi,
      tags: {
        screen: 'account.details',
      },
    });

    try {
      navigateWithDetails(
        navigation,
        createAddressListNavigationDetails({
          groupId: id,
          title: `${strings('multichain_accounts.address_list.addresses')} / ${
            metadata.name
          }`,
          source: AddressListViewedSource.ACCOUNT_DETAILS,
          onLoad: endShowAccountAddressListTrace,
        }),
      );
    } catch (error) {
      endShowAccountAddressListTrace();
      throw error;
    }
  }, [endShowAccountAddressListTrace, id, metadata.name, navigation]);

  const navigateToSmartAccount = useCallback(() => {
    navigation.navigate('SmartAccountDetails', { account });
  }, [navigation, account]);

  const handleEditAccountName = useCallback(() => {
    navigation.navigate(
      Routes.SHEET.MULTICHAIN_ACCOUNT_DETAILS.EDIT_ACCOUNT_NAME,
      {
        accountGroup,
      },
    );
  }, [navigation, accountGroup]);

  useEffect(() => {
    const backHandler = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        (onBack ?? navigation.goBack)();
        return true;
      },
    );

    return () => backHandler.remove();
  }, [navigation, onBack]);

  const handleBack = useCallback(() => {
    if (onBack) {
      onBack();
    } else {
      navigation.goBack();
    }
  }, [onBack, navigation]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right', 'bottom']}>
      {hideHeader ? null : (
        <HeaderBaseGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          style={styles.header}
          startButtonIconProps={{
            testID: AccountDetailsIds.BACK_BUTTON,
            iconName: IconName.ArrowLeft,
            size: ButtonIconSize.Md,
            onPress: handleBack,
          }}
        >
          <Text
            variant={TextVariant.HeadingSm}
            numberOfLines={1}
            ellipsizeMode="tail"
            className="w-full min-w-0 shrink text-center"
            testID={HEADER_BASE_TITLE_TEST_ID}
          >
            {groupName}
          </Text>
        </HeaderBaseGlass>
      )}
      <ScrollView
        style={styles.container}
        testID={AccountDetailsIds.ACCOUNT_DETAILS_CONTAINER}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Center}
          className="w-full"
          marginBottom={8}
          testID={AccountDetailsIds.ACCOUNT_GROUP_DETAILS_AVATAR_CONTAINER}
        >
          <AvatarAccount
            variant={accountAvatarVariant}
            size={AvatarAccountSize.Xl}
            address={iconSeedAddress}
            testID={AccountDetailsIds.ACCOUNT_GROUP_DETAILS_AVATAR}
          />
        </Box>
        <TouchableOpacity
          style={styles.accountName}
          testID={AccountDetailsIds.ACCOUNT_NAME_LINK}
          onPress={handleEditAccountName}
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {strings('multichain_accounts.account_details.account_name')}
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
          >
            <Text
              style={styles.groupNameText}
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {groupName}
            </Text>
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Md}
              color={IconColor.IconAlternative}
            />
          </Box>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.networks}
          testID={AccountDetailsIds.NETWORKS_LINK}
          onPress={navigateToAddressList}
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {strings('multichain_accounts.account_details.networks')}
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
          >
            <Text
              style={styles.text}
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
            >
              {`${internalAccountsSpreadByScopes.length} ${strings(
                'multichain_accounts.address_list.addresses',
              )}`}
            </Text>
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Md}
              color={IconColor.IconAlternative}
            />
          </Box>
        </TouchableOpacity>
        {!isHardwareWallet && (
          <TouchableOpacity
            style={styles.privateKeys}
            testID={AccountDetailsIds.PRIVATE_KEYS_LINK}
            onPress={() => {
              navigateWithDetails(
                navigation,
                createPrivateKeyListNavigationDetails({
                  groupId: id,
                  title: strings(
                    'multichain_accounts.account_details.private_keys',
                  ),
                }),
              );
            }}
          >
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
              {strings('multichain_accounts.account_details.private_keys')}
            </Text>
            <Box
              flexDirection={BoxFlexDirection.Row}
              alignItems={BoxAlignItems.Center}
              gap={2}
            >
              <Text
                style={styles.text}
                variant={TextVariant.BodyMd}
                fontWeight={FontWeight.Medium}
              >
                {strings(
                  'multichain_accounts.account_details.unlock_to_reveal',
                )}
              </Text>
              <Icon
                name={IconName.ArrowRight}
                size={IconSize.Md}
                color={IconColor.IconAlternative}
              />
            </Box>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.smartAccount}
          testID={AccountDetailsIds.SMART_ACCOUNT_LINK}
          onPress={navigateToSmartAccount}
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {strings('multichain_accounts.account_details.smart_account')}
          </Text>
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
          >
            <Text
              style={styles.text}
              variant={TextVariant.BodyMd}
              fontWeight={FontWeight.Medium}
            >
              {strings('multichain_accounts.account_details.set_up')}
            </Text>
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Md}
              color={IconColor.IconAlternative}
            />
          </Box>
        </TouchableOpacity>
        <Wallet wallet={wallet} />
        {canExportMnemonic && <SecretRecoveryPhrase account={account} />}
        {type === AccountGroupType.SingleAccount &&
        !isSeedlessOnboardingLoginFlow ? (
          <RemoveAccount account={account} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};
