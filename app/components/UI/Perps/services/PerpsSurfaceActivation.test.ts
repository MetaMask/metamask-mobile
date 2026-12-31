import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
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
