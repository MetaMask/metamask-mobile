import React, { useCallback, useMemo, memo, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView } from 'react-native';
import { useSelector } from 'react-redux';
import { FlashList, ListRenderItem } from '@shopify/flash-list';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import {
  Box,
  Text,
  TextVariant,
  FontWeight,
  BoxFlexDirection,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonVariant,
  ButtonBase,
  Icon,
  IconName,
  IconSize,
  IconColor,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { formatPercent } from '../../utils/formatUtils';
import { selectRewardsSubscriptionId } from '../../../../../selectors/rewards';
import { Skeleton } from '../../../../../component-library/components-temp/Skeleton';
import { useRewardOptinSummary } from '../../hooks/useRewardOptinSummary';
import { selectAvatarAccountType } from '../../../../../selectors/settings';
import { selectInternalAccountsByGroupId } from '../../../../../selectors/multichainAccounts/accounts';
import RewardSettingsAccountGroup from './RewardSettingsAccountGroup';
import OptOutSection from './OptOutSection';
import ReferredByCodeSection from './ReferredByCodeSection';
import { REWARD_SETTINGS_ACCOUNT_GROUP_LIST_TEST_IDS } from './RewardSettingsAccountGroupList.testIds';
import { RewardSettingsAccountGroupListFlatListItem } from './types';
import RewardsErrorBanner from '../RewardsErrorBanner';
import RewardsEnvironmentToggle from './RewardsEnvironmentToggle';
import RewardsInfoBanner from '../RewardsInfoBanner';
import { useBulkLinkState } from '../../hooks/useBulkLinkState';
import { useTheme } from '../../../../../util/theme';
import type { OffDeviceAccount } from '../../hooks/useLinkedOffDeviceAccounts';

const INITIAL_ACCOUNTS_TO_SHOW = 2;

// Separate component for progress section to prevent header remounting on progress updates
interface AccountProgressSectionProps {
  linkedAccounts: number;
  totalAccounts: number;
  isLoading?: boolean;
}

const AccountProgressSection: React.FC<AccountProgressSectionProps> = memo(
  ({ linkedAccounts, totalAccounts, isLoading }) => {
    const tw = useTailwind();
    const { colors } = useTheme();

    // Get bulk link state directly in this component to avoid parent re-renders
    const {
      isRunning: isBulkLinkRunning,
      linkedAccounts: bulkLinkLinkedAccounts,
      totalAccounts: bulkLinkTotalAccounts,
      accountProgress: bulkLinkProgress,
      startBulkLink,
    } = useBulkLinkState();

    const rawProgress = isBulkLinkRunning
      ? bulkLinkProgress
      : totalAccounts > 0
        ? linkedAccounts / totalAccounts
        : 0;

    // Ensure progress is always a valid number between 0 and 1
    const progress = Number.isFinite(rawProgress)
      ? Math.min(1, Math.max(0, rawProgress))
      : 0;

    const progressPercent = Math.round(progress * 100);

    // Show skeleton when loading and no data available yet
    const showSkeleton = isLoading && totalAccounts === 0 && !isBulkLinkRunning;

    // Show add all button when not all accounts are linked and bulk link is not running
    const showAddAllButton =
      !isLoading &&
      !isBulkLinkRunning &&
      totalAccounts > 0 &&
      linkedAccounts < totalAccounts;

    if (showSkeleton) {
      return (
        <Box testID="rewards-settings-bulk-link-progress" className="gap-2">
          <Skeleton height={22} width={120} style={tw.style('rounded')} />
          <Skeleton height={8} width="100%" style={tw.style('rounded-full')} />
        </Box>
      );
    }

    return (
      <Box
        testID="rewards-settings-bulk-link-progress"
        className="mb-4 rounded-xl bg-background-muted p-4"
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          justifyContent={BoxJustifyContent.Between}
          alignItems={BoxAlignItems.Center}
          className="mb-3"
        >
          {isBulkLinkRunning ? (
            <>
              <Text
                testID="rewards-settings-account-status"
                variant={TextVariant.BodySm}
                fontWeight={FontWeight.Medium}
              >
                {strings('rewards.settings.linking_progress', {
                  current: bulkLinkLinkedAccounts,
                  total: bulkLinkTotalAccounts,
                })}
              </Text>
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {formatPercent(progressPercent / 100, 0)}
              </Text>
            </>
          ) : (
            <>
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {strings('rewards.settings.accounts_added')}
              </Text>
              <Text variant={TextVariant.BodySm} fontWeight={FontWeight.Medium}>
                {linkedAccounts}/{totalAccounts}
              </Text>
            </>
          )}
        </Box>
        {/* Progress bar */}
        <Box
          testID="rewards-settings-progress-bar"
          className="h-3 w-full overflow-hidden rounded-full"
          style={{ backgroundColor: colors.background.alternative }}
        >
          <Box
            className="h-full rounded-full"
            style={{
              width: `${progressPercent}%`,
              backgroundColor: colors.success.default,
            }}
          />
        </Box>
        {/* Add all accounts button */}
        {showAddAllButton && (
          <Button
            testID="rewards-settings-add-all-button"
            variant={ButtonVariant.Secondary}
            onPress={startBulkLink}
            style={tw.style('mt-2')}
            className="w-full"
          >
            {strings('rewards.settings.add_all_accounts')}
          </Button>
        )}
      </Box>
    );
  },
);

interface RewardSettingsAccountGroupListProps {
  onRequestOptOut?: () => void;
  offDeviceAccounts?: OffDeviceAccount[];
  onOpenOffDeviceSheet?: () => void;
}

const SubscribedRewardSettingsAccountGroupList: React.FC<
  RewardSettingsAccountGroupListProps
> = ({ onRequestOptOut, offDeviceAccounts, onOpenOffDeviceSheet }) => {
  const tw = useTailwind();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const listContentContainerStyle = useMemo(
    () => ({ paddingBottom: bottomInset + 16 }),
    [bottomInset],
  );

  // State to track which wallets are expanded
  const [expandedWallets, setExpandedWallets] = useState<Set<string>>(
    new Set(),
  );

  // Move all expensive operations to parent component
  const avatarAccountType = useSelector(selectAvatarAccountType);

  const {
    byWallet,
    isLoading: isLoadingOptInSummary,
    hasError: hasErrorOptInSummary,
    refresh: fetchOptInStatus,
  } = useRewardOptinSummary();

  // Get the memoized selector function once - this is properly memoized by reselect
  const getAccountsByGroupId = useSelector(selectInternalAccountsByGroupId);

  // Compute addresses map with useMemo to avoid creating new objects on every render
  const allAddresses = useMemo(() => {
    const addresses: Record<string, string[]> = {};
    const allGroups = byWallet.flatMap((walletItem) => walletItem.groups);

    allGroups.forEach((accountGroup) => {
      try {
        const accounts = getAccountsByGroupId(accountGroup.id);
        addresses[accountGroup.id] = accounts
          .map((account) => account.address)
          .filter(Boolean);
      } catch {
        addresses[accountGroup.id] = [];
      }
    });

    return addresses;
  }, [byWallet, getAccountsByGroupId]);

  // Calculate total and linked accounts from byWallet
  const { totalAccounts, linkedAccounts } = useMemo(() => {
    let total = 0;
    let linked = 0;

    byWallet.forEach((walletItem) => {
      walletItem.groups.forEach((group) => {
        const groupTotal =
          group.optedInAccounts.length + group.optedOutAccounts.length;
        total += groupTotal;
        linked += group.optedInAccounts.length;
      });
    });

    return { totalAccounts: total, linkedAccounts: linked };
  }, [byWallet]);

  // Toggle expanded state for a wallet
  const toggleWalletExpanded = useCallback((walletId: string) => {
    setExpandedWallets((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(walletId)) {
        newSet.delete(walletId);
      } else {
        newSet.add(walletId);
      }
      return newSet;
    });
  }, []);

  // Flatten data for FlatList with collapse/expand support
  const flattenedData =
    useMemo((): RewardSettingsAccountGroupListFlatListItem[] => {
      const items: RewardSettingsAccountGroupListFlatListItem[] = [];

      byWallet.forEach((walletItem) => {
        const walletId =
          walletItem.wallet?.id?.replace('keyring:', '') || 'unknown';
        const isExpanded = expandedWallets.has(walletId);
        const totalGroups = walletItem.groups.length;
        const hasMoreThanInitial = totalGroups > INITIAL_ACCOUNTS_TO_SHOW;

        // Add wallet header
        items.push({
          type: 'wallet',
          walletItem,
        });

        // Add account groups (limited if not expanded)
        const groupsToShow = isExpanded
          ? walletItem.groups
          : walletItem.groups.slice(0, INITIAL_ACCOUNTS_TO_SHOW);

        groupsToShow.forEach((accountGroup) => {
          items.push({
            type: 'accountGroup',
            accountGroup,
            allAddresses: allAddresses?.[accountGroup.id] || [],
          });
        });

        // Add "Show more/less" button if there are more than initial accounts
        if (hasMoreThanInitial) {
          items.push({
            type: 'showMore',
            walletId,
            remainingCount: totalGroups - INITIAL_ACCOUNTS_TO_SHOW,
            isExpanded,
          });
        }
      });

      if (onRequestOptOut) {
        items.push({ type: 'optOut' });
      }
      items.push({ type: 'environmentToggle' });

      return items;
    }, [byWallet, allAddresses, expandedWallets, onRequestOptOut]);

  const renderFlatListItem: ListRenderItem<RewardSettingsAccountGroupListFlatListItem> =
    useCallback(
      ({ item }) => {
        switch (item.type) {
          case 'wallet':
            return (
              <Box
                testID={`wallet-header-${
                  item.walletItem?.wallet?.id?.replace('keyring:', '') ||
                  'unknown'
                }`}
                className="flex-row items-center justify-between px-4"
                flexDirection={BoxFlexDirection.Row}
                alignItems={BoxAlignItems.Center}
                justifyContent={BoxJustifyContent.Between}
              >
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  className="text-alternative"
                >
                  {item.walletItem?.wallet?.metadata?.name || 'Unknown Wallet'}
                </Text>
              </Box>
            );
          case 'accountGroup': {
            return (
              <RewardSettingsAccountGroup
                testID={`account-group-${item.accountGroup?.id || 'unknown'}`}
                item={item}
                avatarAccountType={avatarAccountType}
              />
            );
          }
          case 'showMore': {
            const isExpanded = item.isExpanded;
            const walletId = item.walletId || '';
            return (
              <ButtonBase
                testID={`show-more-button-${walletId}`}
                className="h-12 bg-background-default"
                style={({ pressed }) =>
                  tw.style(pressed && 'bg-background-pressed')
                }
                onPress={() => toggleWalletExpanded(walletId)}
              >
                <Box
                  flexDirection={BoxFlexDirection.Row}
                  alignItems={BoxAlignItems.Center}
                  justifyContent={BoxJustifyContent.Center}
                  className="gap-2"
                >
                  <Text
                    variant={TextVariant.BodySm}
                    fontWeight={FontWeight.Medium}
                    className="text-text-alternative"
                  >
                    {isExpanded
                      ? strings('rewards.settings.show_less')
                      : strings('rewards.settings.show_more') +
                        ` (${item.remainingCount})`}
                  </Text>
                  <Icon
                    name={isExpanded ? IconName.ArrowUp : IconName.ArrowDown}
                    size={IconSize.Xs}
                    color={IconColor.IconAlternative}
                  />
                </Box>
              </ButtonBase>
            );
          }
          case 'optOut':
            return onRequestOptOut ? (
              <OptOutSection onErasePress={onRequestOptOut} />
            ) : null;
          case 'environmentToggle':
            return <RewardsEnvironmentToggle />;
          default:
            return null;
        }
      },
      [avatarAccountType, onRequestOptOut, toggleWalletExpanded, tw],
    );

  const getItemType = useCallback(
    (item: RewardSettingsAccountGroupListFlatListItem) => item.type,
    [],
  );

  const keyExtractor = useCallback(
    (item: RewardSettingsAccountGroupListFlatListItem, index: number) => {
      if (item.type === 'wallet' && item.walletItem) {
        return `wallet-${
          item.walletItem.wallet?.id?.replace('keyring:', '') || index
        }`;
      }

      if (item.type === 'accountGroup' && item.accountGroup) {
        return `accountGroup-${item.accountGroup.id}`;
      }

      if (item.type === 'showMore' && item.walletId) {
        return `showMore-${item.walletId}`;
      }

      if (item.type === 'optOut') {
        return 'optOut';
      }

      if (item.type === 'environmentToggle') {
        return 'environmentToggle';
      }

      return `item-${index}`;
    },
    [],
  );

  // An element, not a component function. FlashList mounts a function header
  // with createElement, so a new callback identity remounts the referral field
  // and drops the typed code.
  const listHeader = (
    <>
      <ReferredByCodeSection showTrailingDivider />
      {offDeviceAccounts && offDeviceAccounts.length > 0 && (
        <Box className="px-4 pb-4">
          <RewardsInfoBanner
            title={strings('rewards.settings.off_device_accounts_banner_title')}
            description={strings(
              'rewards.settings.off_device_accounts_banner_description',
            )}
            onConfirm={onOpenOffDeviceSheet}
            confirmButtonLabel={strings(
              'rewards.settings.off_device_accounts_banner_cta',
            )}
          />
        </Box>
      )}
      <Box
        testID={REWARD_SETTINGS_ACCOUNT_GROUP_LIST_TEST_IDS.HEADER}
        className="px-4"
      >
        <Box className="gap-2 pb-2">
          <Text variant={TextVariant.HeadingMd}>
            {strings('rewards.settings.subtitle')}
          </Text>

          <Text variant={TextVariant.BodyMd} className="text-alternative">
            {strings('rewards.settings.description')}
          </Text>
        </Box>

        <Box className="pt-3">
          <AccountProgressSection
            linkedAccounts={linkedAccounts}
            totalAccounts={totalAccounts}
            isLoading={isLoadingOptInSummary}
          />
        </Box>
      </Box>
    </>
  );

  const SettingsFooterSections = useCallback(
    () => (
      <Box>
        {onRequestOptOut && <OptOutSection onErasePress={onRequestOptOut} />}
        <RewardsEnvironmentToggle />
      </Box>
    ),
    [onRequestOptOut],
  );

  if (isLoadingOptInSummary) {
    return (
      <Box testID="rewards-settings-loading">
        {listHeader}

        <Box className="mt-4 px-4">
          {[...Array(3)].map((_, index) => (
            <Box
              key={`rewards-settings-skeleton-${index}`}
              testID={`rewards-settings-skeleton-${index}`}
              className="h-16 flex-row items-center gap-3 rounded-lg"
            >
              <Skeleton
                height={40}
                width={40}
                style={tw.style('rounded-full')}
              />
              <Skeleton height={20} width={120} />
            </Box>
          ))}
        </Box>

        <SettingsFooterSections />
      </Box>
    );
  }

  if (hasErrorOptInSummary) {
    return (
      <Box testID="rewards-settings-error">
        {listHeader}

        <Box className="mt-4 px-4">
          <RewardsErrorBanner
            testID="rewards-settings-error-banner"
            title={strings(
              'rewards.accounts_opt_in_state_error.error_fetching_title',
            )}
            description={strings(
              'rewards.accounts_opt_in_state_error.error_fetching_description',
            )}
            onConfirm={() => {
              fetchOptInStatus();
            }}
            confirmButtonLabel={strings(
              'rewards.accounts_opt_in_state_error.retry_button',
            )}
          />
        </Box>

        <SettingsFooterSections />
      </Box>
    );
  }

  // Account list using FlashList for better performance
  return (
    <FlashList
      testID={REWARD_SETTINGS_ACCOUNT_GROUP_LIST_TEST_IDS.FLASH_LIST}
      data={flattenedData}
      renderItem={renderFlatListItem}
      keyExtractor={keyExtractor}
      getItemType={getItemType}
      ListHeaderComponent={listHeader}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={listContentContainerStyle}
    />
  );
};

const RewardSettingsAccountGroupList: React.FC<
  RewardSettingsAccountGroupListProps
> = ({ onRequestOptOut, offDeviceAccounts, onOpenOffDeviceSheet }) => {
  const tw = useTailwind();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const subscriptionId = useSelector(selectRewardsSubscriptionId);

  if (!subscriptionId) {
    return (
      <ScrollView
        testID={REWARD_SETTINGS_ACCOUNT_GROUP_LIST_TEST_IDS.REFERRAL_ONLY}
        keyboardShouldPersistTaps="handled"
        style={tw.style('flex-1')}
        contentContainerStyle={{ paddingBottom: bottomInset + 16 }}
      >
        <ReferredByCodeSection />
        <RewardsEnvironmentToggle />
      </ScrollView>
    );
  }

  return (
    <SubscribedRewardSettingsAccountGroupList
      onRequestOptOut={onRequestOptOut}
      offDeviceAccounts={offDeviceAccounts}
      onOpenOffDeviceSheet={onOpenOffDeviceSheet}
    />
  );
};

// Memoize the component to prevent unnecessary re-renders
const MemoizedRewardSettingsAccountGroupList = memo(
  RewardSettingsAccountGroupList,
);

export default MemoizedRewardSettingsAccountGroupList;
