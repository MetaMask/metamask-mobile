import React, { useEffect, type ReactNode } from 'react';
import { Pressable } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxBackgroundColor,
  BoxFlexDirection,
  BoxJustifyContent,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import Icon, {
  IconColor,
  IconName,
  IconSize,
} from '../../../component-library/components/Icons/Icon';
import { Skeleton } from '../../../component-library/components-temp/Skeleton';
import { suppressWalletHomeOnboardingSteps } from '../../../actions/onboarding';
import { selectAccountGroupBalanceForEmptyState } from '../../../selectors/assets/balances';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import useMoneyVaultApy from '../Money/hooks/useMoneyVaultApy';
import { isPositiveNumberOrZero } from '../Money/utils/number';
import { useWalletHomeOnboardingFundStepBalanceGate } from '../WalletHomeOnboardingSteps/useWalletHomeOnboardingFundStepBalanceGate';
import { WalletHomeFundingListSelectors } from './WalletHomeFundingList.testIds';
import {
  HOME_FUNDING_LIST_OPTION,
  useWalletHomeFundingListActions,
} from './useWalletHomeFundingListActions';
import { useWalletHomeFundingListViewed } from './useWalletHomeFundingListViewed';

export type HomeFundingListBadgeRow =
  | typeof HOME_FUNDING_LIST_OPTION.RECEIVE
  | typeof HOME_FUNDING_LIST_OPTION.BUY;

export interface WalletHomeFundingListProps {
  testID?: string;
  /** True while the balance is still loading; shows a same-height placeholder. */
  isAwaitingBalance?: boolean;
  /**
   * Which row shows the "Most used" badge. Defaults to Receive.
   * Pass `buy` if Design moves the badge.
   */
  mostUsedBadgeRow?: HomeFundingListBadgeRow;
}

const ROW_MIN_HEIGHT = 44;

interface FundingRowProps {
  testID: string;
  icon: IconName;
  title: string;
  subtitle: ReactNode;
  /** Plain-text subtitle used for the accessibility label. */
  accessibilitySubtitle: string;
  badge?: string;
  hint: string;
  onPress: () => void;
}

/** One tappable row: circled leading icon, title, subtitle, optional badge, chevron. */
const FundingRow = ({
  testID,
  icon,
  title,
  subtitle,
  accessibilitySubtitle,
  badge,
  hint,
  onPress,
}: FundingRowProps) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={[title, badge, accessibilitySubtitle]
      .filter(Boolean)
      .join(', ')}
    accessibilityHint={hint}
    style={{ minHeight: ROW_MIN_HEIGHT }}
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      gap={4}
      className="w-full py-3"
    >
      <Box
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        backgroundColor={BoxBackgroundColor.BackgroundMuted}
        className="w-10 h-10 rounded-full"
      >
        <Icon name={icon} size={IconSize.Md} color={IconColor.Default} />
      </Box>
      <Box flexDirection={BoxFlexDirection.Column} gap={1} className="flex-1">
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Medium}>
            {title}
          </Text>
          {badge ? (
            <Box
              backgroundColor={BoxBackgroundColor.BackgroundMuted}
              className="px-2 py-0.5 rounded-md"
            >
              <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
                {badge}
              </Text>
            </Box>
          ) : null}
        </Box>
        {typeof subtitle === 'string' ? (
          <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
            {subtitle}
          </Text>
        ) : (
          subtitle
        )}
      </Box>
      <Icon
        name={IconName.ArrowRight}
        size={IconSize.Sm}
        color={IconColor.Alternative}
      />
    </Box>
  </Pressable>
);

/** Local row skeleton matching `FundingRow` layout. Drop another for a third row. */
const FundingRowSkeleton = () => (
  <Box
    flexDirection={BoxFlexDirection.Row}
    alignItems={BoxAlignItems.Center}
    gap={4}
    className="w-full py-3"
    style={{ minHeight: ROW_MIN_HEIGHT }}
  >
    <Skeleton width={40} height={40} className="rounded-full" />
    <Box flexDirection={BoxFlexDirection.Column} gap={1} className="flex-1">
      <Skeleton width={140} height={16} className="rounded" />
      <Skeleton width={100} height={12} className="rounded" />
    </Box>
  </Box>
);

/**
 * TMCU-1950 treatment for the post-onboarding Home tile: a static list of
 * Receive, then Buy. Replaces the three-step checklist (control) for the
 * `treatment` variant only. No progress bar, no Trade or Notifications row.
 *
 * The list hides itself once the account group is funded (positive balance),
 * using the same debounced gate as the checklist fund step.
 */
