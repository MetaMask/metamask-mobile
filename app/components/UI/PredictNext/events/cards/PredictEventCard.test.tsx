import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { lightTheme } from '@metamask/design-tokens';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictHttpsUrl,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { EventCardGame } from './EventCardGame';
import { EventCardStandard } from './EventCardStandard';
import {
  PredictEventCard,
  type PredictEventCardVariant,
} from './PredictEventCard';

// Spy on the child cards while keeping their real rendering.
jest.mock('./EventCardGame', () => {
  const actual = jest.requireActual('./EventCardGame');
  return { ...actual, EventCardGame: jest.fn(actual.EventCardGame) };
});
jest.mock('./EventCardStandard', () => {
  const actual = jest.requireActual('./EventCardStandard');
  return { ...actual, EventCardStandard: jest.fn(actual.EventCardStandard) };
});

const mockEventCardGame = jest.mocked(EventCardGame);
const mockEventCardStandard = jest.mocked(EventCardStandard);

const gameEvent = (
  sportId: string,
  overrides: Partial<PredictEvent> = {},
): PredictEvent => ({
  venueId: 'kalshi' as PredictVenueId,
  id: 'routed-event' as PredictEntityId,
  title: 'Cardinals vs Panthers',
  startsAt: '2026-09-11T00:20:00Z' as PredictTimestamp,
  sports: {
    sport: {
      id: sportId as PredictEntityId,
      label: sportId,
    },
    game: {
      status: 'in_progress',
      awayTeam: { name: 'Arizona Cardinals', abbreviation: 'ARI' },
      homeTeam: { name: 'Carolina Panthers', abbreviation: 'CAR' },
      score: { away: '17', home: '21' },
      observedAt: '2026-09-11T02:30:00Z' as PredictTimestamp,
    },
  },
  markets: [
    {
      id: 'away-market' as PredictEntityId,
      question: 'Away',
      status: 'active',
      outcomes: [
        {
          id: 'away-yes' as PredictEntityId,
          side: 'yes',
          label: 'Away',
          askPrice: '0.47' as PredictDecimal,
          gameSelection: 'away',
        },
        {
          id: 'away-no' as PredictEntityId,
          side: 'no',
          label: 'No',
        },
      ],
    },
  ],
  ...overrides,
});

const standardEvent = (): PredictEvent => ({
  venueId: 'kalshi' as PredictVenueId,
  id: 'routed-event' as PredictEntityId,
  title: 'Election winner',
  imageUrl: 'https://example.com/event.png' as PredictHttpsUrl,
  markets: [
    {
      id: 'market-1' as PredictEntityId,
      question: 'Will it happen?',
      status: 'active',
      outcomes: [
        {
          id: 'yes' as PredictEntityId,
          side: 'yes',
          label: 'Yes',
          askPrice: '0.42' as PredictDecimal,
        },
        {
          id: 'no' as PredictEntityId,
          side: 'no',
          label: 'No',
          askPrice: '0.58' as PredictDecimal,
        },
      ],
    },
  ],
});

