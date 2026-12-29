import React from 'react';
import type { QuoteResponse } from '@metamask/bridge-controller';
import RebateBanner from '../../../shared/RebateBanner';
import { useSwapsRebate } from '../../hooks/useSwapsRebate';

export const SWAPS_REBATE_BANNER_TEST_ID = 'swaps-rebate-banner';

interface SwapsRebateBannerProps {
  quote?: QuoteResponse['quote'];
  /** Additional Tailwind classes for the shared banner. */
  className?: string;
}

/**
 * Loads the rebate for the selected Swaps quote and renders the shared banner.
 */
const SwapsRebateBanner: React.FC<SwapsRebateBannerProps> = ({
  quote,
  className,
}) => {
  const rebatePercent = useSwapsRebate(quote);

  if (!rebatePercent) {
    return null;
  }

  return (
    <RebateBanner
      rebatePercent={rebatePercent}
      testID={SWAPS_REBATE_BANNER_TEST_ID}
      className={className}
    />
  );
};

export default SwapsRebateBanner;
