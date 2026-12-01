import React, { type ReactNode } from 'react';
import {
  Box,
  BoxFlexDirection,
} from '@metamask/design-system-react-native';
import { useABTest } from '../../../hooks/useABTest';
import WalletHomeOnboardingSteps, {
  type WalletHomeOnboardingStepsProps,
} from '../WalletHomeOnboardingSteps';
import WalletHomeFundingList from './WalletHomeFundingList';
import {
  HOME_FUNDING_LIST_AB_KEY,
  HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  HOME_FUNDING_LIST_VARIANTS,
} from './abTestConfig';

export type WalletHomePostOnboardingEntryProps = WalletHomeOnboardingStepsProps & {
  /**
   * Balance amount shown above the treatment list (Figma: $0.00 above the rows).
   * Control ignores this — the checklist still replaces the balance row.
   */
  balanceHeader?: ReactNode;
};

/**
 * Renders the post-onboarding Home tile for the TMCU-1950 A/B test.
 *
 * - control: the existing three-step checklist (`WalletHomeOnboardingSteps`), unchanged.
 * - treatment: balance header + static Receive / Buy list (`WalletHomeFundingList`).
 *
 * Mounted only while the tile is active, so `Experiment Viewed` fires only for users
 * who actually see the tile.
 */
const WalletHomePostOnboardingEntry = ({
  balanceHeader,
  ...props
}: WalletHomePostOnboardingEntryProps) => {
  const { variant } = useABTest(
    HOME_FUNDING_LIST_AB_KEY,
    HOME_FUNDING_LIST_VARIANTS,
    HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  );

  if (variant.showFundingList) {
    return (
      <Box flexDirection={BoxFlexDirection.Column}>
        {balanceHeader}
        <WalletHomeFundingList
          testID={props.testID}
          isAwaitingBalance={props.isAwaitingBalance}
        />
      </Box>
    );
  }

  return <WalletHomeOnboardingSteps {...props} />;
};

export default WalletHomePostOnboardingEntry;
