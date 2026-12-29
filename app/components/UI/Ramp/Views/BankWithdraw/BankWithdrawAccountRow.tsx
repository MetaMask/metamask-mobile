import React from 'react';
import {
  ActionListItem,
  AvatarIcon,
  AvatarIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { WithdrawalAccount } from '@metamask/ramps-controller';
import { strings } from '../../../../../../locales/i18n';
import type { BankWithdrawAccount } from './savedWithdrawAccounts';

const text = (key: string, params?: Record<string, string>) =>
  strings(`bank_withdraw.accounts.${key}`, params);

/**
 * How a saved account is named on screen.
 *
 * @param account - The saved account.
 * @returns `title` and `description` for a row, `summary` for one line, and
 * `spoken` for screen readers, which would read out every dot.
 */
export const describeAccount = ({
  accountNumberLast4,
  bankName,
  currency,
  label,
}: WithdrawalAccount) => {
  const kind =
    bankName ?? text(currency === 'BRL' ? 'pix_key' : 'bank_account');
  const title = label ?? kind;
  const names = label ? [kind] : [];
  const digits = accountNumberLast4 ? [`•••• ${accountNumberLast4}`] : [];
  return {
    title,
    description: [...names, ...digits].join(' '),
    summary: [kind, ...digits].join(' '),
    spoken: [
      title,
      ...names,
      ...(accountNumberLast4
        ? [text('ending_in', { digits: accountNumberLast4 })]
        : []),
    ].join(', '),
  };
};

interface BankWithdrawAccountRowProps extends BankWithdrawAccount {
  /** Set where one account is picked from a sheet: marks the current one. */
  isSelected?: boolean;
  onPress: () => void;
  testID: string;
}

/** A saved account the user can pick, or why it cannot be picked. */
const BankWithdrawAccountRow = ({
  account,
  status,
  isSelected,
  onPress,
  testID,
}: BankWithdrawAccountRowProps) => {
  const { title, description, spoken } = describeAccount(account);
  const isReady = status === 'ready';

  const renderAccessory = () => {
    if (!isReady) {
      return (
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {text(status)}
        </Text>
      );
    }
    if (isSelected === undefined) {
      return (
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Sm}
          color={IconColor.IconAlternative}
        />
      );
    }
    return isSelected ? (
      <Icon name={IconName.Check} size={IconSize.Md} />
    ) : undefined;
  };

  return (
    <ActionListItem
      label={title}
      labelTextProps={{ fontWeight: FontWeight.Medium, numberOfLines: 1 }}
      description={description}
      startAccessory={
        <AvatarIcon iconName={IconName.Bank} size={AvatarIconSize.Lg} />
      }
      endAccessory={renderAccessory()}
      isDisabled={!isReady}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected, disabled: !isReady }}
      accessibilityLabel={isReady ? spoken : `${spoken}, ${text(status)}`}
      testID={testID}
    />
  );
};

export default BankWithdrawAccountRow;
