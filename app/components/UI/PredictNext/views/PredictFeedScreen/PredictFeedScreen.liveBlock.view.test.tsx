import '../../../../../../tests/component-view/mocks';
import { renderPredictFeedScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import {
  answerPredictNextCatalog,
  configurePredictNextCatalog,
  resetPredictNextCatalog,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import Engine from '../../../../../core/Engine';
// eslint-disable-next-line import-x/no-namespace -- spy on the named `useNetInfo` export
import * as NetInfoModule from '@react-native-community/netinfo';
import { fireEvent, waitFor } from '@testing-library/react-native';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { KALSHI_CRYPTO_UP_DOWN_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import { KALSHI_VENUE_ID } from '../../adapters/remote/KalshiRemoteAdapter';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictTimestamp,
} from '../../types';
import { EventCardUpDownTestIds as CardIds } from '../../events/cards/EventCardUpDown.testIds';
import { PredictFeedScreenTestIds } from './PredictFeedScreen.testIds';

import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';

const netInfoMock = NetInfoModule.default as unknown as typeof NetInfoMock;
const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const LIVE_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds[
  'crypto-up-down-live'
] as PredictFeedId;
const CRYPTO_FEED_ID = KALSHI_CRYPTO_UP_DOWN_CATALOG.feeds
  .crypto as PredictFeedId;
const WINDOW_ID = 'KXBTC15M-live';
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_HEIGHT = 400;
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

const standardEvent: PredictEvent = {
  ...BTC_TEMPLATE,
  id: 'crypto-standard-1' as PredictEntityId,
  title: 'Will BTC hit 100k?',
  window: undefined,
};

const ENABLED = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true, cryptoUpDown: { enabled: true } },
    },
    venueSelection: { enabled: false },
  },
};

const configureFeeds = (feeds: Record<string, readonly PredictEvent[]>) => {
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
        return undefined;
      }
      return {
        venueId,
        id: feedId,
        title: feedId,
        events: feeds[feedId] ?? [],
      };
    },
  );
};

/** The live service calls for the window card's Event, in order. */
const windowCalls = (action: string) =>
  messengerCall.mock.calls.filter(
    ([called, , ids]) =>
      called === action && Array.isArray(ids) && ids.includes(WINDOW_ID),
  );

const renderCrypto = () =>
  renderPredictFeedScreen(
    { venueId: KALSHI_VENUE_ID, feedScreenId: 'crypto' },
    { remoteFeatureFlags: ENABLED },
  );

const scrollListTo = (view: ReturnType<typeof renderCrypto>, offsetY: number) =>
  fireEvent.scroll(view.getByTestId(PredictFeedScreenTestIds.LIST), {
    nativeEvent: {
      contentOffset: { x: 0, y: offsetY },
      contentSize: { width: 320, height: 3000 },
      layoutMeasurement: { width: 320, height: 800 },
    },
  });

describe('Crypto Feed Screen live block visibility', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    (Engine.controllerMessenger.subscribe as unknown as jest.Mock).mockClear();
    configurePredictNextCatalog(KALSHI_CRYPTO_UP_DOWN_CATALOG);
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
    configureFeeds({
      [LIVE_FEED_ID]: [windowEvent()],
      [CRYPTO_FEED_ID]: [standardEvent],
    });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  afterAll(() => {
    resetPredictNextCatalog();
  });

  const renderShownBlock = async () => {
    const view = renderCrypto();
    await view.findByTestId(CardIds.root(KALSHI_VENUE_ID, WINDOW_ID));
    fireEvent(
      view.getByTestId(PredictFeedScreenTestIds.LIVE_WINDOWS),
      'layout',
      {
        nativeEvent: {
          layout: { x: 0, y: 0, width: 320, height: BLOCK_HEIGHT },
        },
      },
    );
    await waitFor(() => {
      expect(windowCalls('PredictLiveDataService:watchIndex')).toHaveLength(1);
      expect(windowCalls('PredictLiveDataService:watchEvents')).toHaveLength(1);
    });
    return view;
  };

  it('watches the live odds and the index of a window card while the block is in view', async () => {
    const view = await renderShownBlock();

    scrollListTo(view, BLOCK_HEIGHT - 1);

    expect(windowCalls('PredictLiveDataService:unwatchIndex')).toEqual([]);
    expect(windowCalls('PredictLiveDataService:unwatchEvents')).toEqual([]);
  });

  it('releases the live odds and the index once the list scrolls past the block', async () => {
    const view = await renderShownBlock();

    scrollListTo(view, BLOCK_HEIGHT + 50);

    await waitFor(() => {
      expect(windowCalls('PredictLiveDataService:unwatchIndex')).toHaveLength(
        1,
      );
      expect(windowCalls('PredictLiveDataService:unwatchEvents')).toHaveLength(
        1,
      );
    });
    // The block stays mounted as the list's header.
    expect(
      view.getByTestId(CardIds.root(KALSHI_VENUE_ID, WINDOW_ID)),
    ).toBeOnTheScreen();
  });

  it('watches them again when the list scrolls back to the block', async () => {
    const view = await renderShownBlock();
    scrollListTo(view, BLOCK_HEIGHT + 50);
    await waitFor(() =>
      expect(windowCalls('PredictLiveDataService:unwatchIndex')).toHaveLength(
        1,
      ),
    );

    scrollListTo(view, 0);

    await waitFor(() => {
      expect(windowCalls('PredictLiveDataService:watchIndex')).toHaveLength(2);
      expect(windowCalls('PredictLiveDataService:watchEvents')).toHaveLength(2);
    });
  });
});
