import { useState } from 'react';
import { getHardwareTier } from '../../../../util/deviceCapability';

/**
 * Whether the device is in the low hardware tier, read once when the screen
 * mounts. `null` (an unresolved tier) is not treated as low.
 *
 * @returns True only for the low hardware tier.
 */
export const usePerpsLowHardwareTier = (): boolean => {
  const [isLowHardwareTier] = useState(() => getHardwareTier() === 'LOW');
  return isLowHardwareTier;
};
