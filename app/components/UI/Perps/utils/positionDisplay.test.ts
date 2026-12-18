import { TagSeverity, TextColor } from '@metamask/design-system-react-native';
import type { Position } from '@metamask/perps-controller';
import {
  formatAccountPnl,
  getAccountPnlColor,
  getDisplayedPositionMargin,
  getPerpsPositionHeaderDisplay,
  parsePositionRoePercentage,
} from './positionDisplay';

jest.mock('../../../../../locales/i18n', () => ({
  strings: (key: string) => {
    if (key === 'perps.market.long') {
      return 'Long';
    }
    if (key === 'perps.market.short') {
      return 'Short';
    }
    return key;
  },
}));

const createPosition = (overrides: Partial<Position> = {}): Position => ({
  symbol: 'ETH',
  size: '1.5',
  entryPrice: '2900',
  positionValue: '4350',
  unrealizedPnl: '150',
  marginUsed: '1450',
  leverage: { type: 'isolated', value: 3 },
  liquidationPrice: '2500',
  maxLeverage: 50,
  returnOnEquity: '0.103',
  cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
  takeProfitCount: 0,
  stopLossCount: 0,
  ...overrides,
});

describe('formatAccountPnl', () => {
  it.each([
    [{ unrealizedPnl: '12.5', marginUsed: '120' }, '+$12.50 (+10.4%)'],
    [{ unrealizedPnl: '-12.5', marginUsed: '120' }, '-$12.50 (-10.4%)'],
    // A return that rounds to zero keeps the loss sign.
    [{ unrealizedPnl: '-0.01', marginUsed: '120' }, '-$0.01 (+0.0%)'],
    [{ unrealizedPnl: '0', marginUsed: '120' }, '+$0.00 (+0.0%)'],
    // No margin in use: no return to show.
    [{ unrealizedPnl: '0', marginUsed: '0' }, '+$0.00'],
    [{ unrealizedPnl: '', marginUsed: '120' }, '$---'],
    [null, '$--- (--%)'],
    [undefined, '$--- (--%)'],
  ])('formats %o as %s', (account, expected) => {
    expect(formatAccountPnl(account)).toBe(expected);
  });
});

describe('getAccountPnlColor', () => {
  it.each([
    [12.5, false, TextColor.SuccessDefault],
    [-12.5, false, TextColor.ErrorDefault],
    [0, false, TextColor.TextDefault],
    [undefined, false, TextColor.TextDefault],
    [12.5, true, TextColor.TextDefault],
    [-12.5, true, TextColor.TextDefault],
  ])(
    'returns the color for pnl %s with privacy mode %s',
    (pnl, privacyMode, expected) => {
      expect(getAccountPnlColor(pnl, privacyMode)).toBe(expected);
    },
  );
});

describe('getDisplayedPositionMargin', () => {
  it('returns marginUsed when the venue does not send a display margin', () => {
    expect(getDisplayedPositionMargin(createPosition())).toBe('1450');
  });

  it('returns the Hyperliquid display margin when cross equity scales it', () => {
    expect(
      getDisplayedPositionMargin(
        createPosition({
          marginUsed: '15',
          displayMarginUsed: '7.18',
          leverage: { type: 'cross', value: 20 },
        }),
      ),
    ).toBe('7.18');
  });

  it('returns the allocated margin for an isolated Lighter position', () => {
    const position = createPosition({
      marginUsed: '3.34',
      allocatedMargin: '10.43',
      leverage: { type: 'isolated', value: 2 },
    });

    expect(getDisplayedPositionMargin(position)).toBe('10.43');
  });

  it('falls back to marginUsed when display margin is blank', () => {
    const position = createPosition({ displayMarginUsed: '  ' });

    const result = getDisplayedPositionMargin(position);

    expect(result).toBe('1450');
  });

  it('falls back to marginUsed when display margin is not a number', () => {
    const position = createPosition({ displayMarginUsed: 'not-a-number' });

    const result = getDisplayedPositionMargin(position);

    expect(result).toBe('1450');
  });
});

describe('parsePositionRoePercentage', () => {
  it.each([
    ['0.103', 10.3],
    ['-0.10', -10],
    ['0', 0],
  ])(
    'converts the decimal ratio %s to %s percent',
    (returnOnEquity, expected) => {
      const result = parsePositionRoePercentage(returnOnEquity);

      expect(result).toBeCloseTo(expected);
    },
  );

  it.each([undefined, '', 'not-a-number'])(
    'returns undefined for unavailable RoE %s',
    (returnOnEquity) => {
      const result = parsePositionRoePercentage(returnOnEquity);

      expect(result).toBeUndefined();
    },
  );
});

describe('getPerpsPositionHeaderDisplay', () => {
  it('formats a long position header', () => {
    const position = createPosition();

    const result = getPerpsPositionHeaderDisplay(position);

    expect(result).toEqual({
      displaySymbol: 'ETH',
      absoluteSize: 1.5,
      directionLabel: '3x Long',
      directionSeverity: TagSeverity.Success,
      description: '1.5 ETH • $4,350',
      pnlText: '+$150.00',
      roeText: '+10.3%',
      pnlColor: TextColor.SuccessDefault,
    });
  });

  it('formats a short position header', () => {
    const position = createPosition({
      size: '-1.5',
      unrealizedPnl: '-50.25',
      returnOnEquity: '-0.025',
    });

    const result = getPerpsPositionHeaderDisplay(position);

    expect(result.directionLabel).toBe('3x Short');
    expect(result.directionSeverity).toBe(TagSeverity.Danger);
    expect(result.description).toBe('1.5 ETH • $4,350');
    expect(result.pnlText).toBe('-$50.25');
    expect(result.roeText).toBe('-2.5%');
    expect(result.pnlColor).toBe(TextColor.ErrorDefault);
  });

  it('classifies a zero-size position as short', () => {
    const position = createPosition({ size: '0' });

    const result = getPerpsPositionHeaderDisplay(position);

    expect(result.directionLabel).toBe('3x Short');
    expect(result.directionSeverity).toBe(TagSeverity.Danger);
  });

  it('formats a nonnumeric return on equity as the --% placeholder', () => {
    const position = createPosition({ returnOnEquity: 'not-a-number' });

    const result = getPerpsPositionHeaderDisplay(position);

    expect(result.roeText).toBe('--%');
  });

  it('uses neutral text color when unrealized PnL is missing or nonnumeric', () => {
    const position = createPosition({ unrealizedPnl: '' });

    const result = getPerpsPositionHeaderDisplay(position);

    expect(result.pnlText).toBe('$---');
    expect(result.pnlColor).toBe(TextColor.TextDefault);
  });
});
