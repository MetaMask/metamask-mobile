import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { parseCaipAccountId, type CaipAccountId } from '@metamask/utils';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import { selectSelectedInternalAccount } from '../../../../../selectors/accountsController';
import {
  useLinkableSocialAccounts,
  type LinkableSocialAccount,
} from '../../hooks/useLinkableSocialAccounts';
import { useVerifiedSocialAccounts } from '../../hooks/useVerifiedSocialAccounts';
import SocialAccountSectionList from '../../shared/SocialAccountSectionList';
import ManageProfileScreenChrome from '../components/ManageProfileScreenChrome';
import { ManageProfileLinkedAccountSelectorsIDs } from '../ManageProfileView.testIds';
import { useProfileController } from '../hooks/useProfileController';
import { getLinkedAccountUpdateError } from './linkedAccountUpdateError';
import { getProfileSaveErrorCopy } from '../errors/profileApiErrorMessageKeys';
import { useManageProfileAnalytics } from '../../../../../hooks/useManageProfileAnalytics';

const getLinkedEvmAddress = (linkedAddress: string): string | undefined => {
  try {
    const { address, chainId } = parseCaipAccountId(
      linkedAddress as CaipAccountId,
    );
    return chainId.startsWith('eip155:') ? address : undefined;
  } catch {
    return undefined;
  }
};

const ManageProfileLinkedAccountView: React.FC = () => {
  const linkableAccounts = useLinkableSocialAccounts();
  const selectedAccount = useSelector(selectSelectedInternalAccount);
  const { isControllerBacked, profile, linkedAddresses, updateProfile } =
    useProfileController();
  const {
    verifiedAccounts,
    unverifiedAccounts,
    isPending: isVerificationPending,
  } = useVerifiedSocialAccounts(linkableAccounts, {
    enabled: isControllerBacked,
  });

  // The stored order is not guaranteed, so take the first EVM entry wherever
  // it sits; that is the address each row is matched on.
  const linkedAddress = linkedAddresses
    .map(getLinkedEvmAddress)
    .find((address) => address !== undefined)
    ?.toLowerCase();

  // The Profile API only links addresses with proof of ownership. The current
  // link stays in the list so it is still shown as selected.
  const { accounts, unsupportedAccounts } = useMemo(() => {
    if (isVerificationPending) {
      return { accounts: linkableAccounts, unsupportedAccounts: [] };
    }
    const isLinked = (account: LinkableSocialAccount): boolean =>
      account.address.toLowerCase() === linkedAddress;
    const verifiedIds = new Set(verifiedAccounts.map((account) => account.id));
    return {
      accounts: linkableAccounts.filter(
        (account) => verifiedIds.has(account.id) || isLinked(account),
      ),
      unsupportedAccounts: unverifiedAccounts.filter(
        (account) => !isLinked(account),
      ),
    };
  }, [
    isVerificationPending,
    linkableAccounts,
    linkedAddress,
    unverifiedAccounts,
    verifiedAccounts,
  ]);

  const trackProfileEdited = useManageProfileAnalytics();
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const accountsRef = useRef(linkableAccounts);
  const selectableAccountIdsRef = useRef(new Set<string>());
  const profileRef = useRef(profile);
  accountsRef.current = linkableAccounts;
  selectableAccountIdsRef.current = new Set(
    isVerificationPending ? [] : accounts.map((account) => account.id),
  );
  profileRef.current = profile;

  useEffect(() => {
    if (!errorMessage) {
      return;
    }
    AccessibilityInfo.announceForAccessibility(errorMessage);
  }, [errorMessage]);

  const selectedAccountId = isControllerBacked
    ? accounts.find(
        (account) => account.address.toLowerCase() === linkedAddress,
      )?.id
    : selectedAccount?.id;

  const handleAccountPress = useCallback(
    async (accountId: string): Promise<void> => {
      const currentProfile = profileRef.current;
      const account = selectableAccountIdsRef.current.has(accountId)
        ? accountsRef.current.find((candidate) => candidate.id === accountId)
        : undefined;
      if (!isControllerBacked || !currentProfile || !account) {
        return;
      }

      setIsUpdating(true);
      setErrorMessage(null);

      try {
        await updateProfile({ linked_addresses: account.linkedAddresses });
        trackProfileEdited();
      } catch (error) {
        setErrorMessage(
          getLinkedAccountUpdateError(error) ??
            getProfileSaveErrorCopy(error) ??
            strings('social_leaderboard.manage_profile.save_error'),
        );
      } finally {
        setIsUpdating(false);
      }
    },
    [isControllerBacked, trackProfileEdited, updateProfile],
  );

  return (
    <ManageProfileScreenChrome
      title={strings('social_leaderboard.manage_profile.linked_social_account')}
      testID={ManageProfileLinkedAccountSelectorsIDs.CONTAINER}
      headerTestID={ManageProfileLinkedAccountSelectorsIDs.HEADER}
      backTestID={ManageProfileLinkedAccountSelectorsIDs.BACK_BUTTON}
    >
      <ScrollView showsVerticalScrollIndicator={false}>
        <Box className="mt-2">
          <SocialAccountSectionList
            accounts={accounts}
            disabled={
              !isControllerBacked ||
              !profile ||
              isUpdating ||
              isVerificationPending
            }
            onSelect={(account) => {
              void handleAccountPress(account.id);
            }}
            rowTestIdPrefix={ManageProfileLinkedAccountSelectorsIDs.ACCOUNT_ROW}
            selectedAccountId={selectedAccountId}
            unsupportedSection={{
              title: strings('social_leaderboard.unsupported_accounts'),
              accounts: unsupportedAccounts,
            }}
          />
        </Box>
        {errorMessage ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            className="mx-4 mt-3"
          >
            {errorMessage}
          </Text>
        ) : null}
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Start}
          className="mx-4 mt-4 rounded-2xl border border-muted p-3"
          gap={1}
        >
          <Icon
            name={IconName.Info}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
            className="mt-0.5"
          />
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            className="flex-1"
          >
            {strings(
              'social_leaderboard.manage_profile.linked_account_footnote',
            )}
          </Text>
        </Box>
      </ScrollView>
    </ManageProfileScreenChrome>
  );
};

export default ManageProfileLinkedAccountView;
