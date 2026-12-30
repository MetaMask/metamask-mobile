import React from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import {
  ActionListItem,
  AvatarIcon,
  AvatarIconSize,
  Box,
  BoxFlexDirection,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { useParams } from '../../../../../util/navigation/navUtils';
import { strings } from '../../../../../../locales/i18n';
import type { BankWithdrawAccount } from './savedWithdrawAccounts';
import { BankWithdrawAccountsTestIds } from './BankWithdrawAccounts.testIds';
import {
  getAddAccountRoute,
  type BankWithdrawParamList,
  type BankWithdrawRecipientParams,
  BankWithdrawRoutes,
} from './routes';
import { useBankWithdrawAccounts } from './useBankWithdrawAccounts';

const SKELETON_ROWS = ['first', 'second'];

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.accounts.${key}`, params);

const describeAccount = ({
  accountNumberLast4,
  bankName,
  currency,
  label,
}: WithdrawalAccount) => {
  const kind =
    bankName ?? text(currency === 'BRL' ? 'pix_key' : 'bank_account');
  const title = label ?? kind;
  const names = label ? [kind] : [];
  return {
    title,
    description: [
      ...names,
      ...(accountNumberLast4 ? [`•••• ${accountNumberLast4}`] : []),
    ].join(' '),
    // Screen readers would read out every dot.
    spoken: [
      title,
      ...names,
      ...(accountNumberLast4
        ? [text('ending_in', { digits: accountNumberLast4 })]
        : []),
    ].join(', '),
  };
};

interface AccountRowProps extends BankWithdrawAccount {
  onPress: () => void;
}

const AccountRow = ({ account, status, onPress }: AccountRowProps) => {
  const { title, description, spoken } = describeAccount(account);
  const isReady = status === 'ready';

  return (
    <ActionListItem
      label={title}
      labelTextProps={{ fontWeight: FontWeight.Medium, numberOfLines: 1 }}
      description={description}
      startAccessory={
        <AvatarIcon iconName={IconName.Bank} size={AvatarIconSize.Lg} />
      }
      endAccessory={
        isReady ? (
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
        ) : (
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {text(status)}
          </Text>
        )
      }
      isDisabled={!isReady}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={isReady ? spoken : `${spoken}, ${text(status)}`}
      testID={BankWithdrawAccountsTestIds.row(account.id)}
    />
  );
};

const LoadingRows = () => {
  const motion = getHardwareTier() === 'LOW' ? { autoPlay: false } : {};

  return (
    <Box
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={strings(
        'virtual_bank_account.loading_accessibility_label',
      )}
      testID={BankWithdrawAccountsTestIds.LOADING}
    >
      {SKELETON_ROWS.map((row) => (
        <Box
          key={row}
          flexDirection={BoxFlexDirection.Row}
          gap={4}
          className="items-center px-4 py-3"
        >
          <Skeleton
            width={40}
            height={40}
            className="rounded-full"
            {...motion}
          />
          <Box gap={2}>
            <Skeleton width={144} height={16} className="rounded" {...motion} />
            <Skeleton width={96} height={14} className="rounded" {...motion} />
          </Box>
        </Box>
      ))}
    </Box>
  );
};

/** The saved accounts to withdraw to, and the way to add one. */
const BankWithdrawAccounts = () => {
  const tw = useTailwind();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled);
  const navigation =
    useNavigation<NativeStackNavigationProp<BankWithdrawParamList>>();
  const { recipient } = useParams<BankWithdrawRecipientParams>();
  const { state, reload } = useBankWithdrawAccounts(recipient);

  const renderContent = () => {
    switch (state.status) {
      case 'loading':
        return <LoadingRows />;
      case 'error':
        return (
          <Box
            accessibilityRole="alert"
            gap={3}
            className="flex-1 items-center justify-center px-4 py-8"
          >
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {text('error')}
            </Text>
            <Button
              variant={ButtonVariant.Secondary}
              size={ButtonSize.Sm}
              onPress={() => {
                void reload();
              }}
              testID={BankWithdrawAccountsTestIds.RETRY_BUTTON}
            >
              {text('retry')}
            </Button>
          </Box>
        );
      case 'unavailable':
        return (
          <Box gap={2} className="flex-1 items-center justify-center px-4 py-8">
            <Text
              variant={TextVariant.HeadingSm}
              accessibilityRole="header"
              className="text-center"
            >
              {strings('bank_withdraw.unavailable.title')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {strings(`bank_withdraw.unavailable.${state.reason}`)}
            </Text>
          </Box>
        );
      default:
        return (
          <>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              fontWeight={FontWeight.Medium}
              accessibilityRole={
                state.accounts.length > 0 ? 'header' : undefined
              }
              className="px-4 py-2"
            >
              {text(state.accounts.length > 0 ? 'saved' : 'empty')}
            </Text>
            {state.accounts.map(({ account, status }) => (
              <AccountRow
                key={account.id}
                account={account}
                status={status}
                onPress={() =>
                  navigation.navigate(BankWithdrawRoutes.AMOUNT, {
                    accountId: account.id,
                  })
                }
              />
            ))}
            <ActionListItem
              label={text(`add.${recipient}`)}
              labelTextProps={{ fontWeight: FontWeight.Medium }}
              startAccessory={
                <AvatarIcon iconName={IconName.Add} size={AvatarIconSize.Lg} />
              }
              onPress={() =>
                navigation.navigate(getAddAccountRoute(state.currency), {
                  recipient,
                })
              }
              accessibilityRole="button"
              testID={BankWithdrawAccountsTestIds.ADD_ROW}
            />
          </>
        );
    }
  };

  return (
    <SafeAreaView
      edges={['right', 'bottom', 'left']}
      style={tw.style('flex-1 bg-default')}
    >
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        title={text(`title.${recipient}`)}
        onBack={navigation.goBack}
        backButtonProps={{
          testID: BankWithdrawAccountsTestIds.BACK_BUTTON,
          accessibilityLabel: strings('navigation.back'),
        }}
        includesTopInset
      />
      <ScrollView contentContainerStyle={tw.style('flex-grow pt-2 pb-4')}>
        {renderContent()}
      </ScrollView>
    </SafeAreaView>
  );
};

export default BankWithdrawAccounts;
