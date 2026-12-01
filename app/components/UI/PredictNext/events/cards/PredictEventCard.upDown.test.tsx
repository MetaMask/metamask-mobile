import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { useSelector } from 'react-redux';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type { PredictEvent, PredictVenueId } from '../../types';
import { EventCardUpDown } from './EventCardUpDown';
import { PredictEventCard } from './PredictEventCard';

jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: { log: jest.fn() },
}));
jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('./EventCardUpDown', () => ({
  EventCardUpDown: jest.fn(() => null),
}));

const [WINDOW_EVENT] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const STANDARD_EVENT_ID = `predict-next-event-kalshi-${WINDOW_EVENT.id}`;

const givenUpDownFlag = (isEnabled: boolean) =>
  jest.mocked(useSelector).mockReturnValue(isEnabled);

const renderCard = (event: PredictEvent) =>
  render(<PredictEventCard event={event} onPress={jest.fn()} />);

describe('PredictEventCard Up/Down dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the Up/Down card for a Kalshi Event with a window when the flag is on', () => {
    givenUpDownFlag(true);

    renderCard(WINDOW_EVENT);

    expect(EventCardUpDown).toHaveBeenCalledWith(
      expect.objectContaining({ event: WINDOW_EVENT }),
      undefined,
    );
  });

  it('renders the standard card for the same Event when the flag is off', () => {
    givenUpDownFlag(false);

    renderCard(WINDOW_EVENT);

    expect(EventCardUpDown).not.toHaveBeenCalled();
    expect(screen.getByTestId(STANDARD_EVENT_ID)).toBeOnTheScreen();
  });

  it('renders the standard card for a Polymarket Event, even with a window', () => {
    givenUpDownFlag(true);
    const polymarketEvent = {
      ...WINDOW_EVENT,
      venueId: 'polymarket' as PredictVenueId,
    };

    renderCard(polymarketEvent);

    expect(EventCardUpDown).not.toHaveBeenCalled();
    expect(
      screen.getByTestId(`predict-next-event-polymarket-${WINDOW_EVENT.id}`),
    ).toBeOnTheScreen();
  });

  it('renders the standard card for a Kalshi Event with no window', () => {
    givenUpDownFlag(true);
    const standardEvent = { ...WINDOW_EVENT, window: undefined };

    renderCard(standardEvent);

    expect(EventCardUpDown).not.toHaveBeenCalled();
    expect(screen.getByTestId(STANDARD_EVENT_ID)).toBeOnTheScreen();
  });

  it('reads no flag for an Event with no window', () => {
    const standardEvent = { ...WINDOW_EVENT, window: undefined };

    renderCard(standardEvent);

    expect(useSelector).not.toHaveBeenCalled();
  });
});
