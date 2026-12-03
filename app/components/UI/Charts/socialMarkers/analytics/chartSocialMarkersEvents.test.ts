import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';
import {
  buildMarkerTradeProperties,
  buildSheetRowTappedProperties,
  getMarkerFaceEntry,
  summarizeMarkerEntries,
} from './chartSocialMarkersEvents';

const buildEntry = (
  id: string,
  profileId: string,
  direction: 'buy' | 'sell',
  overrides: {
    trade?: Partial<CandleAvatarMarkerEntry['trade']>;
    position?: Partial<CandleAvatarMarkerEntry['position']>;
  } = {},
): CandleAvatarMarkerEntry =>
  ({
    id,
    actor: { profileId, address: `0x${profileId}`, name: profileId },
    trade: {
      direction,
      intent: direction === 'buy' ? 'enter' : 'exit',
      classification: 'spot',
      usdCost: 150,
      timestamp: 1_700_000_000,
      ...overrides.trade,
    },
    position: {
      positionValueUSD: 1000,
      pnlPercent: 12.5,
      ...overrides.position,
    },
  }) as unknown as CandleAvatarMarkerEntry;

const marker = (id: string, rank: number, time = 100): AvatarMarker => ({
  id,
  time,
  rank,
  intent: 'enter',
});

describe('summarizeMarkerEntries', () => {
  it('counts trades, distinct traders, buys and sells', () => {
    const result = summarizeMarkerEntries([
      buildEntry('1', 'alice', 'buy'),
      buildEntry('2', 'alice', 'sell'),
      buildEntry('3', 'bob', 'buy'),
    ]);

    expect(result).toEqual({
      marker_count: 3,
      trader_count: 2,
      buy_count: 2,
      sell_count: 1,
    });
  });

  it('returns zero counts for no entries', () => {
    expect(summarizeMarkerEntries([])).toEqual({
      marker_count: 0,
      trader_count: 0,
      buy_count: 0,
      sell_count: 0,
    });
  });
});

describe('buildMarkerTradeProperties', () => {
  it('returns the trader and spot trade fields', () => {
    expect(buildMarkerTradeProperties(buildEntry('1', 'alice', 'buy'))).toEqual(
      {
        trader_address: '0xalice',
        trader_username: 'alice',
        direction: 'buy',
        trade_type: 'spot',
      },
    );
  });

  it('marks a perp trade as perp', () => {
    const entry = buildEntry('1', 'alice', 'sell', {
      trade: { classification: 'perp' },
    });

    expect(buildMarkerTradeProperties(entry).trade_type).toBe('perp');
  });
});

describe('getMarkerFaceEntry', () => {
  it('picks the lowest-rank trade', () => {
    const alice = buildEntry('a', 'alice', 'buy');
    const bob = buildEntry('b', 'bob', 'buy');

    const result = getMarkerFaceEntry(
      [alice, bob],
      [marker('a', 2), marker('b', 0)],
    );

    expect(result).toBe(bob);
  });

  it('breaks a rank tie with the latest trade', () => {
    const alice = buildEntry('a', 'alice', 'buy');
    const bob = buildEntry('b', 'bob', 'buy');

    const result = getMarkerFaceEntry(
      [alice, bob],
      [marker('a', 0, 500), marker('b', 0, 100)],
    );

    expect(result).toBe(alice);
  });

  it('returns undefined for no entries', () => {
    expect(getMarkerFaceEntry([], [])).toBeUndefined();
  });
});

describe('buildSheetRowTappedProperties', () => {
  const context = {
    chart_type: 'candlestick' as const,
    chart_granularity: '1h',
    source: 'token_details_chart',
    row_index: 2,
    filter: 'all' as const,
  };

  it('returns the tapped trade, position and context', () => {
    const result = buildSheetRowTappedProperties(
      buildEntry('1', 'alice', 'buy'),
      context,
    );

    expect(result).toEqual({
      ...context,
      trader_address: '0xalice',
      trader_username: 'alice',
      direction: 'buy',
      trade_type: 'spot',
      intent: 'enter',
      amount_usd: 150,
      trade_timestamp: 1_700_000_000_000,
      position_value_usd: 1000,
      pnl_percent: 12.5,
    });
  });

  it('omits position value and PnL when they are missing', () => {
    const result = buildSheetRowTappedProperties(
      buildEntry('1', 'alice', 'buy', {
        position: { positionValueUSD: undefined, pnlPercent: Number.NaN },
      }),
      context,
    );

    expect(result).not.toHaveProperty('position_value_usd');
    expect(result).not.toHaveProperty('pnl_percent');
  });
});
