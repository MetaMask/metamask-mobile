import React from 'react';
import {
  act,
  fireEvent,
  isHiddenFromAccessibility,
  render,
  screen,
} from '@testing-library/react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { mockTheme } from '../../../../../util/theme';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import cryptoUpDownPriceTbdFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-price-tbd.json';
import cryptoUpDownInitializedFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-initialized.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type {
  PredictDecimal,
  PredictEvent,
  PredictOutcome,
  PredictTimestamp,
} from '../../types';
import {
  useLiveIndexSeries,
  useLiveWindowAllowed,
  useLiveWindowVisible,
  usePriceToBeatRefresh,
  useSharedNowMs,
  useWindowRollover,
  type LiveIndexSeries,
} from '../window';
import { EventCardUpDown } from './EventCardUpDown';
import { EventCardUpDownTestIds as TestIds } from './EventCardUpDown.testIds';

jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: { log: jest.fn() },
}));
jest.mock('../window', () => ({
  ...jest.requireActual('../window'),
  useLiveIndexSeries: jest.fn(),
  useLiveWindowAllowed: jest.fn(),
  useLiveWindowVisible: jest.fn(),
  usePriceToBeatRefresh: jest.fn(),
  useSharedNowMs: jest.fn(),
  useWindowRollover: jest.fn(),
}));

const [LIVE_EVENT] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const [TBD_EVENT] = parsePredictFeed(cryptoUpDownPriceTbdFeed).events;
const OPENS_AT = Date.parse('2026-11-26T23:00:00.000Z');
const CLOSES_AT = Date.parse('2026-11-26T23:15:00.000Z');
const ID = LIVE_EVENT.id;

const point = (minute: number, value: string) => ({
  time: new Date(OPENS_AT + minute * 60_000).toISOString() as PredictTimestamp,
  value,
});

const series = (
  status: LiveIndexSeries['status'],
  average60s?: string,
  values: string[] = average60s ? [average60s] : [],
): LiveIndexSeries => ({
  status,
  points: values.map((value, index) => point(index, value)),
  errorCount: 0,
  latest: average60s
    ? ({ average60s } as NonNullable<LiveIndexSeries['latest']>)
    : undefined,
});

/** The shared clock and the wall clock (read on a pill press) agree. */
const givenNow = (nowMs: number) => {
  jest.mocked(useSharedNowMs).mockReturnValue(nowMs);
  jest.spyOn(Date, 'now').mockReturnValue(nowMs);
};
/**
 * A clock that pushes its time to the mounted card, like the real shared
 * clock: the memoised status line re-renders on a tick, not on a rerender.
 */
const givenTickingClock = (startMs: number) => {
  let nowMs = startMs;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  jest
    .mocked(useSharedNowMs)
    .mockImplementation(() =>
      React.useSyncExternalStore(subscribe, () => nowMs),
    );
  jest.spyOn(Date, 'now').mockImplementation(() => nowMs);
  return (nextMs: number) =>
    act(() => {
      nowMs = nextMs;
      listeners.forEach((listener) => listener());
    });
};
const givenSeries = (value: LiveIndexSeries) =>
  jest.mocked(useLiveIndexSeries).mockReturnValue(value);

const renderCard = (
  event: PredictEvent = LIVE_EVENT,
  handlers: { onPress?: jest.Mock; onOrder?: jest.Mock } = {},
) => {
  const view = render(
    <EventCardUpDown
      event={event}
      onPress={handlers.onPress ?? jest.fn()}
      onOrder={handlers.onOrder}
    />,
  );
  // The chart draws once it knows its width.
  const chart = screen.queryByTestId(TestIds.chart(event.id));
  if (chart) {
    act(() => {
      fireEvent(chart, 'layout', {
        nativeEvent: { layout: { width: 320, height: 72 } },
      });
    });
  }
  return view;
};

