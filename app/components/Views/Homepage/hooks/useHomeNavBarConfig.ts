import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useABTest } from '../../../../hooks';
import { selectInterimHeaderNavBarEnabled } from '../../../../selectors/featureFlagController/interimHeaderNavBar';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import {
  HEADER_NAV_BAR_AB_KEY,
  HEADER_NAV_BAR_AB_TEST_EXPOSURE_OPTIONS,
  HEADER_NAV_BAR_VARIANTS,
  type HeaderNavBarTrailingAction,
} from '../abTestConfig';

export interface HomeNavBarConfig {
  /** Floating tab bar (native tabs on iOS 26) and the refreshed Explore header. */
  isRefreshedNavBar: boolean;
  isCompactHeader: boolean;
  isInterimHeader: boolean;
  isSocialHeader: boolean;
  isHeaderSearchEnabled: boolean;
  isSocialTabAllowed: boolean;
  trailingNavBarAction: HeaderNavBarTrailingAction;
}

const INTERIM_CONFIG: HomeNavBarConfig = {
  isRefreshedNavBar: true,
  isCompactHeader: false,
  isInterimHeader: true,
  isSocialHeader: false,
  isHeaderSearchEnabled: false,
  isSocialTabAllowed: false,
  trailingNavBarAction: 'trade',
};

const SOCIAL_CONFIG: HomeNavBarConfig = {
  isRefreshedNavBar: true,
  isCompactHeader: false,
  isInterimHeader: true,
  isSocialHeader: true,
  isHeaderSearchEnabled: false,
  isSocialTabAllowed: true,
  trailingNavBarAction: 'trade',
};

/**
 * Home header and tab bar layout. While the Social kill switch
 * (`aiSocialLeaderboardEnabled`) is on, Social owns the launch composition and
 * reuses the interim Liquid Glass header path. Either override suppresses the
 * TMCU-1276 exposure event. With the kill switch off, the header falls back to
 * the interim layout or the TMCU-1276 variant. `active_ab_tests` tagging still
 * follows the remote assignment, so pause TMCU-1276 while an override is on.
 * Only the surfaces that own the experiment should pass `trackExposure`.
 */
export const useHomeNavBarConfig = ({
  trackExposure = false,
}: { trackExposure?: boolean } = {}): HomeNavBarConfig => {
  const isInterim = useSelector(selectInterimHeaderNavBarEnabled);
  const isSocialV1Enabled = useSelector(selectSocialLeaderboardEnabled);
  const { variant } = useABTest(
    HEADER_NAV_BAR_AB_KEY,
    HEADER_NAV_BAR_VARIANTS,
    {
      ...HEADER_NAV_BAR_AB_TEST_EXPOSURE_OPTIONS,
      trackExposure: trackExposure && !isInterim && !isSocialV1Enabled,
    },
  );

  return useMemo(() => {
    if (isSocialV1Enabled) {
      return SOCIAL_CONFIG;
    }

    if (isInterim) {
      return INTERIM_CONFIG;
    }

    return {
      isRefreshedNavBar: variant.isCompactHeaderEnabled,
      isCompactHeader: variant.isCompactHeaderEnabled,
      isInterimHeader: false,
      isSocialHeader: false,
      isHeaderSearchEnabled: variant.isHeaderSearchEnabled,
      isSocialTabAllowed: variant.isCompactHeaderEnabled,
      trailingNavBarAction: variant.trailingNavBarAction,
    };
  }, [isInterim, isSocialV1Enabled, variant]);
};
