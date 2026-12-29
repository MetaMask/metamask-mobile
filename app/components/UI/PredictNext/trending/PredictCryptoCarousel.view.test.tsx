import '../../../../../tests/component-view/mocks';
import { renderTrendingViewWithRoutes } from '../../../../../tests/component-view/renderers/trending';
import { describeForPlatforms } from '../../../../../tests/component-view/platform';
import {
  clearTrendingApiMocks,
  mockTrendingTokensData,
  setupTrendingApiFetchMock,
} from '../../../../../tests/component-view/api-mocking/trending';
import {
  configurePredictNextCatalog,
  messengerCall,
  mockPredictNextMessenger,
  resetPredictNextCatalog,
} from '../../../../../tests/component-view/fixtures/predictNext';
import {
  act,
  fireEvent,
  userEvent,
  waitFor,
  within,
  type RenderAPI,
} from '@testing-library/react-native';
import { EXPLORE_TAB_INDEX } from '../../../../constants/navigation/exploreTabIndices';
import cryptoUpDownLiveFeed from '../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { KALSHI_CRYPTO_UP_DOWN_CATALOG } from '../contracts/v1/fixtures/kalshiVenueCatalog';
import { parsePredictFeed } from '../contracts/v1/marketData';
import type { PredictConfig } from '../config/predictConfig';
import { EventCardUpDownTestIds as CardIds } from '../events/cards/EventCardUpDown.testIds';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictTimestamp,
} from '../types';

const CRYPTO_TAB = `explore-tabs-bar-tab-${EXPLORE_TAB_INDEX.CRYPTO}`;
const SECTION_HEADER = 'section-header-view-all-crypto_predictions';
const CARD_PREFIX = 'predict-crypto-market-row-item-';
const GET_FEED = 'PredictMarketDataService:getFeed';

const { feeds } = KALSHI_CRYPTO_UP_DOWN_CATALOG;
const LIVE_FEED_ID = feeds['crypto-up-down-live'] as PredictFeedId;
const CRYPTO_FEED_ID = feeds.crypto as PredictFeedId;
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;

const WINDOW_MS = 15 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

/** A window of `coin` that opened four minutes ago. */
const makeWindowEvent = (coin: 'BTC' | 'ETH'): PredictEvent => {
  const startsAt = Date.now() - 4 * 60 * 1000;
  return {
    ...BTC_TEMPLATE,
    id: `KX${coin}15M-live` as PredictEntityId,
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

const standardEvent = (id: string, title: string): PredictEvent => ({
  ...BTC_TEMPLATE,
  id: id as PredictEntityId,
  title,
  window: undefined,
});

const BTC = makeWindowEvent('BTC');
const ETH = makeWindowEvent('ETH');
const BTC_100K = standardEvent('crypto-standard-1', 'Will BTC hit 100k?');
const ETH_5K = standardEvent('crypto-standard-2', 'Will ETH hit 5k?');

const KALSHI_ENABLED: PredictConfig = {
  enabled: true,
  venues: {
    polymarket: { enabled: false },
    kalshi: { enabled: true },
  },
  venueSelection: { enabled: false },
};

const renderExplore = () =>
  renderTrendingViewWithRoutes({
    overrides: {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              predictTradingEnabled: {
                enabled: true,
                featureVersion: '1.0.0',
                minimumVersion: '0.0.1',
              },
              predictConfig: KALSHI_ENABLED,
            },
          },
          PredictController: {
            balances: {},
            pendingDeposits: {},
            claimablePositions: {},
            accountMeta: {},
            activeBuyOrders: {},
            withdrawTransaction: null,
          },
          PredictVenueController: {
            venueSelectionPreference: null,
            lastActiveVenue: null,
            sessionDefault: null,
          },
        },
      },
    } as never,
  });

const baseMessengerCall = messengerCall.getMockImplementation();

/** Serves Kalshi's Feeds by Feed ID; any other Feed is empty. */
const serveFeeds = (served: Record<string, readonly PredictEvent[]>) =>
  mockPredictNextMessenger((action: string, ...params: never[]) => {
    const [venueId, feedId] = params as unknown as string[];
    if (action === GET_FEED) {
      return Promise.resolve({
        venueId,
        id: feedId,
        title: feedId,
        events: served[feedId] ?? [],
      });
    }
    if (action.startsWith('PredictMarketDataService:')) {
      return Promise.resolve(undefined);
    }
    return baseMessengerCall?.(action, ...params);
  });

const feedReads = (feedId: PredictFeedId) =>
  messengerCall.mock.calls.filter(
    ([action, , readFeedId]) => action === GET_FEED && readFeedId === feedId,
  );

