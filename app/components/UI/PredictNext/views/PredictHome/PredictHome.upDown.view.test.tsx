import '../../../../../../tests/component-view/mocks';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  makePredictNextGameEvent,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import { fireEvent, waitFor, within } from '@testing-library/react-native';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { KALSHI_CRYPTO_UP_DOWN_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictTimestamp,
} from '../../types';
import { EventCardUpDownTestIds as CardIds } from '../../events/cards/EventCardUpDown.testIds';
import { PredictEventScreenTestIds } from '../PredictEvent/PredictEventScreen.testIds';
import { PredictHomeTestIds } from './PredictHome.testIds';

const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const { feeds } = KALSHI_CRYPTO_UP_DOWN_CATALOG;
const LIVE_GAMES_FEED_ID = feeds['live-games'] as PredictFeedId;
const LIVE_FEED_ID = feeds['crypto-up-down-live'] as PredictFeedId;

const WINDOW_MS = 15 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

/** A window of `coin` that opened `openedAgoMs` ago. */
const makeWindowEvent = (
  coin: 'BTC' | 'ETH',
  { id = `KX${coin}15M-live`, openedAgoMs = 4 * 60 * 1000 } = {},
): PredictEvent => {
  const startsAt = Date.now() - openedAgoMs;
  return {
    ...BTC_TEMPLATE,
    id: id as PredictEntityId,
    title: coin === 'BTC' ? 'Bitcoin up or down' : 'Ethereum up or down',
    startsAt: iso(startsAt),
    closesAt: iso(startsAt + WINDOW_MS),
    window: {
      ...(BTC_TEMPLATE.window as NonNullable<PredictEvent['window']>),
      coin,
      next: undefined,
    },
  };
};

const liveGame = (n: number) =>
  makePredictNextGameEvent(`live-${n}`, `Away ${n}`, `Home ${n}`, 'NBA');
const scheduledGame = (n: number) =>
  makePredictNextGameEvent(`scheduled-${n}`, `Away ${n}`, `Home ${n}`, 'NBA', {
    status: 'scheduled',
  });

const FLAGS = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true },
    },
    venueSelection: { enabled: false },
  },
};

const feedReads = (feedId: PredictFeedId) =>
  messengerCall.mock.calls.filter(
    ([action, , readFeedId]) =>
      action === 'PredictMarketDataService:getFeed' && readFeedId === feedId,
  );

/** Serves `events` by Feed ID, or fails with an Error; any other Feed is
 * empty. */
const configureFeeds = (
  events: Partial<Record<string, readonly PredictEvent[] | Error>>,
) => {
  messengerCall.mockImplementation(
    async (
      action: string,
      venueId: string,
      feedId: PredictFeedId,
    ): Promise<unknown> => {
      const catalogResponse = answerPredictNextCatalog(action);
      if (catalogResponse) {
        return catalogResponse;
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return { venueId, positions: [] };
      }
      if (action !== 'PredictMarketDataService:getFeed') {
        return undefined;
      }
      const served = events[feedId];
      if (served instanceof Error) {
        throw served;
      }
      return {
        venueId,
        id: feedId,
        title: feedId,
        events: served ?? [],
      };
    },
  );
};

const renderHome = () =>
  renderPredictNext(false, { remoteFeatureFlags: FLAGS });

const carouselCardIds = (view: ReturnType<typeof renderHome>) =>
  within(view.getByTestId(PredictHomeTestIds.HOME_TRENDING_CAROUSEL))
    .getAllByTestId(/^predict-next-event-kalshi-/)
    .map((card) =>
      String(card.props.testID).replace('predict-next-event-kalshi-', ''),
    );

