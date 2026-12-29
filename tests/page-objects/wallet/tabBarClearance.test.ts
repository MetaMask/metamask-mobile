import { floatingTabBarBandTop, pixelsToClearTabBar } from './tabBarClearance';

describe('pixelsToClearTabBar', () => {
  const tabBarTop = 2000;

  it('returns 0 when the target is well above the tab bar', () => {
    expect(pixelsToClearTabBar({ y: 1200, height: 100 }, tabBarTop)).toBe(0);
  });

  it('asks for a small scroll when the target only touches the bar edge', () => {
    const needed = pixelsToClearTabBar({ y: 1900, height: 80 }, tabBarTop);

    expect(needed).toBeGreaterThan(0);
    expect(needed).toBeLessThan(100);
  });

  it('asks for at least the target height when it is fully behind the bar', () => {
    const target = { y: 2050, height: 90 };

    expect(pixelsToClearTabBar(target, tabBarTop)).toBeGreaterThan(
      target.height,
    );
  });

  it('scrolls further the deeper the target sits under the bar', () => {
    const shallow = pixelsToClearTabBar({ y: 2000, height: 80 }, tabBarTop);
    const deep = pixelsToClearTabBar({ y: 2100, height: 80 }, tabBarTop);

    expect(deep - shallow).toBe(100);
  });
});

describe('floatingTabBarBandTop', () => {
  it('reserves the bar, inset and lift margin at 4x on Android', () => {
    const windowHeight = 3120;

    const bandTop = floatingTabBarBandTop(windowHeight, true);

    expect(bandTop).toBe(3120 - 166 * 4);
  });

  it('uses points on iOS', () => {
    const windowHeight = 852;

    const bandTop = floatingTabBarBandTop(windowHeight, false);

    expect(bandTop).toBe(852 - 166);
  });

  it('sits above the measured CI tab bar', () => {
    // CI Android smoke logs the Wallet tab button top at y=2787 on a 3120px screen.
    const windowHeight = 3120;

    const bandTop = floatingTabBarBandTop(windowHeight, true);

    expect(bandTop).toBeLessThan(2787);
  });
});
