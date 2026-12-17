import '../../../../../../tests/component-view/mocks';
import NetInfo from '@react-native-community/netinfo';
import { focusManager } from '@tanstack/react-query';
import { getTotalMemorySync } from 'react-native-device-info';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { createComponentViewQueryClient } from '../../../../../../tests/component-view/render';
import { renderPredictFeedScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  PREDICT_NEXT_FEED_IDS,
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  expectPredictNextGameCard,
  feedScreenTabLabels,
  makePredictNextMultiMarketEvent,
  mockPredictNextMessenger,
  publishPredictNextGameLiveUpdate,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import {
  act,
  fireEvent,
  userEvent,
  waitFor,
  within,
} from '@testing-library/react-native';
import { lightTheme } from '@metamask/design-tokens';
import {
  type PredictDecimal,
  type PredictEntityId,
  type PredictEvent,
  type PredictFeedId,
  type PredictMarket,
  type PredictOutcome,
  type PredictTimestamp,
} from '../../types';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import { EventCardTestIds } from '../../events/cards';
import {
  NCAA_FEED_SCREEN_ID,
  NFL_FEED_SCREEN_ID,
  POLITICS_FEED_SCREEN_ID,
  SPORTS_FEED_SCREEN_ID,
} from '../../navigation/feedScreens';
import { marketDataQueries } from '../../queries/marketDataQueries';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { PredictHomeTestIds } from '../PredictHome/PredictHome.testIds';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { PredictFeedScreenTestIds } from './PredictFeedScreen.testIds';
import { FEED_RENDER_BATCH } from './PredictFeedScreen';
import { fullGameMoneylineMetadata } from '../../contracts/v1/fixtures/fullGameMoneyline';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';

const makeOutcome = (
  id: string,
  side: 'yes' | 'no',
  gameSelection?: 'away' | 'home',
): PredictOutcome => ({
  id: id as PredictEntityId,
  side,
  label: side === 'yes' ? 'Yes' : 'No',
  askPrice: (side === 'yes' ? '0.42' : '0.58') as PredictDecimal,
  ...(gameSelection ? { gameSelection } : {}),
});

const makeMarket = (id: string, question: string): PredictMarket => ({
  id: id as PredictEntityId,
  question,
  status: 'active',
  outcomes: [makeOutcome(`${id}-yes`, 'yes'), makeOutcome(`${id}-no`, 'no')],
});

const makeEvent = (id: string, title: string): PredictEvent => ({
  venueId: KALSHI_VENUE_ID,
  id: id as PredictEntityId,
  title,
  category: 'Sports',
  volume: '1500000',
  markets: [makeMarket(`${id}-market`, title)],
});

const makeGameMarket = (
  id: string,
  question: string,
  selection: 'away' | 'home',
): PredictMarket => ({
  id: id as PredictEntityId,
  question,
  status: 'active',
  ...fullGameMoneylineMetadata(),
  outcomes: [
    makeOutcome(`${id}-yes`, 'yes', selection),
    makeOutcome(`${id}-no`, 'no'),
  ],
});

const makeGameEvent = (id: string): PredictEvent => ({
  ...makeEvent(id, 'Packers vs Steelers'),
  sports: {
    sport: {
      id: 'american-football' as PredictEntityId,
      label: 'American football',
    },
    game: {
      status: 'in_progress',
      awayTeam: { name: 'Packers', abbreviation: 'GB' },
      homeTeam: { name: 'Steelers', abbreviation: 'PIT' },
      score: { away: '17', home: '21' },
      period: 'Q4',
      clock: '12:22',
      observedAt: '2026-08-19T12:00:00Z' as PredictTimestamp,
    },
  },
  markets: [
    makeGameMarket(`${id}-away`, 'Away team', 'away'),
    makeGameMarket(`${id}-home`, 'Home team', 'home'),
  ],
});

interface FeedPage {
  events: readonly PredictEvent[];
  nextCursor?: string;
}

type FeedResponseValue = readonly PredictEvent[] | FeedPage | Error;
type FeedResponse =
  | FeedResponseValue
  | Promise<FeedResponseValue>
  | ((cursor?: string) => FeedResponseValue);

const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const {
  nflGames: NFL_GAMES_FEED_ID,
  nflProps: NFL_WIN_TOTALS_FEED_ID,
  ncaaGames: NCAA_GAMES_FEED_ID,
  ncaaProps: NCAA_WIN_TOTALS_FEED_ID,
} = PREDICT_NEXT_FEED_IDS;

const getFeedCalls = () =>
  messengerCall.mock.calls.filter(
    ([action]) => action === 'PredictMarketDataService:getFeed',
  );

const configureFeeds = (feeds: Partial<Record<string, FeedResponse>> = {}) => {
  mockPredictNextMessenger(
    (
      action: string,
      venueId: string,
      feedId: PredictFeedId,
      _params: unknown,
      cursor?: string,
    ): Promise<unknown> => {
      if (action !== 'PredictMarketDataService:getFeed') {
        return Promise.resolve(undefined);
      }

      const configured = feeds[feedId] ?? [];
      const result =
        typeof configured === 'function' ? configured(cursor) : configured;
      return Promise.resolve(result).then((value) => {
        if (value instanceof Error) {
          throw value;
        }
        const page = Array.isArray(value) ? { events: value } : value;
        return { venueId, id: feedId, title: feedId, ...page };
      });
    },
  );
};

const makePoliticsEvent = (id: string, title: string): PredictEvent => ({
  ...makeEvent(id, title),
  category: 'Politics',
});

const gameEvent = makeGameEvent('game-1');
const secondGameEvent = makeGameEvent('game-2');
const propsEvent = makeEvent('props-1', 'NFL Win Total');

/** Feed cards ask the live-data service for card-visible Markets only. */
const CARD_SCOPE = { marketScope: 'card' };

const liveDataCalls = () =>
  messengerCall.mock.calls.filter(([action]: [string]) =>
    action.startsWith('PredictLiveDataService:'),
  );

const renderFeedScrolledToSecondPage = async () => {
  configureFeeds({
    [NFL_GAMES_FEED_ID]: (cursor?: string) =>
      cursor
        ? { events: [secondGameEvent] }
        : { events: [gameEvent], nextCursor: 'page-2' },
  });
  const view = renderPredictFeedScreen({
    venueId: KALSHI_VENUE_ID,
    feedScreenId: NFL_FEED_SCREEN_ID,
  });
  await view.findByTestId(
    PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
  );

  await act(async () => {
    fireEvent(view.getByTestId(PredictFeedScreenTestIds.LIST), 'onEndReached');
  });
  await view.findByTestId(
    PredictHomeTestIds.event(KALSHI_VENUE_ID, secondGameEvent.id),
  );

  await act(async () => {
    fireEvent(
      view.getByTestId(PredictFeedScreenTestIds.LIST),
      'onViewableItemsChanged',
      { viewableItems: [{ item: secondGameEvent }] },
    );
  });

  return view;
};

describe('Politics Feed Screen', () => {
  const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
  const {
    politicsTrump: TRUMP_FEED_ID,
    politicsCongress: CONGRESS_FEED_ID,
    politicsIran: IRAN_FEED_ID,
  } = PREDICT_NEXT_FEED_IDS;
  const trumpEvent = makePoliticsEvent('trump-1', 'Trump approval above 45%?');
  const congressEvent = makePoliticsEvent('congress-1', 'Budget passes?');
  const iranEvent = makePoliticsEvent('iran-1', 'Ceasefire holds?');

  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictNextCatalog();
    configureFeeds({
      [TRUMP_FEED_ID]: [trumpEvent],
      [CONGRESS_FEED_ID]: [congressEvent],
      [IRAN_FEED_ID]: [iranEvent],
    });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
    jest.mocked(getTotalMemorySync).mockReturnValue(6 * 1024 ** 3);
    act(() => focusManager.setFocused(undefined));
  });

  it('shows the Trump, Congress and Iran tabs in order with Trump selected', async () => {
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, trumpEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      feedScreenTabLabels(view.getByTestId(PredictFeedScreenTestIds.VIEW)),
    ).toEqual(['Trump', 'Congress', 'Iran']);
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('trump')).props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
      TRUMP_FEED_ID,
    ]);
  });

  it.each([
    { tabId: 'congress', feedId: CONGRESS_FEED_ID, event: congressEvent },
    { tabId: 'iran', feedId: IRAN_FEED_ID, event: iranEvent },
  ])(
    'lists the topic Events when that tab is selected',
    async ({ tabId, feedId, event }) => {
      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: POLITICS_FEED_SCREEN_ID,
      });
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, trumpEvent.id),
      );
      const selectedTab = {
        minHeight: 40,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: lightTheme.colors.border.muted,
        backgroundColor: lightTheme.colors.icon.default,
      };
      const unselectedTab = {
        ...selectedTab,
        backgroundColor: lightTheme.colors.background.elevated1,
      };
      await waitFor(() =>
        expect(
          view.getByTestId(PredictFeedScreenTestIds.tab('trump')),
        ).toHaveStyle(selectedTab),
      );
      expect(view.getByTestId(PredictFeedScreenTestIds.tab(tabId))).toHaveStyle(
        unselectedTab,
      );

      fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab(tabId)));

      await waitFor(() =>
        expect(
          view.getByTestId(PredictFeedScreenTestIds.tab(tabId)),
        ).toHaveStyle(selectedTab),
      );
      expect(
        view.getByTestId(PredictFeedScreenTestIds.tab('trump')),
      ).toHaveStyle(unselectedTab);
      expect(
        await view.findByTestId(
          PredictHomeTestIds.event(KALSHI_VENUE_ID, event.id),
        ),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(
          PredictHomeTestIds.event(KALSHI_VENUE_ID, trumpEvent.id),
        ),
      ).not.toBeOnTheScreen();
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        KALSHI_VENUE_ID,
        feedId,
        { limit: 20 },
      );
    },
  );

  const renderPoliticsFeed = () =>
    renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

  const waitForCongressPrefetch = async (): Promise<void> => {
    // Prefetch is serial, so starting Iran means Congress has settled.
    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
        TRUMP_FEED_ID,
        CONGRESS_FEED_ID,
        IRAN_FEED_ID,
      ]),
    );
  };

  it('waits for network classification before prefetching category tabs', async () => {
    netInfoMock.__setMockNetInfo({
      type: 'unknown',
      isInternetReachable: null,
    });
    const view = renderPoliticsFeed();
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, trumpEvent.id),
    );
    expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
      TRUMP_FEED_ID,
    ]);

    act(() => {
      netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    });

    await waitForCongressPrefetch();
  });

  it('switches to a prefetched category tab without showing a skeleton', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const view = renderPoliticsFeed();
    await waitForCongressPrefetch();

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('congress')));

    expect(
      view.queryByTestId(PredictFeedScreenTestIds.LOADING),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, congressEvent.id),
      ),
    ).toBeOnTheScreen();
  });

  it('loads the next page of a prefetched category tab', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const nextEvent = makePoliticsEvent(
      'congress-2',
      'Vote goes to the floor?',
    );
    configureFeeds({
      [TRUMP_FEED_ID]: [trumpEvent],
      [CONGRESS_FEED_ID]: (cursor) =>
        cursor
          ? [nextEvent]
          : { events: [congressEvent], nextCursor: 'page-2' },
      [IRAN_FEED_ID]: [iranEvent],
    });
    const view = renderPoliticsFeed();
    await waitForCongressPrefetch();
    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('congress')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, congressEvent.id),
    );

    fireEvent(view.getByTestId(PredictFeedScreenTestIds.LIST), 'onEndReached');

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, nextEvent.id),
    );
    expect(getFeedCalls()).toContainEqual([
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      CONGRESS_FEED_ID,
      { limit: 20 },
      'page-2',
    ]);
  });

  it('joins a pending sibling prefetch when opening that tab', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    let resolveCongress: (value: FeedResponseValue) => void = () => undefined;
    const pendingCongress = new Promise<FeedResponseValue>((resolve) => {
      resolveCongress = resolve;
    });
    configureFeeds({
      [TRUMP_FEED_ID]: [trumpEvent],
      [CONGRESS_FEED_ID]: pendingCongress,
      [IRAN_FEED_ID]: [iranEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });
    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
        TRUMP_FEED_ID,
        CONGRESS_FEED_ID,
      ]),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('congress')));

    expect(
      view.getByTestId(PredictFeedScreenTestIds.LOADING),
    ).toBeOnTheScreen();
    expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
      TRUMP_FEED_ID,
      CONGRESS_FEED_ID,
    ]);
    await act(async () => resolveCongress([congressEvent]));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, congressEvent.id),
    );
    expect(
      getFeedCalls().filter(([, , id]) => id === CONGRESS_FEED_ID),
    ).toHaveLength(1);
  });

  it('resumes prefetching category tabs when the app returns to the foreground', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    let resolveCongress: (value: FeedResponseValue) => void = () => undefined;
    const pendingCongress = new Promise<FeedResponseValue>((resolve) => {
      resolveCongress = resolve;
    });
    configureFeeds({
      [TRUMP_FEED_ID]: [trumpEvent],
      [CONGRESS_FEED_ID]: pendingCongress,
      [IRAN_FEED_ID]: [iranEvent],
    });
    renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });
    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toContain(
        CONGRESS_FEED_ID,
      ),
    );

    act(() => focusManager.setFocused(false));
    await act(async () => resolveCongress([congressEvent]));
    expect(getFeedCalls().map(([, , feedId]) => feedId)).not.toContain(
      IRAN_FEED_ID,
    );
    act(() => focusManager.setFocused(true));

    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toContain(
        IRAN_FEED_ID,
      ),
    );
  });

  it.each([
    ['offline', 6, { type: 'none', isInternetReachable: false }],
    [
      'slow cellular',
      6,
      {
        type: 'cellular',
        isInternetReachable: true,
        details: { cellularGeneration: '3g' },
      },
    ],
    ['Wi-Fi on low RAM', 2, { type: 'wifi', isInternetReachable: true }],
    ['VPN on low RAM', 2, { type: 'vpn', isInternetReachable: true }],
  ] as const)(
    'skips background prefetch on %s',
    async (_label, ramGiB, netInfo) => {
      jest.mocked(getTotalMemorySync).mockReturnValue(ramGiB * 1024 ** 3);
      netInfoMock.__setMockNetInfo(netInfo);

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: POLITICS_FEED_SCREEN_ID,
      });
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, trumpEvent.id),
      );

      expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
        TRUMP_FEED_ID,
      ]);
    },
  );

  it('skips a failed prefetch on tab switches but loads it when selected', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const congress = jest
      .fn()
      .mockReturnValueOnce(new Error('Feed unavailable'))
      .mockReturnValue([congressEvent]);
    configureFeeds({
      [TRUMP_FEED_ID]: [trumpEvent],
      [CONGRESS_FEED_ID]: congress,
      [IRAN_FEED_ID]: [iranEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });
    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toContain(
        IRAN_FEED_ID,
      ),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('iran')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, iranEvent.id),
    );
    expect(congress).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('congress')));

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, congressEvent.id),
    );
    expect(congress).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['title', PredictHomeTestIds.eventContent(KALSHI_VENUE_ID, trumpEvent.id)],
    [
      'outcome label',
      EventCardTestIds.outcomeContent(
        PredictHomeTestIds.outcome(trumpEvent.id, 'yes'),
      ),
    ],
  ])('opens the Event screen from a Politics card %s', async (_, testId) => {
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

    await userEvent.setup().press(await view.findByTestId(testId));

    await waitFor(() => {
      expect(
        view.getByTestId(PredictEventScreenTestIds.VIEW),
      ).toBeOnTheScreen();
    });
  });

  it('omits the Trump tab when the Venue lacks its Feed key', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      feeds: {
        'politics-congress':
          KALSHI_STATIC_VENUE_CATALOG.feeds['politics-congress'],
        'politics-iran': KALSHI_STATIC_VENUE_CATALOG.feeds['politics-iran'],
      },
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, congressEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictFeedScreenTestIds.tab('trump')),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('congress')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('iran')),
    ).toBeOnTheScreen();
    expect(getFeedCalls().map(([, , feedId]) => feedId)).not.toContain(
      TRUMP_FEED_ID,
    );
  });
});

