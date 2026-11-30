import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { useLiveWindowCardEvents } from '../../../hooks/useLiveWindowCardEvents';
import type {
  PredictEntityId,
  PredictEvent,
  PredictFeedId,
  PredictVenueId,
} from '../../../types';
import { FeedPreviewSection } from './FeedPreviewSection';

jest.mock('../../../hooks/useLiveWindowCardEvents', () => ({
  useLiveWindowCardEvents: jest.fn(),
}));
jest.mock('../../../events/cards', () => ({
  PredictEventCard: ({ event }: { event: PredictEvent }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text testID="card">{event.id}</Text>;
  },
}));

const VENUE = 'kalshi' as PredictVenueId;
const LIVE_FEED = 'crypto-up-down-live' as PredictFeedId;
const event = (id: string) => ({ id: id as PredictEntityId }) as PredictEvent;

const renderSection = (events: PredictEvent[]) =>
  render(
    <FeedPreviewSection
      venueId={VENUE}
      liveFeedId={LIVE_FEED}
      cardLimit={2}
      sectionId="crypto"
      title="Crypto"
      events={events}
      isLoading={false}
      isError={false}
      onOpenEvent={jest.fn()}
      onRetry={jest.fn()}
    />,
  );

const shownIds = () =>
  screen.queryAllByTestId('card').map((card) => card.props.children);

describe('FeedPreviewSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows every Event it was given when there are no live cards', () => {
    jest.mocked(useLiveWindowCardEvents).mockReturnValue([]);

    renderSection([event('a'), event('b'), event('c')]);

    expect(shownIds()).toEqual(['a', 'b', 'c']);
  });

  it('puts the live cards first, then its own Events once each, each list capped', () => {
    jest
      .mocked(useLiveWindowCardEvents)
      .mockReturnValue([event('btc'), event('eth'), event('sol')]);

    renderSection([event('btc'), event('a'), event('b'), event('c')]);

    expect(shownIds()).toEqual(['btc', 'eth', 'a', 'b']);
  });

  it('starts no live read while the device tier is unknown', () => {
    jest.mocked(useLiveWindowCardEvents).mockReturnValue([]);

    render(
      <FeedPreviewSection
        venueId={VENUE}
        liveFeedId={LIVE_FEED}
        cardLimit={2}
        isHeld
        sectionId="crypto"
        title="Crypto"
        events={[]}
        isLoading={false}
        isError={false}
        onOpenEvent={jest.fn()}
        onRetry={jest.fn()}
      />,
    );

    expect(useLiveWindowCardEvents).toHaveBeenCalledWith(VENUE, undefined);
  });
});
