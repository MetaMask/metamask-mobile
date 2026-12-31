import { useEffect, useSyncExternalStore } from 'react';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
  prewarmPerpsStreams,
  shouldRunPerpsStreams,
  subscribeToPerpsSurface,
} from '../services/PerpsSurfaceActivation';
import { getPerpsPrewarmPolicy } from '../utils/perpsPrewarmPolicy';

/**
 * Declares the calling component a Perps surface, which starts the Perps
 * streams if they are still closed.
 *
 * @param isShown - Pass `false` while the surface is mounted but not visible.
 */
export const usePerpsSurface = (isShown = true): void => {
  useEffect(() => {
    if (!isShown) {
      return undefined;
    }
    return openPerpsSurface();
  }, [isShown]);
};

/**
 * Runs the Perps streams while the calling component is mounted, for UI that
 * leads to Perps but does not show it. Does nothing on slow networks and LOW
 * hardware, which should not do work ahead of need.
 */
export const usePerpsStreamPrewarm = (isEnabled: boolean): void => {
  const { canPrewarmPrices } = getPerpsPrewarmPolicy({
    networkTier: useNetworkTier(),
    hardwareTier: getHardwareTier(),
  });
  const shouldPrewarm = isEnabled && canPrewarmPrices;
  useEffect(
    () => (shouldPrewarm ? prewarmPerpsStreams() : undefined),
    [shouldPrewarm],
  );
};

/** Whether the streams should run, for a surface or a prewarm. */
export const useShouldRunPerpsStreams = (): boolean =>
  useSyncExternalStore(subscribeToPerpsSurface, shouldRunPerpsStreams);

/** Whether a Perps surface has been shown since the wallet root mounted. */
export const useHasOpenedPerpsSurface = (): boolean =>
  useSyncExternalStore(subscribeToPerpsSurface, hasOpenedPerpsSurface);
