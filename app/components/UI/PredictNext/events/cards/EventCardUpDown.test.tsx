import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Path } from 'react-native-svg';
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

const givenNow = (nowMs: number) =>
  jest.mocked(useSharedNowMs).mockReturnValue(nowMs);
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
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(useWindowRollover).mockReturnValue(false);
    jest.mocked(useLiveWindowAllowed).mockReturnValue(true);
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

  it('shows the volume in the footer, and no footer without one', () => {
    renderCard({ ...LIVE_EVENT, volume: '1000000' });
    expect(screen.getByTestId(TestIds.volume(ID))).toHaveTextContent('$1M Vol');

    screen.unmount();
    renderCard({ ...LIVE_EVENT, volume: undefined });
    expect(screen.queryByTestId(TestIds.volume(ID))).toBeNull();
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

  describe('price to beat not set yet', () => {
    it('draws the line with no target pill', () => {
      renderCard(TBD_EVENT);

      expect(screen.getByTestId(TestIds.chart(TBD_EVENT.id))).toBeOnTheScreen();
      expect(screen.queryByTestId(TestIds.delta(TBD_EVENT.id))).toBeNull();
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

    it('turns the pills off and starts the roll-over at the close, with no result of its own', () => {
      givenNow(CLOSES_AT + 1000);
      renderCard(LIVE_EVENT, { onOrder: jest.fn() });

      expect(screen.getByTestId(TestIds.countdown(ID))).toHaveTextContent(
        '00:00',
      );
      expect(screen.getByTestId(TestIds.up(ID))).toBeDisabled();
      expect(screen.getByTestId(TestIds.down(ID))).toBeDisabled();
      expect(useWindowRollover).toHaveBeenLastCalledWith('kalshi', ID, true);
    });

    it('hides the card and drops its index watch once the roll-over gives up', () => {
      givenNow(CLOSES_AT + 1000);
      jest.mocked(useWindowRollover).mockReturnValue(true);

      renderCard();

      expect(screen.queryByTestId(TestIds.root('kalshi', ID))).toBeNull();
      expect(useLiveIndexSeries).toHaveBeenLastCalledWith('kalshi', ID, {
        enabled: false,
        opensAt: LIVE_EVENT.startsAt,
      });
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
      expect(screen.queryByTestId(TestIds.root('kalshi', ID))).toBeNull();

      view.rerender(<EventCardUpDown event={nextEvent} onPress={jest.fn()} />);

      expect(
        screen.getByTestId(TestIds.root('kalshi', nextEvent.id)),
      ).toBeOnTheScreen();
    });

    it('does not start the roll-over while the window is open', () => {
      renderCard();

      expect(useWindowRollover).toHaveBeenLastCalledWith('kalshi', ID, false);
    });
  });
  describe('status line', () => {
    it.each([
      ['live', 'live', CLOSES_AT - 11 * 60_000, 'Live, 11:00 left'],
      ['stale', 'stale', CLOSES_AT - 11 * 60_000, 'Price delayed, 11:00 left'],
      ['closing', 'live', CLOSES_AT - 42_000, 'Closing, 00:42 left'],
    ] as const)(
      'names the %s phase and the time left for a screen reader',
      (phase, status, nowMs, label) => {
        givenNow(nowMs);
        givenSeries(series(status, '60512.84', ['60480.10', '60512.84']));

        renderCard();

        expect(screen.getByTestId(TestIds.status(ID))).toHaveProp(
          'accessibilityLabel',
          label,
        );
        // Part of the card's button, not a separate screen-reader stop.
        expect(screen.getByTestId(TestIds.status(ID))).not.toHaveProp(
          'accessible',
          true,
        );
        expect(
          screen.getByTestId(TestIds.statusDot(ID, phase)),
        ).toBeOnTheScreen();
      },
    );

    it('draws the dot as an outlined ring while the price is delayed', () => {
      givenSeries(series('stale', '60512.84', ['60480.10', '60512.84']));

      renderCard();

      expect(screen.getByTestId(TestIds.statusDot(ID, 'stale'))).toHaveStyle({
        borderWidth: 1,
        backgroundColor: 'transparent',
      });
    });

    it('draws a filled dot while the price is live', () => {
      renderCard();

      expect(screen.getByTestId(TestIds.statusDot(ID, 'live'))).not.toHaveStyle(
        { backgroundColor: 'transparent' },
      );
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
      );
      expect(usePriceToBeatRefresh).toHaveBeenLastCalledWith(
        'kalshi',
        HANDED_OVER_ID,
        { opensAt: HANDED_OVER.startsAt, enabled: true },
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