describe('PredictEventCard', () => {
  it('uses the Game card for any Event with a Game snapshot', () => {
    render(
      <PredictEventCard event={gameEvent('basketball')} onPress={jest.fn()} />,
    );

    expect(
      screen.getByTestId('predict-next-game-team-routed-event-away'),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-next-outcome-routed-event-yes'),
    ).not.toBeOnTheScreen();
  });

  it('uses the standard card when Sports metadata has no Game', () => {
    render(
      <PredictEventCard
        event={gameEvent('american-football', {
          sports: {
            sport: {
              id: 'american-football' as PredictEntityId,
              label: 'American football',
            },
          },
        })}
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByText('Cardinals vs Panthers')).toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-next-game-team-routed-event-away'),
    ).not.toBeOnTheScreen();
  });

  it('uses the standard card for Events without Sports metadata', () => {
    const onPress = jest.fn();

    render(<PredictEventCard event={standardEvent()} onPress={onPress} />);
    fireEvent.press(
      screen.getByTestId('predict-next-event-content-kalshi-routed-event'),
    );

    expect(
      screen.getByTestId('predict-next-outcome-routed-event-yes'),
    ).toBeOnTheScreen();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it('renders the trending card for a non-game Event with the trending variant', () => {
    render(
      <PredictEventCard
        event={{ ...standardEvent(), category: 'Politics' }}
        variant="trending"
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId('predict-next-event-category-routed-event'),
    ).toHaveTextContent('POLITICS');
    expect(
      screen.getByTestId('predict-next-outcome-row-routed-event-market-1'),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-next-event-live-routed-event'),
    ).not.toBeOnTheScreen();
    expect(
      screen.queryByTestId('predict-next-outcome-routed-event-no'),
    ).not.toBeOnTheScreen();
  });

  it.each([undefined, 'compact', 'featured', 'small'] as const)(
    'renders the default standard card for a non-game Event with the %s variant',
    (variant) => {
      render(
        <PredictEventCard
          event={standardEvent()}
          variant={variant}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId('predict-next-outcome-routed-event-yes-avatar', {
          includeHiddenElements: true,
        }),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-outcome-routed-event-yes'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-outcome-routed-event-no'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-header-routed-event'),
      ).not.toBeOnTheScreen();
    },
  );

  it.each(['featured', 'trending'] as const)(
    'renders the featured game card for a game Event with the %s variant',
    (variant) => {
      render(
        <PredictEventCard
          event={gameEvent('basketball')}
          variant={variant}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId('predict-next-game-header-routed-event'),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-game-live-dot-routed-event'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-category-routed-event'),
      ).not.toBeOnTheScreen();
    },
  );

  describe('variant mapping', () => {
    beforeEach(() => {
      mockEventCardGame.mockClear();
      mockEventCardStandard.mockClear();
    });

    it.each<[PredictEventCardVariant | undefined, string]>([
      [undefined, 'compact'],
      ['compact', 'compact'],
      ['small', 'small'],
      ['featured', 'featured'],
      ['trending', 'featured'],
    ])(
      'renders a game Event with %s as the %s game card',
      (variant, expected) => {
        render(
          <PredictEventCard
            event={gameEvent('basketball')}
            variant={variant}
            onPress={jest.fn()}
          />,
        );

        expect(mockEventCardGame).toHaveBeenCalledTimes(1);
        expect(mockEventCardGame.mock.calls[0][0].variant).toBe(expected);
        expect(mockEventCardStandard).not.toHaveBeenCalled();
      },
    );

    it.each<[PredictEventCardVariant | undefined, string]>([
      [undefined, 'default'],
      ['compact', 'default'],
      ['small', 'default'],
      ['featured', 'default'],
      ['trending', 'trending'],
    ])(
      'renders a non-game Event with %s as the %s standard card',
      (variant, expected) => {
        render(
          <PredictEventCard
            event={standardEvent()}
            variant={variant}
            onPress={jest.fn()}
          />,
        );

        expect(mockEventCardStandard).toHaveBeenCalledTimes(1);
        expect(mockEventCardStandard.mock.calls[0][0].variant).toBe(expected);
        expect(mockEventCardGame).not.toHaveBeenCalled();
      },
    );
  });

  describe('shared card outline', () => {
    it.each<[PredictEventCardVariant | undefined, 'game' | 'standard']>([
      [undefined, 'game'],
      ['compact', 'game'],
      ['featured', 'game'],
      ['small', 'game'],
      ['trending', 'game'],
      [undefined, 'standard'],
      ['trending', 'standard'],
    ])(
      'applies the 20pt radius and muted border for %s %s cards',
      (variant, kind) => {
        render(
          <PredictEventCard
            event={kind === 'game' ? gameEvent('basketball') : standardEvent()}
            variant={variant}
            onPress={jest.fn()}
          />,
        );

        expect(
          screen.getByTestId('predict-next-event-kalshi-routed-event'),
        ).toHaveStyle({
          borderRadius: 20,
          borderWidth: 1,
          borderColor: lightTheme.colors.border.muted,
        });
      },
    );
  });
});