describe('Feed Screens from the Venue catalog', () => {
  const nbaGameEvent = makeGameEvent('nba-game-1');
  const netInfoMock = NetInfo as unknown as typeof NetInfoMock;

  beforeEach(() => {
    messengerCall.mockReset();
    resetPredictNextCatalog();
    configureFeeds({
      'sports-basketball-nba-games': [nbaGameEvent],
      [NFL_GAMES_FEED_ID]: [gameEvent],
    });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  it('prefetches only Awards and Music in a four-tab Culture category', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    const tabs = [
      { id: 'all', title: 'All', feed: 'culture' },
      { id: 'awards', title: 'Awards', feed: 'culture-awards' },
      { id: 'music', title: 'Music', feed: 'culture-music' },
      { id: 'people', title: 'People', feed: 'culture-people' },
    ];
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      categories: [...KALSHI_STATIC_VENUE_CATALOG.categories, 'culture'],
      feeds: {
        ...KALSHI_STATIC_VENUE_CATALOG.feeds,
        ...Object.fromEntries(tabs.map(({ feed }) => [feed, feed])),
      },
      screens: [
        ...KALSHI_STATIC_VENUE_CATALOG.screens,
        { id: 'culture', title: 'Culture', tabs },
      ],
    });
    let resolveAwards: (value: FeedResponseValue) => void = () => undefined;
    const awards = new Promise<FeedResponseValue>((resolve) => {
      resolveAwards = resolve;
    });
    const allEvent = makeEvent('culture-all-event', 'Culture top');
    const peopleEvent = makeEvent('culture-people-event', 'Culture headline');
    configureFeeds({
      culture: [allEvent],
      'culture-awards': awards,
      'culture-people': [peopleEvent],
    });
    const queryClient = createComponentViewQueryClient();
    const view = renderPredictFeedScreen(
      { venueId: KALSHI_VENUE_ID, feedScreenId: 'culture' },
      { queryClient },
    );
    const requestedFeeds = (): string[] =>
      getFeedCalls().map(([, , feedId]) => feedId);
    await waitFor(() =>
      expect(requestedFeeds()).toEqual(['culture', 'culture-awards']),
    );

    await act(async () => resolveAwards([]));
    const musicKey = marketDataQueries.getFeed(
      KALSHI_VENUE_ID,
      'culture-music' as PredictFeedId,
      { limit: 20 },
    ).queryKey;
    await waitFor(() =>
      expect(queryClient.getQueryState(musicKey)?.status).toBe('success'),
    );

    expect(requestedFeeds()).toEqual([
      'culture',
      'culture-awards',
      'culture-music',
    ]);
    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('people')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, peopleEvent.id),
    );
    expect(requestedFeeds()).toEqual([
      'culture',
      'culture-awards',
      'culture-music',
      'culture-people',
    ]);
  });

  it('shows a screen added only on the server, under its server titles', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      feeds: {
        ...KALSHI_STATIC_VENUE_CATALOG.feeds,
        'nba-games': 'sports-basketball-nba-games',
        'nba-props': 'sports-basketball-nba-props',
      },
      screens: [
        ...KALSHI_STATIC_VENUE_CATALOG.screens,
        {
          id: 'sports-basketball-nba',
          title: 'Basketball',
          subtitle: 'NBA',
          tabs: [
            { id: 'games', title: 'Matchups', feed: 'nba-games' },
            { id: 'props', title: 'Player props', feed: 'nba-props' },
          ],
        },
      ],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'sports-basketball-nba',
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, nbaGameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      within(view.getByTestId(PredictFeedScreenTestIds.HEADER)).getByText(
        'Basketball',
      ),
    ).toBeOnTheScreen();
    expect(view.getByText('NBA')).toBeOnTheScreen();
    expect(
      feedScreenTabLabels(view.getByTestId(PredictFeedScreenTestIds.VIEW)),
    ).toEqual(['Matchups', 'Player props']);
  });

  it('shows a tab added only on the server to a screen the app knows', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      feeds: {
        ...KALSHI_STATIC_VENUE_CATALOG.feeds,
        'nba-games': 'sports-basketball-nba-games',
      },
      screens: KALSHI_STATIC_VENUE_CATALOG.screens.map((screen) =>
        screen.id === SPORTS_FEED_SCREEN_ID
          ? {
              ...screen,
              tabs: [
                ...screen.tabs,
                { id: 'nba', title: 'NBA', feed: 'nba-games' },
              ],
            }
          : screen,
      ),
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: SPORTS_FEED_SCREEN_ID,
      selectedTabId: 'nba',
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, nbaGameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      feedScreenTabLabels(view.getByTestId(PredictFeedScreenTestIds.VIEW)),
    ).toEqual(['NFL', 'NCAAF', 'NBA']);
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('nba')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('shows the unavailable state for a screen the server removed, and reads no Feed', async () => {
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      screens: KALSHI_STATIC_VENUE_CATALOG.screens.filter(
        ({ id }) => id !== POLITICS_FEED_SCREEN_ID,
      ),
    });

    const trackEvent = jest.spyOn(analytics, 'trackEvent');
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.UNAVAILABLE),
    ).toBeOnTheScreen();
    expect(getFeedCalls()).toHaveLength(0);
    const unavailable = trackEvent.mock.calls.filter(
      ([event]) =>
        event.name === MetaMetricsEvents.PREDICT_VENUE_UNAVAILABLE.category,
    );
    expect(unavailable).toHaveLength(1);
    expect(unavailable[0][0].properties).toMatchObject({
      venue: 'kalshi',
      unavailable_reason: 'feed_screen_unavailable',
      attempted_action: 'browse',
    });
    expect(trackEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.PREDICT_BLOCKED.category,
      }),
    );
  });

  it('shows a loading frame under the localized title while the catalog loads', async () => {
    configurePredictNextCatalog('pending');

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: POLITICS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.LOADING),
    ).toBeOnTheScreen();
    expect(
      within(view.getByTestId(PredictFeedScreenTestIds.HEADER)).getByText(
        'Politics',
      ),
    ).toBeOnTheScreen();
  });
});

