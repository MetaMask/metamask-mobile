import '../../../../../../tests/component-view/mocks';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import { fireEvent, waitFor, within } from '@testing-library/react-native';
// eslint-disable-next-line import-x/no-namespace -- spy on the named `useNetInfo` export
import * as NetInfoModule from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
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
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const LIVE_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds[
  'crypto-up-down-live'
] as PredictFeedId;

const WINDOW_MS = 15 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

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

const flags = (isUpDownOn: boolean) => ({
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: {
        enabled: true,
        ...(isUpDownOn ? { cryptoUpDown: { enabled: true } } : {}),
      },
    },
    venueSelection: { enabled: false },
  },
});

const CRYPTO_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds
  .crypto as PredictFeedId;

const makeStandardEvent = (index: number): PredictEvent => ({
  ...BTC_TEMPLATE,
  id: `crypto-standard-${index}` as PredictEntityId,
  title: `Will BTC hit ${100 + index}k?`,
  window: undefined,
});
const standardEvent = makeStandardEvent(1);

const netInfoMock = NetInfoModule.default as unknown as typeof NetInfoMock;

/** The API's first Up/Down shape: a section that reads the live Feed itself.
 * Kept only to prove that Home drops such a section while the flag is off. */
const LIVE_FEED_SECTION_CATALOG = {
  ...KALSHI_CRYPTO_UP_DOWN_CATALOG,
  home: {
    sections: KALSHI_CRYPTO_UP_DOWN_CATALOG.home.sections.map((section) =>
      'id' in section && section.id === 'crypto'
        ? {
            kind: 'feed-preview' as const,
            id: 'crypto-up-down',
            title: 'Crypto Up/Down',
            feed: 'crypto-up-down-live',
            screen: 'crypto',
          }
        : section,
    ),
  },
};

const feedReads = (feedId: PredictFeedId) =>
  messengerCall.mock.calls.filter(
    ([action, , readFeedId]) =>
      action === 'PredictMarketDataService:getFeed' && readFeedId === feedId,
  );

const cardIdsIn = (section: HTMLElement | ReturnType<typeof within>) =>
  (section as ReturnType<typeof within>)
    .getAllByTestId(/^predict-next-event-kalshi-/)
    .map((card) => String(card.props.testID));

const configureFeeds = (
  feeds: Partial<Record<string, readonly PredictEvent[]>>,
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
      if (action !== 'PredictMarketDataService:getFeed') {
        return Promise.resolve(undefined);
      }
      return Promise.resolve({
        venueId,
        id: feedId,
        title: feedId,
        events: feeds[feedId] ?? [],
      });
    },
  );
};

