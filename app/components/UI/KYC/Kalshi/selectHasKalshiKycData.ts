import type { RootState } from '../../../../reducers';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';
import { getKalshiBannerState } from './kalshiBannerState';

/**
 * Whether the user has gone past the Kalshi terms. Before that no KYC session
 * exists, so MetaMask holds no Kalshi identity data to delete. After it, any
 * outcome counts: in progress, needs a retry, under review, approved or
 * rejected.
 *
 * @param state - The root state.
 * @returns Whether Kalshi KYC has left the entry banner state.
 */
export const selectHasKalshiKycData = (state: RootState): boolean => {
  const vendor =
    state.engine.backgroundState.VendorOnboardingController?.vendors?.[
      KALSHI_KYC_VENDOR.id
    ];
  return (
    getKalshiBannerState(vendor?.status, vendor?.reasons, vendor?.step) !==
    'getStarted'
  );
};