describe('EventCardUpDown', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useWindowRollover).mockReturnValue(false);
    jest.mocked(useLiveWindowAllowed).mockReturnValue(true);
    jest.mocked(useLiveWindowVisible).mockReturnValue(true);
    givenNow(OPENS_AT + 4 * 60 * 1000);
    givenSeries(series('live', '60512.84', ['60480.10', '60512.84']));
  });

  it('shows the coin, the window length, a green dot with the MM:SS timer, the chart and the pills', () => {
    renderCard();

    expect(screen.getByTestId(TestIds.title(ID))).toHaveTextContent(
      'BTC Up/Down - 15 min',
    );
    expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
      '11:00',
    );
    expect(screen.getByTestId(TestIds.chart(ID))).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.up(ID))).toHaveTextContent('Up · 64%');
    expect(screen.getByTestId(TestIds.down(ID))).toHaveTextContent(
      'Down · 37%',
    );
  });

  it('never writes "5 min" and shows no price label, no price line and no comment count', () => {
    renderCard();

    expect(screen.queryByText(/\b5 min/i)).toBeNull();
    expect(screen.queryByText('Current price')).toBeNull();
    expect(screen.queryByText(/Price to beat/)).toBeNull();
    expect(screen.queryByText(/\$60,512\.84/)).toBeNull();
    expect(screen.queryByLabelText(/comment/i)).toBeNull();
  });

  it('shows the localized volume in the footer, and no footer without one', () => {
    renderCard({ ...LIVE_EVENT, volume: '1000000' });
    expect(screen.getByTestId(TestIds.volume(ID))).toHaveTextContent(
      '$1M vol.',
    );

    screen.unmount();
    renderCard({ ...LIVE_EVENT, volume: undefined });
    expect(screen.queryByTestId(TestIds.volume(ID))).toBeNull();
  });

  it('opens the Event from the volume footer, like the rest of the card', () => {
    const onPress = jest.fn();
    renderCard({ ...LIVE_EVENT, volume: '1000000' }, { onPress });

    fireEvent.press(screen.getByTestId(TestIds.footer(ID)));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('lets the title wrap to two lines so the window length stays readable', () => {
    renderCard();

    expect(screen.getByTestId(TestIds.title(ID))).toHaveProp(
      'numberOfLines',
      2,
    );
  });

  describe('screen reader structure', () => {
    it('makes the title the card button with a stable label, and the card body touch only', () => {
      const onPress = jest.fn();
      renderCard(LIVE_EVENT, { onPress });

      const header = screen.getByTestId(TestIds.header(ID));
      expect(header).toHaveProp('accessibilityRole', 'button');
      expect(header).toHaveProp('accessibilityLabel', 'BTC Up/Down - 15 min');
      expect(
        screen.getByTestId(TestIds.content(LIVE_EVENT.venueId, ID)),
      ).toHaveProp('accessible', false);

      fireEvent.press(header);
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('hides the decorative coin initial from screen readers', () => {
      renderCard({ ...LIVE_EVENT, imageUrl: undefined });

      const initial = screen.getByText('B', { includeHiddenElements: true });
      expect(isHiddenFromAccessibility(initial)).toBe(true);
    });

    it('gives the chart its own label with the price against the target', () => {
      renderCard();

      expect(screen.getByTestId(TestIds.chart(ID))).toHaveProp(
        'accessibilityLabel',
        'Price $60,512.84, +$51.57 above target',
      );
    });

    it('labels the chart skeleton while the price loads', () => {
      givenSeries(series('loading'));

      renderCard();

      expect(screen.getByTestId(TestIds.chart(ID))).toHaveProp(
        'accessibilityLabel',
        'Loading price',
      );
    });
  });

  describe('target pill', () => {
    it('shows the dollar gap above the price to beat', () => {
      renderCard();

      expect(screen.getByTestId(TestIds.delta(ID))).toHaveTextContent(
        '+$51.57 above target',
      );
    });

    it('shows the dollar gap below the price to beat when the price falls under it', () => {
      givenSeries(series('live', '60400.00', ['60480.10', '60400.00']));

      renderCard();

      expect(screen.getByTestId(TestIds.delta(ID))).toHaveTextContent(
        '-$61.27 below target',
      );
    });

    it('shows "At target" when the price equals the price to beat', () => {
      givenSeries(series('live', '60461.27', ['60461.27']));

      renderCard();

      expect(screen.getByTestId(TestIds.delta(ID))).toHaveTextContent(
        'At target',
      );
    });
  });

  it('prices the Up and Down pills from the Market and opens the Order Flow for each', () => {
    const onOrder = jest.fn();
    renderCard(LIVE_EVENT, { onOrder });

    fireEvent.press(screen.getByTestId(TestIds.up(ID)));
    fireEvent.press(screen.getByTestId(TestIds.down(ID)));

    expect(onOrder).toHaveBeenNthCalledWith(
      1,
      LIVE_EVENT,
      LIVE_EVENT.markets[0],
      LIVE_EVENT.markets[0].outcomes[0],
    );
    expect(onOrder).toHaveBeenNthCalledWith(
      2,
      LIVE_EVENT,
      LIVE_EVENT.markets[0],
      LIVE_EVENT.markets[0].outcomes[1],
    );
  });

  it('opens the Event when the card body is pressed, not the Order Flow', () => {
    const onPress = jest.fn();
    const onOrder = jest.fn();
    renderCard(LIVE_EVENT, { onPress, onOrder });

    fireEvent.press(
      screen.getByTestId(TestIds.content(LIVE_EVENT.venueId, ID)),
    );

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onOrder).not.toHaveBeenCalled();
  });

  it('disables the pills when the Event has no order handler', () => {
    renderCard();

    expect(screen.getByTestId(TestIds.up(ID))).toBeDisabled();
  });

  describe('pills', () => {
    const withAskPrices = (up: string, down: string): PredictEvent => {
      const [market] = LIVE_EVENT.markets;
      return {
        ...LIVE_EVENT,
        markets: [
          {
            ...market,
            outcomes: [
              { ...market.outcomes[0], askPrice: up as PredictDecimal },
              { ...market.outcomes[1], askPrice: down as PredictDecimal },
            ],
          },
        ],
      };
    };

    it('writes ">99%" and "<1%" at the extremes of an open Market', () => {
      renderCard(withAskPrices('0.995', '0.004'));

      expect(screen.getByTestId(TestIds.up(ID))).toHaveTextContent('Up · >99%');
      expect(screen.getByTestId(TestIds.down(ID))).toHaveTextContent(
        'Down · <1%',
      );
    });

    it('shows a dash and disables a side with the empty-book Ask Price of 1', () => {
      renderCard(withAskPrices('1', '0.999'), { onOrder: jest.fn() });

      const up = screen.getByTestId(TestIds.up(ID));
      expect(up).toHaveTextContent('Up · —');
      expect(up).toBeDisabled();
      expect(up.props.accessibilityLabel).toContain('price unavailable');
      expect(screen.getByTestId(TestIds.down(ID))).toHaveTextContent(
        'Down · >99%',
      );
      expect(screen.getByTestId(TestIds.down(ID))).toBeEnabled();
    });

    it('names the sides in the app strings, not the Venue Outcome labels', () => {
      const [market] = LIVE_EVENT.markets;
      renderCard({
        ...LIVE_EVENT,
        markets: [
          {
            ...market,
            outcomes: [
              { ...market.outcomes[0], label: 'Yes' },
              { ...market.outcomes[1], label: 'No' },
            ],
          },
        ],
      });

      expect(screen.getByTestId(TestIds.up(ID))).toHaveTextContent('Up · 64%');
      expect(screen.getByTestId(TestIds.up(ID))).toHaveProp(
        'accessibilityLabel',
        `${LIVE_EVENT.title}, Up 64%`,
      );
      expect(screen.getByTestId(TestIds.down(ID))).toHaveTextContent(
        'Down · 37%',
      );
    });

    it('outlines Up in green and Down in red on transparent backgrounds', () => {
      renderCard(LIVE_EVENT, { onOrder: jest.fn() });

      expect(screen.getByTestId(TestIds.up(ID))).toHaveStyle({
        borderWidth: 1,
        borderColor: mockTheme.colors.success.muted,
        backgroundColor: 'transparent',
      });
      expect(screen.getByTestId(TestIds.down(ID))).toHaveStyle({
        borderWidth: 1,
        borderColor: mockTheme.colors.error.muted,
        backgroundColor: 'transparent',
      });
    });

    it('keeps the label on one line and reaches a 48pt touch target', () => {
      renderCard(LIVE_EVENT, { onOrder: jest.fn() });

      const up = screen.getByTestId(TestIds.up(ID));
      expect(up).toHaveProp('hitSlop', { top: 4, bottom: 4 });
      expect(screen.getByText('Up · 64%')).toHaveProp('numberOfLines', 1);
    });
  });

  describe('price to beat not set yet', () => {
    it('draws the line with a "Setting target price…" note and no target pill', () => {
      renderCard(TBD_EVENT);

      expect(screen.getByTestId(TestIds.chart(TBD_EVENT.id))).toBeOnTheScreen();
      expect(screen.queryByTestId(TestIds.delta(TBD_EVENT.id))).toBeNull();
      expect(
        screen.getByTestId(TestIds.caption(TBD_EVENT.id)),
      ).toHaveTextContent('Setting target price…');
    });
  });

  describe('chart end point', () => {
    it('ends the line at the newest tick, so the end dot and the gap agree on the side of the target', () => {
      // The last kept point is below the target (60,461.27); the newest
      // tick, not yet kept by the series, is above it.
      givenSeries({
        status: 'live',
        points: [point(0, '60400.00'), point(1, '60420.00')],
        errorCount: 0,
        latest: {
          average60s: '60512.84',
          observedAt: new Date(OPENS_AT + 90_000).toISOString(),
        } as NonNullable<LiveIndexSeries['latest']>,
      });

      renderCard();

      const targetY = screen.UNSAFE_getByType(Line).props.y1;
      const circles = screen.UNSAFE_getAllByType(Circle);
      const endDotY = circles[circles.length - 1].props.cy;
      expect(screen.getByTestId(TestIds.delta(ID))).toHaveTextContent(
        '+$51.57 above target',
      );
      expect(endDotY).toBeLessThan(targetY);
    });
  });

  describe('loading and stale', () => {
    it('shows a skeleton in place of the chart until the first frame arrives', () => {
      givenSeries(series('loading'));

      renderCard();

      expect(screen.getByTestId(TestIds.chartSkeleton(ID))).toBeOnTheScreen();
      expect(screen.queryByTestId(TestIds.delta(ID))).toBeNull();
    });

    it('draws the first frame at once, measured while the skeleton showed', () => {
      givenSeries(series('loading'));
      const view = renderCard();

      givenSeries(series('live', '60512.84', ['60480.10', '60512.84']));
      view.rerender(<EventCardUpDown event={LIVE_EVENT} onPress={jest.fn()} />);

      expect(screen.queryByTestId(TestIds.chartSkeleton(ID))).toBeNull();
      expect(screen.getByTestId(TestIds.delta(ID))).toBeOnTheScreen();
    });

    it.each(['stale', 'stopped'] as const)(
      'keeps the last data on a %s series and shows the timer',
      (status) => {
        givenSeries(series(status, '60512.84', ['60480.10', '60512.84']));

        renderCard();

        expect(screen.getByTestId(TestIds.delta(ID))).toBeOnTheScreen();
        expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
          '11:00',
        );
      },
    );

    it('greys the line, the end dot and the gap and drops the halo while the price is delayed', () => {
      givenSeries(series('stale', '60512.84', ['60480.10', '60512.84']));

      renderCard();

      expect(screen.UNSAFE_getByType(Path).props.stroke).toBe(
        mockTheme.colors.icon.alternative,
      );
      const circles = screen.UNSAFE_getAllByType(Circle);
      expect(circles).toHaveLength(1);
      expect(circles[0].props.fill).toBe(mockTheme.colors.icon.alternative);
    });

    it('draws the live end dot with its halo', () => {
      renderCard();

      expect(screen.UNSAFE_getAllByType(Circle)).toHaveLength(2);
      expect(screen.UNSAFE_getByType(Path).props.stroke).toBe(
        mockTheme.colors.success.default,
      );
    });

    it.each([
      ['idle', 'Live price paused'],
      ['stopped', 'Price delayed'],
    ] as const)(
      'explains an empty chart on an %s series instead of a blank space',
      (status, caption) => {
        givenSeries(series(status));

        renderCard();

        expect(screen.getByTestId(TestIds.caption(ID))).toHaveTextContent(
          caption,
        );
        expect(screen.getByTestId(TestIds.chart(ID))).toHaveProp(
          'accessibilityLabel',
          caption,
        );
      },
    );

    it('hides the chart drawing from screen readers', () => {
      renderCard();

      const { props } = screen.UNSAFE_getByType(Svg);
      expect(props.importantForAccessibility).toBe('no-hide-descendants');
      expect(props.accessibilityElementsHidden).toBe(true);
    });

    it('asks the live series for no watch when the device does not allow one', () => {
      jest.mocked(useLiveWindowAllowed).mockReturnValue(false);

      renderCard();

      expect(useLiveIndexSeries).toHaveBeenCalledWith('kalshi', ID, {
        enabled: false,
        opensAt: LIVE_EVENT.startsAt,
      });
    });

    it("passes the window's open time, so no live data just after a roll-over waits out the open grace", () => {
      renderCard();

      expect(useLiveIndexSeries).toHaveBeenLastCalledWith('kalshi', ID, {
        enabled: true,
        opensAt: LIVE_EVENT.startsAt,
      });
    });
  });

  describe('closing and closed', () => {
    it('keeps the pills live in the last 60 seconds and shows no CLOSING word', () => {
      givenNow(CLOSES_AT - 60_000);
      renderCard(LIVE_EVENT, { onOrder: jest.fn() });

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '01:00',
      );
      expect(screen.queryByText(/closing/i)).toBeNull();
      expect(screen.getByTestId(TestIds.up(ID))).toBeEnabled();
    });

    it('pads the timer to MM:SS', () => {
      givenNow(CLOSES_AT - 5_000);
      renderCard();

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '00:05',
      );
    });

    it('shows "Round ended", turns the pills off and starts the roll-over at the close, with no result of its own', () => {
      givenNow(CLOSES_AT + 1000);
      renderCard(LIVE_EVENT, { onOrder: jest.fn() });

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        'Round ended',
      );
      expect(screen.getByTestId(TestIds.statusDot(ID, 'closed'))).toBeTruthy();
      expect(screen.getByTestId(TestIds.up(ID))).toBeDisabled();
      expect(screen.getByTestId(TestIds.down(ID))).toBeDisabled();
      expect(screen.UNSAFE_getByType(Path).props.stroke).toBe(
        mockTheme.colors.icon.alternative,
      );
      expect(useWindowRollover).toHaveBeenLastCalledWith('kalshi', ID, true, {
        canRead: true,
      });
    });

    it('turns the pills off in the render that reaches the close, on a mounted card', () => {
      const onOrder = jest.fn();
      givenNow(CLOSES_AT - 1000);
      const view = renderCard(LIVE_EVENT, { onOrder });
      expect(screen.getByTestId(TestIds.up(ID))).toBeEnabled();

      givenNow(CLOSES_AT);
      view.rerender(
        <EventCardUpDown
          event={LIVE_EVENT}
          onPress={jest.fn()}
          onOrder={onOrder}
        />,
      );

      expect(screen.getByTestId(TestIds.up(ID))).toBeDisabled();
      expect(screen.getByTestId(TestIds.down(ID))).toBeDisabled();
    });

    it('never opens the Order Flow for a tap after the close that comes before the next clock tick', () => {
      const onOrder = jest.fn();
      givenNow(CLOSES_AT - 500);
      renderCard(LIVE_EVENT, { onOrder });
      // The shared clock still says open; the wall clock has passed the close.
      jest.spyOn(Date, 'now').mockReturnValue(CLOSES_AT + 10);

      fireEvent.press(screen.getByTestId(TestIds.up(ID)));

      expect(onOrder).not.toHaveBeenCalled();
    });

    it('keeps the ended card in its slot and drops its index watch once the roll-over gives up', () => {
      givenNow(CLOSES_AT + 1000);
      jest.mocked(useWindowRollover).mockReturnValue(true);

      renderCard();

      expect(screen.getByTestId(TestIds.root('kalshi', ID))).toBeOnTheScreen();
      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        'Round ended',
      );
      expect(useLiveIndexSeries).toHaveBeenLastCalledWith('kalshi', ID, {
        enabled: false,
        opensAt: LIVE_EVENT.startsAt,
      });
    });

    it('stops all live work while the card is hidden (a hidden Explore tab or a scrolled-away block)', () => {
      jest.mocked(useLiveWindowVisible).mockReturnValue(false);

      renderCard(TBD_EVENT);

      expect(useLiveIndexSeries).toHaveBeenLastCalledWith(
        'kalshi',
        TBD_EVENT.id,
        expect.objectContaining({ enabled: false }),
      );
      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        TBD_EVENT.id,
        expect.objectContaining({ enabled: false }),
      );
      expect(useWindowRollover).toHaveBeenLastCalledWith(
        'kalshi',
        TBD_EVENT.id,
        false,
        { canRead: false },
      );
    });

    it('shows the next window in the same slot after the last one gave up', () => {
      // Gives up per card instance, like the real hook.
      jest
        .mocked(useWindowRollover)
        .mockImplementation((_venueId, _eventId, isClosed) => {
          const [hasGivenUp, setHasGivenUp] = React.useState(false);
          React.useEffect(() => {
            if (isClosed) setHasGivenUp(true);
          }, [isClosed]);
          return hasGivenUp;
        });
      const nextEvent: PredictEvent = {
        ...LIVE_EVENT,
        id: 'KXBTC15M-26NOV261830' as PredictEvent['id'],
        startsAt: new Date(CLOSES_AT).toISOString() as PredictTimestamp,
        closesAt: new Date(
          CLOSES_AT + 15 * 60_000,
        ).toISOString() as PredictTimestamp,
      };
      givenNow(CLOSES_AT + 1000);
      const view = renderCard();
      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        'Round ended',
      );

      view.rerender(<EventCardUpDown event={nextEvent} onPress={jest.fn()} />);

      expect(
        screen.getByTestId(TestIds.root('kalshi', nextEvent.id)),
      ).toBeOnTheScreen();
      expect(
        screen.getByTestId(TestIds.countdown(nextEvent.id)),
      ).toHaveTextContent('14:59');
    });

    it('does not start the roll-over while the window is open', () => {
      renderCard();

      expect(useWindowRollover).toHaveBeenLastCalledWith('kalshi', ID, false, {
        canRead: true,
      });
    });
  });
  describe('status line', () => {
    it.each([
      ['live', 'live', CLOSES_AT - 11 * 60_000, 'Live, 11 minutes left'],
      [
        'stale',
        'stale',
        CLOSES_AT - 11 * 60_000,
        'Price delayed, 11 minutes left',
      ],
      ['live', 'live', CLOSES_AT - 90_000, 'Live, 1 minute left'],
      [
        'closing',
        'live',
        CLOSES_AT - 42_000,
        'Closing, less than 1 minute left',
      ],
      [
        'closingStale',
        'stale',
        CLOSES_AT - 42_000,
        'Closing, price delayed, less than 1 minute left',
      ],
      ['paused', 'idle', CLOSES_AT - 11 * 60_000, 'Paused, 11 minutes left'],
      ['closed', 'live', CLOSES_AT + 1000, 'Round ended'],
    ] as const)(
      'shows the %s phase and names it and the time left for a screen reader',
      (phase, status, nowMs, label) => {
        givenNow(nowMs);
        givenSeries(series(status, '60512.84', ['60480.10', '60512.84']));

        renderCard();

        const line = screen.getByTestId(TestIds.status(ID));
        expect(line).toHaveProp('accessibilityLabel', label);
        // Its own screen-reader stop, outside the card's button.
        expect(line).toHaveProp('accessible', true);
        expect(
          screen.getByTestId(TestIds.statusDot(ID, phase)),
        ).toBeOnTheScreen();
      },
    );

    it('keeps the label the same while the visible timer ticks within a minute', () => {
      const tick = givenTickingClock(CLOSES_AT - 11 * 60_000 + 30_000);
      renderCard();
      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '10:30',
      );
      const label = screen.getByTestId(TestIds.status(ID)).props
        .accessibilityLabel;

      tick(CLOSES_AT - 11 * 60_000 + 1000);

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '10:59',
      );
      expect(screen.getByTestId(TestIds.status(ID))).toHaveProp(
        'accessibilityLabel',
        label,
      );
    });

    it('turns red at exactly 60 seconds left and not one second before, on a mounted card', () => {
      const tick = givenTickingClock(CLOSES_AT - 61_000);
      renderCard();
      expect(screen.getByTestId(TestIds.statusDot(ID, 'live'))).toBeTruthy();

      tick(CLOSES_AT - 60_000);

      expect(
        screen.getByTestId(TestIds.statusDot(ID, 'closing')),
      ).toBeOnTheScreen();
      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '01:00',
      );
    });

    it('keeps the timer digits a fixed width', () => {
      renderCard();

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveStyle({
        fontVariant: ['tabular-nums'],
      });
    });

    it.each(['stale', 'closingStale'] as const)(
      'draws the %s dot as an outlined ring',
      (phase) => {
        givenNow(
          phase === 'stale' ? CLOSES_AT - 11 * 60_000 : CLOSES_AT - 42_000,
        );
        givenSeries(series('stale', '60512.84', ['60480.10', '60512.84']));

        renderCard();

        expect(screen.getByTestId(TestIds.statusDot(ID, phase))).toHaveStyle({
          width: 8,
          height: 8,
          borderWidth: 2,
          backgroundColor: 'transparent',
        });
      },
    );

    it('draws a filled dot while the price is live', () => {
      renderCard();

      expect(screen.getByTestId(TestIds.statusDot(ID, 'live'))).not.toHaveStyle(
        { backgroundColor: 'transparent' },
      );
      expect(screen.getByTestId(TestIds.statusDot(ID, 'live'))).toHaveStyle({
        width: 6,
        height: 6,
      });
    });
  });

  describe('hand-over to a window whose price to beat is not set yet', () => {
    const NEXT_ID = 'KXBTC15M-26NOV261830' as PredictEvent['id'];
    const NEXT_OPENS_AT = CLOSES_AT;
    const [liveMarket] = LIVE_EVENT.markets;
    const unpriced = (outcome: PredictOutcome): PredictOutcome => ({
      ...outcome,
      bidPrice: undefined,
      askPrice: undefined,
    });
    const nextWindow = (priced: boolean): PredictEvent => ({
      ...LIVE_EVENT,
      id: NEXT_ID,
      startsAt: new Date(NEXT_OPENS_AT).toISOString() as PredictTimestamp,
      closesAt: new Date(
        NEXT_OPENS_AT + 15 * 60_000,
      ).toISOString() as PredictTimestamp,
      markets: [
        {
          ...liveMarket,
          outcomes: priced
            ? liveMarket.outcomes
            : [
                unpriced(liveMarket.outcomes[0]),
                unpriced(liveMarket.outcomes[1]),
              ],
        },
      ],
      window: LIVE_EVENT.window && {
        ...LIVE_EVENT.window,
        priceToBeat: priced ? LIVE_EVENT.window.priceToBeat : null,
      },
    });
    const lineStroke = () => screen.UNSAFE_getByType(Path).props.stroke;

    beforeEach(() => {
      givenNow(NEXT_OPENS_AT + 15_000);
    });

    it('reads the Feed for the price to beat, with a grey line, no target pill and pills without odds', () => {
      renderCard(nextWindow(false), { onOrder: jest.fn() });

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        NEXT_ID,
        {
          opensAt: new Date(NEXT_OPENS_AT).toISOString(),
          closesAt: new Date(NEXT_OPENS_AT + 15 * 60_000).toISOString(),
          enabled: true,
        },
      );
      expect(screen.queryByTestId(TestIds.delta(NEXT_ID))).toBeNull();
      expect(lineStroke()).toBe(mockTheme.colors.icon.alternative);
      expect(screen.getByTestId(TestIds.up(NEXT_ID))).toHaveTextContent(
        'Up · —',
      );
      // No ask price means no buy quote: the pill cannot open an order.
      expect(screen.getByTestId(TestIds.up(NEXT_ID))).toBeDisabled();
    });

    it('shows the target pill, the line colour and the odds once the Feed read brings them, and stops reading', () => {
      const onOrder = jest.fn();
      const view = renderCard(nextWindow(false), { onOrder });

      view.rerender(
        <EventCardUpDown
          event={nextWindow(true)}
          onPress={jest.fn()}
          onOrder={onOrder}
        />,
      );

      expect(screen.getByTestId(TestIds.delta(NEXT_ID))).toHaveTextContent(
        '+$51.57 above target',
      );
      expect(lineStroke()).toBe(mockTheme.colors.success.default);
      expect(screen.getByTestId(TestIds.up(NEXT_ID))).toHaveTextContent(
        'Up · 64%',
      );
      expect(screen.getByTestId(TestIds.up(NEXT_ID))).toBeEnabled();
      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        NEXT_ID,
        expect.objectContaining({ enabled: false }),
      );
    });

    it('does not read the Feed when the device does not allow live reads', () => {
      jest.mocked(useLiveWindowAllowed).mockReturnValue(false);

      renderCard(nextWindow(false));

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        NEXT_ID,
        expect.objectContaining({ enabled: false }),
      );
    });

    it('does not read the Feed once the window has closed', () => {
      givenNow(NEXT_OPENS_AT + 16 * 60_000);

      renderCard(nextWindow(false));

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        NEXT_ID,
        expect.objectContaining({ enabled: false }),
      );
    });
  });

  describe('the hand-over before the Venue opens the Market', () => {
    // A real hand-over read (Kalshi DEMO): the new window has opened, its
    // Market is still `initialized`, with no price to beat, no odds and no
    // volume. The Venue opens it some seconds later.
    const [HANDED_OVER] = parsePredictFeed(cryptoUpDownInitializedFeed).events;
    const HANDED_OVER_ID = HANDED_OVER.id;
    const HANDED_OVER_OPENS_AT = Date.parse(HANDED_OVER.startsAt as string);
    const [initializedMarket] = HANDED_OVER.markets;
    // The next read of the same Feed: the Market is `active` and priced.
    const opened = (priceToBeat: string | null): PredictEvent => ({
      ...HANDED_OVER,
      markets: [
        {
          ...initializedMarket,
          status: 'active',
          outcomes: [
            {
              ...initializedMarket.outcomes[0],
              askPrice: '0.56' as PredictDecimal,
            },
            {
              ...initializedMarket.outcomes[1],
              askPrice: '0.54' as PredictDecimal,
            },
          ],
        },
      ],
      window: HANDED_OVER.window && { ...HANDED_OVER.window, priceToBeat },
    });
    const priced = (status: PredictEvent['markets'][number]['status']) => {
      const event = opened('58960.16');
      return {
        ...event,
        markets: [{ ...event.markets[0], status }],
      };
    };

    beforeEach(() => {
      givenNow(HANDED_OVER_OPENS_AT + 5_000);
    });

    it('keeps the window open and reads the Feed again while the Market is initialized', () => {
      expect(initializedMarket.status).toBe('initialized');
      expect(HANDED_OVER.window?.priceToBeat).toBeNull();

      renderCard(HANDED_OVER, { onOrder: jest.fn() });

      expect(
        screen.getByTestId(TestIds.countdown(HANDED_OVER_ID)),
      ).toHaveTextContent('14:55');
      expect(useWindowRollover).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        false,
        { canRead: true },
      );
      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        {
          opensAt: HANDED_OVER.startsAt,
          closesAt: HANDED_OVER.closesAt,
          enabled: true,
        },
      );
      expect(screen.getByTestId(TestIds.up(HANDED_OVER_ID))).toBeDisabled();
    });

    it('keeps reading while the price to beat is set but the Market is still initialized', () => {
      renderCard(priced('initialized'), { onOrder: jest.fn() });

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        expect.objectContaining({ enabled: true }),
      );
      expect(screen.getByTestId(TestIds.up(HANDED_OVER_ID))).toBeDisabled();
    });

    it('keeps reading while the Market is active but the price to beat is not set', () => {
      renderCard(opened(null), { onOrder: jest.fn() });

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        expect.objectContaining({ enabled: true }),
      );
    });

    it('stops reading and turns the pills on once the Market is active with a price to beat', () => {
      const onOrder = jest.fn();
      const view = renderCard(HANDED_OVER, { onOrder });

      view.rerender(
        <EventCardUpDown
          event={priced('active')}
          onPress={jest.fn()}
          onOrder={onOrder}
        />,
      );

      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        expect.objectContaining({ enabled: false }),
      );
      expect(screen.getByTestId(TestIds.up(HANDED_OVER_ID))).toBeEnabled();
    });
  });
});
