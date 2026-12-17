import React from 'react';
import { StyleSheet } from 'react-native';
import {
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from '@testing-library/react-native';
import { Theme, ThemeProvider } from '@metamask/design-system-twrnc-preset';
import { darkTheme, lightTheme } from '@metamask/design-tokens';
import { parsePredictEvent } from '../../contracts/v1/marketData';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictHttpsUrl,
  PredictMarket,
  PredictOutcome,
  PredictTimestamp,
  PredictVenueId,
} from '../../types';
import { EventCardStandard } from './EventCardStandard';
import { EventCardTestIds } from './EventCard.testIds';
import { isEventLive } from './internal/isEventLive';

jest.mock('./internal/isEventLive', () => {
  const actual = jest.requireActual('./internal/isEventLive');
  return { isEventLive: jest.fn(actual.isEventLive) };
});

const mockIsEventLive = jest.mocked(isEventLive);
const { isEventLive: actualIsEventLive } = jest.requireActual<
  typeof import('./internal/isEventLive')
>('./internal/isEventLive');

const IMAGE_URL = 'https://example.com/event.png';
const MARKET_IMAGE_URL = (id: string): PredictHttpsUrl =>
  `https://example.com/market-${id}.png` as PredictHttpsUrl;
// Row avatars are decorative and hidden from assistive technology.
const HIDDEN = { includeHiddenElements: true };

const outcome = (
  side: 'yes' | 'no',
  askPrice?: string,
  label?: string,
): PredictOutcome => ({
  id: `${side}-outcome` as PredictEntityId,
  side,
  label: label ?? (side === 'yes' ? 'Yes' : 'No'),
  askPrice: askPrice as PredictDecimal | undefined,
});

const market = (
  id: string,
  askPrice = '0.42',
  overrides: Partial<PredictMarket> = {},
): PredictMarket => ({
  id: id as PredictEntityId,
  question: `Question ${id}`,
  status: 'active',
  outcomes: [
    outcome('yes', askPrice, `Candidate ${id}`),
    outcome('no', '0.58'),
  ],
  ...overrides,
});

const event = (
  markets: PredictMarket[],
  overrides: Partial<PredictEvent> = {},
): PredictEvent => ({
  id: 'event-1' as PredictEntityId,
  venueId: 'kalshi' as PredictVenueId,
  title: 'Election winner',
  closesAt: '2028-07-15T12:00:00Z' as PredictTimestamp,
  volume: '4200000',
  category: 'Politics',
  imageUrl: IMAGE_URL,
  markets,
  ...overrides,
});

const threeMarkets = () => [
  market('market-1', '0.31'),
  market('market-2', '0.24'),
  market('market-3', '0.18'),
  market('market-4', '0.1'),
];

