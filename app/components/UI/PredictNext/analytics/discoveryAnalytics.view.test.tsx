import '../../../../../tests/component-view/mocks';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import { configurePredictNextFeeds } from '../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictRoot } from '../../../../../tests/component-view/renderers/predictNext';
import { MetaMetricsEvents } from '../../../../core/Analytics';
import { analytics } from '../../../../util/analytics/analytics';
import type { PredictConfig } from '../config/predictConfig';
import { POLITICS_FEED_SCREEN_ID } from '../navigation/feedScreens';
import { PredictEventScreenTestIds } from '../views/PredictEvent/PredictEventScreen.testIds';
import { PredictFeedScreenTestIds } from '../views/PredictFeedScreen/PredictFeedScreen.testIds';
import { PredictHomeTestIds } from '../views/PredictHome/PredictHome.testIds';
import { PredictSearchScreenTestIds } from '../views/PredictSearch/PredictSearchScreen.testIds';
import { resetPredictSessionForTesting } from './predictSession';

const KALSHI_ONLY: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: true },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: false },
};

const KALSHI_SESSION = {
  sessionDefault: { venue: 'kalshi', source: 'geolocation' },
} as const;

interface Sent {
  name: string;
  properties: Record<string, unknown>;
}

const sentEvents = (trackEvent: jest.SpyInstance): Sent[] =>
  trackEvent.mock.calls.map(([event]) => event as Sent);

const named = (trackEvent: jest.SpyInstance, event: { category: string }) =>
  sentEvents(trackEvent).filter(({ name }) => name === event.category);

const renderKalshiPredict = ({
  readyKalshi = false,
}: { readyKalshi?: boolean } = {}): ReturnType<typeof renderPredictRoot> =>
  renderPredictRoot({
    predictConfig: KALSHI_ONLY,
    venueState: KALSHI_SESSION,
    readyKalshi,
    entryParams: {
      predictEntry: {
        entryPoint: 'homepage_new_prediction',
        attributionSource: 'organic',
      },
    },
  });

