import type {
  PredictActivityPage,
  PredictPortfolioSummary,
  PredictPosition,
  PredictPositionsPage,
} from '../../../types';
import {
  buildActivityListViewedProperties,
  buildPositionViewedProperties,
} from './portfolioAnalytics';

const SUMMARY = {
  totalValue: '153.50',
  positionsValue: '33.00',
  unrealizedPnl: '-0.64',
  complete: false,
} as PredictPortfolioSummary;

const position = (marketId: string) =>
  ({ marketId, side: 'yes', venueId: 'kalshi' }) as PredictPosition;

describe('buildPositionViewedProperties', () => {
  it('reads the summary as numbers and counts distinct loaded Positions', () => {
    const pages = [
      { positions: [position('a'), position('b')] },
      { positions: [position('a')] },
    ] as PredictPositionsPage[];

    expect(
      buildPositionViewedProperties({
        tab: 'positions',
        summary: SUMMARY,
        positionsPages: pages,
        recovery: [{ previewId: 'p', status: 'checking' }],
      }),
    ).toEqual({
      portfolio_tab: 'positions',
      portfolio_value_usd: 153.5,
      positions_value_usd: 33,
      unrealized_pnl_usd: -0.64,
      is_summary_complete: false,
      positions_loaded_count: 2,
      recovery_items_count: 1,
      has_manual_review_items: false,
    });
  });

  it('maps Activity to history, and leaves out what it does not have', () => {
    expect(
      buildPositionViewedProperties({
        tab: 'activity',
        summary: undefined,
        positionsPages: [
          { positions: [position('a')] },
        ] as PredictPositionsPage[],
        recovery: [],
      }),
    ).toEqual({
      portfolio_tab: 'history',
      portfolio_value_usd: undefined,
      positions_value_usd: undefined,
      unrealized_pnl_usd: undefined,
      is_summary_complete: undefined,
      positions_loaded_count: undefined,
      recovery_items_count: 0,
      has_manual_review_items: false,
    });
  });
});

describe('buildActivityListViewedProperties', () => {
  it('flags a page whose Settlements could not be loaded', () => {
    expect(
      buildActivityListViewedProperties(
        [
          { activity: [] },
          {
            activity: [],
            settlementsDegradedReason: 'venue_permission_denied',
          },
        ] as unknown as PredictActivityPage[],
        false,
      ),
    ).toEqual({ surface: 'portfolio_list', has_settlements_error: true });
  });

  it('flags a failed Activity read', () => {
    expect(buildActivityListViewedProperties(undefined, true)).toEqual({
      surface: 'portfolio_list',
      has_settlements_error: true,
    });
  });

  it('reports no error for a complete read', () => {
    expect(
      buildActivityListViewedProperties(
        [{ activity: [] }] as unknown as PredictActivityPage[],
        false,
      ),
    ).toEqual({ surface: 'portfolio_list', has_settlements_error: false });
  });
});
