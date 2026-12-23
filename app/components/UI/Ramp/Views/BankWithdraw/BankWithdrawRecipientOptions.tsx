import React from 'react';
import { useSelector } from 'react-redux';
import {
  ActionListItem,
  AvatarIcon,
  AvatarIconSize,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { BankWithdrawRecipientOptionsTestIds } from './BankWithdrawRecipientOptions.testIds';
import { selectCanWithdrawToSomeoneElse } from './bankWithdrawReadiness';
import type { BankWithdrawRecipient } from './routes';

const OPTIONS = [
  {
    recipient: 'own',
    iconName: IconName.UserCircle,
    testID: BankWithdrawRecipientOptionsTestIds.OWN,
  },
  {
    recipient: 'someone_else',
    iconName: IconName.People,
    testID: BankWithdrawRecipientOptionsTestIds.SOMEONE_ELSE,
  },
] as const;

interface BankWithdrawRecipientOptionsProps {
  onSelect: (recipient: BankWithdrawRecipient) => void;
}

/** The rows asking whose bank account a withdrawal goes to. */
const BankWithdrawRecipientOptions = ({
  onSelect,
}: BankWithdrawRecipientOptionsProps) => {
  const canWithdrawToSomeoneElse = useSelector(selectCanWithdrawToSomeoneElse);

  return (
    <>
      {OPTIONS.filter(
        ({ recipient }) => recipient === 'own' || canWithdrawToSomeoneElse,
      ).map(({ recipient, iconName, testID }) => (
        <ActionListItem
          key={recipient}
          label={strings(`bank_withdraw.recipient.${recipient}.title`)}
          labelTextProps={{ fontWeight: FontWeight.Medium }}
          description={strings(
            `bank_withdraw.recipient.${recipient}.description`,
          )}
          startAccessory={
            <AvatarIcon iconName={iconName} size={AvatarIconSize.Lg} />
          }
          endAccessory={
            <Icon
              name={IconName.ArrowRight}
              size={IconSize.Sm}
              color={IconColor.IconAlternative}
            />
          }
          onPress={() => onSelect(recipient)}
          accessibilityRole="button"
          testID={testID}
        />
      ))}
    </>
  );
};

export default BankWithdrawRecipientOptions;
