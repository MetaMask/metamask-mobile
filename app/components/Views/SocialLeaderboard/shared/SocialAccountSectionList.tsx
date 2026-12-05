import { AccountGroupType } from '@metamask/account-api';
import type { AccountGroupObject } from '@metamask/account-tree-controller';
import {
  AvatarAccount,
  AvatarAccountSize,
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, { memo, useCallback, useMemo } from 'react';
import { Pressable } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../locales/i18n';
import AccountListBalanceProviders from '../../../hooks/AccountListBalanceProviders';
import AccountListCell from '../../../../component-library/components-temp/MultichainAccounts/MultichainAccountSelectorList/AccountListCell';
import AccountListHeader from '../../../../component-library/components-temp/MultichainAccounts/MultichainAccountSelectorList/AccountListHeader';
import {
  getAvatarAccountVariant,
  type AccountAvatarVariant,
} from '../../../../component-library/components-temp/MultichainAccounts/avatarAccountVariant';
import { selectAvatarAccountType } from '../../../../selectors/settings';
import type { LinkableSocialAccount } from '../hooks/useLinkableSocialAccounts';

export interface SocialAccountSectionListProps {
  accounts: readonly LinkableSocialAccount[];
  selectedAccountId?: string | null;
  onSelect: (account: LinkableSocialAccount) => void;
  /** Prefix for each row test id, joined with the account id. */
  rowTestIdPrefix: string;
  disabled?: boolean;
  /** Listed last under "Unsupported", dimmed and never selectable. */
  unsupportedAccounts?: readonly LinkableSocialAccount[];
}

interface SocialAccountSection {
  title: string;
  accounts: LinkableSocialAccount[];
}

const walletIdOf = (account: LinkableSocialAccount): string | undefined =>
  account.accountGroup?.id.split('/')[0];

/**
 * Groups rows by consecutive wallet ID, preserving the hook's order.
 * Rows from the same wallet stay together because the hook walks wallets in tree order.
 */
const groupLinkableAccountsByWallet = (
  accounts: readonly LinkableSocialAccount[],
): SocialAccountSection[] => {
  const sections: SocialAccountSection[] = [];

  accounts.forEach((account) => {
    const previous = sections[sections.length - 1];
    const previousWalletId = previous && walletIdOf(previous.accounts[0]);
    const walletId = walletIdOf(account);
    if (previous && previousWalletId === walletId) {
      previous.accounts.push(account);
      return;
    }
    sections.push({ title: account.walletTitle, accounts: [account] });
  });

  return sections;
};

const accountGroupWithDisplayName = (
  accountGroup: AccountGroupObject,
  name: string,
): AccountGroupObject => {
  if (accountGroup.type === AccountGroupType.MultichainAccount) {
    return {
      ...accountGroup,
      metadata: {
        ...accountGroup.metadata,
        name,
      },
    };
  }

  return {
    ...accountGroup,
    metadata: {
      ...accountGroup.metadata,
      name,
    },
  };
};

interface SocialAccountRowProps {
  account: LinkableSocialAccount;
  avatarAccountType: AccountAvatarVariant;
  isSelected: boolean;
  disabled: boolean;
  onSelect: (account: LinkableSocialAccount) => void;
  testID: string;
}

const SocialAccountRow = memo(
  ({
    account,
    avatarAccountType,
    isSelected,
    disabled,
    onSelect,
    testID,
  }: SocialAccountRowProps) => {
    const handlePress = useCallback(() => {
      if (disabled) {
        return;
      }
      onSelect(account);
    }, [account, disabled, onSelect]);

    if (!account.accountGroup) {
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled, selected: isSelected }}
          disabled={disabled}
          onPress={handlePress}
          testID={testID}
        >
          <Box
            alignItems={BoxAlignItems.Center}
            flexDirection={BoxFlexDirection.Row}
            gap={3}
            twClassName={`px-4 py-3 ${isSelected ? 'bg-section' : ''}`}
          >
            <AvatarAccount
              address={account.address}
              size={AvatarAccountSize.Md}
              variant={getAvatarAccountVariant(avatarAccountType)}
            />
            <Box twClassName="min-w-0 flex-1">
              <Text numberOfLines={1} variant={TextVariant.BodyMd}>
                {account.name}
              </Text>
              {account.balanceLabel ? (
                <Text
                  color={TextColor.TextAlternative}
                  numberOfLines={1}
                  variant={TextVariant.BodySm}
                >
                  {account.balanceLabel}
                </Text>
              ) : null}
            </Box>
          </Box>
        </Pressable>
      );
    }

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, selected: isSelected }}
        disabled={disabled}
        onPress={handlePress}
        testID={testID}
      >
        <AccountListCell
          accountGroup={accountGroupWithDisplayName(
            account.accountGroup,
            account.name,
          )}
          avatarAccountType={avatarAccountType}
          hideMenu
          isSelected={isSelected}
          onSelectAccount={handlePress}
        />
      </Pressable>
    );
  },
);