describe('Sports Feed Screen', () => {
  const ncaaGameEvent = makeGameEvent('ncaa-game-1');

  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictNextCatalog();
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NCAA_GAMES_FEED_ID]: [ncaaGameEvent],
    });
  });

  it('titles the screen Sports and lists the NFL Games Feed first', async () => {
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: SPORTS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      within(view.getByTestId(PredictFeedScreenTestIds.HEADER)).getByText(
        'Sports',
      ),
    ).toBeOnTheScreen();
    expect(
      feedScreenTabLabels(view.getByTestId(PredictFeedScreenTestIds.VIEW)),
    ).toEqual(['NFL', 'NCAAF']);
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('nfl')).props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(
      getFeedCalls().map(([, venueId, feedId]) => [venueId, feedId]),
    ).toEqual([[KALSHI_VENUE_ID, NFL_GAMES_FEED_ID]]);
  });

  it('lists the college football Games Feed on the NCAAF tab', async () => {
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: SPORTS_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('ncaaf')));

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, ncaaGameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      NCAA_GAMES_FEED_ID,
      { limit: 20 },
    );
  });

  it('shows the unavailable state and reads no Feed when the Venue has neither Games Feed', async () => {
    const {
      'nfl-games': _nflGames,
      'college-football-games': _collegeGames,
      ...feeds
    } = KALSHI_STATIC_VENUE_CATALOG.feeds;
    configurePredictNextCatalog({ ...KALSHI_STATIC_VENUE_CATALOG, feeds });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: SPORTS_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.UNAVAILABLE),
    ).toBeOnTheScreen();
    expect(getFeedCalls()).toHaveLength(0);
  });
});

