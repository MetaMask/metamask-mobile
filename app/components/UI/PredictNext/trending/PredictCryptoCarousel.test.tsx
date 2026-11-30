import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { PredictCryptoCarousel } from './PredictCryptoCarousel';
import { usePredictTrendingFeed } from './usePredictTrendingFeed';
import { useLiveWindowEvents } from '../events/window';
import { usePredictImplementation } from '../implementation';
import { useVenueCapabilities } from '../capabilities';
import { toNextTrendingMarket } from './internal/nextMarkets';
import type { PredictEvent } from '../types';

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
jest.mock('../events/window', () => ({
  useLiveWindowEvents: jest.fn(),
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

const event = (id: string) => ({ id }) as unknown as PredictEvent;
const market = (id: string) => toNextTrendingMarket(event(id));

const given = ({
  live = [] as string[],
  isLoading = false,
  standard = [] as string[],
  hasKey = true,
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
        ? { crypto: 'crypto', 'crypto-up-down-live': 'live-feed' }
        : { crypto: 'crypto' },
    },
  } as unknown as ReturnType<typeof useVenueCapabilities>);
  jest.mocked(useLiveWindowEvents).mockReturnValue({
    events: live.map(event),
    isLoading,
    isError: false,
  });
  jest.mocked(usePredictTrendingFeed).mockReturnValue({
    data: standard.map(market),
    isLoading: false,
    refetch: jest.fn(),
  });
};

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

  it('renders nothing, and reads no standard Crypto Feed, without live windows', () => {
    given({ live: [], standard: ['will-btc-hit'] });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.queryByTestId('carousel')).toBeNull();
    expect(usePredictTrendingFeed).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: false }),
    );
  });

  it('asks for no live Feed when the Venue lacks its key', () => {
    given({ hasKey: false });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(useLiveWindowEvents).toHaveBeenCalledWith(
      'kalshi',
      undefined,
      expect.anything(),
    );
    expect(screen.queryByTestId('carousel')).toBeNull();
  });

  it('shows the section while the live windows load', () => {
    given({ isLoading: true });

    render(<PredictCryptoCarousel onViewAll={jest.fn()} />);

    expect(screen.getByTestId('carousel')).toBeOnTheScreen();
  });
});