SocialAccountRow.displayName = 'SocialAccountRow';

const SocialAccountSections = ({
  accounts,
  selectedAccountId,
  onSelect,
  rowTestIdPrefix,
  disabled = false,
  unsupportedAccounts = [],
}: SocialAccountSectionListProps): React.JSX.Element => {
  const avatarAccountType = useSelector(selectAvatarAccountType);
  const sections = useMemo(
    () => groupLinkableAccountsByWallet(accounts),
    [accounts],
  );
  const unsupportedSections = useMemo(
    () => groupLinkableAccountsByWallet(unsupportedAccounts),
    [unsupportedAccounts],
  );
  // Wallet titles appear for the whole list once it spans more than one wallet,
  // so the verified and unsupported rows are labelled the same way.
  const showWalletHeaders = useMemo(
    () =>
      new Set([...accounts, ...unsupportedAccounts].map(walletIdOf)).size > 1,
    [accounts, unsupportedAccounts],
  );

  const renderSections = (
    groups: SocialAccountSection[],
    renderRow: (account: LinkableSocialAccount) => React.ReactNode,
  ): React.ReactNode =>
    groups.map((section, sectionIndex) => (
      <React.Fragment key={`${section.title}-${sectionIndex}`}>
        {showWalletHeaders && section.title ? (
          <AccountListHeader title={section.title} />
        ) : null}
        {section.accounts.map(renderRow)}
      </React.Fragment>
    ));

  return (
    <>
      {renderSections(sections, (account) => (
        <SocialAccountRow
          key={account.id}
          account={account}
          avatarAccountType={avatarAccountType}
          disabled={disabled}
          isSelected={account.id === selectedAccountId}
          onSelect={onSelect}
          testID={`${rowTestIdPrefix}-${account.id}`}
        />
      ))}
      {unsupportedAccounts.length > 0 ? (
        <>
          <Box twClassName="px-4 pb-2 pt-4">
            <Text
              variant={TextVariant.HeadingSm}
              color={TextColor.TextAlternative}
              fontWeight={FontWeight.Medium}
            >
              {strings('social_leaderboard.unsupported_accounts')}
            </Text>
          </Box>
          <Box twClassName="opacity-50" pointerEvents="none">
            {renderSections(unsupportedSections, (account) => (
              <SocialAccountRow
                key={account.id}
                account={account}
                avatarAccountType={avatarAccountType}
                disabled
                isSelected={false}
                onSelect={onSelect}
                testID={`${rowTestIdPrefix}-${account.id}`}
              />
            ))}
          </Box>
        </>
      ) : null}
    </>
  );
};

/**
 * Homepage account rows and wallet titles for a social account list.
 * Selection stays with the caller. The account-selector search, menu, and
 * add actions are not part of this list.
 */
const SocialAccountSectionList: React.FC<SocialAccountSectionListProps> = (
  props,
) => (
  <AccountListBalanceProviders>
    <SocialAccountSections {...props} />
  </AccountListBalanceProviders>
);

export default SocialAccountSectionList;
