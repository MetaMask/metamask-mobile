import React from 'react';
import { Box, Skeleton } from '@metamask/design-system-react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface EarningsLoadingSkeletonProps {
  /** Test ID of the screen that shows the skeleton. */
  screenTestId: string;
}

/**
 * Placeholder for the offer text and the rows while data loads. It shows
 * no amount, so the user never reads a zero or a "$0 left" that is not real.
 */
const EarningsLoadingSkeleton = ({
  screenTestId,
}: EarningsLoadingSkeletonProps) => {
  const hardwareTier = getHardwareTier();
  const networkTier = useNetworkTier();
  const prefersReducedMotion = useReducedMotion();
  // Same rule as the Pro Hub benefit loader: LOW memory, a known offline
  // network, or Reduce Motion gets a static bar.
  const pauseSkeleton =
    hardwareTier === 'LOW' || networkTier === 'NONE' || prefersReducedMotion;
  const motionProps = pauseSkeleton ? { autoPlay: false } : {};

  return (
    <Box
      className="mt-6 gap-y-3"
      testID={ProHubDetailTestIds.EARNINGS_SKELETON(screenTestId)}
    >
      <Skeleton height={24} className="w-3/4 rounded" {...motionProps} />
      <Skeleton height={48} className="w-full rounded" {...motionProps} />
      <Skeleton height={40} className="w-full rounded" {...motionProps} />
      <Skeleton height={40} className="w-full rounded" {...motionProps} />
    </Box>
  );
};

export default EarningsLoadingSkeleton;
