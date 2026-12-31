import { useEffect, useSyncExternalStore } from 'react';
import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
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

/** Whether a Perps surface has been shown since the wallet root mounted. */
export const useHasOpenedPerpsSurface = (): boolean =>
  useSyncExternalStore(subscribeToPerpsSurface, hasOpenedPerpsSurface);
