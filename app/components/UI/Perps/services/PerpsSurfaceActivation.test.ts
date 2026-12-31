import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
  prewarmPerpsStreams,
  shouldRunPerpsStreams,
  startPerpsSurfaceSession,
  subscribeToPerpsSurface,
} from './PerpsSurfaceActivation';

describe('PerpsSurfaceActivation', () => {
  afterEach(() => {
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
    jest.useFakeTimers();
    const release = prewarmPerpsStreams();
    expect(shouldRunPerpsStreams()).toBe(true);
    expect(hasOpenedPerpsSurface()).toBe(false);

    release();
    const releaseSecond = prewarmPerpsStreams();
    jest.advanceTimersByTime(60_000);
    expect(shouldRunPerpsStreams()).toBe(true);

    releaseSecond();
    expect(shouldRunPerpsStreams()).toBe(true);
    jest.advanceTimersByTime(5_000);
    expect(shouldRunPerpsStreams()).toBe(false);
    jest.useRealTimers();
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
