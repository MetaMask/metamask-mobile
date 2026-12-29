import React from 'react';
import { Box } from '@metamask/design-system-react-native';
import RebateBanner from '../../../shared/RebateBanner';
import {
  usePerpsRebateQuote,
  type UsePerpsRebateQuoteParams,
} from '../../hooks/usePerpsRebateQuote';

export const PERPS_REBATE_BANNER_TEST_ID = 'perps-rebate-banner';
export const PERPS_REBATE_BANNER_CONTAINER_TEST_ID =
  'perps-rebate-banner-container';

type PerpsRebateBannerProps = Omit<UsePerpsRebateQuoteParams, 'enabled'> & {
  /** Classes for the wrapper drawn around the banner, e.g. sheet padding. */
  containerClassName?: string;
  /** Classes for the banner text. */
  textClassName?: string;
  /** Additional Tailwind classes for the shared banner. */
  className?: string;
};

/**
 * Loads the current Perps rebate quote and renders the shared banner when
 * eligibility is confirmed.
 */
const PerpsRebateBanner: React.FC<PerpsRebateBannerProps> = ({
  coin,
  containerClassName,
  direction,
  notionalUsd,
  textClassName,
  className,
}) => {
  const { data } = usePerpsRebateQuote({
    coin,
    direction,
    notionalUsd,
  });
  const rebatePercent =
    data?.eligible && data.reason === null && data.rebateBips > 0
      ? data.rebateBips / 100
      : null;

  if (!rebatePercent) {
    return null;
  }

  const banner = (
    <RebateBanner
      rebatePercent={rebatePercent}
      testID={PERPS_REBATE_BANNER_TEST_ID}
      textClassName={textClassName}
      className={className}
    />
  );

  return containerClassName ? (
    <Box
      testID={PERPS_REBATE_BANNER_CONTAINER_TEST_ID}
      className={containerClassName}
    >
      {banner}
    </Box>
  ) : (
    banner
  );
};

export default PerpsRebateBanner;
