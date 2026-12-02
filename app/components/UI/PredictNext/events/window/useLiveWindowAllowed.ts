import { useState } from 'react';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';

/**
 * Whether a window card may hold a live index watch, per the device-capability
 * UX matrix (app/util/deviceCapability/README.md). The two tiers are read
 * separately and an unknown (`null`) tier is the product default, never LOW or
 * offline. No usable internet, or LOW hardware on a slow cellular link: no
 * watch, and the card keeps what it has. Same rule as Explore's
 * `useTrendingLiveDataAllowed`.
 */
export const useLiveWindowAllowed = (): boolean => {
  const networkTier = useNetworkTier();
  // RAM is fixed for the process, and each read is a synchronous native call.
  const [hardwareTier] = useState(getHardwareTier);

  if (networkTier === 'NONE') return false;
  return !(hardwareTier === 'LOW' && networkTier === 'SLOW_CELLULAR');
};
