import { resolveChartHeightResizeMode } from './chartHeightResizeMode';

describe('resolveChartHeightResizeMode', () => {
  it.each([
    ['LOW', false, 'outline'],
    ['LOW', true, 'outline'],
    ['MID', false, 'live'],
    ['HIGH', false, 'live'],
    [null, false, 'live'],
    ['MID', true, 'outline'],
    ['HIGH', true, 'outline'],
    [null, true, 'outline'],
  ] as const)(
    'returns %s tier + reduceMotion=%s -> %s',
    (hardwareTier, reduceMotion, expected) => {
      expect(resolveChartHeightResizeMode({ hardwareTier, reduceMotion })).toBe(
        expected,
      );
    },
  );
});