describe('EventCardStandard', () => {
  describe('container', () => {
    it('uses the elevated1 surface, 20pt radius, muted border, and default padding', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId('predict-next-event-kalshi-event-1'),
      ).toHaveStyle({
        backgroundColor: lightTheme.colors.background.elevated1,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: lightTheme.colors.border.muted,
        paddingTop: 12,
        paddingRight: 16,
        paddingBottom: 16,
        paddingLeft: 16,
      });
    });

    it('uses dark theme elevated1 surface and muted border in dark mode', () => {
      render(
        <ThemeProvider theme={Theme.Dark}>
          <EventCardStandard
            event={event([market('market-1')])}
            onPress={jest.fn()}
          />
        </ThemeProvider>,
      );

      expect(
        screen.getByTestId('predict-next-event-kalshi-event-1'),
      ).toHaveStyle({
        backgroundColor: darkTheme.colors.background.elevated1,
        borderColor: darkTheme.colors.border.muted,
      });
    });
  });

  describe('binary Event', () => {
    it('shows the title, the close date line and volume footer, and Yes and No rows with percentage odds', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
        />,
      );

      expect(screen.getByText('Election winner')).toHaveStyle({
        fontSize: 14,
        lineHeight: 22,
      });
      expect(
        screen.getByTestId('predict-next-event-subtitle-event-1'),
      ).toHaveTextContent('Closes Jul 2028', { exact: true });
      expect(
        screen.getByTestId('predict-next-event-volume-event-1'),
      ).toHaveTextContent('$4.2M vol.', { exact: true });
      expect(
        screen.getByTestId('predict-next-event-subtitle-event-1'),
      ).toHaveStyle({
        fontSize: 12,
        lineHeight: 20,
        color: lightTheme.colors.text.alternative,
      });
      expect(screen.getByText('Yes')).toHaveStyle({
        fontSize: 14,
        lineHeight: 22,
      });
      expect(screen.getByText('42%')).toBeOnTheScreen();
      expect(screen.getByText('No')).toHaveStyle({
        fontSize: 14,
        lineHeight: 22,
      });
      expect(screen.getByText('58%')).toBeOnTheScreen();
    });

    it('repeats the Event image as each row avatar', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-yes-avatar-image',
          HIDDEN,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-no-avatar-image',
          HIDDEN,
        ),
      ).toBeOnTheScreen();
    });

    it('keeps the Event image on both rows when the Market has its own image', () => {
      render(
        <EventCardStandard
          event={event([
            market('market-1', '0.42', { imageUrl: MARKET_IMAGE_URL('1') }),
          ])}
          onPress={jest.fn()}
        />,
      );

      (['yes', 'no'] as const).forEach((side) => {
        expect(
          screen.getByTestId(
            `predict-next-outcome-event-1-${side}-avatar-image`,
            HIDDEN,
          ).props.source,
        ).toBe(IMAGE_URL);
      });
    });

    it('renders no row avatars when the Event has no image', () => {
      render(
        <EventCardStandard
          event={event(
            [market('market-1', '0.42', { imageUrl: MARKET_IMAGE_URL('1') })],
            { imageUrl: undefined },
          )}
          onPress={jest.fn()}
        />,
      );

      (['yes', 'no'] as const).forEach((side) => {
        expect(
          screen.queryByTestId(
            `predict-next-outcome-event-1-${side}-avatar`,
            HIDDEN,
          ),
        ).not.toBeOnTheScreen();
      });
    });

    it('draws green yes and red no quote bars and pills sized to each price', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
          onOrder={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId('predict-next-outcome-event-1-yes-bar'),
      ).toHaveStyle({
        width: '42%',
        backgroundColor: lightTheme.colors.success.default,
      });
      expect(
        screen.getByTestId('predict-next-outcome-event-1-no-bar'),
      ).toHaveStyle({
        width: '58%',
        backgroundColor: lightTheme.colors.error.default,
      });

      const yesPill = screen.getByTestId('predict-next-outcome-event-1-yes');
      expect(yesPill).toHaveStyle({
        minWidth: 64,
        height: 40,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: lightTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(within(yesPill).getByText('42%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });

      const noPill = screen.getByTestId('predict-next-outcome-event-1-no');
      expect(noPill).toHaveStyle({
        minWidth: 64,
        height: 40,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: lightTheme.colors.error.muted,
        backgroundColor: 'transparent',
      });
      expect(within(noPill).getByText('58%')).toHaveStyle({
        color: lightTheme.colors.error.default,
      });
    });

    it('ties Yes label to green and No label to red', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
          onOrder={jest.fn()}
        />,
      );

      expect(screen.getByText('Yes')).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-outcome-event-1-yes-bar'),
      ).toHaveStyle({
        backgroundColor: lightTheme.colors.success.default,
      });
      const yesPill = screen.getByTestId('predict-next-outcome-event-1-yes');
      expect(yesPill).toHaveStyle({
        borderColor: lightTheme.colors.success.muted,
      });
      expect(within(yesPill).getByText('42%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });

      expect(screen.getByText('No')).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-outcome-event-1-no-bar'),
      ).toHaveStyle({
        backgroundColor: lightTheme.colors.error.default,
      });
      const noPill = screen.getByTestId('predict-next-outcome-event-1-no');
      expect(noPill).toHaveStyle({
        borderColor: lightTheme.colors.error.muted,
      });
      expect(within(noPill).getByText('58%')).toHaveStyle({
        color: lightTheme.colors.error.default,
      });
    });

    it('renders Yes as lime and No as pink pills in dark mode', () => {
      render(
        <ThemeProvider theme={Theme.Dark}>
          <EventCardStandard
            event={event([market('market-1')])}
            onPress={jest.fn()}
            onOrder={jest.fn()}
          />
        </ThemeProvider>,
      );

      const yesPill = screen.getByTestId('predict-next-outcome-event-1-yes');
      expect(yesPill).toHaveStyle({
        borderColor: darkTheme.colors.success.muted,
      });
      expect(within(yesPill).getByText('42%')).toHaveStyle({
        color: darkTheme.colors.success.default,
      });

      const noPill = screen.getByTestId('predict-next-outcome-event-1-no');
      expect(noPill).toHaveStyle({
        borderColor: darkTheme.colors.error.muted,
      });
      expect(within(noPill).getByText('58%')).toHaveStyle({
        color: darkTheme.colors.error.default,
      });
    });

    it('has no image beside the title, no category tag and no multiplier', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.queryByTestId('predict-next-event-image-event-1'),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText('Politics')).not.toBeOnTheScreen();
      expect(screen.queryByText(/x$/)).not.toBeOnTheScreen();
    });
  });

  describe('multi-market Event', () => {
    it('shows the Yes row of the first three Markets only', () => {
      render(
        <EventCardStandard event={event(threeMarkets())} onPress={jest.fn()} />,
      );

      expect(screen.getByText('Candidate market-1')).toBeOnTheScreen();
      expect(screen.getByText('Candidate market-2')).toBeOnTheScreen();
      expect(screen.getByText('Candidate market-3')).toBeOnTheScreen();
      expect(screen.queryByText('Candidate market-4')).not.toBeOnTheScreen();
      expect(screen.getByText('31%')).toBeOnTheScreen();
      expect(screen.getByText('24%')).toBeOnTheScreen();
      expect(screen.getByText('18%')).toBeOnTheScreen();
      expect(screen.queryByText('Question market-1')).not.toBeOnTheScreen();
    });

    it('has no hidden Market count', () => {
      render(
        <EventCardStandard event={event(threeMarkets())} onPress={jest.fn()} />,
      );

      expect(screen.queryByText(/more$/)).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-more-event-1'),
      ).not.toBeOnTheScreen();
    });

    it('uses a green bar and green quote pill on every Yes row', () => {
      render(
        <EventCardStandard
          event={event(threeMarkets())}
          onPress={jest.fn()}
          onOrder={jest.fn()}
        />,
      );

      ['market-1', 'market-2', 'market-3'].forEach((id) => {
        expect(
          screen.getByTestId(`predict-next-outcome-event-1-${id}-yes-bar`),
        ).toHaveStyle({ backgroundColor: lightTheme.colors.success.default });
        const pill = screen.getByTestId(
          `predict-next-outcome-event-1-${id}-yes`,
        );
        expect(pill).toHaveStyle({
          borderColor: lightTheme.colors.success.muted,
          backgroundColor: 'transparent',
        });
      });
    });

    it("shows each Market's own image as its row avatar", () => {
      render(
        <EventCardStandard
          event={event([
            market('market-1', '0.31', { imageUrl: MARKET_IMAGE_URL('1') }),
            market('market-2', '0.24', { imageUrl: MARKET_IMAGE_URL('2') }),
          ])}
          onPress={jest.fn()}
        />,
      );

      ['1', '2'].forEach((id) => {
        expect(
          screen.getByTestId(
            `predict-next-outcome-event-1-market-${id}-yes-avatar-image`,
            HIDDEN,
          ).props.source,
        ).toBe(MARKET_IMAGE_URL(id));
      });
    });

    it('renders no avatar for a Market without an image even when the Event has an image', () => {
      render(
        <EventCardStandard
          event={event([
            market('market-1', '0.31', { imageUrl: MARKET_IMAGE_URL('1') }),
            market('market-2', '0.24'),
          ])}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-market-1-yes-avatar-image',
          HIDDEN,
        ).props.source,
      ).toBe(MARKET_IMAGE_URL('1'));
      expect(
        screen.queryByTestId(
          'predict-next-outcome-event-1-market-2-yes-avatar',
          HIDDEN,
        ),
      ).not.toBeOnTheScreen();
    });

    it('removes the avatar when a Market image fails to load', () => {
      render(
        <EventCardStandard
          event={event([
            market('market-1', '0.31', { imageUrl: MARKET_IMAGE_URL('1') }),
            market('market-2', '0.24', { imageUrl: MARKET_IMAGE_URL('2') }),
          ])}
          onPress={jest.fn()}
        />,
      );

      fireEvent(
        screen.getByTestId(
          'predict-next-outcome-event-1-market-1-yes-avatar-image',
          HIDDEN,
        ),
        'error',
      );

      expect(
        screen.queryByTestId(
          'predict-next-outcome-event-1-market-1-yes-avatar',
          HIDDEN,
        ),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-market-2-yes-avatar-image',
          HIDDEN,
        ).props.source,
      ).toBe(MARKET_IMAGE_URL('2'));
    });

    it('renders no avatar on a Market row without any image', () => {
      render(
        <EventCardStandard
          event={event(
            [
              market('market-1', '0.31', { imageUrl: MARKET_IMAGE_URL('1') }),
              market('market-2', '0.24'),
            ],
            { imageUrl: undefined },
          )}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-market-1-yes-avatar-image',
          HIDDEN,
        ).props.source,
      ).toBe(MARKET_IMAGE_URL('1'));
      expect(
        screen.queryByTestId(
          'predict-next-outcome-event-1-market-2-yes-avatar',
          HIDDEN,
        ),
      ).not.toBeOnTheScreen();
    });
  });

  describe('subtitle', () => {
    it('omits the line when the close date is missing, and keeps the volume in the footer', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')], { closesAt: undefined })}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.queryByTestId('predict-next-event-subtitle-event-1'),
      ).not.toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-event-volume-event-1'),
      ).toHaveTextContent('$4.2M vol.', { exact: true });
    });
  });

  describe('volume footer', () => {
    it('shows the volume on a multi-market Event too', () => {
      render(
        <EventCardStandard event={event(threeMarkets())} onPress={jest.fn()} />,
      );

      expect(
        screen.getByTestId('predict-next-event-volume-event-1'),
      ).toHaveTextContent('$4.2M vol.', { exact: true });
    });

    it('omits the footer when the Event has no volume', () => {
      render(
        <EventCardStandard
          event={event([market('market-1')], { volume: undefined })}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.queryByTestId(EventCardTestIds.volumeFooter('event-1')),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-volume-event-1'),
      ).not.toBeOnTheScreen();
    });

    it('opens the Event from the footer without ordering', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();

      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={onPress}
          onOrder={onOrder}
        />,
      );

      await userEvent
        .setup()
        .press(screen.getByTestId(EventCardTestIds.volumeFooter('event-1')));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onOrder).not.toHaveBeenCalled();
    });
  });

  describe('actions', () => {
    it.each([
      [
        'outcome content',
        EventCardTestIds.outcomeContent('predict-next-outcome-event-1-yes'),
      ],
      ['card background', EventCardTestIds.background('kalshi', 'event-1')],
    ] as const)(
      'opens the Event from the %s without ordering',
      async (_, testId) => {
        const onPress = jest.fn();
        const onOrder = jest.fn();

        render(
          <EventCardStandard
            event={event([market('market-1')])}
            onPress={onPress}
            onOrder={onOrder}
          />,
        );

        await userEvent.setup().press(screen.getByTestId(testId));

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(onOrder).not.toHaveBeenCalled();
      },
    );

    it('opens the Event from a tradeable row bar and orders only from the pills', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();
      const value = event([market('market-1')]);

      render(
        <EventCardStandard event={value} onPress={onPress} onOrder={onOrder} />,
      );
      const user = userEvent.setup();

      await user.press(
        screen.getByTestId('predict-next-outcome-event-1-yes-bar'),
      );
      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onOrder).not.toHaveBeenCalled();

      await user.press(screen.getByTestId('predict-next-outcome-event-1-yes'));
      await user.press(screen.getByTestId('predict-next-outcome-event-1-no'));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onOrder).toHaveBeenCalledTimes(2);
      expect(onOrder).toHaveBeenNthCalledWith(
        1,
        value,
        value.markets[0],
        value.markets[0].outcomes[0],
      );
      expect(onOrder).toHaveBeenNthCalledWith(
        2,
        value,
        value.markets[0],
        value.markets[0].outcomes[1],
      );
    });

    it('orders the Yes Outcome of each tapped Market', () => {
      const onOrder = jest.fn();
      const value = event(threeMarkets());

      render(
        <EventCardStandard
          event={value}
          onPress={jest.fn()}
          onOrder={onOrder}
        />,
      );
      fireEvent.press(
        screen.getByTestId('predict-next-outcome-event-1-market-1-yes'),
      );
      fireEvent.press(
        screen.getByTestId('predict-next-outcome-event-1-market-2-yes'),
      );

      expect(onOrder).toHaveBeenCalledTimes(2);
      expect(onOrder).toHaveBeenNthCalledWith(
        1,
        value,
        value.markets[0],
        value.markets[0].outcomes[0],
      );
      expect(onOrder).toHaveBeenNthCalledWith(
        2,
        value,
        value.markets[1],
        value.markets[1].outcomes[0],
      );
    });

    it('shows a non-pressable neutral pill for an Outcome that is not tradeable', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();

      render(
        <EventCardStandard
          event={event([
            market('market-1', '0.31', { status: 'closed' }),
            market('market-2', '0.24'),
          ])}
          onPress={onPress}
          onOrder={onOrder}
        />,
      );

      const closedPill = screen.getByTestId(
        'predict-next-outcome-event-1-market-1-yes',
      );
      const activePill = screen.getByTestId(
        'predict-next-outcome-event-1-market-2-yes',
      );
      expect(closedPill).toHaveTextContent('31%');
      expect(closedPill).not.toHaveProp('accessibilityRole', 'button');
      expect(closedPill).toHaveStyle({
        borderColor: lightTheme.colors.border.muted,
        backgroundColor: 'transparent',
      });
      expect(within(closedPill).getByText('31%')).toHaveStyle({
        color: lightTheme.colors.text.alternative,
      });
      await userEvent.setup().press(closedPill);
      expect(onPress).not.toHaveBeenCalled();
      expect(onOrder).not.toHaveBeenCalled();

      expect(activePill).toBeEnabled();
      expect(activePill).toHaveProp('accessibilityRole', 'button');
    });

    it('shows non-pressable neutral pills without an order handler', async () => {
      const onPress = jest.fn();

      render(
        <EventCardStandard
          event={event([market('market-1')])}
          onPress={onPress}
        />,
      );

      const yesPill = screen.getByTestId('predict-next-outcome-event-1-yes');
      expect(yesPill).toHaveTextContent('42%');
      expect(yesPill).not.toHaveProp('accessibilityRole', 'button');
      expect(yesPill).toHaveStyle({
        borderColor: lightTheme.colors.border.muted,
        backgroundColor: 'transparent',
      });
      expect(within(yesPill).getByText('42%')).toHaveStyle({
        color: lightTheme.colors.text.alternative,
      });
      expect(
        screen.queryByRole('button', { name: /Election winner/ }),
      ).not.toBeOnTheScreen();

      await userEvent.setup().press(yesPill);

      expect(onPress).not.toHaveBeenCalled();
    });

    it.each([undefined, '0'])(
      'shows a disabled neutral "-" pill when Ask Price is %p',
      async (askPrice) => {
        const onOrder = jest.fn();
        const onPress = jest.fn();

        render(
          <EventCardStandard
            event={event([
              market('market-1', '0.42', {
                outcomes: [outcome('yes', askPrice), outcome('no', '0.58')],
              }),
            ])}
            onPress={onPress}
            onOrder={onOrder}
          />,
        );

        const yesPill = screen.getByTestId('predict-next-outcome-event-1-yes');
        expect(yesPill).toHaveTextContent(/^-$/);
        expect(yesPill).toBeDisabled();
        expect(yesPill).toHaveStyle({
          borderColor: lightTheme.colors.border.muted,
          backgroundColor: 'transparent',
        });
        expect(within(yesPill).getByText('-')).toHaveStyle({
          color: lightTheme.colors.text.alternative,
        });
        expect(
          screen.getByLabelText('Election winner, Yes price unavailable'),
        ).toBeOnTheScreen();
        expect(
          screen.queryByTestId('predict-next-outcome-event-1-yes-bar'),
        ).not.toBeOnTheScreen();

        await userEvent.setup().press(yesPill);
        expect(onOrder).not.toHaveBeenCalled();
        expect(onPress).not.toHaveBeenCalled();
      },
    );
  });
});

