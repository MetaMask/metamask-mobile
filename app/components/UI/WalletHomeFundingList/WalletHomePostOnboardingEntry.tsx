import React, { type ReactNode } from 'react';
import { Box, BoxFlexDirection } from '@metamask/design-system-react-native';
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

export type WalletHomePostOnboardingEntryProps =
  WalletHomeOnboardingStepsProps & {
    /** Balance amount above the treatment list; ignored by control. */
    balanceHeader?: ReactNode;
  };

/** TMCU-1950 entry: control checklist vs treatment Receive/Buy list. */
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
