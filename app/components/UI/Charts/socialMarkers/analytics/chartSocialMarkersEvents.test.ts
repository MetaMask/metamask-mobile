import type { AvatarMarker } from '../../AdvancedChart/AdvancedChart.types';
import type { CandleAvatarMarkerEntry } from '../mapFollowingPositionsToCandleAvatarMarkers';
import {
  buildMarkerTappedProperties,
  buildMarkerTradeProperties,
  buildSheetRowTappedProperties,
  buildSheetViewedProperties,
  countDistinctTraders,
  getMarkerFaceEntry,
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

describe('countDistinctTraders', () => {
  it('counts each trader once', () => {
    expect(
      countDistinctTraders([
        buildEntry('1', 'alice', 'buy'),
        buildEntry('2', 'alice', 'sell'),
        buildEntry('3', 'bob', 'buy'),
      ]),
    ).toBe(2);
  });

  it('returns zero for no entries', () => {
    expect(countDistinctTraders([])).toBe(0);
  });
});

describe('buildMarkerTradeProperties', () => {
  it('returns the trader and the trade side', () => {
    expect(buildMarkerTradeProperties(buildEntry('1', 'alice', 'buy'))).toEqual(
      {
        trader_address: '0xalice',
        trader_username: 'alice',
        side: 'buy',
      },
    );
  });
});

describe('buildMarkerTappedProperties', () => {
  it('returns the chart context, counts and the face trader', () => {
    const alice = buildEntry('a', 'alice', 'buy');
    const bob = buildEntry('b', 'bob', 'sell');
    const alice2 = buildEntry('c', 'alice', 'buy');

    const result = buildMarkerTappedProperties(
      [alice, bob, alice2],
      [marker('a', 2), marker('b', 0), marker('c', 2)],
      { chart_type: 'candlestick', chart_granularity: '1h' },
      {
        chain_id: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
        caip19:
          'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      },
    );

    expect(result).toEqual({
      interaction_type: 'marker_tapped',
      chain_id: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
      caip19:
        'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
      chart_type: 'candlestick',
      chart_granularity: '1h',
      marker_count: 3,
      trader_count: 2,
      trader_address: '0xbob',
      trader_username: 'bob',
      side: 'sell',
    });
  });
});

describe('buildSheetViewedProperties', () => {
  it.each([true, false])('returns has_filters %s', (hasFilters) => {
    expect(buildSheetViewedProperties(hasFilters)).toEqual({
      interaction_type: 'sheet_viewed',
      has_filters: hasFilters,
    });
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
  const context = { item_position: 3, filter_value: 'all' as const };

  it('returns the tapped trade, position, row and filter', () => {
    const result = buildSheetRowTappedProperties(
      buildEntry('1', 'alice', 'buy'),
      context,
    );

    expect(result).toEqual({
      ...context,
      interaction_type: 'sheet_row_tapped',
      trader_address: '0xalice',
      trader_username: 'alice',
      side: 'buy',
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