describe('Predict discovery analytics', () => {
  beforeEach(() => {
    resetPredictSessionForTesting();
    configurePredictNextFeeds();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('follows one visit from Home to a Feed, an Event and a share under one predict_session_id', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
      activityType: 'com.apple.UIKit.activity.Message',
    });
    const view = renderKalshiPredict();

    await view.findByTestId(PredictHomeTestIds.HOME);
    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_HOME_VIEWED)).toEqual([
        expect.anything(),
      ]),
    );
    fireEvent.press(
      await view.findByTestId(
        PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
      ),
    );
    await view.findByTestId(PredictFeedScreenTestIds.LIST);
    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_FEED_VIEWED),
      ).toHaveLength(1),
    );
    expect(
      named(trackEvent, MetaMetricsEvents.PREDICT_ASSET_VIEWED),
    ).toHaveLength(0);
    fireEvent.press(
      await view.findByTestId(PredictHomeTestIds.event('kalshi', 'politics-1')),
    );
    fireEvent.press(
      await view.findByTestId(PredictEventScreenTestIds.SHARE_BUTTON),
    );
    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_SHARE)).toHaveLength(
        2,
      ),
    );

    expect(named(trackEvent, MetaMetricsEvents.PREDICT_ASSET_VIEWED)).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({
          event_id: 'politics-1',
          entry_point: 'homepage_new_prediction',
        }),
      }),
    ]);

    // Only the events this visit is about: other Predict features report
    // their own alongside it (account setup, verification), and section
    // impressions depend on dwell time, so their own tests cover those.
    const visitEvents = new Set<string>([
      MetaMetricsEvents.PREDICT_HOME_VIEWED.category,
      MetaMetricsEvents.PREDICT_FEED_INTERACTED.category,
      MetaMetricsEvents.PREDICT_FEED_VIEWED.category,
      MetaMetricsEvents.PREDICT_EVENT_VIEWED.category,
      MetaMetricsEvents.PREDICT_SHARE.category,
    ]);
    const path = sentEvents(trackEvent).filter(
      ({ name, properties }) =>
        visitEvents.has(name) &&
        properties.interaction_type !== 'section_viewed',
    );
    expect(
      path.map(({ name, properties }) => [
        name,
        properties.interaction_type ?? properties.status,
      ]),
    ).toEqual([
      ['Predict Home Viewed', undefined],
      ['Predict Feed Interacted', 'see_all_clicked'],
      ['Predict Feed Viewed', undefined],
      ['Predict Feed Interacted', 'section_item_clicked'],
      ['Predict Event Viewed', undefined],
      ['Predict Share', 'initiated'],
      ['Predict Share', 'succeeded'],
    ]);
    const sessionIds = new Set(
      path.map(({ properties }) => properties.predict_session_id),
    );
    expect(sessionIds.size).toBe(1);
    expect(path.map(({ properties }) => properties.predict_screen)).toEqual([
      'predict_home',
      'predict_home',
      'predict_feed',
      'predict_feed',
      'predict_event',
      'predict_event',
      'predict_event',
    ]);
    path.forEach(({ properties }) =>
      expect(properties).toMatchObject({
        venue: 'kalshi',
        predict_implementation: 'next',
        entry_point: 'homepage_new_prediction',
      }),
    );
    // The Feed the Home header opened, the Event the Feed opened, and the
    // Event shared all name each other.
    const [, seeAll, feedViewed, itemClicked, eventViewed, , shared] = path;
    expect(seeAll.properties).toMatchObject({
      section_id: 'feed-preview-politics',
      section_kind: 'feed-preview',
      feed_screen_id: POLITICS_FEED_SCREEN_ID,
    });
    expect(feedViewed.properties).toMatchObject({
      feed_screen_id: POLITICS_FEED_SCREEN_ID,
      tab_id: 'trump',
      feed_id: 'politics-trump',
      view_state: 'content',
      is_session_start: false,
    });
    expect(itemClicked.properties).toMatchObject({
      feed_screen_id: POLITICS_FEED_SCREEN_ID,
      item_position: 0,
      event_id: 'politics-1',
    });
    expect(eventViewed.properties).toMatchObject({
      event_id: 'politics-1',
      event_layout: 'standard',
      view_state: 'content',
    });
    expect(shared.properties).toMatchObject({
      share_type: 'event',
      event_id: 'politics-1',
      share_channel: 'com.apple.UIKit.activity.Message',
    });
    expect(JSON.stringify(shared.properties)).not.toContain('link.metamask');
  });

  it('marks a visit that starts on Home on Home Viewed, and not again on the Feed it opens', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();
    // Home reports once its sections have settled, which is also what makes it
    // the start of the visit: a Home left before then has not been viewed, and
    // the Feed it opens would be the session start instead.
    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_HOME_VIEWED)).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({ is_session_start: true }),
        }),
      ]),
    );
    fireEvent.press(
      await view.findByTestId(
        PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
      ),
    );
    await view.findByTestId(PredictFeedScreenTestIds.LIST);

    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_FEED_VIEWED).map(
          ({ properties }) => properties.is_session_start,
        ),
      ).toEqual([false]),
    );
  });

  it('reports Home with its sections, balance and positions, and the first view as the start of the visit', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict({ readyKalshi: true });
    await view.findByTestId(PredictHomeTestIds.HOME);

    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_HOME_VIEWED),
      ).toHaveLength(1),
    );

    const [{ properties }] = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_HOME_VIEWED,
    );
    // The fixture's Games all go to Trending, so the Sports row shows
    // nothing and is not listed.
    expect(properties.sections_rendered).toEqual([
      'trending',
      'categories',
      'feed-preview-politics',
    ]);
    expect(properties.is_session_start).toBe(true);
    // Home reports as soon as its sections have settled, and the balance and
    // the Positions read are not part of that: the event carries the state it
    // saw instead of waiting for them.
    expect(['ready', 'loading']).toContain(properties.balance_state);
    if (properties.balance_state === 'ready') {
      expect(properties.balance_usd).toEqual(expect.any(Number));
    }
    // Absent means the Positions read had not settled, never a guess.
    expect(properties.has_open_positions ?? false).toBe(false);
  });

  it('sends one Feed Viewed per opening and per tab change, with the tab change itself', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();
    fireEvent.press(
      await view.findByTestId(
        PredictHomeTestIds.sectionHeader(POLITICS_FEED_SCREEN_ID),
      ),
    );
    await view.findByTestId(PredictFeedScreenTestIds.LIST);

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('congress')));

    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_FEED_VIEWED).map(
          ({ properties }) => properties.tab_id,
        ),
      ).toEqual(['trump', 'congress']),
    );
    expect(
      named(trackEvent, MetaMetricsEvents.PREDICT_FEED_INTERACTED).filter(
        ({ properties }) => properties.interaction_type === 'tab_changed',
      ),
    ).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({
          feed_screen_id: POLITICS_FEED_SCREEN_ID,
          tab_id: 'congress',
          feed_id: 'politics-congress',
        }),
      }),
    ]);
  });

  it('reports each Home section on screen once per visit to Home, after it has stayed in view', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();
    await view.findByTestId(PredictHomeTestIds.HOME);

    await waitFor(
      () =>
        expect(
          named(trackEvent, MetaMetricsEvents.PREDICT_FEED_INTERACTED)
            .filter(
              ({ properties }) =>
                properties.interaction_type === 'section_viewed',
            )
            .map(({ properties }) => String(properties.section_id))
            // In the order each got content and stayed in view.
            .sort(),
        ).toEqual(['categories', 'feed-preview-politics', 'trending']),
      // Each section must stay in view for HOME_SECTION_VIEW_DWELL_MS, and
      // Trending waits for its reads first.
      { timeout: 3000 },
    );
  });

  it('carries the Category chip that opened a Feed onto its Feed Viewed', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();

    fireEvent.press(
      await view.findByTestId(PredictHomeTestIds.categoryChip('politics')),
    );
    await view.findByTestId(PredictFeedScreenTestIds.LIST);

    await waitFor(() =>
      expect(named(trackEvent, MetaMetricsEvents.PREDICT_FEED_VIEWED)).toEqual([
        expect.objectContaining({
          properties: expect.objectContaining({
            feed_screen_id: POLITICS_FEED_SCREEN_ID,
            category_feed_id: 'politics',
          }),
        }),
      ]),
    );
    expect(
      named(trackEvent, MetaMetricsEvents.PREDICT_FEED_INTERACTED).find(
        ({ properties }) => properties.interaction_type === 'category_selected',
      )?.properties,
    ).toMatchObject({
      category_feed_id: 'politics',
      feed_screen_id: POLITICS_FEED_SCREEN_ID,
      item_position: expect.any(Number),
    });
  });

  it('sends no abandoned when the user leaves Search before searching', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();
    fireEvent.press(await view.findByTestId(PredictHomeTestIds.SEARCH));
    await view.findByTestId(PredictSearchScreenTestIds.INPUT);

    fireEvent.press(view.getByTestId(PredictSearchScreenTestIds.CANCEL));
    await view.findByTestId(PredictHomeTestIds.HOME);

    expect(
      named(trackEvent, MetaMetricsEvents.PREDICT_SEARCH_INTERACTED).map(
        ({ properties }) => properties.interaction_type,
      ),
    ).toEqual(['opened']);
  });

  it('never sends search text, only its length', async () => {
    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderKalshiPredict();
    fireEvent.press(await view.findByTestId(PredictHomeTestIds.SEARCH));
    const input = await view.findByTestId(PredictSearchScreenTestIds.INPUT);

    fireEvent.changeText(input, '  John Smith (555) 01 ');
    await waitFor(() =>
      expect(
        named(trackEvent, MetaMetricsEvents.PREDICT_SEARCH_INTERACTED).map(
          ({ properties }) => properties.interaction_type,
        ),
      ).toEqual(['opened', 'queried']),
    );
    fireEvent.press(view.getByTestId(PredictSearchScreenTestIds.CANCEL));

    const search = named(
      trackEvent,
      MetaMetricsEvents.PREDICT_SEARCH_INTERACTED,
    );
    expect(search.map(({ properties }) => properties.interaction_type)).toEqual(
      ['opened', 'queried', 'abandoned'],
    );
    expect(search[1].properties).toMatchObject({
      query_length: 19,
      search_status: expect.any(String),
    });
    expect(JSON.stringify(sentEvents(trackEvent)).toLowerCase()).not.toMatch(
      /john|smith|\(555\)/,
    );
  });
});
