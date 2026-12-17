import { getPerpsProPositionRowSelector } from '../../../app/components/UI/Perps/Perps.testIds';
import { getPerpsProPositionRowMatcher } from './positionRowMatcher';

const symbolPattern = (symbol: string, suffix?: string): RegExp => {
  const matcher = getPerpsProPositionRowMatcher(symbol, undefined, suffix);
  if (!(matcher instanceof RegExp)) {
    throw new Error('Expected a pattern for a lookup without a venue');
  }
  return matcher;
};

describe('getPerpsProPositionRowMatcher', () => {
  it('returns the exact venue-qualified ID when a venue is given', () => {
    const expected = getPerpsProPositionRowSelector('BTC', 'lighter');

    const matcher = getPerpsProPositionRowMatcher('BTC', 'lighter');

    expect(matcher).toBe(expected);
  });

  it('matches the untagged row by symbol alone', () => {
    const rowId = getPerpsProPositionRowSelector('BTC');

    const matches = symbolPattern('BTC').test(rowId);

    expect(matches).toBe(true);
  });

  it('matches a Lighter-tagged row by symbol alone', () => {
    const rowId = getPerpsProPositionRowSelector('BTC', 'lighter');

    const matches = symbolPattern('BTC').test(rowId);

    expect(matches).toBe(true);
  });

  it('matches a Hyperliquid-tagged row by symbol alone', () => {
    const rowId = getPerpsProPositionRowSelector('BTC', 'hyperliquid');

    const matches = symbolPattern('BTC').test(rowId);

    expect(matches).toBe(true);
  });

  it('does not match a symbol that extends the requested one', () => {
    const rowId = getPerpsProPositionRowSelector('BTCX');

    const matches = symbolPattern('BTC').test(rowId);

    expect(matches).toBe(false);
  });

  it('does not match a different symbol on a tagged venue', () => {
    const rowId = getPerpsProPositionRowSelector('ETH', 'lighter');

    const matches = symbolPattern('BTC').test(rowId);

    expect(matches).toBe(false);
  });

  it('matches a HIP-3 symbol whose name holds regex characters', () => {
    const rowId = getPerpsProPositionRowSelector('xyz:TSLA', 'hyperliquid');

    const matches = symbolPattern('xyz:TSLA').test(rowId);

    expect(matches).toBe(true);
  });

  it('appends a child suffix to the venue-qualified ID', () => {
    const expected = `${getPerpsProPositionRowSelector('BTC', 'lighter')}-close`;

    const matcher = getPerpsProPositionRowMatcher('BTC', 'lighter', 'close');

    expect(matcher).toBe(expected);
  });

  it('matches a tagged row child by symbol and suffix', () => {
    const childId = `${getPerpsProPositionRowSelector('BTC', 'lighter')}-close`;

    const matches = symbolPattern('BTC', 'close').test(childId);

    expect(matches).toBe(true);
  });

  it('does not match the row itself when a child suffix is requested', () => {
    const rowId = getPerpsProPositionRowSelector('BTC');

    const matches = symbolPattern('BTC', 'close').test(rowId);

    expect(matches).toBe(false);
  });
});
