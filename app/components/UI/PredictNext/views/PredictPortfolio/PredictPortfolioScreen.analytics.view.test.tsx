import '../../../../../../tests/component-view/mocks';
import { renderPredictPortfolioScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import {
  configurePredictNextFeeds,
  makePredictNextPosition,
  makePredictNextSettlement,
  makePredictNextSummary,
  makePredictNextTrade,
  messengerCall,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { PredictPortfolioScreenTestIds } from './PredictPortfolioScreen.testIds';

const CONTEXT = {
  eventId: 'nfl-1',
  eventTitle: 'Lakers vs Celtics',
  marketQuestion: 'Will the Lakers win?',
  outcomeLabel: 'Lakers',
};

const sharedProperties = {
  venue: 'kalshi',
  predict_implementation: 'next',
  predict_session_id: expect.any(String),
};

/** Every Predict event sent so far with this name, by its properties. */
const sent = (
  trackEvent: jest.SpyInstance,
  event: { category: string },
): Record<string, unknown>[] =>
  trackEvent.mock.calls
    .map(([built]) => built as { name: string; properties: object })
    .filter((built) => built.name === event.category)
    .map((built) => built.properties as Record<string, unknown>);

/** Answers the pending panel's read with these orders, on top of the feeds. */
const withRecovery = (
  operations: {
    previewId: string;
    status: 'checking' | 'needs_manual_review';
  }[],
) => {
  const feeds = messengerCall.getMockImplementation();
  messengerCall.mockImplementation((action: string, ...params: unknown[]) =>
    action === 'PredictOrderService:getRecovery'
      ? operations
      : // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (feeds as any)?.(action, ...params),
  );
};

describe('PredictPortfolioScreen analytics', () => {
  let trackEvent: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    trackEvent = jest.spyOn(analytics, 'trackEvent');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetPredictNextCatalog();
    onlineManager.setOnline(true);
  });

  it('sends one Position Viewed for the opening, with the summary the user sees', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition({ context: CONTEXT })],
      summary: makePredictNextSummary({
        positionsValue: '33.00',
        totalValue: '153.50',
        unrealizedPnl: '-0.64',
        complete: true,
      }),
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.POSITION_ROW);

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toEqual([
        expect.objectContaining({
          ...sharedProperties,
          portfolio_tab: 'positions',
          portfolio_value_usd: 153.5,
          positions_value_usd: 33,
          unrealized_pnl_usd: -0.64,
          is_summary_complete: true,
          positions_loaded_count: 1,
          recovery_items_count: 0,
          has_manual_review_items: false,
        }),
      ]),
    );
    expect(sent(trackEvent, MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED)).toEqual(
      [],
    );
    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED),
    ).toEqual([]);
  });

  it('reports a reopened Portfolio with the refetched values, not the cached ones', async () => {
    const queryClient = createComponentViewQueryClient();
    configurePredictNextFeeds({
      positions: [],
      summary: makePredictNextSummary({ totalValue: '10.00' }),
    });
    const first = renderPredictPortfolioScreen(
      { venueId: KALSHI_VENUE_ID },
      false,
      queryClient,
    );
    await first.findByTestId(PredictPortfolioScreenTestIds.EMPTY_STATE);
    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toHaveLength(1),
    );
    first.unmount();

    // A Position arrived since: the cached list still holds the old answer
    // until its refetch lands. The summary is still fresh in the cache, so the
    // screen keeps showing it, and so does the event.
    configurePredictNextFeeds({
      positions: [makePredictNextPosition({ context: CONTEXT })],
    });
    const second = renderPredictPortfolioScreen(
      { venueId: KALSHI_VENUE_ID },
      false,
      queryClient,
    );
    await second.findByTestId(PredictPortfolioScreenTestIds.POSITION_ROW);

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toEqual([
        expect.objectContaining({
          portfolio_value_usd: 10,
          positions_loaded_count: 0,
        }),
        expect.objectContaining({
          portfolio_value_usd: 10,
          positions_loaded_count: 1,
        }),
      ]),
    );
  });

  it('waits for the connection before reporting a first opening made offline', async () => {
    configurePredictNextFeeds({
      positions: [makePredictNextPosition({ context: CONTEXT })],
      summary: makePredictNextSummary({ totalValue: '153.50' }),
    });
    onlineManager.setOnline(false);
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.SUMMARY_LOADING);

    // The screen shows only placeholders: nothing to report yet.
    expect(sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED)).toEqual(
      [],
    );

    act(() => {
      onlineManager.setOnline(true);
    });
    await view.findByTestId(PredictPortfolioScreenTestIds.POSITION_ROW);

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toEqual([
        expect.objectContaining({
          portfolio_value_usd: 153.5,
          positions_loaded_count: 1,
        }),
      ]),
    );
  });

  it('flags a failed Activity read as a settlements error', async () => {
    configurePredictNextFeeds({ activity: new Error('Activity failed') });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ERROR);

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED),
      ).toEqual([
        expect.objectContaining({
          surface: 'portfolio_list',
          has_settlements_error: true,
        }),
      ]),
    );
  });

  it('counts the orders the pending panel shows', async () => {
    configurePredictNextFeeds();
    withRecovery([
      { previewId: 'one', status: 'checking' },
      { previewId: 'two', status: 'needs_manual_review' },
    ]);
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId('predict-recovery-panel');

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toEqual([
        expect.objectContaining({
          recovery_items_count: 2,
          has_manual_review_items: true,
        }),
      ]),
    );

    await act(async () => {
      fireEvent.press(view.getByTestId('predict-recovery-refresh'));
    });
    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED),
    ).toEqual([
      expect.objectContaining({ interaction_type: 'recovery_refresh_clicked' }),
    ]);
  });

  it('sends a view per tab change, mapping Activity to history, and the Activity list view', async () => {
    configurePredictNextFeeds({ activity: [makePredictNextTrade()] });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    await view.findByTestId(PredictPortfolioScreenTestIds.EMPTY_STATE);
    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toHaveLength(1),
    );

    fireEvent.press(
      view.getByTestId(PredictPortfolioScreenTestIds.ACTIVITY_TAB),
    );
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW);

    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toEqual([
        expect.objectContaining({ portfolio_tab: 'positions' }),
        expect.objectContaining({ portfolio_tab: 'history' }),
      ]),
    );
    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED)[1],
    ).not.toHaveProperty('positions_loaded_count');
    expect(sent(trackEvent, MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED)).toEqual(
      [
        expect.objectContaining({
          ...sharedProperties,
          surface: 'portfolio_list',
          has_settlements_error: false,
        }),
      ],
    );
  });

  it('sends a tap on a Position with its Event and row index, separately from the view', async () => {
    configurePredictNextFeeds({
      positions: [
        makePredictNextPosition({ marketId: 'm-0', context: CONTEXT }),
        makePredictNextPosition({
          marketId: 'm-1',
          context: { ...CONTEXT, eventId: 'nfl-2' },
        }),
      ],
    });
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });
    const rows = await view.findAllByTestId(
      PredictPortfolioScreenTestIds.POSITION_ROW,
    );
    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
      ).toHaveLength(1),
    );

    fireEvent.press(rows[1]);

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED),
    ).toEqual([
      expect.objectContaining({
        ...sharedProperties,
        interaction_type: 'position_clicked',
        event_id: 'nfl-2',
        item_position: 1,
      }),
    ]);
    // A tap is not another view.
    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_POSITION_VIEWED),
    ).toHaveLength(1);
  });

  it('sends a tap on an Activity row with its Event', async () => {
    configurePredictNextFeeds({
      activity: [makePredictNextSettlement({ context: CONTEXT })],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW),
    );

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED),
    ).toEqual([
      expect.objectContaining({
        interaction_type: 'activity_item_clicked',
        event_id: 'nfl-1',
        item_position: 0,
      }),
    ]);
  });

  it('sends the empty-state browse tap', async () => {
    configurePredictNextFeeds();
    const view = renderPredictPortfolioScreen({ venueId: KALSHI_VENUE_ID });

    fireEvent.press(
      await view.findByTestId(PredictPortfolioScreenTestIds.BROWSE_MARKETS),
    );

    expect(
      sent(trackEvent, MetaMetricsEvents.PREDICT_PORTFOLIO_INTERACTED),
    ).toEqual([
      expect.objectContaining({ interaction_type: 'browse_markets_clicked' }),
    ]);
  });

  it('never sends a Settlement or Claim event from Portfolio', async () => {
    configurePredictNextFeeds({
      activity: [makePredictNextSettlement({ context: CONTEXT })],
    });
    const view = renderPredictPortfolioScreen({
      venueId: KALSHI_VENUE_ID,
      initialTab: 'activity',
    });
    await view.findByTestId(PredictPortfolioScreenTestIds.ACTIVITY_ROW);
    await waitFor(() =>
      expect(
        sent(trackEvent, MetaMetricsEvents.PREDICT_ACTIVITY_VIEWED),
      ).toHaveLength(1),
    );

    const names = trackEvent.mock.calls.map(
      ([built]) => (built as { name: string }).name,
    );
    expect(names).not.toContain(MetaMetricsEvents.PREDICT_CLAIM.category);
    expect(names.some((name) => /settlement/i.test(name))).toBe(false);
  });
});