const invalidFeedScreenParams = {
  venueId: KALSHI_VENUE_ID,
  feedScreenId: 'missing-feed-screen',
} as unknown as Parameters<typeof renderPredictFeedScreen>[0];

describe('PredictFeedScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPredictNextCatalog();
    configureFeeds();
  });

  describe('Venue capabilities', () => {
    it('shows cards without a tab bar when the Venue supports only one Feed', async () => {
      configurePredictNextCatalog({
        ...KALSHI_STATIC_VENUE_CATALOG,
        feeds: { 'nfl-props': NFL_WIN_TOTALS_FEED_ID },
      });
      configureFeeds({ [NFL_WIN_TOTALS_FEED_ID]: [gameEvent] });

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: NFL_FEED_SCREEN_ID,
      });

      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      );
      expect(
        view.queryByTestId(PredictFeedScreenTestIds.TABS),
      ).not.toBeOnTheScreen();
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
        NFL_WIN_TOTALS_FEED_ID,
      ]);
    });

    it('shows loading and reads no Feed while capabilities load', async () => {
      configurePredictNextCatalog('pending');

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: NFL_FEED_SCREEN_ID,
      });

      expect(
        await view.findByTestId(PredictFeedScreenTestIds.LOADING),
      ).toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictFeedScreenTestIds.TABS),
      ).not.toBeOnTheScreen();
      expect(getFeedCalls()).toHaveLength(0);
    });

    it('retries a failed capability read and then loads the Feed', async () => {
      configurePredictNextCatalog(new Error('Catalog unavailable'));

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: NFL_FEED_SCREEN_ID,
      });

      expect(
        await view.findByTestId(PredictFeedScreenTestIds.ERROR),
      ).toBeOnTheScreen();
      expect(getFeedCalls()).toHaveLength(0);

      configurePredictNextCatalog(KALSHI_STATIC_VENUE_CATALOG);
      fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.RETRY));

      expect(
        await view.findByTestId(PredictFeedScreenTestIds.tab('games')),
      ).toBeOnTheScreen();
      await waitFor(() => expect(getFeedCalls()).toHaveLength(1));
    });

    it.each([
      ['no supported tab', { ...KALSHI_STATIC_VENUE_CATALOG, feeds: {} }],
      ['a malformed catalog', { venueId: 'kalshi', feeds: [] }],
    ])('shows the unavailable state for %s', async (_name, catalog) => {
      configurePredictNextCatalog(catalog);

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId: NFL_FEED_SCREEN_ID,
      });

      expect(
        await view.findByTestId(PredictFeedScreenTestIds.UNAVAILABLE),
      ).toBeOnTheScreen();
      expect(getFeedCalls()).toHaveLength(0);
    });
  });

  it('shows an unavailable state for an unknown Feed Screen and returns Home', async () => {
    const view = renderPredictFeedScreen(invalidFeedScreenParams);

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.UNAVAILABLE),
    ).toBeOnTheScreen();
    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.BACK));

    await waitFor(() =>
      expect(view.getByTestId(PredictHomeTestIds.HOME)).toBeOnTheScreen(),
    );
  });

  it.each([
    {
      feedScreenId: NFL_FEED_SCREEN_ID,
      feedId: NFL_GAMES_FEED_ID,
      event: gameEvent,
      label: 'NFL',
    },
    {
      feedScreenId: NCAA_FEED_SCREEN_ID,
      feedId: NCAA_GAMES_FEED_ID,
      event: secondGameEvent,
      label: 'NCAAF',
    },
  ] as const)(
    'uses the default Games Feed for $label',
    async ({ feedScreenId, feedId, event }) => {
      configureFeeds({ [feedId]: [event] });

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId,
      });

      expect(
        await view.findByTestId(
          PredictHomeTestIds.event(KALSHI_VENUE_ID, event.id),
        ),
      ).toBeOnTheScreen();
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        KALSHI_VENUE_ID,
        feedId,
        { limit: 20 },
      );
    },
  );

  it.each([
    {
      feedScreenId: NFL_FEED_SCREEN_ID,
      feedId: NFL_WIN_TOTALS_FEED_ID,
      label: 'NFL',
    },
    {
      feedScreenId: NCAA_FEED_SCREEN_ID,
      feedId: NCAA_WIN_TOTALS_FEED_ID,
      label: 'NCAAF',
    },
  ] as const)(
    'uses the Win Totals Feed for the $label Props tab',
    async ({ feedScreenId, feedId }) => {
      configureFeeds({ [feedId]: [propsEvent] });

      const view = renderPredictFeedScreen({
        venueId: KALSHI_VENUE_ID,
        feedScreenId,
        selectedTabId: 'props',
      });

      expect(
        await view.findByTestId(
          PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
        ),
      ).toBeOnTheScreen();
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictMarketDataService:getFeed',
        KALSHI_VENUE_ID,
        feedId,
        { limit: 20 },
      );
    },
  );

  it('switches between Games and Props with independent cached state', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NFL_WIN_TOTALS_FEED_ID]: [propsEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('games')).props
        .accessibilityState,
    ).toEqual({ selected: true });

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('props')));

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).not.toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('props')).props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictMarketDataService:getFeed',
      KALSHI_VENUE_ID,
      NFL_WIN_TOTALS_FEED_ID,
      { limit: 20 },
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('games')));

    expect(
      view.queryByTestId(PredictFeedScreenTestIds.LOADING),
    ).not.toBeOnTheScreen();
    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
    expect(getFeedCalls()).toHaveLength(3);
  });

  it('mounts one batch of cards when returning to a cached tab', async () => {
    const games = Array.from({ length: 12 }, (_, index) =>
      makeGameEvent(`game-batch-${index}`),
    );
    configureFeeds({
      [NFL_GAMES_FEED_ID]: games,
      [NFL_WIN_TOTALS_FEED_ID]: [propsEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    const renderedGameCards = () =>
      games.filter((event) =>
        view.queryByTestId(PredictHomeTestIds.event(KALSHI_VENUE_ID, event.id)),
      ).length;
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, games[0].id),
    );
    expect(renderedGameCards()).toBe(FEED_RENDER_BATCH);

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('props')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
    );
    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('games')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, games[0].id),
    );

    expect(
      view.queryByTestId(PredictFeedScreenTestIds.LOADING),
    ).not.toBeOnTheScreen();
    expect(renderedGameCards()).toBe(FEED_RENDER_BATCH);
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('games')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('opens the Event of a card on the tab switched to', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NFL_WIN_TOTALS_FEED_ID]: [propsEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('props')));
    fireEvent.press(
      await view.findByTestId(
        PredictHomeTestIds.eventContent(KALSHI_VENUE_ID, propsEvent.id),
      ),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.VIEW),
    ).toBeOnTheScreen();
  });

  it('keeps the loaded Feed when the selected tab is pressed again', async () => {
    configureFeeds({ [NFL_GAMES_FEED_ID]: [gameEvent] });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('games')));

    expect(
      view.getByTestId(PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id)),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(PredictFeedScreenTestIds.LOADING),
    ).not.toBeOnTheScreen();
    expect(getFeedCalls()).toHaveLength(1);
  });

  it('shows loading and then renders the loaded Events', async () => {
    let resolveFeed: (value: unknown) => void = () => undefined;
    messengerCall.mockImplementation(
      (action: string): Promise<unknown> =>
        answerPredictNextCatalog(action) ??
        (action === 'PredictMarketDataService:getFeed'
          ? new Promise((resolve) => {
              resolveFeed = resolve;
            })
          : Promise.resolve(undefined)),
    );

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    // Capabilities and the Feed share LOADING. The catalog promise can
    // unmount the capabilities skeleton between findBy and toBeOnTheScreen.
    // Wait until getFeed is in flight, then re-query the Feed loading node.
    await waitFor(() => {
      expect(getFeedCalls()).toHaveLength(1);
      expect(
        view.getByTestId(PredictFeedScreenTestIds.LOADING),
      ).toBeOnTheScreen();
    });

    await act(async () => {
      resolveFeed({
        venueId: KALSHI_VENUE_ID,
        id: NFL_GAMES_FEED_ID,
        title: 'NFL Games',
        events: [gameEvent],
      });
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
  });

  it('retries an initial error and renders the Events after recovery', async () => {
    let shouldFail = true;
    configureFeeds({
      [NFL_GAMES_FEED_ID]: () =>
        shouldFail ? new Error('Feed unavailable') : [gameEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.ERROR),
    ).toBeOnTheScreen();

    shouldFail = false;
    await act(async () => {
      fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.RETRY));
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
  });

  it('renders an empty Props state without affecting the Games tab', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NFL_WIN_TOTALS_FEED_ID]: [],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
      selectedTabId: 'props',
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.EMPTY),
    ).toBeOnTheScreen();
    expect(
      view.queryByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).not.toBeOnTheScreen();

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('games')));

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
      ),
    ).toBeOnTheScreen();
  });

  it('fetches the next page and shows its loading state', async () => {
    let resolveNextPage: (value: unknown) => void = () => undefined;
    messengerCall.mockImplementation(
      (
        action: string,
        venueId: string,
        feedId: PredictFeedId,
        _params: unknown,
        cursor?: string,
      ): Promise<unknown> => {
        const catalogResponse = answerPredictNextCatalog(action);
        if (catalogResponse) {
          return catalogResponse;
        }
        if (action !== 'PredictMarketDataService:getFeed') {
          return Promise.resolve(undefined);
        }
        if (cursor) {
          return new Promise((resolve) => {
            resolveNextPage = resolve;
          });
        }
        return Promise.resolve({
          venueId,
          id: feedId,
          title: 'NFL Games',
          events: [gameEvent],
          nextCursor: 'page-2',
        });
      },
    );

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    await act(async () => {
      fireEvent(
        view.getByTestId(PredictFeedScreenTestIds.LIST),
        'onEndReached',
      );
    });

    expect(
      await view.findByTestId(PredictFeedScreenTestIds.NEXT_PAGE_LOADING),
    ).toBeOnTheScreen();

    await act(async () => {
      resolveNextPage({
        venueId: KALSHI_VENUE_ID,
        id: NFL_GAMES_FEED_ID,
        title: 'NFL Games',
        events: [secondGameEvent],
      });
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, secondGameEvent.id),
      ),
    ).toBeOnTheScreen();
  });

  it('uses the correct card composition for each Event type', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent, propsEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    expect(
      await view.findByTestId(
        PredictHomeTestIds.gameQuote(gameEvent.id, 'away'),
      ),
    ).toBeOnTheScreen();
    const gameCard = view.getByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );
    expectPredictNextGameCard(gameCard, gameEvent.id, {
      away: 'Packers',
      home: 'Steelers',
      awayScore: '17',
      homeScore: '21',
      awayQuote: '42%',
      homeQuote: '42%',
    });

    const propsCard = view.getByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
    );
    expect(within(propsCard).getByText(propsEvent.title)).toBeOnTheScreen();
    expect(
      within(propsCard).getByTestId(
        PredictHomeTestIds.outcome(propsEvent.id, 'yes'),
      ),
    ).toBeOnTheScreen();
    expect(within(propsCard).queryByText('Sports')).not.toBeOnTheScreen();
    expect(within(propsCard).getByText('$1.5M vol.')).toBeOnTheScreen();
  });

  it('shows a binary non-game Event as the default card with Yes and No rows', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [propsEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    const card = await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
    );
    expect(
      within(card).getByTestId(
        PredictHomeTestIds.outcome(propsEvent.id, 'yes'),
      ),
    ).toHaveTextContent('42%');
    expect(
      within(card).getByTestId(PredictHomeTestIds.outcome(propsEvent.id, 'no')),
    ).toHaveTextContent('58%');
    expect(
      within(card).queryByTestId(PredictHomeTestIds.category(propsEvent.id)),
    ).not.toBeOnTheScreen();
  });

  it("shows each Market's image on a multi-Market default card, and no avatar without one", async () => {
    const worldSeries: PredictEvent = {
      ...makePredictNextMultiMarketEvent(),
      imageUrl: 'https://example.com/world-series.png',
    };
    const [dodgers, yankees, field] = worldSeries.markets;
    configureFeeds({ [NFL_GAMES_FEED_ID]: [worldSeries] });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    const card = await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, worldSeries.id),
    );
    const avatar = (marketId: string) =>
      within(card).queryByTestId(
        `${PredictHomeTestIds.marketOutcome(worldSeries.id, marketId)}-avatar`,
        { includeHiddenElements: true },
      );
    const avatarImage = (marketId: string) =>
      within(card).queryByTestId(
        `${PredictHomeTestIds.marketOutcome(worldSeries.id, marketId)}-avatar-image`,
        { includeHiddenElements: true },
      );
    expect(avatarImage(dodgers.id)?.props.source).toBe(dodgers.imageUrl);
    expect(avatarImage(yankees.id)?.props.source).toBe(yankees.imageUrl);
    expect(avatar(field.id)).not.toBeOnTheScreen();
  });

  it('removes a multi-Market row avatar when its image fails to load', async () => {
    const worldSeries: PredictEvent = {
      ...makePredictNextMultiMarketEvent(),
      imageUrl: 'https://example.com/world-series.png',
    };
    const [dodgers, yankees] = worldSeries.markets;
    configureFeeds({ [NFL_GAMES_FEED_ID]: [worldSeries] });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    const card = await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, worldSeries.id),
    );
    const avatar = (marketId: string) =>
      within(card).queryByTestId(
        `${PredictHomeTestIds.marketOutcome(worldSeries.id, marketId)}-avatar`,
        { includeHiddenElements: true },
      );
    const avatarImage = (marketId: string) =>
      within(card).getByTestId(
        `${PredictHomeTestIds.marketOutcome(worldSeries.id, marketId)}-avatar-image`,
        { includeHiddenElements: true },
      );

    fireEvent(avatarImage(dodgers.id), 'error');

    expect(avatar(dodgers.id)).not.toBeOnTheScreen();
    expect(avatarImage(yankees.id).props.source).toBe(yankees.imageUrl);
  });

  it('renders no avatar on a multi-Market row when neither the Market nor the Event has an image', async () => {
    const worldSeries = makePredictNextMultiMarketEvent();
    const [dodgers, , field] = worldSeries.markets;
    configureFeeds({ [NFL_GAMES_FEED_ID]: [worldSeries] });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    const card = await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, worldSeries.id),
    );
    const avatar = (marketId: string) =>
      within(card).queryByTestId(
        `${PredictHomeTestIds.marketOutcome(worldSeries.id, marketId)}-avatar`,
        { includeHiddenElements: true },
      );
    expect(avatar(dodgers.id)).toBeOnTheScreen();
    expect(avatar(field.id)).not.toBeOnTheScreen();
    expect(
      within(card).getByTestId(
        PredictHomeTestIds.marketOutcome(worldSeries.id, field.id),
      ),
    ).toBeOnTheScreen();
  });

  it('opens the Order flow from a tradeable Outcome row', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [propsEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    fireEvent.press(
      await view.findByTestId(PredictHomeTestIds.outcome(propsEvent.id, 'yes')),
    );

    expect(
      await view.findByTestId(PredictOrderFlowTestIds.SHEET),
    ).toBeOnTheScreen();
  });

  it('keeps a quote-less Outcome row unpressable', async () => {
    const [yesOutcome, noOutcome] = propsEvent.markets[0].outcomes;
    const quoteLessEvent: PredictEvent = {
      ...propsEvent,
      markets: [
        {
          ...propsEvent.markets[0],
          outcomes: [
            { ...yesOutcome, askPrice: undefined },
            { ...noOutcome, askPrice: undefined },
          ],
        },
      ],
    };
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [quoteLessEvent],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });

    // The row stays visible (a missing Ask Price is not a zero price) but
    // cannot start the Order flow.
    const row = await view.findByTestId(
      PredictHomeTestIds.outcome(quoteLessEvent.id, 'yes'),
    );
    expect(row).toBeDisabled();
    fireEvent.press(row);
    expect(
      view.queryByTestId(PredictOrderFlowTestIds.SHEET),
    ).not.toBeOnTheScreen();
  });

  it('applies live Game updates to a Feed card', async () => {
    configureFeeds({ [NFL_GAMES_FEED_ID]: [gameEvent] });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    act(() => {
      publishPredictNextGameLiveUpdate({
        venueId: KALSHI_VENUE_ID,
        eventId: gameEvent.id,
        type: 'football_game',
        status: 'in_progress',
        score: { away: '28', home: '24' },
        period: 'Q4',
        clock: '01:12',
        observedAt: '2026-09-11T03:00:00.000Z' as PredictTimestamp,
      });
    });

    const card = within(
      view.getByTestId(PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id)),
    );
    expect(card.getByText('28')).toBeOnTheScreen();
    expect(card.getByText('24')).toBeOnTheScreen();
    expect(card.getByText('Q4 01:12')).toBeOnTheScreen();
  });

  it('watches only the Events on the active tab', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NFL_WIN_TOTALS_FEED_ID]: [propsEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [gameEvent.id],
      CARD_SCOPE,
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('props')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
    );

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:unwatchEvents',
      KALSHI_VENUE_ID,
      [gameEvent.id],
      CARD_SCOPE,
    );
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [propsEvent.id],
      CARD_SCOPE,
    );
  });

  it('keeps watching the new tab after a delayed viewability update from the previous tab', async () => {
    configureFeeds({
      [NFL_GAMES_FEED_ID]: [gameEvent],
      [NFL_WIN_TOTALS_FEED_ID]: [propsEvent],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('props')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, propsEvent.id),
    );
    await act(async () => {
      fireEvent(
        view.getByTestId(PredictFeedScreenTestIds.LIST),
        'onViewableItemsChanged',
        { viewableItems: [{ item: propsEvent }] },
      );
    });

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('games')));
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );
    messengerCall.mockClear();
    await act(async () => {
      fireEvent(
        view.getByTestId(PredictFeedScreenTestIds.LIST),
        'onViewableItemsChanged',
        { viewableItems: [{ item: propsEvent }] },
      );
    });

    expect(liveDataCalls()).toEqual([]);
    expect(messengerCall).not.toHaveBeenCalledWith(
      'PredictLiveDataService:unwatchEvents',
      KALSHI_VENUE_ID,
      [gameEvent.id],
      CARD_SCOPE,
    );
  });

  it('watches only the visible Feed Events after pagination', async () => {
    await renderFeedScrolledToSecondPage();

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:unwatchEvents',
      KALSHI_VENUE_ID,
      [gameEvent.id],
      CARD_SCOPE,
    );
    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:watchEvents',
      KALSHI_VENUE_ID,
      [secondGameEvent.id],
      CARD_SCOPE,
    );
  });

  it('releases every Feed watch while an Event Screen is on top and rewatches on return', async () => {
    configureFeeds({ [NFL_GAMES_FEED_ID]: [gameEvent] });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: NFL_FEED_SCREEN_ID,
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id),
    );
    messengerCall.mockClear();

    fireEvent.press(
      view.getByTestId(PredictHomeTestIds.event(KALSHI_VENUE_ID, gameEvent.id)),
    );
    await view.findByTestId(PredictEventScreenTestIds.VIEW);

    expect(messengerCall).toHaveBeenCalledWith(
      'PredictLiveDataService:unwatchEvents',
      KALSHI_VENUE_ID,
      [gameEvent.id],
      CARD_SCOPE,
    );

    messengerCall.mockClear();
    fireEvent.press(view.getByTestId(PredictEventScreenTestIds.BACK));
    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictLiveDataService:watchEvents',
        KALSHI_VENUE_ID,
        [gameEvent.id],
        CARD_SCOPE,
      ),
    );
  });

  it('keeps watching the last measured Events when a scroll reports nothing viewable', async () => {
    const view = await renderFeedScrolledToSecondPage();
    messengerCall.mockClear();

    await act(async () => {
      fireEvent(
        view.getByTestId(PredictFeedScreenTestIds.LIST),
        'onViewableItemsChanged',
        { viewableItems: [] },
      );
    });

    expect(liveDataCalls()).toEqual([]);
  });
});

