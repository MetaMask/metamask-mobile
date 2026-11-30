import '../../../../../../tests/component-view/mocks';
import { renderPredictNext } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
import { fireEvent, within } from '@testing-library/react-native';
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
const SECTION_ID = 'crypto-up-down';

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

const standardEvent: PredictEvent = {
  ...BTC_TEMPLATE,
  id: 'crypto-standard-1' as PredictEntityId,
  title: 'Will BTC hit 100k?',
  window: undefined,
};

/** The planned catalog: one Crypto section for the standard Feed, with the
 * live Feed as its companion. */
const CRYPTO_SECTION_CATALOG = {
  ...KALSHI_CRYPTO_UP_DOWN_CATALOG,
  home: {
    sections: KALSHI_CRYPTO_UP_DOWN_CATALOG.home.sections.map((section) =>
      'id' in section && section.id === 'crypto-up-down'
        ? {
            kind: 'feed-preview' as const,
            id: 'crypto',
            title: 'Crypto',
            feed: 'crypto',
            screen: 'crypto',
          }
        : section,
    ),
  },
};

const configureFeeds = (
  feeds: Partial<Record<string, readonly PredictEvent[]>>,
) => {
  messengerCall.mockImplementation(
    (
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

describe('PredictHome Crypto Up/Down preview', () => {
  beforeEach(() => {
    // Each test serves its own Feeds: drop the last implementation too.
    messengerCall.mockReset();
    (Engine.controllerMessenger.subscribe as unknown as jest.Mock).mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
  });

  afterAll(() => {
    resetPredictNextCatalog();
  });

  it('shows the live BTC and ETH cards in the section the catalog places after Trending', async () => {
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
    });

    const view = renderPredictNext(false, {
      remoteFeatureFlags: flags(true),
    });

    expect(
      await view.findByTestId(CardIds.root('kalshi', 'KXBTC15M-live')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(CardIds.root('kalshi', 'KXETH15M-live')),
    ).toBeOnTheScreen();
    expect(
      view.getByTestId(PredictHomeTestIds.sectionHeader(SECTION_ID)),
    ).toHaveTextContent('Crypto Up/Down');
    expect(view.getByTestId(CardIds.up('KXBTC15M-live'))).toHaveTextContent(
      'Up · 64%',
    );
  });

  it('puts the live cards on top of the standard Crypto Events in one Crypto section', async () => {
    configurePredictNextCatalog(CRYPTO_SECTION_CATALOG);
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC'), makeWindowEvent('ETH')],
      [CRYPTO_FEED_ID]: [standardEvent],
    });

    const view = renderPredictNext(false, {
      remoteFeatureFlags: flags(true),
    });

    const section = await view.findByTestId(
      PredictHomeTestIds.section('crypto'),
    );
    expect(
      await within(section).findByTestId(
        CardIds.root('kalshi', 'crypto-standard-1'),
      ),
    ).toBeOnTheScreen();
    const cardIds = within(section)
      .getAllByTestId(/^predict-next-event-kalshi-/)
      .map((card) => String(card.props.testID));
    expect(cardIds).toEqual([
      CardIds.root('kalshi', 'KXBTC15M-live'),
      CardIds.root('kalshi', 'KXETH15M-live'),
      CardIds.root('kalshi', 'crypto-standard-1'),
    ]);
    expect(
      view.queryByTestId(PredictHomeTestIds.section('crypto-up-down')),
    ).toBeNull();
  });

  it('shows only the standard Crypto Events in that section while the flag is off', async () => {
    configurePredictNextCatalog(CRYPTO_SECTION_CATALOG);
    configureFeeds({
      [LIVE_FEED_ID]: [makeWindowEvent('BTC')],
      [CRYPTO_FEED_ID]: [standardEvent],
    });

    const view = renderPredictNext(false, {
      remoteFeatureFlags: flags(false),
    });

    expect(
      await view.findByTestId(CardIds.root('kalshi', 'crypto-standard-1')),
    ).toBeOnTheScreen();
    expect(view.queryByTestId(CardIds.up('KXBTC15M-live'))).toBeNull();
  });

  it('opens the default Event screen from a card tap', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });
    const view = renderPredictNext(false, {
      remoteFeatureFlags: flags(true),
    });

    fireEvent.press(
      await view.findByTestId(CardIds.content('kalshi', 'KXBTC15M-live')),
    );

    expect(
      await view.findByTestId(PredictEventScreenTestIds.VIEW),
    ).toBeOnTheScreen();
  });

  it('shows no Up/Down card, and reads no live Feed, while the flag is off', async () => {
    configureFeeds({ [LIVE_FEED_ID]: [makeWindowEvent('BTC')] });

    const view = renderPredictNext(false, {
      remoteFeatureFlags: flags(false),
    });

    await view.findByTestId(PredictHomeTestIds.ACTIONS);
    expect(view.queryByTestId(CardIds.up('KXBTC15M-live'))).toBeNull();
    expect(view.queryByTestId(CardIds.status('KXBTC15M-live'))).toBeNull();
  });
});
