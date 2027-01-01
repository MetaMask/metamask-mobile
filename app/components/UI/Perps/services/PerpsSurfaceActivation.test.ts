import {
  expectPerpsSurface,
  hasOpenedPerpsSurface,
  openPerpsSurface,
  prewarmPerpsStreams,
  setPerpsStreamPrewarmForeground,
  shouldRunPerpsStreams,
  startPerpsSurfaceSession,
  subscribeToPerpsSurface,
} from './PerpsSurfaceActivation';

describe('PerpsSurfaceActivation', () => {
  const cleanups: (() => void)[] = [];

  afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    setPerpsStreamPrewarmForeground(true);
    startPerpsSurfaceSession();
  });

  it('stays open after the surface closes and notifies once', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeToPerpsSurface(listener);
    expect(hasOpenedPerpsSurface()).toBe(false);

    const closeFirst = openPerpsSurface();
    const closeSecond = openPerpsSurface();
    closeFirst();
    closeSecond();

    expect(hasOpenedPerpsSurface()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('prewarms without counting as an opened surface', () => {
    const release = prewarmPerpsStreams();
    const releaseSecond = prewarmPerpsStreams();
    expect(shouldRunPerpsStreams()).toBe(true);
    expect(hasOpenedPerpsSurface()).toBe(false);

    release();
    expect(shouldRunPerpsStreams()).toBe(true);

    releaseSecond();
    expect(shouldRunPerpsStreams()).toBe(false);
  });

  it('keeps a prewarm for a while when Perps was picked', () => {
    jest.useFakeTimers();
    const release = prewarmPerpsStreams();
    expectPerpsSurface();
    release();
    jest.advanceTimersByTime(9_999);
    expect(shouldRunPerpsStreams()).toBe(true);

    jest.advanceTimersByTime(1);
    expect(shouldRunPerpsStreams()).toBe(false);
    jest.useRealTimers();
  });

  it('does not start streams when Perps is picked without a prewarm', () => {
    expectPerpsSurface();

    expect(shouldRunPerpsStreams()).toBe(false);
  });

  it('pauses a prewarm, but not an opened surface, in the background', () => {
    cleanups.push(prewarmPerpsStreams());
    setPerpsStreamPrewarmForeground(false);
    expect(shouldRunPerpsStreams()).toBe(false);

    cleanups.push(openPerpsSurface());
    expect(shouldRunPerpsStreams()).toBe(true);
  });

  it('stops a prewarm when the session ends', () => {
    const endSession = startPerpsSurfaceSession();
    const release = prewarmPerpsStreams();

    endSession();
    release();

    expect(shouldRunPerpsStreams()).toBe(false);
  });

  it('closes when the session ends before its own surfaces unmount', () => {
    const endSession = startPerpsSurfaceSession();
    const close = openPerpsSurface();

    endSession();
    close();
    startPerpsSurfaceSession();

    expect(hasOpenedPerpsSurface()).toBe(false);
  });

  it('starts open when a surface outlived the previous session', () => {
    const endSession = startPerpsSurfaceSession();
    const close = openPerpsSurface();
    endSession();

    startPerpsSurfaceSession();

    expect(hasOpenedPerpsSurface()).toBe(true);
    close();
  });
});
