import { hasSliceValue } from '../../BalanceBreakdown/types';
import React from 'react';
import { useSelector } from 'react-redux';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { Box, SectionDivider } from '@metamask/design-system-react-native';
import { AnimationDuration } from '@metamask/design-tokens';
import AccountGroupBalance from '../../../../UI/Assets/components/Balance/AccountGroupBalance';
import { selectShouldShowWalletHomeOnboardingSteps } from '../../../../../selectors/onboarding';
import { SLICE_ORDER } from '../../BalanceBreakdown/constants';
import { useBalanceBreakdown } from '../../BalanceBreakdown/hooks/useBalanceBreakdown';
import { useRewardsEarningsStatus } from '../../../../UI/Rewards/hooks/useRewardsEarningsStatus';
import { isPositiveBaseUnits } from '../../../../UI/Rewards/utils/formatUtils';
import HomepageBalanceBreakdownHero from './HomepageBalanceBreakdownHero';
import HomepageBalanceBreakdownRow from './HomepageBalanceBreakdownRow';
import HomepageBalanceBreakdownRewardsRow from './HomepageBalanceBreakdownRewardsRow';
import { HomepageBalanceBreakdownTestIds } from './HomepageBalanceBreakdown.testIds';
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
  // The Rewards row is a record of what Rewards has earned, not a wallet
  // balance, so it stays out of the hero total and the allocation percentages.
  // It shows the lifetime total on purpose, claimed earnings included, so it
  // can sit beside the Money row that holds what was paid out.
  const { lifetimeTotalBaseUnits } = useRewardsEarningsStatus();
  const showRewardsRow = isPositiveBaseUnits(lifetimeTotalBaseUnits);
  const isWalletHomeOnboardingActive = useSelector(
    selectShouldShowWalletHomeOnboardingSteps,
  );
  const visibleSliceKeys = SLICE_ORDER.filter((key) => {
    const slice = slices[key];
    const hasBalance = hasSliceValue[slice.status] && slice.valueFiat !== 0;

    return (
      slice.isVisible &&
      (key === 'money' || hasBalance || slice.status === 'error')
    );
  });

  return (
    <Box testID={HomepageBalanceBreakdownTestIds.CONTAINER}>
      {isWalletHomeOnboardingActive ? (
        <AccountGroupBalance {...accountGroupBalanceProps} />
      ) : (
        <HomepageBalanceBreakdownHero hero={hero} />
      )}
      {children ? (
        <Box className="overflow-hidden">
          <Animated.View
            layout={LinearTransition.duration(contentLayoutDuration)}
          >
            <Box className="mt-6 gap-4">{children}</Box>
          </Animated.View>
        </Box>
      ) : null}
      {!hideRows && (visibleSliceKeys.length > 0 || showRewardsRow) ? (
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
          {showRewardsRow && lifetimeTotalBaseUnits ? (
            <HomepageBalanceBreakdownRewardsRow
              lifetimeTotalBaseUnits={lifetimeTotalBaseUnits}
              onPress={() => openRewards(SLICE_ORDER.length)}
            />
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
};

export default HomepageBalanceBreakdown;
