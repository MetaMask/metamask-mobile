import React, { type ReactNode } from 'react';
import { Box, BoxFlexDirection } from '@metamask/design-system-react-native';
import { useABTest } from '../../../hooks/useABTest';
import BalanceEmptyState from '../BalanceEmptyState';
import WalletHomeFundingList from './WalletHomeFundingList';
import {
  HOME_FUNDING_LIST_AB_KEY,
  HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  HOME_FUNDING_LIST_VARIANTS,
} from './abTestConfig';

export interface WalletHomeZeroBalanceEntryProps {
  testID?: string;
  /** Balance amount above the treatment list; ignored by control. */
  balanceHeader?: ReactNode;
}

/**
 * TMCU-1991: $0 Home outside the post-onboarding flow.
 * Treatment replaces the Add-funds banner with the funding list; control keeps it.
 */
const WalletHomeZeroBalanceEntry = ({
  testID,
  balanceHeader,
}: WalletHomeZeroBalanceEntryProps) => {
  const { variant } = useABTest(
    HOME_FUNDING_LIST_AB_KEY,
    HOME_FUNDING_LIST_VARIANTS,
    HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  );
  if (variant.showFundingList) {
    return (
      <Box flexDirection={BoxFlexDirection.Column}>
        {balanceHeader}
        <WalletHomeFundingList testID={testID} />
      </Box>
    );
  }

  return <BalanceEmptyState testID={testID} />;
};

export default WalletHomeZeroBalanceEntry;