const WalletHomeFundingList = ({
  testID = WalletHomeFundingListSelectors.CONTAINER,
  isAwaitingBalance = false,
  mostUsedBadgeRow = HOME_FUNDING_LIST_OPTION.RECEIVE,
}: WalletHomeFundingListProps) => {
  const dispatch = useDispatch();
  const selectedAccountGroupId = useSelector(selectSelectedAccountGroupId);
  const accountGroupBalance = useSelector(
    selectAccountGroupBalanceForEmptyState,
  );
  const { apyPercent, isBaseApyLoading } = useMoneyVaultApy();
  const { onReceivePress, onBuyPress } = useWalletHomeFundingListActions();

  // Match control: do not act on a positive aggregate while the balance shell
  // is still up — a stale flash would clear eligibility permanently.
  const isFundedAfterBalance = useWalletHomeOnboardingFundStepBalanceGate({
    enabled: !isAwaitingBalance,
    accountGroupBalance,
    groupId: selectedAccountGroupId ?? null,
  });

  useEffect(() => {
    if (!isAwaitingBalance && isFundedAfterBalance) {
      dispatch(suppressWalletHomeOnboardingSteps('account_funded'));
    }
  }, [dispatch, isAwaitingBalance, isFundedAfterBalance]);

  useWalletHomeFundingListViewed({ isAwaitingBalance });

  if (isAwaitingBalance) {
    return (
      <Box
        testID={`${testID}-loading`}
        accessibilityLabel={strings('wallet.home_funding_list.loading_a11y')}
        flexDirection={BoxFlexDirection.Column}
        gap={4}
        className="w-full"
      >
        <Box flexDirection={BoxFlexDirection.Column} gap={1}>
          <Skeleton width={220} height={20} className="rounded" />
          <Skeleton width={180} height={16} className="rounded" />
        </Box>
        <Box flexDirection={BoxFlexDirection.Column} gap={2}>
          <FundingRowSkeleton />
          <FundingRowSkeleton />
        </Box>
      </Box>
    );
  }

  const hasApy =
    !isBaseApyLoading && isPositiveNumberOrZero(apyPercent);

  return (
    <Box
      testID={testID}
      flexDirection={BoxFlexDirection.Column}
      gap={4}
      className="w-full"
    >
      <Box flexDirection={BoxFlexDirection.Column} gap={1}>
        <Text
          variant={TextVariant.HeadingMd}
          color={TextColor.TextDefault}
        >
          {strings('wallet.home_funding_list.title')}
        </Text>
        <Text variant={TextVariant.BodyMd} color={TextColor.TextAlternative}>
          {hasApy ? (
            <>
              {strings('wallet.home_funding_list.subtitle_prefix')}
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.SuccessDefault}
              >
                {strings('wallet.home_funding_list.subtitle_apy', {
                  percentage: apyPercent,
                })}
              </Text>
              {strings('wallet.home_funding_list.subtitle_suffix')}
            </>
          ) : (
            strings('wallet.home_funding_list.subtitle_no_apy')
          )}
        </Text>
      </Box>
      <Box flexDirection={BoxFlexDirection.Column} gap={2}>
        <FundingRow
          testID={WalletHomeFundingListSelectors.RECEIVE_ROW}
          icon={IconName.QrCode}
          title={strings('wallet.home_funding_list.receive_title')}
          subtitle={strings('wallet.home_funding_list.receive_subtitle')}
          accessibilitySubtitle={strings(
            'wallet.home_funding_list.receive_subtitle',
          )}
          badge={
            mostUsedBadgeRow === HOME_FUNDING_LIST_OPTION.RECEIVE
              ? strings('wallet.home_funding_list.most_used_badge')
              : undefined
          }
          hint={strings('wallet.home_funding_list.receive_hint')}
          onPress={onReceivePress}
        />
        <FundingRow
          testID={WalletHomeFundingListSelectors.BUY_ROW}
          icon={IconName.AttachMoney}
          title={strings('wallet.home_funding_list.buy_title')}
          subtitle={strings('wallet.home_funding_list.buy_subtitle')}
          accessibilitySubtitle={strings(
            'wallet.home_funding_list.buy_subtitle',
          )}
          badge={
            mostUsedBadgeRow === HOME_FUNDING_LIST_OPTION.BUY
              ? strings('wallet.home_funding_list.most_used_badge')
              : undefined
          }
          hint={strings('wallet.home_funding_list.buy_hint')}
          onPress={onBuyPress}
        />
      </Box>
    </Box>
  );
};

export default WalletHomeFundingList;
