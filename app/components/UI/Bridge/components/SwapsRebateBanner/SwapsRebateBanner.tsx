import React from 'react';
import type { QuoteResponse } from '@metamask/bridge-controller';
import RebateBanner from '../../../shared/RebateBanner';
import { useSwapsRebate } from '../../hooks/useSwapsRebate';

export const SWAPS_REBATE_BANNER_TEST_ID = 'swaps-rebate-banner';

interface SwapsRebateBannerProps {
  quote?: QuoteResponse['quote'];
  /** Additional Tailwind classes for the shared banner. */
  className?: string;
  /**
   * Additional Tailwind classes for the shared banner.
   *
   * @deprecated Use `className` instead. Both are merged and `className` wins
   * on conflicts.
   */
  twClassName?: string;
}

/**
 * Loads the rebate for the selected Swaps quote and renders the shared banner.
 */
const SwapsRebateBanner: React.FC<SwapsRebateBannerProps> = ({
  quote,
  twClassName,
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
      twClassName={twClassName}
      className={className}
    />
  );
};

export default SwapsRebateBanner;