describe('Empty initial tab fallback', () => {
  const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
  const soccerTabs = [
    { id: 'champions-league', title: 'Champions League', feed: 'soccer-ucl' },
    { id: 'premier-league', title: 'Premier League', feed: 'soccer-epl' },
    { id: 'la-liga', title: 'La Liga', feed: 'soccer-laliga' },
  ];
  const configureSoccerCatalog = () =>
    configurePredictNextCatalog({
      ...KALSHI_STATIC_VENUE_CATALOG,
      categories: [...KALSHI_STATIC_VENUE_CATALOG.categories, 'soccer'],
      feeds: {
        ...KALSHI_STATIC_VENUE_CATALOG.feeds,
        soccer: 'soccer-ucl',
        'soccer-ucl': 'soccer-ucl',
        'soccer-epl': 'soccer-epl',
        'soccer-laliga': 'soccer-laliga',
      },
      screens: [
        ...KALSHI_STATIC_VENUE_CATALOG.screens,
        { id: 'soccer', title: 'Soccer', tabs: soccerTabs },
      ],
    });

  beforeEach(() => {
    messengerCall.mockReset();
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    configureSoccerCatalog();
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  it('defaults to the first league tab with events when the opening tab is empty', async () => {
    const laLigaMatch = makeEvent('sevilla-santander', 'Sevilla vs Santander');
    configureFeeds({
      'soccer-ucl': [],
      'soccer-epl': [],
      'soccer-laliga': [laLigaMatch],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'soccer',
      selectedTabId: 'champions-league',
      categoryFeedId: 'soccer',
    });

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
    );
    expect(
      view.getByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('la-liga')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('stays on the empty opening tab when the user returns to it after fallback', async () => {
    const laLigaMatch = makeEvent('sevilla-santander', 'Sevilla vs Santander');
    configureFeeds({
      'soccer-ucl': [],
      'soccer-epl': [],
      'soccer-laliga': [laLigaMatch],
    });
    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'soccer',
      selectedTabId: 'champions-league',
      categoryFeedId: 'soccer',
    });
    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
    );

    fireEvent.press(
      view.getByTestId(PredictFeedScreenTestIds.tab('champions-league')),
    );
    await view.findByTestId(PredictFeedScreenTestIds.EMPTY);
    expect(view.getByTestId(PredictFeedScreenTestIds.EMPTY)).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('champions-league')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('stays on the opening tab when its refresh replaces an empty cached page with events', async () => {
    let resolveUcl: (value: FeedResponseValue) => void = () => undefined;
    const pendingUcl = new Promise<FeedResponseValue>((resolve) => {
      resolveUcl = resolve;
    });
    const uclMatch = makeEvent('real-bayern', 'Real Madrid vs Bayern');
    const eplMatch = makeEvent('arsenal-chelsea', 'Arsenal vs Chelsea');
    configureFeeds({
      'soccer-ucl': pendingUcl,
      'soccer-epl': [eplMatch],
      'soccer-laliga': [],
    });
    const queryClient = createComponentViewQueryClient();
    const uclKey = marketDataQueries.getFeed(
      KALSHI_VENUE_ID,
      'soccer-ucl' as PredictFeedId,
      { limit: 20 },
    ).queryKey;
    // A stale, empty first page from an earlier visit.
    queryClient.setQueryData(
      uclKey,
      {
        pages: [
          {
            venueId: KALSHI_VENUE_ID,
            id: 'soccer-ucl',
            title: 'soccer-ucl',
            events: [],
          },
        ],
        pageParams: [undefined],
      },
      { updatedAt: 0 },
    );
    const view = renderPredictFeedScreen(
      {
        venueId: KALSHI_VENUE_ID,
        feedScreenId: 'soccer',
        selectedTabId: 'champions-league',
        categoryFeedId: 'soccer',
      },
      { queryClient },
    );
    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toContain(
        'soccer-ucl',
      ),
    );

    await act(async () => resolveUcl([uclMatch]));

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, uclMatch.id),
    );
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('champions-league')).props
        .accessibilityState,
    ).toEqual({ selected: true });
    expect(
      view.queryByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, eplMatch.id),
      ),
    ).not.toBeOnTheScreen();
  });

  it('skips a failing tab during fallback and lands on the next tab with events', async () => {
    const laLigaMatch = makeEvent('barca-sociedad', 'Barcelona vs Sociedad');
    configureFeeds({
      'soccer-ucl': [],
      'soccer-epl': new Error('EPL unavailable'),
      'soccer-laliga': [laLigaMatch],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'soccer',
      categoryFeedId: 'soccer',
    });

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
    );
    expect(
      view.getByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('la-liga')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('stays on the first tab and shows empty when every tab is empty', async () => {
    configureFeeds({
      'soccer-ucl': [],
      'soccer-epl': [],
      'soccer-laliga': [],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'soccer',
      categoryFeedId: 'soccer',
    });

    await view.findByTestId(PredictFeedScreenTestIds.EMPTY);
    expect(view.getByTestId(PredictFeedScreenTestIds.EMPTY)).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('champions-league')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });

  it('cancels fallback probing when the user selects a tab manually', async () => {
    let resolveEpl: (value: FeedResponseValue) => void = () => undefined;
    const pendingEpl = new Promise<FeedResponseValue>((resolve) => {
      resolveEpl = resolve;
    });
    const eplMatch = makeEvent('arsenal-chelsea', 'Arsenal vs Chelsea');
    const laLigaMatch = makeEvent('valencia-espanyol', 'Valencia vs Espanyol');
    configureFeeds({
      'soccer-ucl': [],
      'soccer-epl': pendingEpl,
      'soccer-laliga': [laLigaMatch],
    });

    const view = renderPredictFeedScreen({
      venueId: KALSHI_VENUE_ID,
      feedScreenId: 'soccer',
      categoryFeedId: 'soccer',
    });

    await waitFor(() =>
      expect(getFeedCalls().map(([, , feedId]) => feedId)).toEqual([
        'soccer-ucl',
        'soccer-epl',
      ]),
    );

    fireEvent.press(view.getByTestId(PredictFeedScreenTestIds.tab('la-liga')));
    await act(async () => resolveEpl([eplMatch]));

    await view.findByTestId(
      PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
    );
    expect(
      view.getByTestId(
        PredictHomeTestIds.event(KALSHI_VENUE_ID, laLigaMatch.id),
      ),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictFeedScreenTestIds.tab('la-liga')).props
        .accessibilityState,
    ).toEqual({ selected: true });
  });
});