describe('EventCardStandard variants', () => {
  it.each([undefined, 'default'] as const)(
    'renders the default card for the %s variant',
    (variant) => {
      const [first, ...rest] = threeMarkets();

      render(
        <EventCardStandard
          event={event([
            { ...first, imageUrl: MARKET_IMAGE_URL('1') },
            ...rest,
          ])}
          variant={variant}
          onPress={jest.fn()}
        />,
      );

      expect(
        screen.getByTestId(
          'predict-next-outcome-event-1-market-1-yes-avatar',
          HIDDEN,
        ),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId('predict-next-outcome-event-1-market-3-yes'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-header-event-1'),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-event-category-event-1'),
      ).not.toBeOnTheScreen();
    },
  );
});

describe('EventCardStandard trending', () => {
  const EVENT_ID = 'KXGRAMMYAOTY-27';
  const SWIFT = `${EVENT_ID}-TS`;
  const EILISH = `${EVENT_ID}-BE`;
  const CARPENTER = `${EVENT_ID}-SC`;

  /** A nominee Market as the API sends it, named by its yes Outcome. */
  const nominee = (
    ticker: string,
    name: string,
    yesAskPrice: string,
    noAskPrice: string,
  ) => ({
    id: ticker,
    question: `Will ${name} win Album of the Year?`,
    status: 'active',
    imageUrl: `https://example.com/${ticker}.png`,
    outcomes: [
      { id: `${ticker}:yes`, side: 'yes', label: name, askPrice: yesAskPrice },
      {
        id: `${ticker}:no`,
        side: 'no',
        label: `Not ${name}`,
        askPrice: noAskPrice,
      },
    ],
  });

  /** The design's Event, read through the API contract. */
  const albumOfTheYear = (overrides: Record<string, unknown> = {}) =>
    parsePredictEvent({
      venueId: 'kalshi',
      id: EVENT_ID,
      title: 'Album of the Year',
      subtitle: 'Grammys · Tonight',
      category: 'Culture',
      closesAt: '2027-02-08T04:00:00Z',
      volume: '2100000',
      imageUrl: 'https://example.com/grammys.png',
      markets: [
        nominee(SWIFT, 'Taylor Swift', '0.34', '0.67'),
        nominee(EILISH, 'Billie Eilish', '0.22', '0.79'),
        nominee(CARPENTER, 'Sabrina Carpenter', '0.18', '0.83'),
      ],
      ...overrides,
    });

  const rowTestId = (marketId: string) =>
    `predict-next-outcome-row-${EVENT_ID}-${marketId}`;
  const priceTestId = (marketId: string) =>
    `predict-next-outcome-${EVENT_ID}-${marketId}-yes`;
  const liveTestId = `predict-next-event-live-${EVENT_ID}`;

  const renderCard = (
    props: Partial<React.ComponentProps<typeof EventCardStandard>> = {},
  ) =>
    render(
      <EventCardStandard
        event={albumOfTheYear()}
        variant="trending"
        onPress={jest.fn()}
        {...props}
      />,
    );

  beforeEach(() => {
    mockIsEventLive.mockImplementation(actualIsEventLive);
  });

  describe('container', () => {
    it('uses the elevated1 surface, 20pt radius, muted border, and 16pt vertical padding with no horizontal padding', () => {
      renderCard();

      const card = screen.getByTestId(`predict-next-event-kalshi-${EVENT_ID}`);
      const style = StyleSheet.flatten(card.props.style);
      expect(style).toMatchObject({
        backgroundColor: lightTheme.colors.background.elevated1,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: lightTheme.colors.border.muted,
        paddingTop: 16,
        paddingBottom: 16,
      });
      expect(style.paddingLeft).toBeUndefined();
      expect(style.paddingRight).toBeUndefined();
    });

    it('uses dark theme elevated1 surface and muted border in dark mode', () => {
      render(
        <ThemeProvider theme={Theme.Dark}>
          <EventCardStandard
            event={albumOfTheYear()}
            variant="trending"
            onPress={jest.fn()}
          />
        </ThemeProvider>,
      );

      expect(
        screen.getByTestId(`predict-next-event-kalshi-${EVENT_ID}`),
      ).toHaveStyle({
        backgroundColor: darkTheme.colors.background.elevated1,
        borderColor: darkTheme.colors.border.muted,
      });
    });
  });

  describe('header', () => {
    it('shows the Category in caps', () => {
      renderCard();

      expect(
        screen.getByTestId(`predict-next-event-category-${EVENT_ID}`),
      ).toHaveTextContent('CULTURE');
    });

    it('translates a canonical category ID in caps', () => {
      renderCard({
        event: albumOfTheYear({ category: 'science-and-technology' }),
      });

      expect(
        screen.getByTestId(`predict-next-event-category-${EVENT_ID}`),
      ).toHaveTextContent('SCIENCE AND TECHNOLOGY');
    });

    it('draws the dashed divider below the header', () => {
      renderCard();

      expect(
        screen.getByTestId(`predict-next-event-header-${EVENT_ID}-divider`),
      ).toHaveStyle({ borderStyle: 'dashed' });
    });

    it.each([undefined, '', '   '])(
      'falls back to the title in caps when Category is %p',
      (category) => {
        renderCard({ event: albumOfTheYear({ category }) });

        expect(
          screen.getByTestId(`predict-next-event-category-${EVENT_ID}`),
        ).toHaveTextContent('ALBUM OF THE YEAR');
      },
    );

    it('shows a LIVE marker in the success color while the Event is live', () => {
      mockIsEventLive.mockReturnValue(true);

      renderCard();

      expect(screen.getByTestId(liveTestId)).toHaveTextContent('LIVE');
      expect(
        screen.getByTestId(`predict-next-event-live-dot-${EVENT_ID}`),
      ).toHaveStyle({
        width: 8,
        height: 8,
        backgroundColor: lightTheme.colors.success.default,
      });
      expect(screen.getByText('LIVE')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });
    });

    it('has no LIVE marker for a non-game Event, which is never live yet', () => {
      renderCard();

      expect(mockIsEventLive).toHaveBeenCalledWith(albumOfTheYear());
      expect(screen.queryByTestId(liveTestId)).not.toBeOnTheScreen();
      expect(screen.queryByText('LIVE')).not.toBeOnTheScreen();
      expect(
        screen.getByTestId(`predict-next-event-header-${EVENT_ID}-divider`),
      ).toBeOnTheScreen();
    });

    it.each([undefined, 'default'] as const)(
      'has no LIVE marker or header with the %s variant',
      (variant) => {
        mockIsEventLive.mockReturnValue(true);

        renderCard({ variant });

        expect(screen.queryByTestId(liveTestId)).not.toBeOnTheScreen();
        expect(screen.queryByText('LIVE')).not.toBeOnTheScreen();
        expect(
          screen.queryByTestId(`predict-next-event-header-${EVENT_ID}`),
        ).not.toBeOnTheScreen();
      },
    );
  });

  describe('title', () => {
    it('shows the title and the subtitle', () => {
      renderCard();

      expect(screen.getByText('Album of the Year')).toBeOnTheScreen();
      expect(
        screen.getByTestId(`predict-next-event-subtitle-${EVENT_ID}`),
      ).toHaveTextContent('Grammys · Tonight');
    });

    it('falls back to the close date without a subtitle', () => {
      renderCard({ event: albumOfTheYear({ subtitle: undefined }) });

      expect(
        screen.getByTestId(`predict-next-event-subtitle-${EVENT_ID}`),
      ).toHaveTextContent('Closes Feb 2027', { exact: true });
    });
  });

  describe('volume footer', () => {
    it('shows the volume at the bottom of the card, not in the subtitle', () => {
      renderCard();

      expect(
        screen.getByTestId(`predict-next-event-subtitle-${EVENT_ID}`),
      ).not.toHaveTextContent('$2.1M');
      expect(
        screen.getByTestId(`predict-next-event-volume-${EVENT_ID}`),
      ).toHaveTextContent('$2.1M vol.', { exact: true });
    });

    it('omits the footer when the Event has no volume', () => {
      renderCard({ event: albumOfTheYear({ volume: undefined }) });

      expect(
        screen.queryByTestId(EventCardTestIds.volumeFooter(EVENT_ID)),
      ).not.toBeOnTheScreen();
    });

    it('opens the Event from the footer without ordering', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();

      renderCard({ onPress, onOrder });

      await userEvent
        .setup()
        .press(screen.getByTestId(EventCardTestIds.volumeFooter(EVENT_ID)));

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onOrder).not.toHaveBeenCalled();
    });
  });

  describe('rows', () => {
    it('shows one row per Market, two at most', () => {
      renderCard();

      expect(screen.getAllByTestId(/^predict-next-outcome-row-/)).toHaveLength(
        2,
      );
      expect(screen.getByTestId(rowTestId(SWIFT))).toBeOnTheScreen();
      expect(screen.getByTestId(rowTestId(EILISH))).toBeOnTheScreen();
      expect(screen.queryByTestId(rowTestId(CARPENTER))).not.toBeOnTheScreen();
      expect(screen.queryByText('Sabrina Carpenter')).not.toBeOnTheScreen();
    });

    it('names each row by its yes Outcome in BodySm, then a placeholder rank and its percentage price', () => {
      renderCard();

      const first = within(screen.getByTestId(rowTestId(SWIFT)));
      expect(first.getByText('Taylor Swift')).toHaveStyle({
        fontSize: 14,
        lineHeight: 22,
      });
      expect(first.getByText('Leads')).toHaveStyle({
        fontSize: 12,
        lineHeight: 20,
      });
      expect(first.getByText('34%')).toBeOnTheScreen();
      expect(
        screen.getByLabelText('Album of the Year, Taylor Swift 34%'),
      ).toBeOnTheScreen();

      const second = within(screen.getByTestId(rowTestId(EILISH)));
      expect(second.getByText('Billie Eilish')).toBeOnTheScreen();
      expect(second.getByText('Second')).toBeOnTheScreen();
      expect(second.getByText('22%')).toBeOnTheScreen();

      expect(
        screen.queryByText('Will Taylor Swift win Album of the Year?'),
      ).not.toBeOnTheScreen();
    });

    it.each([undefined, '0', '1'])(
      'shows a disabled neutral "-" pill and price unavailable label when Ask Price is %p',
      async (askPrice) => {
        const album = albumOfTheYear();
        const [swift, ...others] = album.markets;
        const onPress = jest.fn();
        const onOrder = jest.fn();

        renderCard({
          event: {
            ...album,
            markets: [
              {
                ...swift,
                outcomes: [
                  {
                    ...swift.outcomes[0],
                    askPrice: askPrice as PredictDecimal | undefined,
                  },
                  swift.outcomes[1],
                ],
              },
              ...others,
            ],
          },
          onPress,
          onOrder,
        });

        const pill = screen.getByTestId(priceTestId(SWIFT));
        expect(pill).toHaveTextContent(/^-$/);
        expect(pill).toBeDisabled();
        expect(pill).toHaveStyle({
          borderColor: lightTheme.colors.border.muted,
          backgroundColor: 'transparent',
        });
        expect(within(pill).getByText('-')).toHaveStyle({
          color: lightTheme.colors.text.alternative,
        });
        expect(
          screen.getByLabelText(
            'Album of the Year, Taylor Swift price unavailable',
          ),
        ).toBeOnTheScreen();

        await userEvent.setup().press(pill);
        expect(onPress).not.toHaveBeenCalled();
        expect(onOrder).not.toHaveBeenCalled();
      },
    );

    it('labels rows by position, not by price', () => {
      const album = albumOfTheYear();
      const [swift, eilish, carpenter] = album.markets;

      renderCard({ event: { ...album, markets: [carpenter, eilish, swift] } });

      expect(
        within(screen.getByTestId(rowTestId(CARPENTER))).getByText('Leads'),
      ).toBeOnTheScreen();
      expect(
        within(screen.getByTestId(rowTestId(EILISH))).getByText('Second'),
      ).toBeOnTheScreen();
    });

    it.each([
      ['0.003', '<1%'],
      ['0.999', '>99%'],
    ])(
      'keeps a sub-cent or near-one yes Ask Price of %s open as %s',
      (askPrice, expected) => {
        const album = albumOfTheYear();
        const [swift, ...others] = album.markets;

        renderCard({
          event: {
            ...album,
            markets: [
              {
                ...swift,
                outcomes: [
                  {
                    ...swift.outcomes[0],
                    askPrice: askPrice as PredictDecimal,
                  },
                  swift.outcomes[1],
                ],
              },
              ...others,
            ],
          },
        });

        expect(screen.getByTestId(priceTestId(SWIFT))).toHaveTextContent(
          expected,
        );
      },
    );

    it('prices each row in the shared 64x40 green quote pill', () => {
      renderCard({ onOrder: jest.fn() });

      const pill = screen.getByTestId(priceTestId(SWIFT));
      expect(pill).toHaveStyle({
        height: 40,
        minWidth: 64,
        borderRadius: 9999,
        borderWidth: 1,
        borderColor: lightTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(within(pill).getByText('34%')).toHaveStyle({
        color: lightTheme.colors.success.default,
      });
    });

    it('has no avatar and no price bar', () => {
      renderCard();

      const hidden = { includeHiddenElements: true };
      expect(screen.queryAllByTestId(/avatar/, hidden)).toHaveLength(0);
      expect(screen.queryAllByTestId(/-bar$/, hidden)).toHaveLength(0);
    });

    it('skips a Market without a yes Outcome', () => {
      const album = albumOfTheYear();
      const [swift, ...others] = album.markets;
      const [, no] = swift.outcomes;

      renderCard({
        event: {
          ...album,
          markets: [{ ...swift, outcomes: [no, no] }, ...others],
        },
      });

      expect(screen.queryByTestId(rowTestId(SWIFT))).not.toBeOnTheScreen();
      expect(
        within(screen.getByTestId(rowTestId(EILISH))).getByText('Leads'),
      ).toBeOnTheScreen();
      expect(
        within(screen.getByTestId(rowTestId(CARPENTER))).getByText('Second'),
      ).toBeOnTheScreen();
    });
  });

  describe('actions', () => {
    it('orders the yes Outcome of each tapped price without opening the Event', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();
      const album = albumOfTheYear();

      renderCard({ event: album, onPress, onOrder });

      const user = userEvent.setup();
      await user.press(screen.getByTestId(priceTestId(SWIFT)));
      await user.press(screen.getByTestId(priceTestId(EILISH)));

      expect(onPress).not.toHaveBeenCalled();
      expect(onOrder).toHaveBeenCalledTimes(2);
      expect(onOrder).toHaveBeenNthCalledWith(
        1,
        album,
        album.markets[0],
        album.markets[0].outcomes[0],
      );
      expect(onOrder).toHaveBeenNthCalledWith(
        2,
        album,
        album.markets[1],
        album.markets[1].outcomes[0],
      );
    });

    it.each([
      ['category header', EventCardTestIds.trendingHeaderContent(EVENT_ID)],
      ['event header', `predict-next-event-content-kalshi-${EVENT_ID}`],
      [
        'first outcome row',
        EventCardTestIds.outcomeContent(priceTestId(SWIFT)),
      ],
      [
        'second outcome row',
        EventCardTestIds.outcomeContent(priceTestId(EILISH)),
      ],
    ] as const)(
      'opens the Event from the %s without ordering',
      async (_, testId) => {
        const onPress = jest.fn();
        const onOrder = jest.fn();

        renderCard({ onPress, onOrder });

        await userEvent.setup().press(screen.getByTestId(testId));

        expect(onPress).toHaveBeenCalledTimes(1);
        expect(onOrder).not.toHaveBeenCalled();
      },
    );

    it('opens the Event from the card background without ordering', async () => {
      const onPress = jest.fn();
      const onOrder = jest.fn();

      renderCard({ onPress, onOrder });

      await userEvent
        .setup()
        .press(
          screen.getByTestId(EventCardTestIds.background('kalshi', EVENT_ID)),
        );

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(onOrder).not.toHaveBeenCalled();
    });

    it('shows a non-pressable neutral pill for a Market that is not tradeable', async () => {
      const album = albumOfTheYear();
      const [swift, ...others] = album.markets;
      const onPress = jest.fn();
      const onOrder = jest.fn();

      renderCard({
        event: {
          ...album,
          markets: [{ ...swift, status: 'closed' }, ...others],
        },
        onPress,
        onOrder,
      });

      const closedPill = screen.getByTestId(priceTestId(SWIFT));
      expect(closedPill).toHaveTextContent('34%');
      expect(closedPill).not.toHaveProp('accessibilityRole', 'button');
      expect(closedPill).toHaveStyle({
        borderColor: lightTheme.colors.border.muted,
        backgroundColor: 'transparent',
      });
      expect(within(closedPill).getByText('34%')).toHaveStyle({
        color: lightTheme.colors.text.alternative,
      });
      await userEvent.setup().press(closedPill);
      expect(onPress).not.toHaveBeenCalled();
      expect(onOrder).not.toHaveBeenCalled();

      expect(screen.getByTestId(priceTestId(EILISH))).toBeEnabled();
      expect(screen.getByTestId(priceTestId(EILISH))).toHaveProp(
        'accessibilityRole',
        'button',
      );
    });

    it('shows non-pressable pills without an order handler', async () => {
      const onPress = jest.fn();
      renderCard({ onPress });

      expect(screen.getByTestId(priceTestId(SWIFT))).toHaveTextContent('34%');
      expect(screen.getByTestId(priceTestId(EILISH))).toHaveTextContent('22%');
      expect(screen.getByTestId(priceTestId(SWIFT))).not.toHaveProp(
        'accessibilityRole',
        'button',
      );
      expect(screen.getByTestId(priceTestId(EILISH))).not.toHaveProp(
        'accessibilityRole',
        'button',
      );
      expect(
        screen.queryByRole('button', {
          name: 'Album of the Year, Taylor Swift 34%',
        }),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByRole('button', {
          name: 'Album of the Year, Billie Eilish 22%',
        }),
      ).not.toBeOnTheScreen();

      await userEvent.setup().press(screen.getByTestId(priceTestId(SWIFT)));

      expect(onPress).not.toHaveBeenCalled();
    });
  });
});
