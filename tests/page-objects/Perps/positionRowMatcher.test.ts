import { getPerpsProPositionRowSelector } from '../../../app/components/UI/Perps/Perps.testIds';
import { getPerpsProPositionRowMatcher } from './positionRowMatcher';

describe('getPerpsProPositionRowMatcher', () => {
  const untagged = getPerpsProPositionRowSelector('BTC');
  const tagged = getPerpsProPositionRowSelector('BTC', 'lighter');

  it('returns the exact venue-qualified ID when a venue is given', () => {
    expect(getPerpsProPositionRowMatcher('BTC', 'lighter')).toBe(tagged);
  });

  it('matches the untagged row and a venue-tagged row by symbol alone', () => {
    const matcher = getPerpsProPositionRowMatcher('BTC');

    expect(matcher).toBeInstanceOf(RegExp);
    expect((matcher as RegExp).test(untagged)).toBe(true);
    expect((matcher as RegExp).test(tagged)).toBe(true);
    expect(
      (matcher as RegExp).test(
        getPerpsProPositionRowSelector('BTC', 'hyperliquid'),
      ),
    ).toBe(true);
  });

  it('does not match another symbol sharing the prefix', () => {
    const matcher = getPerpsProPositionRowMatcher('BTC') as RegExp;

    expect(matcher.test(getPerpsProPositionRowSelector('BTCX'))).toBe(false);
    expect(matcher.test(getPerpsProPositionRowSelector('ETH', 'lighter'))).toBe(
      false,
    );
  });

  it('escapes symbols with regex characters such as HIP-3 names', () => {
    const matcher = getPerpsProPositionRowMatcher('xyz:TSLA') as RegExp;

    expect(matcher.test(getPerpsProPositionRowSelector('xyz:TSLA'))).toBe(true);
    expect(
      matcher.test(getPerpsProPositionRowSelector('xyz:TSLA', 'hyperliquid')),
    ).toBe(true);
  });

  it('appends a child suffix to both forms', () => {
    expect(getPerpsProPositionRowMatcher('BTC', 'lighter', 'close')).toBe(
      `${tagged}-close`,
    );
    const matcher = getPerpsProPositionRowMatcher(
      'BTC',
      undefined,
      'close',
    ) as RegExp;
    expect(matcher.test(`${untagged}-close`)).toBe(true);
    expect(matcher.test(`${tagged}-close`)).toBe(true);
    expect(matcher.test(untagged)).toBe(false);
  });
});
