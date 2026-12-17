import React from 'react';
import { StyleSheet } from 'react-native';
import {
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import { Image as ExpoImage } from 'expo-image';
import { Theme, ThemeProvider } from '@metamask/design-system-twrnc-preset';
import { darkTheme, lightTheme } from '@metamask/design-tokens';
import type {
  PredictDecimal,
  PredictEntityId,
  PredictEvent,
  PredictMarket,
  PredictOutcome,
  PredictVenueId,
} from '../../../types';
import { EventCard } from './EventCard';

const outcome = (side: 'yes' | 'no', askPrice?: string): PredictOutcome => ({
  id: `${side}-outcome` as PredictEntityId,
  side,
  label: side === 'yes' ? 'Yes' : 'No',
  askPrice: askPrice as PredictDecimal | undefined,
});

const market = (): PredictMarket => ({
  id: 'market-1' as PredictEntityId,
  question: 'Question',
  status: 'active',
  outcomes: [outcome('yes'), outcome('no')],
});

const event = (): PredictEvent => ({
  id: 'event-1' as PredictEntityId,
  venueId: 'kalshi' as PredictVenueId,
  title: 'Election winner',
  markets: [market()],
});

describe('EventCard.Root', () => {
  it('grows to fill the height its container gives it', () => {
    render(
      <EventCard.Root testID="card-root" className="gap-3 py-4">
        <EventCard.Title>Election winner</EventCard.Title>
      </EventCard.Root>,
    );

    expect(
      StyleSheet.flatten(screen.getByTestId('card-root').props.style),
    ).toMatchObject({ flexGrow: 1 });
  });

  it('uses the elevated1 surface, 20pt radius, muted border, and default padding', () => {
    render(
      <EventCard.Root testID="card-root">
        <EventCard.Title>Election winner</EventCard.Title>
      </EventCard.Root>,
    );

    const card = screen.getByTestId('card-root');
    expect(card).toHaveStyle({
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
        <EventCard.Root testID="card-root">
          <EventCard.Title>Election winner</EventCard.Title>
        </EventCard.Root>
      </ThemeProvider>,
    );

    expect(screen.getByTestId('card-root')).toHaveStyle({
      backgroundColor: darkTheme.colors.background.elevated1,
      borderColor: darkTheme.colors.border.muted,
    });
  });

  it('keeps the shared outline and default surface when className overrides layout', () => {
    render(
      <EventCard.Root testID="card-root" className="gap-3 py-4">
        <EventCard.Title>Election winner</EventCard.Title>
      </EventCard.Root>,
    );

    const style = StyleSheet.flatten(
      screen.getByTestId('card-root').props.style,
    );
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

  it('keeps the shared outline when className sets another surface or radius', () => {
    render(
      <EventCard.Root
        testID="card-root"
        className="rounded-2xl border-0 bg-section p-4"
      >
        <EventCard.Title>Election winner</EventCard.Title>
      </EventCard.Root>,
    );

    expect(screen.getByTestId('card-root')).toHaveStyle({
      backgroundColor: lightTheme.colors.background.section,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: lightTheme.colors.border.muted,
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
    });
  });
});

describe('EventCard primitives', () => {
  it('composes header content with BodySm title and BodyXs subtitle', () => {
    render(
      <EventCard.Header>
        <EventCard.Title>Election winner</EventCard.Title>
        <EventCard.Subtitle testID="event-subtitle">
          Closes Jul 2028
        </EventCard.Subtitle>
      </EventCard.Header>,
    );

    expect(screen.getByText('Election winner')).toHaveStyle({
      fontSize: 14,
      lineHeight: 22,
      color: lightTheme.colors.text.default,
    });
    const subtitle = screen.getByTestId('event-subtitle');
    expect(subtitle).toHaveTextContent('Closes Jul 2028', { exact: true });
    expect(subtitle).toHaveStyle({
      fontSize: 12,
      lineHeight: 20,
      color: lightTheme.colors.text.alternative,
    });
  });

  it('composes footer metadata and its action', () => {
    const onPress = jest.fn();
    render(
      <EventCard.Footer>
        <EventCard.FooterLeading>
          <EventCard.MetadataTag>Politics</EventCard.MetadataTag>
          <EventCard.Volume value="1500000" />
        </EventCard.FooterLeading>
        <EventCard.MoreMarkets count={2} onPress={onPress} />
      </EventCard.Footer>,
    );

    expect(screen.getByText('Politics')).toBeOnTheScreen();
    expect(screen.getByText('$1.5M vol.')).toBeOnTheScreen();
    fireEvent.press(screen.getByLabelText('+2 more'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('omits absent volume and an empty market action', () => {
    render(
      <EventCard.Footer>
        <EventCard.FooterLeading>
          <EventCard.Volume />
        </EventCard.FooterLeading>
        <EventCard.MoreMarkets count={0} />
      </EventCard.Footer>,
    );

    expect(screen.queryByText(/vol\.$/)).toBeNull();
    expect(screen.queryByText(/more$/)).toBeNull();
  });

  it('shows the volume in the volume footer', () => {
    render(
      <EventCard.VolumeFooter
        volume="4200000"
        onPress={jest.fn()}
        testID="volume-footer"
        volumeTestID="volume-text"
      />,
    );

    expect(screen.getByTestId('volume-text')).toHaveTextContent('$4.2M vol.', {
      exact: true,
    });
  });

  it('opens the Event when the volume footer is pressed', () => {
    const onPress = jest.fn();
    render(
      <EventCard.VolumeFooter
        volume="4200000"
        onPress={onPress}
        testID="volume-footer"
      />,
    );

    fireEvent.press(screen.getByTestId('volume-footer'));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('pins the volume footer to the bottom of the card with an auto top margin', () => {
    render(
      <EventCard.Root testID="card-root">
        <EventCard.VolumeFooter
          volume="4200000"
          onPress={jest.fn()}
          testID="volume-footer"
          volumeTestID="volume-text"
        />
      </EventCard.Root>,
    );

    // The touch target's wrapper carries the margin, so walk up to the first ancestor that has one.
    let node = screen.getByTestId('volume-footer').parent;
    while (
      node &&
      StyleSheet.flatten(node.props.style)?.marginTop === undefined
    ) {
      node = node.parent;
    }
    expect(StyleSheet.flatten(node?.props.style)).toMatchObject({
      marginTop: 'auto',
    });
  });

  it('renders no volume footer without a volume', () => {
    render(
      <EventCard.VolumeFooter
        onPress={jest.fn()}
        testID="volume-footer"
        volumeTestID="volume-text"
      />,
    );

    expect(screen.queryByTestId('volume-footer')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('volume-text')).not.toBeOnTheScreen();
  });
});

describe('EventCard.OutcomeRow', () => {
  // The row avatar is decorative and hidden from assistive technology.
  const HIDDEN = { includeHiddenElements: true };

  const renderRow = ({
    side = 'yes',
    askPrice,
    imageUrl,
    onOrder,
    status = 'active',
  }: {
    side?: 'yes' | 'no';
    askPrice?: string;
    imageUrl?: string;
    onOrder?: () => void;
    status?: PredictMarket['status'];
  } = {}) => {
    const value = event();
    const valueMarket = { ...value.markets[0], status };
    const valueOutcome = outcome(side, askPrice);

    const view = render(
      <EventCard.OutcomeRow
        event={value}
        market={valueMarket}
        outcome={valueOutcome}
        imageUrl={imageUrl}
        onOrder={onOrder}
        testID={`predict-next-outcome-event-1-${side}`}
      />,
    );

    return { value, valueMarket, valueOutcome, rerender: view.rerender };
  };

  it('shows the outcome label in BodySm, percentage price, and chance without a multiplier', () => {
    renderRow({ askPrice: '0.42' });

    expect(screen.getByText('Yes')).toHaveStyle({
      fontSize: 14,
      lineHeight: 22,
    });
    expect(screen.getByText('42%')).toBeOnTheScreen();
    expect(screen.queryByText('2.38x')).not.toBeOnTheScreen();
    expect(
      screen.getByTestId('predict-next-outcome-event-1-yes-bar'),
    ).toHaveStyle({ width: '42%' });
  });

  it('draws a green chance bar for a yes outcome', () => {
    renderRow({ side: 'yes', askPrice: '0.5' });

    expect(
      screen.getByTestId('predict-next-outcome-event-1-yes-bar'),
    ).toHaveStyle({ backgroundColor: lightTheme.colors.success.default });
  });

  it('draws a red chance bar and red quote pill for a no outcome', () => {
    const onOrder = jest.fn();
    const { value, valueMarket, valueOutcome } = renderRow({
      side: 'no',
      askPrice: '0.58',
      onOrder,
    });

    expect(
      screen.getByTestId('predict-next-outcome-event-1-no-bar'),
    ).toHaveStyle({
      width: '58%',
      backgroundColor: lightTheme.colors.error.default,
    });

    const pill = screen.getByTestId('predict-next-outcome-event-1-no');
    expect(pill).toHaveStyle({
      minWidth: 64,
      height: 40,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: lightTheme.colors.error.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('58%')).toHaveStyle({
      color: lightTheme.colors.error.default,
    });

    fireEvent.press(pill);

    expect(onOrder).toHaveBeenCalledWith(value, valueMarket, valueOutcome);
  });

  it('shows a non-pressable neutral pill for a no outcome without an order handler', () => {
    renderRow({ side: 'no', askPrice: '0.58' });

    const pill = screen.getByTestId('predict-next-outcome-event-1-no');
    expect(pill).toHaveTextContent('58%');
    expect(pill).toHaveStyle({
      borderColor: lightTheme.colors.border.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('58%')).toHaveStyle({
      color: lightTheme.colors.text.alternative,
    });
    expect(pill).not.toHaveProp('accessibilityRole', 'button');
  });

  it('labels the price with the Event title, Outcome, and percentage price', () => {
    renderRow({ askPrice: '0.42' });

    expect(screen.getByLabelText('Election winner, Yes 42%')).toBeOnTheScreen();
  });

  it.each([undefined, '0', '-0.1', '1'])(
    'shows a disabled neutral "-" pill and price unavailable label when Ask Price is %p',
    (askPrice) => {
      const onOrder = jest.fn();
      renderRow({ askPrice, onOrder });

      const pill = screen.getByTestId('predict-next-outcome-event-1-yes');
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
        screen.getByLabelText('Election winner, Yes price unavailable'),
      ).toBeOnTheScreen();
      expect(
        screen.queryByTestId('predict-next-outcome-event-1-yes-bar'),
      ).toBeNull();

      fireEvent.press(pill);
      expect(onOrder).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['0.003', '<1%'],
    ['0.999', '>99%'],
  ])(
    'keeps a sub-cent or near-one Ask Price of %s open as %s',
    (askPrice, expected) => {
      renderRow({ askPrice });

      expect(screen.getByText(expected)).toBeOnTheScreen();
    },
  );

  it('shows the avatar image when one is given', () => {
    renderRow({ askPrice: '0.42', imageUrl: 'https://example.com/a.png' });

    expect(
      screen.getByTestId(
        'predict-next-outcome-event-1-yes-avatar-image',
        HIDDEN,
      ),
    ).toBeOnTheScreen();
  });

  it('hides the decorative avatar from screen readers', () => {
    renderRow({ askPrice: '0.42', imageUrl: 'https://example.com/a.png' });

    const avatar = screen.getByTestId(
      'predict-next-outcome-event-1-yes-avatar',
      HIDDEN,
    );
    const image = screen.getByTestId(
      'predict-next-outcome-event-1-yes-avatar-image',
      HIDDEN,
    );

    expect(avatar).toHaveProp('accessibilityElementsHidden', true);
    expect(avatar).toHaveProp(
      'importantForAccessibility',
      'no-hide-descendants',
    );
    expect(image).toHaveProp('accessible', false);
    expect(
      screen.queryByTestId('predict-next-outcome-event-1-yes-avatar'),
    ).not.toBeOnTheScreen();
  });

  it('removes the avatar when imageUrl fails to load', () => {
    renderRow({
      askPrice: '0.42',
      imageUrl: 'https://example.com/market.png',
    });

    fireEvent(
      screen.getByTestId(
        'predict-next-outcome-event-1-yes-avatar-image',
        HIDDEN,
      ),
      'error',
    );

    expect(
      screen.queryByTestId('predict-next-outcome-event-1-yes-avatar', HIDDEN),
    ).not.toBeOnTheScreen();
  });

  it('resets avatar error state when recycled with a new imageUrl', () => {
    const { value, valueMarket, valueOutcome, rerender } = renderRow({
      askPrice: '0.42',
      imageUrl: 'https://example.com/broken.png',
    });

    fireEvent(
      screen.getByTestId(
        'predict-next-outcome-event-1-yes-avatar-image',
        HIDDEN,
      ),
      'error',
    );
    expect(
      screen.queryByTestId('predict-next-outcome-event-1-yes-avatar', HIDDEN),
    ).not.toBeOnTheScreen();

    rerender(
      <EventCard.OutcomeRow
        event={value}
        market={valueMarket}
        outcome={valueOutcome}
        imageUrl="https://example.com/next.png"
        testID="predict-next-outcome-event-1-yes"
      />,
    );

    expect(
      screen.getByTestId(
        'predict-next-outcome-event-1-yes-avatar-image',
        HIDDEN,
      ),
    ).toHaveProp('source', 'https://example.com/next.png');
  });

  it('updates the avatar image in place when imageUrl changes without a prior error', () => {
    const { value, valueMarket, valueOutcome, rerender } = renderRow({
      askPrice: '0.42',
      imageUrl: 'https://example.com/first.png',
    });

    const before = screen.getByTestId(
      'predict-next-outcome-event-1-yes-avatar-image',
      HIDDEN,
    );

    rerender(
      <EventCard.OutcomeRow
        event={value}
        market={valueMarket}
        outcome={valueOutcome}
        imageUrl="https://example.com/second.png"
        testID="predict-next-outcome-event-1-yes"
      />,
    );

    const after = screen.getByTestId(
      'predict-next-outcome-event-1-yes-avatar-image',
      HIDDEN,
    );
    expect(after).toBe(before);
    expect(after).toHaveProp('source', 'https://example.com/second.png');
  });

  it('renders the row avatar without testIDs when testID is omitted', () => {
    const value = event();
    const valueMarket = value.markets[0];
    const valueOutcome = outcome('yes', '0.42');

    const view = render(
      <EventCard.OutcomeRow
        event={value}
        market={valueMarket}
        outcome={valueOutcome}
        imageUrl="https://example.com/a.png"
      />,
    );

    const image = view.UNSAFE_getByType(ExpoImage);
    expect(image.props.source).toBe('https://example.com/a.png');
    expect(image.props.testID).toBeUndefined();
    expect(screen.queryAllByTestId(/avatar/, HIDDEN)).toHaveLength(0);
  });

  it('renders no avatar without an image', () => {
    renderRow({ askPrice: '0.42' });

    expect(
      screen.queryByTestId('predict-next-outcome-event-1-yes-avatar', HIDDEN),
    ).not.toBeOnTheScreen();
    expect(screen.getByText('Yes')).toBeOnTheScreen();
  });

  it('omits the chance when Ask Price is missing', () => {
    renderRow();

    expect(
      screen.queryByTestId('predict-next-outcome-event-1-yes-bar'),
    ).toBeNull();
  });

  it('renders the shared 64x40 green quote pill and emits the selected Event, Market, and Outcome', () => {
    const onOrder = jest.fn();
    const { value, valueMarket, valueOutcome } = renderRow({
      askPrice: '0.42',
      onOrder,
    });

    const pill = screen.getByTestId('predict-next-outcome-event-1-yes');
    expect(pill).toHaveStyle({
      minWidth: 64,
      height: 40,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: lightTheme.colors.success.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('42%')).toHaveStyle({
      color: lightTheme.colors.success.default,
    });

    fireEvent.press(pill);

    expect(onOrder).toHaveBeenCalledWith(value, valueMarket, valueOutcome);
  });

  it('shows a non-pressable neutral pill without an order handler', () => {
    renderRow({ askPrice: '0.42' });

    const pill = screen.getByTestId('predict-next-outcome-event-1-yes');
    expect(pill).toHaveTextContent('42%');
    expect(pill).toHaveStyle({
      borderColor: lightTheme.colors.border.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('42%')).toHaveStyle({
      color: lightTheme.colors.text.alternative,
    });
    expect(pill).not.toHaveProp('accessibilityRole', 'button');
    expect(screen.getByLabelText('Election winner, Yes 42%')).toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Election winner, Yes 42%' }),
    ).not.toBeOnTheScreen();
  });

  it('shows a non-pressable neutral pill when the Market is not active', () => {
    const onOrder = jest.fn();
    renderRow({ askPrice: '0.42', onOrder, status: 'closed' });

    const pill = screen.getByTestId('predict-next-outcome-event-1-yes');
    expect(pill).toHaveTextContent('42%');
    expect(pill).toHaveStyle({
      borderColor: lightTheme.colors.border.muted,
      backgroundColor: 'transparent',
    });
    expect(within(pill).getByText('42%')).toHaveStyle({
      color: lightTheme.colors.text.alternative,
    });
    expect(pill).not.toHaveProp('accessibilityRole', 'button');

    fireEvent.press(pill);

    expect(onOrder).not.toHaveBeenCalled();
  });
});

describe('EventCard.HeaderRow', () => {
  it('lays out leading and trailing content above a dashed divider', () => {
    render(
      <EventCard.HeaderRow testID="header">
        <EventCard.HeaderRow.Title testID="header-title">
          Panthers vs. Eagles
        </EventCard.HeaderRow.Title>
        <EventCard.HeaderRow.Meta testID="header-meta">
          NFL
        </EventCard.HeaderRow.Meta>
      </EventCard.HeaderRow>,
    );

    const title = screen.getByTestId('header-title');
    const meta = screen.getByTestId('header-meta');
    expect(title).toHaveTextContent('Panthers vs. Eagles');
    expect(title).toHaveProp('numberOfLines', 1);
    expect(meta).toHaveTextContent('NFL');
    expect(meta).toHaveStyle({ color: lightTheme.colors.text.alternative });
    expect(screen.getByTestId('header-row')).toHaveStyle({
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    });
    const divider = screen.getByTestId('header-divider');
    expect(divider).toHaveStyle({
      borderStyle: 'dashed',
      borderColor: lightTheme.colors.border.muted,
    });
  });

  it('keeps the Title at 60% of the row or more, so a long Meta truncates beside it', () => {
    render(
      <EventCard.HeaderRow>
        <EventCard.HeaderRow.Title testID="header-title">
          Los Angeles Lakers vs. Boston Celtics
        </EventCard.HeaderRow.Title>
        <EventCard.HeaderRow.Meta testID="header-meta">
          National Basketball Association Regular Season
        </EventCard.HeaderRow.Meta>
      </EventCard.HeaderRow>,
    );

    const title = screen.getByTestId('header-title');
    expect(title).toHaveStyle({ flexGrow: 1, minWidth: '60%' });
    expect(title).toHaveProp('numberOfLines', 1);
    const meta = screen.getByTestId('header-meta');
    expect(meta).toHaveStyle({ flexShrink: 1 });
    expect(meta).not.toHaveStyle({ maxWidth: expect.anything() });
    expect(meta).toHaveProp('numberOfLines', 1);
  });

  it('accepts any element on either side', () => {
    render(
      <EventCard.HeaderRow>
        <EventCard.HeaderRow.Meta>Sports</EventCard.HeaderRow.Meta>
        <EventCard.MetadataTag testID="trailing-tag">
          LIVE
        </EventCard.MetadataTag>
      </EventCard.HeaderRow>,
    );

    expect(screen.getByText('Sports')).toBeOnTheScreen();
    expect(screen.getByTestId('trailing-tag')).toHaveTextContent('LIVE');
  });
});
