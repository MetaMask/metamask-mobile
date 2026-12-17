import '../../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import {
  configurePredictNextFeeds,
  makePredictNextLaidOutStandardEvent,
  makePredictNextPlayerPropsEvent,
  makePredictNextPosition,
  mockPredictNextMessenger,
  publishPredictNextQuoteUpdate,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import { renderPredictEventScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import NetInfo from '@react-native-community/netinfo';
import type { InfiniteData } from '@tanstack/react-query';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { portfolioQueries } from '../../queries/portfolioQueries';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictPositionsPage,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { EventMarketLayoutSectionTestIds } from './internal/EventMarketLayoutSection.testIds';
import { EventMarketListTestIds } from './internal/EventMarketList.testIds';
import { EventMarketPeriodChipsTestIds } from './internal/EventMarketPeriodChips.testIds';
import { EventMarketSectionTestIds } from './internal/EventMarketSection.testIds';
import { EVENT_POSITIONS_PAGE_PARAMS } from './internal/useEventPositions';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const venueId = 'kalshi' as PredictVenueId;
const eventId = 'event-1' as PredictEntityId;
const routeParams = { venueId, eventId, titleSnapshot: 'Snapshot title' };

interface Sent {
  name: string;
  properties: Record<string, unknown>;
}

const named = (trackEvent: jest.SpyInstance, event: { category: string }) =>
  trackEvent.mock.calls
    .map(([sent]) => sent as Sent)
    .filter(({ name }) => name === event.category)
    .map(({ properties }) => properties);

const resolveEvent = (
  event: PredictEvent,
  readPositions = async (): Promise<PredictPositionsPage> => ({
    venueId,
    positions: [],
  }),
) =>
  mockPredictNextMessenger(async (action: string) => {
    if (action === 'PredictMarketDataService:getEvent') {
      return Promise.resolve({ ...event, venueId, id: eventId });
    }
    if (action === 'PredictMarketDataService:getMarketHistory') {
      return Promise.resolve({ venueId, points: [] });
    }
    if (action === 'PredictPortfolioService:getPositions') {
      return readPositions();
    }
    return Promise.resolve(undefined);
  });

describe('PredictEventScreen analytics', () => {
  beforeEach(() => {
    configurePredictNextFeeds();
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    jest.restoreAllMocks();
  });

  it('reports a Game Event once on opening and once per tab change, with its sports details', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    resolveEvent(makePredictNextPlayerPropsEvent());
    const view = renderPredictEventScreen(routeParams);

    fireEvent.press(
      await view.findByTestId(EventMarketListTestIds.layoutTab('player_props')),
    );

    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_VIEWED)).toEqual(
        [
          expect.objectContaining({
            event_id: eventId,
            event_layout: 'game',
            event_tab_id: 'game_lines',
            view_state: 'content',
            market_count: expect.any(Number),
            sport: expect.any(String),
            game_status: expect.any(String),
          }),
          expect.objectContaining({ event_tab_id: 'player_props' }),
        ],
      ),
    );
  });

  it('sends one asset view with the Event holdings, even when tabs change', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const event = makePredictNextPlayerPropsEvent();
    const queryClient = createComponentViewQueryClient();
    queryClient.setQueryData<InfiniteData<PredictPositionsPage>>(
      portfolioQueries.getPositions(venueId, EVENT_POSITIONS_PAGE_PARAMS)
        .queryKey,
      {
        pages: [
          {
            venueId,
            positions: [
              makePredictNextPosition({ marketId: event.markets[0].id }),
              makePredictNextPosition({ marketId: 'unrelated' }),
              makePredictNextPosition({
                marketId: event.markets[0].id,
                side: 'no',
                status: 'settled',
              }),
            ],
          },
        ],
        pageParams: [undefined],
      },
    );
    resolveEvent(event);
    const view = renderPredictEventScreen(routeParams, { queryClient });

    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_ASSET_VIEWED),
      ).toHaveLength(1),
    );
    fireEvent.press(
      await view.findByTestId(EventMarketListTestIds.layoutTab('player_props')),
    );

    expect(named(trackEvent, MetaMetricsEvents.PREDICT_ASSET_VIEWED)).toEqual([
      expect.objectContaining({
        trade_type: 'Predict',
        implementation_type: 'native',
        venue: 'kalshi',
        predict_implementation: 'next',
        account_readiness: expect.any(String),
        event_id: eventId,
        event_title: event.title,
        category: event.category,
        open_positions_count: 1,
      }),
    ]);
  });

  it('counts the Event open even when the user leaves before positions load', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const readPositions = jest.fn(async () => {
      await new Promise<void>(() => undefined);
      return { venueId, positions: [] };
    });
    resolveEvent(makePredictNextPlayerPropsEvent(), readPositions);
    const view = renderPredictEventScreen(routeParams);

    await view.findByTestId(EventMarketListTestIds.layoutTab('player_props'));
    await waitFor(() => expect(readPositions).toHaveBeenCalled());
    view.unmount();

    const assetViews = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_ASSET_VIEWED,
    );
    expect(assetViews).toEqual([
      expect.objectContaining({ event_id: eventId }),
    ]);
    expect(assetViews[0]).not.toHaveProperty('open_positions_count');
  });

  it('counts the Event open without a position count when offline', async () => {
    netInfoMock.__setMockNetInfo({ type: 'none', isInternetReachable: false });
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const readPositions = jest.fn(async () => ({ venueId, positions: [] }));
    resolveEvent(makePredictNextPlayerPropsEvent(), readPositions);

    const view = renderPredictEventScreen(routeParams);
    await view.findByTestId(EventMarketListTestIds.layoutTab('player_props'));

    const assetViews = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_ASSET_VIEWED,
    );
    expect(assetViews).toEqual([
      expect.objectContaining({ event_id: eventId }),
    ]);
    expect(assetViews[0]).not.toHaveProperty('open_positions_count');
    expect(readPositions).not.toHaveBeenCalled();
  });

  it('still counts the Event open when the positions lookup fails', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const readPositions = jest.fn(async () => {
      throw new Error('Positions unavailable');
    });
    resolveEvent(makePredictNextPlayerPropsEvent(), readPositions);

    const view = renderPredictEventScreen(routeParams);
    await view.findByTestId(EventMarketListTestIds.layoutTab('player_props'));
    await waitFor(() => expect(readPositions).toHaveBeenCalled());

    const assetViews = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_ASSET_VIEWED,
    );
    expect(assetViews).toEqual([
      expect.objectContaining({ event_id: eventId }),
    ]);
    expect(assetViews[0]).not.toHaveProperty('open_positions_count');
  });

  it('omits the count when the cache still has more positions after five pages', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const event = makePredictNextPlayerPropsEvent();
    const queryClient = createComponentViewQueryClient();
    const key = portfolioQueries.getPositions(
      venueId,
      EVENT_POSITIONS_PAGE_PARAMS,
    ).queryKey;
    queryClient.setQueryData<InfiniteData<PredictPositionsPage>>(key, {
      pages: Array.from({ length: 5 }, (_, index) => ({
        venueId,
        positions: [makePredictNextPosition({ marketId: event.markets[0].id })],
        nextCursor: `page-${index + 2}`,
      })),
      pageParams: [undefined, 'page-2', 'page-3', 'page-4', 'page-5'],
    });
    resolveEvent(event);

    const view = renderPredictEventScreen(routeParams, { queryClient });
    await view.findByTestId(EventMarketListTestIds.layoutTab('player_props'));

    const assetViews = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_ASSET_VIEWED,
    );
    expect(assetViews).toEqual([
      expect.objectContaining({ event_id: eventId }),
    ]);
    expect(assetViews[0]).not.toHaveProperty('open_positions_count');
  });

  it('reports the first tab on an Event whose tab bar is hidden', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    // One layout tab: the screen hides the bar and still reports its tab.
    resolveEvent(makePredictNextLaidOutStandardEvent());
    const view = renderPredictEventScreen(routeParams);

    await view.findByTestId(EventMarketLayoutSectionTestIds.section('markets'));

    expect(
      view.queryByTestId(EventMarketListTestIds.TABS),
    ).not.toBeOnTheScreen();
    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_VIEWED)).toEqual(
        [
          expect.objectContaining({
            event_id: eventId,
            event_layout: 'standard',
            event_tab_id: 'outcomes',
            view_state: 'content',
          }),
        ],
      ),
    );
  });

  it('does not report the Event again when a live quote redraws it', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const event = makePredictNextPlayerPropsEvent();
    resolveEvent(event);
    const view = renderPredictEventScreen(routeParams);
    await view.findByTestId(EventMarketListTestIds.layoutTab('player_props'));
    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_VIEWED),
      ).toHaveLength(1),
    );
    const [market] = event.markets;
    const [yes, no] = market.outcomes;

    await act(async () => {
      publishPredictNextQuoteUpdate({
        venueId,
        marketId: market.id,
        outcomes: [
          { id: yes.id, side: yes.side, askPrice: '0.42' as PredictDecimal },
          { id: no.id, side: no.side, askPrice: '0.58' as PredictDecimal },
        ],
        updatedAt: '2026-12-07T12:00:00Z' as PredictTimestamp,
      });
    });

    expect(
      named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_VIEWED),
    ).toHaveLength(1);
  });

  it('reports the taps on the Event screen with the Event they are about', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    resolveEvent({
      ...makePredictNextPlayerPropsEvent(),
      rules: 'Resolves on the official result.',
    });
    const view = renderPredictEventScreen(routeParams);
    const moneyline = await view.findByTestId(
      EventMarketLayoutSectionTestIds.section('moneyline'),
    );

    fireEvent.press(
      within(moneyline).getByTestId(
        EventMarketPeriodChipsTestIds.CHIP('first_half'),
      ),
    );
    fireEvent.press(
      within(moneyline).getByTestId(EventMarketSectionTestIds.HEADER),
    );
    fireEvent.press(
      view.getByTestId(PredictEventScreenTestIds.EVENT_RULES_BUTTON),
    );

    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_INTERACTED),
      ).toEqual([
        expect.objectContaining({
          event_id: eventId,
          interaction_type: 'period_changed',
          event_section_id: 'moneyline',
          interaction_value: 'first_half',
        }),
        expect.objectContaining({
          interaction_type: 'section_collapsed',
          event_section_id: 'moneyline',
        }),
        expect.objectContaining({
          interaction_type: 'rules_opened',
          rules_scope: 'event',
        }),
      ]),
    );
  });

  it('reports the error state of an Event that cannot load', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    mockPredictNextMessenger(async () => Promise.reject(new Error('down')));
    const view = renderPredictEventScreen(routeParams);

    await view.findByTestId(PredictEventScreenTestIds.ERROR);
    await act(async () => undefined);

    expect(named(trackEvent, MetaMetricsEvents.PREDICT_EVENT_VIEWED)).toEqual([
      expect.objectContaining({ event_id: eventId, view_state: 'error' }),
    ]);
  });
});
