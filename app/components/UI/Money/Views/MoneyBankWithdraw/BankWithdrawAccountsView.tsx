import React, { useCallback } from 'react';
import { ScrollView } from 'react-native';
import {
  useNavigation,
  useRoute,
  type RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AvatarIcon,
  AvatarIconSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonBase,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import BankWithdrawHeader from './BankWithdrawHeader';
import { BankAvatar } from './BankLogo';
import {
  accountSubtitle,
  maskA11yLabel,
  bankWithdrawActions,
  type MockBankAccount,
  useBankWithdrawState,
} from './mockBankWithdraw';
import {
  BANK_WITHDRAW_SCREENS,
  type BankWithdrawStackParamList,
} from './routes';

type Nav = NativeStackNavigationProp<BankWithdrawStackParamList>;
type Route = RouteProp<BankWithdrawStackParamList, 'BankWithdrawAccounts'>;

export const AccountRow = ({
  title,
  subtitle,
  icon,
  bankName,
  onPress,
  testID,
  isAdd,
  isSelected,
  hideChevron,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  icon: IconName;
  /** Show this bank's logo instead of the icon (falls back to the icon). */
  bankName?: string;
  onPress: () => void;
  testID?: string;
  isAdd?: boolean;
  /** Sheet picker: check on the selected account, no chevron. */
  isSelected?: boolean;
  hideChevron?: boolean;
  accessibilityLabel?: string;
}) => (
  <ButtonBase
    onPress={onPress}
    accessibilityLabel={accessibilityLabel}
    testID={testID}
    className="h-auto rounded-none bg-transparent px-4 py-3"
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="w-full gap-4"
    >
      {bankName ? (
        <BankAvatar bankName={bankName} />
      ) : (
        <AvatarIcon iconName={icon} size={AvatarIconSize.Lg} />
      )}
      <Box className="min-w-0 flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
      </Box>
      {isSelected ? (
        <Icon
          name={IconName.Check}
          size={IconSize.Md}
          color={IconColor.IconDefault}
        />
      ) : isAdd || hideChevron ? null : (
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Sm}
          color={IconColor.IconAlternative}
        />
      )}
    </Box>
  </ButtonBase>
);

const BankWithdrawAccountsView = () => {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<Route>();
  const owner = params?.owner ?? 'self';
  const isSelf = owner === 'self';
  const { savedAccounts } = useBankWithdrawState();
  const accounts = savedAccounts.filter((a) => (a.isOwn ?? true) === isSelf);

  const handlePick = useCallback(
    (account: MockBankAccount) => {
      bankWithdrawActions.selectAccount(account);
      navigation.navigate(BANK_WITHDRAW_SCREENS.AMOUNT);
    },
    [navigation],
  );

  return (
    <Box className="flex-1 bg-default">
      <BankWithdrawHeader
        title={isSelf ? 'Your bank accounts' : 'Someone else'}
        onBack={() => navigation.goBack()}
      />
      <ScrollView>
        {accounts.length > 0 ? (
          <Box className="px-4 pb-1 pt-2">
            <Text
              variant={TextVariant.BodySm}
              fontWeight={FontWeight.Medium}
              color={TextColor.TextAlternative}
            >
              Saved accounts
            </Text>
          </Box>
        ) : null}
        {accounts.map((account) => (
          <AccountRow
            key={account.id}
            title={account.nickname}
            subtitle={
              isSelf
                ? accountSubtitle(account)
                : `${account.holderName} · ${accountSubtitle(account)}`
            }
            accessibilityLabel={`${account.nickname}, ${account.bankName}, ${maskA11yLabel(account)}`}
            icon={IconName.Bank}
            bankName={account.bankName}
            onPress={() => handlePick(account)}
            testID={`bank-withdraw-account-${account.id}`}
          />
        ))}
        <AccountRow
          title={
            isSelf ? 'Add a new bank account' : "Add someone else's account"
          }
          icon={IconName.Add}
          isAdd
          onPress={() =>
            navigation.navigate(BANK_WITHDRAW_SCREENS.ADD_ACCOUNT, { owner })
          }
          testID="bank-withdraw-add-account"
        />
      </ScrollView>
    </Box>
  );
};

export default BankWithdrawAccountsView;
