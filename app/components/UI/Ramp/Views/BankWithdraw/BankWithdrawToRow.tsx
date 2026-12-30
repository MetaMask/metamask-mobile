import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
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
import { strings } from '../../../../../../locales/i18n';
import { describeAccount } from './BankWithdrawAccountRow';

interface BankWithdrawToRowProps {
  account: WithdrawalAccount | undefined;
  /** Opens the sheet that switches the account. */
  onPress: () => void;
  testID: string;
}

/** Which account a withdrawal goes to. */
const BankWithdrawToRow = ({
  account,
  onPress,
  testID,
}: BankWithdrawToRowProps) => {
  const tw = useTailwind();
  const label = strings('bank_withdraw.amount.to');
  const chooseAccount = strings('bank_withdraw.amount.choose_account');
  const { spoken, summary } = account
    ? describeAccount(account)
    : { spoken: chooseAccount, summary: chooseAccount };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${spoken}`}
      style={tw.style('px-4 py-4')}
      testID={testID}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Between}
        gap={4}
      >
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {label}
        </Text>
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
          className="shrink"
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            numberOfLines={1}
            className="shrink"
          >
            {summary}
          </Text>
          <Icon
            name={IconName.ArrowDown}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
        </Box>
      </Box>
    </Pressable>
  );
};

export default BankWithdrawToRow;
