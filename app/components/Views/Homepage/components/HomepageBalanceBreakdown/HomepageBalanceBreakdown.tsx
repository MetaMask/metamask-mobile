import { hasSliceValue } from '../../BalanceBreakdown/types';
import React from 'react';
import { useSelector } from 'react-redux';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { Box, SectionDivider } from '@metamask/design-system-react-native';
import { AnimationDuration } from '@metamask/design-tokens';
import { useABTest } from '../../../../../hooks/useABTest';
import AccountGroupBalance from '../../../../UI/Assets/components/Balance/AccountGroupBalance';
import {
  HOME_FUNDING_LIST_AB_KEY,
  HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  HOME_FUNDING_LIST_VARIANTS,
} from '../../../../UI/WalletHomeFundingList/abTestConfig';
import { selectAccountGroupBalanceForEmptyState } from '../../../../../selectors/assets/balances';
import { selectEvmChainId } from '../../../../../selectors/networkController';
import { selectShouldShowWalletHomeOnboardingSteps } from '../../../../../selectors/onboarding';
import { SLICE_ORDER } from '../../BalanceBreakdown/constants';
import { useBalanceBreakdown } from '../../BalanceBreakdown/hooks/useBalanceBreakdown';
import { useRewardsEarningsStatus } from '../../../../UI/Rewards/hooks/useRewardsEarningsStatus';
import { isPositiveBaseUnits } from '../../../../UI/Rewards/utils/formatUtils';
import HomepageBalanceBreakdownHero from './HomepageBalanceBreakdownHero';
import HomepageBalanceBreakdownRow from './HomepageBalanceBreakdownRow';
import HomepageBalanceBreakdownRewardsRow from './HomepageBalanceBreakdownRewardsRow';
import { HomepageBalanceBreakdownTestIds } from './HomepageBalanceBreakdown.testIds';
import { getHomepageBalanceBreakdownEmptyState } from './useHomepageBalanceBreakdownHero';
import { useHomepageBalanceBreakdownNavigation } from './useHomepageBalanceBreakdownNavigation';
import type { TransactionActiveAbTestEntry } from '../../../../../util/transactions/transaction-active-ab-test-attribution-registry';

export interface HomepageBalanceBreakdownProps {
  hideRows?: boolean;
  accountGroupBalanceProps?: React.ComponentProps<typeof AccountGroupBalance>;
  transactionActiveAbTests?: TransactionActiveAbTestEntry[];
  children?: React.ReactNode;
  contentLayoutDuration?: number;
}

const HomepageBalanceBreakdown = ({
  hideRows = false,
  accountGroupBalanceProps,
  transactionActiveAbTests,
  children,
  contentLayoutDuration = AnimationDuration.Regularly,
}: HomepageBalanceBreakdownProps) => {
  const { hero, slices } = useBalanceBreakdown();
  const { openSlice, openRewards } = useHomepageBalanceBreakdownNavigation({
    transactionActiveAbTests,
  });
  // The Rewards row is what is still waiting to be claimed, not a wallet
  // balance, so it stays out of the hero total and the allocation percentages.
  // It leaves out what was already claimed: that money is in the Money row, and
  // showing it again would count the same funds twice.
  const { claimableBaseUnits } = useRewardsEarningsStatus();
  const showRewardsRow = isPositiveBaseUnits(claimableBaseUnits);
  const isWalletHomeOnboardingActive = useSelector(
    selectShouldShowWalletHomeOnboardingSteps,
  );
  const selectedEvmChainId = useSelector(selectEvmChainId);
  const accountGroupBalanceForEmptyState = useSelector(
    selectAccountGroupBalanceForEmptyState,
  );
  const { isLoading, shouldShowEmptyState } =
    getHomepageBalanceBreakdownEmptyState(
      hero,
      accountGroupBalanceForEmptyState,
      selectedEvmChainId,
    );
  // Assignment only — exposure stays on the funding-list surfaces.
  const { variant: homeFundingListVariant } = useABTest(
    HOME_FUNDING_LIST_AB_KEY,
    HOME_FUNDING_LIST_VARIANTS,
    {
      ...HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
      trackExposure: false,
    },
  );
  // Match onboarding treatment: hide action buttons + Money rows with the list.
  const hideChromeForZeroBalanceFundingList =
    !isWalletHomeOnboardingActive &&
    !isLoading &&
    shouldShowEmptyState &&
    homeFundingListVariant.showFundingList;
  const shouldHideRows = hideRows || hideChromeForZeroBalanceFundingList;
  const contentBeforeRows = hideChromeForZeroBalanceFundingList
    ? null
    : children;
  const visibleSliceKeys = SLICE_ORDER.filter((key) => {
    const slice = slices[key];
    const hasBalance = hasSliceValue[slice.status] && slice.valueFiat !== 0;

    return (
      slice.isVisible &&
      (key === 'money' ||
        key === 'collectibles' ||
        hasBalance ||
        slice.status === 'error')
    );
  });

  return (
    <Box testID={HomepageBalanceBreakdownTestIds.CONTAINER}>
      {isWalletHomeOnboardingActive ? (
        <AccountGroupBalance {...accountGroupBalanceProps} />
      ) : (
        <HomepageBalanceBreakdownHero hero={hero} />
      )}
      {contentBeforeRows ? (
        <Box className="overflow-hidden">
          <Animated.View
            layout={LinearTransition.duration(contentLayoutDuration)}
          >
            <Box className="mt-6 gap-4">{contentBeforeRows}</Box>
          </Animated.View>
        </Box>
      ) : null}
      {!shouldHideRows && (visibleSliceKeys.length > 0 || showRewardsRow) ? (
        <Box testID={HomepageBalanceBreakdownTestIds.ROWS}>
          <SectionDivider
            testID={HomepageBalanceBreakdownTestIds.ROWS_DIVIDER}
          />
          {visibleSliceKeys.map((key) => (
            <HomepageBalanceBreakdownRow
              key={key}
              onPress={() => openSlice(key, SLICE_ORDER.indexOf(key))}
              slice={slices[key]}
              userCurrency={hero.userCurrency}
            />
          ))}
          {showRewardsRow && claimableBaseUnits ? (
            <HomepageBalanceBreakdownRewardsRow
              claimableBaseUnits={claimableBaseUnits}
              onPress={() => openRewards(SLICE_ORDER.length)}
            />
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
};

export default HomepageBalanceBreakdown;
