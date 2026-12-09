import React from 'react';
import { render, screen } from '@testing-library/react-native';
import cryptoUpDownLiveFeed from '../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../contracts/v1/marketData';
import { useFeedRefresh } from '../../../Views/TrendingView/hooks/useFeedRefresh';
import { useFeed } from '../hooks/useFeed';
import { usePredictImplementation } from '../implementation';
import { useVenueCapabilities } from '../capabilities';
import { useUpDownEnabled } from '../events/window/useUpDownEnabled';
import { toNextTrendingMarket } from './internal/nextMarkets';
import { PredictCryptoCarousel } from './PredictCryptoCarousel';
import { usePredictTrendingFeed } from './usePredictTrendingFeed';
import type { PredictEntityId, PredictEvent } from '../types';

// Only the data layers are mocked: the real live-window hook, the real
// companion rule and the real Venue check run, so an unsupported Venue or a
// key the Venue lacks is tested end to end.
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock('../../../Views/TrendingView/hooks/useFeedRefresh', () => ({
  useFeedRefresh: jest.fn(),
}));
jest.mock('../implementation', () => ({
  usePredictImplementation: jest.fn(),
}));
jest.mock('../capabilities', () => ({
  ...jest.requireActual('../capabilities'),
  useVenueCapabilities: jest.fn(),
}));
jest.mock('../hooks/useFeed', () => ({ useFeed: jest.fn() }));
jest.mock('../events/window/useUpDownEnabled', () => ({
  useUpDownEnabled: jest.fn(),
}));
jest.mock('./usePredictTrendingFeed', () => ({
  usePredictTrendingFeed: jest.fn(),
}));
jest.mock('./PredictTrendingCarousel', () => ({
  PredictTrendingCarousel: ({
    feed,
    title,
  }: {
    feed: { data: { id: string }[]; isLoading: boolean };
    title: string;
  }) => {
    const { Text } = jest.requireActual('react-native');
    return (
      <Text testID="carousel">
        {title}: {feed.data.map((market) => market.id).join(',')}
      </Text>
    );
  },
}));

const [BTC_TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const LIVE_FEED_ID = 'live-feed';

const liveEvent = (id: string): PredictEvent => ({
  ...BTC_TEMPLATE,
  id: id as PredictEntityId,
});
const standardMarket = (id: string) =>
  toNextTrendingMarket({ id } as unknown as PredictEvent);

const given = ({
  live = [] as string[],
  isLoading = false,
  standard = [] as string[],
  hasKey = true,
  isEnabled = true,
}) => {
  jest.mocked(usePredictImplementation).mockReturnValue({
    status: 'ready',
    implementation: 'next',
    venueId: 'kalshi',
  } as ReturnType<typeof usePredictImplementation>);
  jest.mocked(useVenueCapabilities).mockReturnValue({
    status: 'ready',
    descriptor: {
      feeds: hasKey
        ? { crypto: 'crypto', 'crypto-up-down-live': LIVE_FEED_ID }
        : { crypto: 'crypto' },
    },
  } as unknown as ReturnType<typeof useVenueCapabilities>);
  jest.mocked(useUpDownEnabled).mockReturnValue(isEnabled);
  jest.mocked(useFeed).mockImplementation(
    (_venueId, feedId) =>
      ({
        data:
          feedId === LIVE_FEED_ID
            ? { pages: [{ events: live.map(liveEvent) }] }
            : undefined,
        isLoading,
        isError: false,
      }) as unknown as ReturnType<typeof useFeed>,
  );
  jest.mocked(usePredictTrendingFeed).mockReturnValue({
    data: standard.map(standardMarket),
    isLoading: false,
    refetch: jest.fn(),
  });
};

const liveReads = () =>
  jest.mocked(useFeed).mock.calls.filter(([, feedId]) => feedId !== undefined);

describe('PredictCryptoCarousel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('puts the live windows first, then the standard Crypto cards', () => {
    given({ live: ['btc-live', 'eth-live'], standard: ['will-btc-hit'] });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.getByTestId('carousel')).toHaveTextContent(
      'Crypto: btc-live,eth-live,will-btc-hit',
    );
    expect(usePredictTrendingFeed).toHaveBeenCalledWith(
      expect.objectContaining({ tab: 'crypto', enabled: true }),
    );
  });

  it('does not list a standard card twice', () => {
    given({ live: ['btc-live'], standard: ['btc-live', 'other'] });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.getByTestId('carousel')).toHaveTextContent(
      'Crypto: btc-live,other',
    );
  });

  it('renders nothing, and reads no standard Crypto Feed, while the live windows load', () => {
    given({ isLoading: true, standard: ['will-btc-hit'] });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.queryByTestId('carousel')).toBeNull();
    expect(usePredictTrendingFeed).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('renders nothing, and reads no standard Crypto Feed, when the live Feed is empty', () => {
    given({ live: [], standard: ['will-btc-hit'] });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.queryByTestId('carousel')).toBeNull();
    expect(usePredictTrendingFeed).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('reads no live Feed, no Venue catalog and renders nothing on a Venue without Up/Down', () => {
    given({ live: ['btc-live'], isEnabled: false });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(liveReads()).toEqual([]);
    expect(useVenueCapabilities).not.toHaveBeenCalledWith('kalshi');
    expect(useFeedRefresh).toHaveBeenCalledWith(
      undefined,
      expect.any(Function),
      false,
    );
    expect(screen.queryByTestId('carousel')).toBeNull();
  });

  it('reads no live Feed and renders nothing when the Venue lacks its key', () => {
    given({ live: ['btc-live'], hasKey: false });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(liveReads()).toEqual([]);
    expect(screen.queryByTestId('carousel')).toBeNull();
  });
});
