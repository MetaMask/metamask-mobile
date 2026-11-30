import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  makePredictNextEvent,
  makePredictNextGameEvent,
} from '../../../../../../../tests/component-view/fixtures/predictNext';
import { useLiveWindowCardEvents } from '../../../hooks/useLiveWindowCardEvents';
import type { PredictFeedId, PredictVenueId } from '../../../types';
import { PredictHomeTestIds } from '../PredictHome.testIds';
import { FeedPreviewSection } from './FeedPreviewSection';

jest.mock('../../../hooks/useLiveWindowCardEvents', () => ({
  useLiveWindowCardEvents: jest.fn(),
}));

const VENUE = 'kalshi' as PredictVenueId;
const LIVE_FEED = 'crypto-up-down-live' as PredictFeedId;

const EVENTS = [
  makePredictNextGameEvent('game-1', 'Bills', 'Rams', 'NFL', {
    status: 'scheduled',
  }),
  makePredictNextEvent('market-1', 'Fed cuts rates in December?'),
  makePredictNextEvent('market-2', 'Bitcoin above $150k?'),
];

const renderSection = (
  props: Partial<React.ComponentProps<typeof FeedPreviewSection>> = {},
) =>
  render(
    <FeedPreviewSection
      venueId={VENUE}
      sectionId="trending"
      title="Trending"
      limit={EVENTS.length}
      events={EVENTS}
      isLoading={false}
      isError={false}
      onOpenEvent={jest.fn()}
      onRetry={jest.fn()}
      {...props}
    />,
  );

const shownCardIds = () =>
  screen
    .getAllByTestId(/^predict-next-event-kalshi-/)
    .map((card) => card.props.testID);

describe('FeedPreviewSection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useLiveWindowCardEvents).mockReturnValue([]);
  });

  it.each([1, 3, 5])(
    'shows one skeleton per card while a preview of %i loads',
    (limit) => {
      renderSection({ limit, events: [], isLoading: true });

      expect(
        screen.getAllByTestId(PredictHomeTestIds.sectionSkeleton('trending')),
      ).toHaveLength(limit);
      expect(
        screen.queryByTestId(/^predict-next-event-kalshi-/),
      ).not.toBeOnTheScreen();
    },
  );

  it('shows one card per Event, in order', () => {
    renderSection();

    expect(shownCardIds()).toEqual(
      EVENTS.map(({ id }) => PredictHomeTestIds.event('kalshi', id)),
    );
  });

  it('shows a game Event as the featured game card and any other as the standard card', () => {
    renderSection();

    expect(
      screen.getByTestId('predict-next-game-header-game-1'),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('predict-next-outcome-market-1-yes'),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-next-game-header-market-1'),
    ).not.toBeOnTheScreen();
  });

  it('opens the Event a card shows', () => {
    const onOpenEvent = jest.fn();
    renderSection({ onOpenEvent });

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.eventContent('kalshi', 'market-2')),
    );

    expect(onOpenEvent).toHaveBeenCalledWith(EVENTS[2]);
  });

  it('keeps its error and empty states', () => {
    const onRetry = jest.fn();
    const { rerender } = renderSection({ events: [], isError: true, onRetry });

    fireEvent.press(
      screen.getByTestId(PredictHomeTestIds.sectionRetry('trending')),
    );
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <FeedPreviewSection
        venueId={VENUE}
        sectionId="trending"
        title="Trending"
        limit={5}
        events={[]}
        isLoading={false}
        isError={false}
        onOpenEvent={jest.fn()}
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByTestId(PredictHomeTestIds.sectionEmpty('trending')),
    ).toBeOnTheScreen();
  });

  describe('live Up/Down cards', () => {
    const live = [
      makePredictNextEvent('live-1', 'BTC'),
      makePredictNextEvent('live-2', 'ETH'),
      makePredictNextEvent('live-3', 'SOL'),
    ];

    it('shows the live cards first, up to its limit, then its own Events once each', () => {
      jest.mocked(useLiveWindowCardEvents).mockReturnValue(live);

      renderSection({
        liveFeedId: LIVE_FEED,
        limit: 2,
        events: [live[0], EVENTS[1], EVENTS[2]],
      });

      expect(shownCardIds()).toEqual(
        ['live-1', 'live-2', 'market-1', 'market-2'].map((id) =>
          PredictHomeTestIds.event('kalshi', id),
        ),
      );
    });

    it('shows its live cards instead of the skeletons while its own read loads', () => {
      jest.mocked(useLiveWindowCardEvents).mockReturnValue(live.slice(0, 1));

      renderSection({ liveFeedId: LIVE_FEED, events: [], isLoading: true });

      expect(
        screen.queryByTestId(PredictHomeTestIds.sectionSkeleton('trending')),
      ).not.toBeOnTheScreen();
      expect(shownCardIds()).toEqual([
        PredictHomeTestIds.event('kalshi', 'live-1'),
      ]);
    });

    it('starts no live read while the device tier is unknown', () => {
      renderSection({ liveFeedId: LIVE_FEED, isHeld: true });

      expect(useLiveWindowCardEvents).toHaveBeenCalledWith(VENUE, undefined);
    });
  });
});
