import {
  hasOpenedPerpsSurface,
  openPerpsSurface,
  resetPerpsSurface,
  subscribeToPerpsSurface,
} from './PerpsSurfaceActivation';

describe('PerpsSurfaceActivation', () => {
  afterEach(() => {
    resetPerpsSurface();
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

  it('closes on reset once no surface is mounted', () => {
    openPerpsSurface()();

    resetPerpsSurface();

    expect(hasOpenedPerpsSurface()).toBe(false);
  });

  it('stays open on reset while a surface is still mounted', () => {
    const close = openPerpsSurface();

    resetPerpsSurface();

    expect(hasOpenedPerpsSurface()).toBe(true);
    close();
  });
});
