import { getPerpsPrewarmPolicy } from './perpsPrewarmPolicy';

describe('getPerpsPrewarmPolicy', () => {
  it.each([
    [null, null, true, true],
    [null, 'WIFI', true, true],
    ['HIGH', null, true, true],
    ['HIGH', 'WIFI', true, true],
    ['MID', 'FAST_CELLULAR', true, true],
    ['HIGH', 'SLOW_CELLULAR', false, false],
    ['HIGH', 'NONE', false, false],
    [null, 'SLOW_CELLULAR', false, false],
    ['LOW', 'WIFI', false, true],
    ['LOW', null, false, true],
    ['LOW', 'SLOW_CELLULAR', false, false],
  ] as const)(
    'on hardware %s and network %s, prewarms prices: %s, preloads: %s',
    (hardwareTier, networkTier, canPrewarmPrices, canPreloadMarketData) => {
      const policy = getPerpsPrewarmPolicy({ hardwareTier, networkTier });

      expect(policy).toEqual({ canPrewarmPrices, canPreloadMarketData });
    },
  );
});
