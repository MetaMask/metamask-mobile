import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import { getHardwareTier } from '../../../../util/deviceCapability';
import { selectGlassHeadersEnabled } from '../../../../selectors/featureFlagController/glassHeaders';

export interface ProHubDeviceProfile {
  /** True only when the hardware tier is known to be LOW. `null` is not LOW. */
  isLowEndDevice: boolean;
  /** The glass header flag, turned off on a low-end device to skip the blur. */
  isGlassHeader: boolean;
}

/**
 * Device levers for the Pro Hub screens. A low-end device skips the blur.
 * RAM does not change while the app runs, so the tier is read once.
 *
 * @returns The low-end flag and the glass header flag.
 */
export const useProHubDeviceProfile = (): ProHubDeviceProfile => {
  const isLowEndDevice = useMemo(() => getHardwareTier() === 'LOW', []);
  const isGlassFlagOn = useSelector(selectGlassHeadersEnabled);

  return { isLowEndDevice, isGlassHeader: isGlassFlagOn && !isLowEndDevice };
};
