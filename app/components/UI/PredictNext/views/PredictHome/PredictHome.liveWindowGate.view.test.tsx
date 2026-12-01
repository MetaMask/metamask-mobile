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
import { waitFor } from '@testing-library/react-native';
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
import { PredictHomeTestIds } from './PredictHome.testIds';

const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const { feeds } = KALSHI_CRYPTO_UP_DOWN_CATALOG;
const LIVE_GAMES_FEED_ID = feeds['live-games'] as PredictFeedId;
const LIVE_FEED_ID = feeds['crypto-up-down-live'] as PredictFeedId;
const WINDOW_ID = 'KXBTC15M-live';
const GAME_ID = 'live-1';
const WINDOW_MS = 15 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

const windowEvent = (): PredictEvent => {
  const startsAt = Date.now() - 4 * 60 * 1000;
  return {
    ...BTC_TEMPLATE,
    id: WINDOW_ID as PredictEntityId,
    startsAt: iso(startsAt),
    closesAt: iso(startsAt + WINDOW_MS),
    window: {
      ...(BTC_TEMPLATE.window as NonNullable<PredictEvent['window']>),
      coin: 'BTC',
      next: undefined,
    },
  };
};

const FLAGS = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true, cryptoUpDown: { enabled: true } },
    },
    venueSelection: { enabled: false },
  },
};

const configureFeeds = (events: Record<string, readonly PredictEvent[]>) => {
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
      return {
        venueId,
        id: feedId,
        title: feedId,
        events: events[feedId] ?? [],
      };
    },
  );
};

/** Every Event id the live-data service was asked to watch odds for. */
const watchedEventIds = () =>
  messengerCall.mock.calls
    .filter(([action]) => action === 'PredictLiveDataService:watchEvents')
    .flatMap(([, , ids]: [string, string, PredictEntityId[]]) => ids);

const renderHome = async () => {
  const view = renderPredictNext(false, { remoteFeatureFlags: FLAGS });
  await view.findByTestId(CardIds.up(WINDOW_ID));
  await view.findByTestId(PredictHomeTestIds.event('kalshi', GAME_ID));
  return view;
};

describe('PredictHome live odds for Up/Down cards', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    (Engine.controllerMessenger.subscribe as unknown as jest.Mock).mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
    configureFeeds({
      [LIVE_GAMES_FEED_ID]: [
        makePredictNextGameEvent(GAME_ID, 'Away 1', 'Home 1', 'NBA'),
      ],
      [LIVE_FEED_ID]: [windowEvent()],
    });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  afterAll(() => {
    resetPredictNextCatalog();
  });

  it('watches the odds of a window card and a Game card where live windows are allowed', async () => {
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });

    await renderHome();

    await waitFor(() =>
      expect(watchedEventIds()).toEqual(
        expect.arrayContaining([WINDOW_ID, GAME_ID]),
      ),
    );
  });

  it('watches the Game card but not the window card where live windows are not allowed', async () => {
    // The shared NetInfo mock reports no internet: no live window is allowed.
    await renderHome();

    await waitFor(() => expect(watchedEventIds()).toContain(GAME_ID));
    expect(watchedEventIds()).not.toContain(WINDOW_ID);
    expect(
      messengerCall.mock.calls.filter(
        ([action]) => action === 'PredictLiveDataService:watchIndex',
      ),
    ).toEqual([]);
  });
});
