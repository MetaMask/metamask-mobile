/**
 * Tracks whether the user has been shown a Perps surface since the wallet root
 * mounted. `PerpsAlwaysOnProvider` keeps the Perps socket, stream prewarm and
 * market preload closed until then.
 *
 * Opening is one-way for the wallet session: leaving a surface does not close
 * the streams, so moving between Perps and the wallet does not reconnect.
 */
let mountedSurfaceCount = 0;
let hasOpened = false;
const listeners = new Set<() => void>();

const setHasOpened = (nextHasOpened: boolean): void => {
  if (hasOpened === nextHasOpened) {
    return;
  }
  hasOpened = nextHasOpened;
  listeners.forEach((listener) => listener());
};

export const hasOpenedPerpsSurface = (): boolean => hasOpened;

export const subscribeToPerpsSurface = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Records that a Perps surface is on screen.
 *
 * @returns Cleanup to call when that surface goes away.
 */
export const openPerpsSurface = (): (() => void) => {
  mountedSurfaceCount += 1;
  setHasOpened(true);
  return () => {
    mountedSurfaceCount -= 1;
  };
};

/**
 * Starts a wallet session, called when the wallet root mounts. Surfaces that
 * are already on screen count as opened.
 *
 * The returned cleanup closes activation outright: on unmount React runs the
 * wallet root's cleanup before that of the surfaces inside it, so the mounted
 * count is not yet meaningful there.
 */
export const startPerpsSurfaceSession = (): (() => void) => {
  setHasOpened(mountedSurfaceCount > 0);
  return () => setHasOpened(false);
};
