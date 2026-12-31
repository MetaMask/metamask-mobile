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
let prewarmHolderCount = 0;
let isPrewarming = false;
let isPrewarmAllowed = true;
let prewarmReleaseTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** Long enough for the picked Perps screen to mount after the holder closes. */
const PREWARM_HANDOFF_MS = 5_000;

const notifyListeners = (): void => {
  listeners.forEach((listener) => listener());
};

const setHasOpened = (nextHasOpened: boolean): void => {
  if (hasOpened === nextHasOpened) {
    return;
  }
  hasOpened = nextHasOpened;
  notifyListeners();
};

const setIsPrewarming = (nextIsPrewarming: boolean): void => {
  clearTimeout(prewarmReleaseTimer);
  prewarmReleaseTimer = undefined;
  if (isPrewarming === nextIsPrewarming) {
    return;
  }
  isPrewarming = nextIsPrewarming;
  notifyListeners();
};

export const hasOpenedPerpsSurface = (): boolean => hasOpened;

/** Whether the streams should run: a surface was opened or one is likely next. */
export const shouldRunPerpsStreams = (): boolean =>
  hasOpened || (isPrewarming && isPrewarmAllowed);

/** Set by the wallet root, which already knows the device and network tiers. */
export const setPerpsStreamPrewarmAllowed = (isAllowed: boolean): void => {
  if (isPrewarmAllowed === isAllowed) {
    return;
  }
  isPrewarmAllowed = isAllowed;
  notifyListeners();
};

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
 * Runs the streams ahead of a likely Perps visit. Unlike a surface this is not
 * one-way: they stop shortly after the last holder releases, unless a surface
 * opened in the meantime.
 *
 * @returns Cleanup to call when Perps is no longer the likely next step.
 */
export const prewarmPerpsStreams = (): (() => void) => {
  prewarmHolderCount += 1;
  setIsPrewarming(true);
  return () => {
    prewarmHolderCount -= 1;
    if (prewarmHolderCount === 0 && isPrewarming) {
      prewarmReleaseTimer = setTimeout(
        () => setIsPrewarming(false),
        PREWARM_HANDOFF_MS,
      );
    }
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
  setIsPrewarming(prewarmHolderCount > 0);
  return () => {
    setHasOpened(false);
    setIsPrewarming(false);
  };
};