const actButtonPress = async (
  button: Parameters<typeof userEvent.press>[0],
) => {
  try {
    await userEvent.press(button);
  } catch {
    act(() => fireEvent.press(button));
  }
};

const openCryptoTab = async (getByTestId: RenderAPI['getByTestId']) => {
  await waitFor(() => expect(getByTestId(CRYPTO_TAB)).toBeOnTheScreen());
  await actButtonPress(getByTestId(CRYPTO_TAB));
};

/** The Event IDs of the block's cards, in carousel order. */
const carouselCardIds = (view: ReturnType<typeof renderExplore>) =>
  view
    .getAllByTestId(new RegExp(`^${CARD_PREFIX}`))
    .map((card) => String(card.props.testID).replace(CARD_PREFIX, ''));

describeForPlatforms('Explore Crypto tab Up/Down block', () => {
  beforeEach(() => {
    messengerCall.mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
    setupTrendingApiFetchMock(mockTrendingTokensData);
  });

  afterEach(() => {
    clearTrendingApiMocks();
    messengerCall.mockImplementation(baseMessengerCall);
    resetPredictNextCatalog();
  });

  it('shows the live Up/Down cards first, then the standard Crypto cards', async () => {
    serveFeeds({
      [LIVE_FEED_ID]: [BTC, ETH],
      [CRYPTO_FEED_ID]: [BTC_100K, ETH_5K],
    });
    const view = renderExplore();

    await openCryptoTab(view.getByTestId);
    await view.findByTestId(`${CARD_PREFIX}${ETH_5K.id}`);

    expect(view.getByTestId(SECTION_HEADER)).toBeOnTheScreen();
    expect(carouselCardIds(view)).toEqual([
      BTC.id,
      ETH.id,
      BTC_100K.id,
      ETH_5K.id,
    ]);
    const btcCard = view.getByTestId(`${CARD_PREFIX}${BTC.id}`);
    expect(within(btcCard).getByTestId(CardIds.up(BTC.id))).toBeOnTheScreen();
    const standardCard = view.getByTestId(`${CARD_PREFIX}${BTC_100K.id}`);
    expect(within(standardCard).getByText(BTC_100K.title)).toBeOnTheScreen();
    expect(
      within(standardCard).queryByTestId(CardIds.up(BTC_100K.id)),
    ).not.toBeOnTheScreen();
  });

  it('shows an Event listed in both Feeds once, as its Up/Down card', async () => {
    serveFeeds({
      [LIVE_FEED_ID]: [BTC],
      [CRYPTO_FEED_ID]: [BTC, BTC_100K],
    });
    const view = renderExplore();

    await openCryptoTab(view.getByTestId);
    await view.findByTestId(`${CARD_PREFIX}${BTC_100K.id}`);

    expect(carouselCardIds(view)).toEqual([BTC.id, BTC_100K.id]);
    expect(view.getAllByTestId(CardIds.up(BTC.id))).toHaveLength(1);
  });

  it('hides the block, and reads no standard Crypto Feed, when the live Feed has no windows', async () => {
    serveFeeds({
      [LIVE_FEED_ID]: [],
      [CRYPTO_FEED_ID]: [BTC_100K],
    });
    const view = renderExplore();

    await openCryptoTab(view.getByTestId);
    await waitFor(() =>
      expect(feedReads(LIVE_FEED_ID).length).toBeGreaterThan(0),
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(view.queryByTestId(SECTION_HEADER)).not.toBeOnTheScreen();
    expect(view.queryAllByTestId(new RegExp(`^${CARD_PREFIX}`))).toHaveLength(
      0,
    );
    expect(feedReads(CRYPTO_FEED_ID)).toEqual([]);
  });

  it('hides the block, and reads neither Crypto Feed, when the catalog lacks the live key', async () => {
    const { 'crypto-up-down-live': _dropped, ...feedsWithoutUpDown } =
      KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds;
    configurePredictNextCatalog({
      ...KALSHI_CRYPTO_UP_DOWN_CATALOG,
      feeds: feedsWithoutUpDown,
    });
    serveFeeds({
      [LIVE_FEED_ID]: [BTC],
      [CRYPTO_FEED_ID]: [BTC_100K],
    });
    const view = renderExplore();

    await openCryptoTab(view.getByTestId);
    await act(async () => {
      await Promise.resolve();
    });

    expect(view.queryByTestId(SECTION_HEADER)).not.toBeOnTheScreen();
    expect(view.queryAllByTestId(new RegExp(`^${CARD_PREFIX}`))).toHaveLength(
      0,
    );
    expect(feedReads(LIVE_FEED_ID)).toEqual([]);
    expect(feedReads(CRYPTO_FEED_ID)).toEqual([]);
  });
});