describe('PredictHome Crypto section', () => {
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

  const renderHome = (isUpDownOn = true) =>
    renderPredictNext(false, { remoteFeatureFlags: flags(isUpDownOn) });

  const cryptoSection = async (view: ReturnType<typeof renderHome>) =>
    within(await view.findByTestId(PredictHomeTestIds.section('crypto')));

  it('shows the live card first, then the standard Crypto Events, in one Crypto section', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: [standardEvent],
    });

    const view = renderHome();
    const section = await cryptoSection(view);
    await section.findByTestId(CardIds.root('kalshi', 'crypto-standard-1'));

    expect(cardIdsIn(section)).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
    ]);
    expect(
      view.getByTestId(PredictHomeTestIds.sectionHeader('crypto')),
    ).toHaveTextContent('Crypto');
    expect(view.getByTestId(CardIds.up('KXBTC15M-live'))).toHaveTextContent(
      'Up · 64%',
    );
  });

  it('shows BTC and ETH, then the standard Crypto Events with their own limit of two', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
      [CRYPTO_FEED_ID]: [1, 2, 3].map(makeStandardEvent),
    });

    const view = renderHome();
    const section = await cryptoSection(view);
    await section.findByTestId(CardIds.root('kalshi', 'crypto-standard-2'));
    await section.findByTestId(CardIds.root('kalshi', 'KXETH15M-live'));

    expect(cardIdsIn(section)).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'KXETH15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
      CardIds.root('kalshi', 'crypto-standard-2'),
    ]);
  });

  it('keeps two standard Events when the Crypto Feed lists both live windows first', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
      [CRYPTO_FEED_ID]: [
        makeWindowEvent('BTC'),
        makeWindowEvent('ETH'),
        makeStandardEvent(1),
        makeStandardEvent(2),
      ],
    });

    const view = renderHome();
    const section = await cryptoSection(view);
    await section.findByTestId(CardIds.root('kalshi', 'crypto-standard-2'));
    await section.findByTestId(CardIds.root('kalshi', 'KXETH15M-live'));

    expect(cardIdsIn(section)).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'KXETH15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
      CardIds.root('kalshi', 'crypto-standard-2'),
    ]);
    // The preview's read margin covers the windows it leaves to the live
    // cards: its own two, and five more.
    expect(feedReads(CRYPTO_FEED_ID).map(([, , , params]) => params)).toEqual([
      { limit: 7 },
    ]);
  });

  it('shows one live card and one standard Event on a constrained device', async () => {
    netInfoMock.__setMockNetInfo({
      type: 'cellular',
      isInternetReachable: true,
      details: { cellularGeneration: '3g' },
    });
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
      [CRYPTO_FEED_ID]: [1, 2].map(makeStandardEvent),
    });

    const view = renderHome();
    const section = await cryptoSection(view);
    await section.findByTestId(CardIds.root('kalshi', 'crypto-standard-1'));
    await section.findByTestId(CardIds.root('kalshi', 'KXBTC15M-live'));

    expect(cardIdsIn(section)).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
    ]);
  });

  it('shows an Event once when the standard Feed also lists the live window', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: [makeWindowEvent('BTC'), standardEvent],
    });

    const view = renderHome();
    const section = await cryptoSection(view);
    await section.findByTestId(CardIds.root('kalshi', 'crypto-standard-1'));

    expect(cardIdsIn(section)).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
    ]);
  });

  it('works with the API first shape, a section that reads the live Feed itself', async () => {
    configurePredictNextCatalog(LIVE_FEED_SECTION_CATALOG);
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
    });

    const view = renderHome();

    expect(
      await view.findByTestId(CardIds.root('kalshi', 'KXBTC15M-live')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(CardIds.root('kalshi', 'KXETH15M-live')),
    ).toBeOnTheScreen();
  });

  it('opens the default Event screen from a card tap', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderHome();

    fireEvent.press(
      await view.findByTestId(CardIds.content('kalshi', 'KXBTC15M-live')),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.VIEW),
    ).toBeOnTheScreen();
  });

  describe('with the flag off', () => {
    it('shows only the standard Crypto Events and never reads the live Feed', async () => {
      configureFeeds({
        [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
        [CRYPTO_FEED_ID]: [standardEvent],
      });

      const view = renderHome(false);

      expect(
        await view.findByTestId(CardIds.root('kalshi', 'crypto-standard-1')),
      ).toBeOnTheScreen();
      expect(view.queryByTestId(CardIds.up('KXBTC15M-live'))).toBeNull();
      expect(view.queryByTestId(CardIds.status('KXBTC15M-live'))).toBeNull();
      expect(feedReads(LIVE_FEED_ID)).toEqual([]);
      // The flag changes nothing in the Crypto read: the preview's size.
      expect(feedReads(CRYPTO_FEED_ID).map(([, , , params]) => params)).toEqual(
        [{ limit: 7 }],
      );
    });

    it('drops a section that reads the live Feed itself: no read, no title, no card', async () => {
      configurePredictNextCatalog(LIVE_FEED_SECTION_CATALOG);
      configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });

      const view = renderHome(false);

      await view.findByTestId(PredictHomeTestIds.ACTIONS);
      await waitFor(() => expect(feedReads(CRYPTO_FEED_ID)).toEqual([]));
      expect(feedReads(LIVE_FEED_ID)).toEqual([]);
      expect(
        view.queryByTestId(PredictHomeTestIds.section('crypto-up-down')),
      ).toBeNull();
      expect(view.queryByText('Crypto Up/Down')).toBeNull();
      expect(
        view.queryByTestId(CardIds.root('kalshi', 'KXBTC15M-live')),
      ).toBeNull();
    });
  });
});
