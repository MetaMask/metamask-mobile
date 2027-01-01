import { useEffect, useSyncExternalStore } from 'react';
import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
  prewarmPerpsStreams,
  shouldRunPerpsStreams,
  subscribeToPerpsSurface,
} from '../services/PerpsSurfaceActivation';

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
 * leads to Perps but does not show it. The wallet root ignores this where the
 * device or network tier rules out work ahead of need.
 */
export const usePerpsStreamPrewarm = (isEnabled: boolean): void => {
  useEffect(() => (isEnabled ? prewarmPerpsStreams() : undefined), [isEnabled]);
};

/** Whether the streams should run, for a surface or a prewarm. */
export const useShouldRunPerpsStreams = (): boolean =>
  useSyncExternalStore(subscribeToPerpsSurface, shouldRunPerpsStreams);

/** Whether a Perps surface has been shown since the wallet root mounted. */
export const useHasOpenedPerpsSurface = (): boolean =>
  useSyncExternalStore(subscribeToPerpsSurface, hasOpenedPerpsSurface);
