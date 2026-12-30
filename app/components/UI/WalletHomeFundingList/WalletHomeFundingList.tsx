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
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { Skeleton } from '../../../component-library/components-temp/Skeleton';
import { suppressWalletHomeOnboardingSteps } from '../../../actions/onboarding';
import { selectAccountGroupBalanceForEmptyState } from '../../../selectors/assets/balances';
import { selectSelectedAccountGroupId } from '../../../selectors/multichainAccounts/accountTreeController';
import useMoneyVaultApy from '../Money/hooks/useMoneyVaultApy';
import useMoneyAccountFunded from '../Money/hooks/useMoneyAccountFunded';
import { selectIsMoneyAccountVisible } from '../Money/selectors/visibility';
import { useIsScreenFocused } from '../../../hooks/useIsScreenFocused';
import { useNetworkTier } from '../../../hooks/useNetworkTier';
import { MONEY_VAULT_POLL_DEADLINE } from '../Money/utils/moneyPolling';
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
  /** Balance still loading — show same-height placeholder. */
  isAwaitingBalance?: boolean;
  /** Which row shows the "Most used" badge (default Receive). */
  mostUsedBadgeRow?: HomeFundingListBadgeRow;
}

const ROW_MIN_HEIGHT = 44;

interface FundingRowProps {
  testID: string;
  icon: IconName;
  title: string;
  subtitle: ReactNode;
  accessibilitySubtitle: string;
  badge?: string;
  hint: string;
  onPress: () => void;
}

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
        className="size-10 rounded-full"
      >
        <Icon name={icon} size={IconSize.Md} color={IconColor.IconDefault} />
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
              className="rounded-md px-2 py-0.5"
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
        color={IconColor.IconAlternative}
      />
    </Box>
  </Pressable>
);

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

/** TMCU-1950 treatment: static Receive then Buy; suppresses once funded. */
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
  const isMoneyAccountVisible = useSelector(selectIsMoneyAccountVisible);
  const isFocused = useIsScreenFocused();
  const networkTier = useNetworkTier();
  const refetchInterval =
    isFocused && networkTier !== 'NONE' ? MONEY_VAULT_POLL_DEADLINE : false;
  const { apyPercent, isBaseApyLoading } = useMoneyVaultApy({
    enabled: isMoneyAccountVisible,
    baseVaultRefetchInterval: refetchInterval,
    positionsRefetchInterval: refetchInterval,
  });
  const { onReceivePress, onBuyPress } = useWalletHomeFundingListActions();
  // Money funded is funded: the account-group balance alone reports an empty
  // wallet for an account funded only through Money.
  const { isMoneyFunded } = useMoneyAccountFunded();

  // Match control: ignore funded flashes while the balance shell is visible.
  const isFundedAfterBalance = useWalletHomeOnboardingFundStepBalanceGate({
    enabled: !isAwaitingBalance,
    accountGroupBalance,
    groupId: selectedAccountGroupId ?? null,
    isMoneyFunded,
  });

  useEffect(() => {
    if (!isAwaitingBalance && isFundedAfterBalance) {
      dispatch(suppressWalletHomeOnboardingSteps('account_funded'));
    }
  }, [dispatch, isAwaitingBalance, isFundedAfterBalance]);

  useWalletHomeFundingListViewed({ isAwaitingBalance });

  // Match Money tab: hide the Money pitch when the account is not visible.
  const showMoneyDescription = isMoneyAccountVisible;

  if (isAwaitingBalance) {
    return (
      <Box
        testID={`${testID}-loading`}
        accessible
        accessibilityLabel={strings('wallet.home_funding_list.loading_a11y')}
        accessibilityState={{ busy: true }}
        flexDirection={BoxFlexDirection.Column}
        gap={4}
        className="w-full"
      >
        <Box flexDirection={BoxFlexDirection.Column} gap={1}>
          <Skeleton width={220} height={20} className="rounded" />
          {showMoneyDescription ? (
            <Skeleton
              testID={WalletHomeFundingListSelectors.LOADING_SUBTITLE}
              width={180}
              height={16}
              className="rounded"
            />
          ) : null}
        </Box>
        <Box flexDirection={BoxFlexDirection.Column} gap={2}>
          <FundingRowSkeleton />
          <FundingRowSkeleton />
        </Box>
      </Box>
    );
  }

  const hasApy = !isBaseApyLoading && isPositiveNumberOrZero(apyPercent);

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
          accessibilityRole="header"
        >
          {strings('wallet.home_funding_list.title')}
        </Text>
        {showMoneyDescription ? (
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
        ) : null}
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