describe('PredictHome Live now with Up/Down windows', () => {
  beforeEach(() => {
    // Each test serves its own Feeds: drop the last implementation too.
    messengerCall.mockReset();
    (Engine.controllerMessenger.subscribe as unknown as jest.Mock).mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  afterAll(() => {
    resetPredictNextCatalog();
  });

  it('shows the Up/Down windows, then the live Games, then the scheduled Games', async () => {
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [scheduledGame(1), liveGame(1)],
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
    });

    const view = renderHome();
    await view.findByTestId(CardIds.up('KXETH15M-live'));

    expect(carouselCardIds(view)).toEqual([
      'KXBTC15M-live',
      'KXETH15M-live',
      'live-1',
      'scheduled-1',
    ]);
    expect(view.getByTestId(CardIds.up('KXBTC15M-live'))).toHaveTextContent(
      'Up · 64%',
    );
  });

  it('keeps two cards per source first, then fills to the limit of five', async () => {
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [1, 2, 3, 4].map(liveGame),
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
    });

    const view = renderHome();
    await view.findByTestId(CardIds.up('KXETH15M-live'));

    expect(carouselCardIds(view)).toEqual([
      'KXBTC15M-live',
      'KXETH15M-live',
      'live-1',
      'live-2',
      'live-3',
    ]);
  });

  it('shows only the successor of a closed window once it opens', async () => {
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [],
      [LIVE_FEED_ID]: [
        makeWindowEvent('BTC', {
          id: 'KXBTC15M-closed',
          openedAgoMs: WINDOW_MS + 5_000,
        }),
        makeWindowEvent('BTC', { id: 'KXBTC15M-next', openedAgoMs: 5_000 }),
      ],
    });

    const view = renderHome();
    await view.findByTestId(CardIds.up('KXBTC15M-next'));

    expect(carouselCardIds(view)).toEqual(['KXBTC15M-next']);
    expect(
      view.queryByTestId(CardIds.root('kalshi', 'KXBTC15M-closed')),
    ).toBeNull();
  });

  it('has no Crypto section: Crypto is a Category chip', async () => {
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [liveGame(1)],
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
    });

    const view = renderHome();
    await view.findByTestId(CardIds.up('KXBTC15M-live'));

    expect(
      view.getByTestId(PredictHomeTestIds.categoryChip('crypto')),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(PredictHomeTestIds.section('crypto'))).toBeNull();
    expect(feedReads(feeds.crypto as PredictFeedId)).toEqual([]);
  });

  it('opens the Event screen from a window card tap', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderHome();

    fireEvent.press(
      await view.findByTestId(CardIds.content('kalshi', 'KXBTC15M-live')),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.VIEW),
    ).toBeOnTheScreen();
  });

  it('shows the Games only and never reads the live Up/Down Feed when the catalog lacks the key', async () => {
    const { 'crypto-up-down-live': _dropped, ...feedsWithoutUpDown } =
      KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds;
    configurePredictNextCatalog({
      ...KALSHI_CRYPTO_UP_DOWN_CATALOG,
      feeds: feedsWithoutUpDown,
    });
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [liveGame(1), liveGame(2)],
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
    });

    const view = renderHome();
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'live-2'));
    await waitFor(() => expect(feedReads(LIVE_GAMES_FEED_ID)).toHaveLength(1));

    expect(carouselCardIds(view)).toEqual(['live-1', 'live-2']);
    expect(feedReads(LIVE_FEED_ID)).toEqual([]);
    expect(
      view.queryByTestId(CardIds.root('kalshi', 'KXBTC15M-live')),
    ).toBeNull();
  });

  it('watches the index topic for a window card in Live now', async () => {
    // The shared NetInfo mock reports offline, which turns live data off.
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });

    const view = renderHome();
    await view.findByTestId(CardIds.up('KXBTC15M-live'));

    await waitFor(() =>
      expect(messengerCall).toHaveBeenCalledWith(
        'PredictLiveDataService:watchIndex',
        'kalshi',
        ['KXBTC15M-live'],
      ),
    );
  });

  it('shows the live Games and no Games error when only the Up/Down read fails', async () => {
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [liveGame(1)],
      [LIVE_FEED_ID]: new Error('Up/Down failed'),
    });

    const view = renderHome();
    await view.findByTestId(PredictHomeTestIds.event('kalshi', 'live-1'));

    expect(feedReads(LIVE_FEED_ID).length).toBeGreaterThan(0);
    expect(carouselCardIds(view)).toEqual(['live-1']);
    expect(view.queryByTestId(PredictHomeTestIds.HOME_GAMES_ERROR)).toBeNull();
  });
});
