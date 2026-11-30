import '../../../../../../tests/component-view/mocks';
import {
  makePredictNextPosition,
  mockPredictNextMessenger,
} from '../../../../../../tests/component-view/fixtures/predictNext';
import { renderPredictEventScreen } from '../../../../../../tests/component-view/renderers/predictNext';
import Engine from '../../../../../core/Engine';
import { fireEvent, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import type NetInfoMock from '../../../../../__mocks__/@react-native-community/netinfo';
import cryptoUpDownDeterminedEvent from '../../contracts/v1/fixtures/crypto-up-down-determined-event.json';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import cryptoUpDownPriceTbdFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-price-tbd.json';
import cryptoUpDownSettledEvent from '../../contracts/v1/fixtures/crypto-up-down-settled-event.json';
import {
  parsePredictEvent,
  parsePredictFeed,
} from '../../contracts/v1/marketData';
import { MarketStandardCardTestIds } from '../../events/markets/MarketStandardCard.testIds';
import type {
  PredictEntityId,
  PredictEvent,
  PredictMarket,
  PredictVenueId,
} from '../../types';
import { PredictOrderFlowTestIds } from '../PredictOrderFlow/internal/PredictOrderFlow.testIds';
import { EventMarketListTestIds } from './internal/EventMarketList.testIds';
import { PredictMarketHistoryTestIds } from './internal/PredictMarketHistory.testIds';
import { WindowSettlementSheetTestIds } from './internal/WindowSettlementSheet.testIds';
import { PredictEventScreenTestIds } from './PredictEventScreen.testIds';

const netInfoMock = NetInfo as unknown as typeof NetInfoMock;
const messengerCall = Engine.controllerMessenger.call as unknown as jest.Mock;
const venueId = 'kalshi' as PredictVenueId;

const UP_DOWN_ENABLED = {
  predictConfig: {
    enabled: true,
    venues: {
      polymarket: { enabled: false },
      kalshi: { enabled: true, cryptoUpDown: { enabled: true } },
    },
    venueSelection: { enabled: false },
  },
};

const [liveEvent] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const [priceTbdEvent] = parsePredictFeed(cryptoUpDownPriceTbdFeed).events;
const determinedEvent = parsePredictEvent(cryptoUpDownDeterminedEvent);
const settledEvent = parsePredictEvent(cryptoUpDownSettledEvent);

const marketId = (event: PredictEvent) => event.markets[0].id;

/** The same Event with its only Market in another state. */
const withMarket = (
  event: PredictEvent,
  overrides: Partial<PredictMarket>,
): PredictEvent => ({
  ...event,
  markets: [{ ...event.markets[0], ...overrides }],
});

const historyFor = (id: string, range?: string) => ({
  venueId,
  marketId: id,
  range: range ?? 'ALL',
  observedAt: '2026-11-26T23:10:00.000Z',
  points: [
    {
      timestamp: '2026-11-26T23:01:00.000Z',
      yesPrice: '0.50',
      noPrice: '0.50',
    },
    {
      timestamp: '2026-11-26T23:05:00.000Z',
      yesPrice: '0.60',
      noPrice: '0.40',
    },
  ],
});

const serveEvent = (event: PredictEvent, positions: unknown[] = []) =>
  mockPredictNextMessenger(
    (action: string, _venueId: string, id: string, range?: string) => {
      if (action === 'PredictMarketDataService:getEvent') {
        return Promise.resolve(event);
      }
      if (action === 'PredictMarketDataService:getMarketHistory') {
        return Promise.resolve(historyFor(id, range));
      }
      if (action === 'PredictPortfolioService:getPositions') {
        return Promise.resolve({ venueId, positions });
      }
      return Promise.resolve(undefined);
    },
  );

const renderEvent = (event: PredictEvent, flags: Record<string, unknown>) =>
  renderPredictEventScreen(
    { venueId, eventId: event.id as PredictEntityId, titleSnapshot: '' },
    { remoteFeatureFlags: flags },
  );

const upContext = (event: PredictEvent, marketLabels?: string[]) => ({
  eventId: event.id,
  eventTitle: event.title,
  marketQuestion: event.markets[0].question,
  outcomeId: event.markets[0].outcomes[0].id,
  outcomeLabel: 'Up',
  ...(marketLabels ? { marketLabels } : {}),
});

/** An Up (yes) Position on the Event's Market. */
const upPosition = (
  event: PredictEvent,
  overrides: Record<string, unknown> = {},
) =>
  makePredictNextPosition({
    marketId: marketId(event),
    side: 'yes',
    shares: '20.00',
    averagePrice: '0.64',
    costBasis: '12.80',
    currentValue: '13.00',
    unrealizedPnl: '0.20',
    unrealizedPnlPercent: '1.56',
    context: upContext(event),
    ...overrides,
  });

const openPositionsTab = async (
  view: ReturnType<typeof renderPredictEventScreen>,
) => {
  await view.findByTestId(EventMarketListTestIds.POSITIONS_TAB);
  fireEvent.press(view.getByTestId(EventMarketListTestIds.POSITIONS_TAB));
};

describe('PredictEventScreen for an Up/Down window', () => {
  beforeEach(() => {
    messengerCall.mockReset();
    jest.clearAllMocks();
    netInfoMock.__setMockNetInfo({ type: 'wifi', isInternetReachable: true });
  });

  afterEach(() => {
    netInfoMock.__resetMockNetInfo();
  });

  describe('header', () => {
    it("shows the window's end time with its date, in place of the category", async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);

      const end = await view.findByTestId(PredictEventScreenTestIds.WINDOW_END);

      expect(end).toHaveTextContent(
        /^November 26(,| at) \d{1,2}:15\s?(AM|PM)$/u,
      );
      expect(
        view.queryByTestId(PredictEventScreenTestIds.CATEGORY),
      ).not.toBeOnTheScreen();
      expect(view.queryByText('crypto')).not.toBeOnTheScreen();
      expect(
        view.getByTestId(PredictEventScreenTestIds.TITLE),
      ).toHaveTextContent('Bitcoin up or down');
    });

    it('keeps the category when the close time does not read as a date', async () => {
      const broken = {
        ...liveEvent,
        closesAt: 'soon',
      } as unknown as PredictEvent;
      serveEvent(broken);
      const view = renderEvent(broken, UP_DOWN_ENABLED);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.CATEGORY),
      ).toHaveTextContent('crypto');
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_END),
      ).not.toBeOnTheScreen();
    });

    it('keeps the category and no end time when the Up/Down flag is off', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, {});

      expect(
        await view.findByTestId(PredictEventScreenTestIds.CATEGORY),
      ).toHaveTextContent('crypto');
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_END),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictEventScreenTestIds.WINDOW_INFO_BUTTON),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT),
      ).not.toBeOnTheScreen();
    });

    it('explains how the window settles from the (i) button', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);

      fireEvent.press(
        await view.findByTestId(PredictEventScreenTestIds.WINDOW_INFO_BUTTON),
      );

      expect(
        await view.findByTestId(WindowSettlementSheetTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(WindowSettlementSheetTestIds.DESCRIPTION),
      ).toHaveTextContent(
        /^This market settles on the average BTC price over the last 60 seconds before it closes, as reported by the CF Benchmarks BRTI index\./u,
      );
    });
  });

  describe('price to beat', () => {
    it("shows the window's price with its own decimals", async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE),
      ).toHaveTextContent('$60,461.27');
      expect(view.getByText('Price to beat')).toBeOnTheScreen();
    });

    it('shows -- while Kalshi has not set the price', async () => {
      serveEvent(priceTbdEvent);
      const view = renderEvent(priceTbdEvent, UP_DOWN_ENABLED);

      expect(
        await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT_VALUE),
      ).toHaveTextContent('--');
      expect(view.getByText('Price to beat')).toBeOnTheScreen();
    });
  });

  describe('market history', () => {
    it('does not chart the Market and offers no range', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);
      await view.findByTestId(PredictEventScreenTestIds.PRICE_TO_BEAT);

      expect(
        view.queryByTestId(PredictMarketHistoryTestIds.VIEW),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(PredictMarketHistoryTestIds.range('ALL')),
      ).not.toBeOnTheScreen();
      expect(
        messengerCall.mock.calls.some(
          ([action]) => action === 'PredictMarketDataService:getMarketHistory',
        ),
      ).toBe(false);
    });

    it('charts the Market of a standard Event as before', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, {});

      expect(
        await view.findByTestId(PredictMarketHistoryTestIds.CHART),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictMarketHistoryTestIds.range('ALL')),
      ).toBeOnTheScreen();
    });
  });

  describe('outcomes', () => {
    it('names the sides Up and Down under the Market question', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);
      const id = marketId(liveEvent);

      const card = await view.findByTestId(MarketStandardCardTestIds.card(id));

      expect(card).toHaveTextContent(
        /^BTC price up in next 15 mins\?Up64¢Down37¢$/u,
      );
    });

    it('keeps the price format of the default card and opens the Order flow for Down', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);
      const id = marketId(liveEvent);

      const down = await view.findByTestId(
        MarketStandardCardTestIds.noButton(id),
      );
      expect(down).toHaveTextContent('37¢');
      expect(down.props.accessibilityLabel).toContain('Down');
      fireEvent.press(down);

      expect(
        await view.findByTestId(PredictOrderFlowTestIds.SHEET),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(PredictOrderFlowTestIds.OUTCOME_LABEL),
      ).toHaveTextContent(/^Down\b/u);
    });

    it('keeps Yes and No on a standard Event', async () => {
      serveEvent(liveEvent);
      const view = renderEvent(liveEvent, {});
      const id = marketId(liveEvent);

      const card = await view.findByTestId(MarketStandardCardTestIds.card(id));

      expect(card).toHaveTextContent(/^UpYes64¢No37¢$/u);
    });
  });

  describe('Positions', () => {
    it('titles an open Position by its side and offers Buy more and Cash Out while trading', async () => {
      serveEvent(liveEvent, [upPosition(liveEvent)]);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);
      await openPositionsTab(view);
      const id = marketId(liveEvent);

      const row = await view.findByTestId(
        EventMarketListTestIds.positionRow(id, 'yes'),
      );

      expect(row).toHaveTextContent(/^Up64% to win/u);
      expect(
        view.getByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).toBeOnTheScreen();
      expect(
        view.getByTestId(EventMarketListTestIds.positionBuy(id, 'yes')),
      ).toBeOnTheScreen();
    });

    it('writes the window of a Position whose entry carries marketLabels', async () => {
      const labelled = upPosition(liveEvent, {
        context: upContext(liveEvent, ['6:00–6:15 PM ET']),
      });
      serveEvent(liveEvent, [labelled]);
      const view = renderEvent(liveEvent, UP_DOWN_ENABLED);
      await openPositionsTab(view);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionRow(marketId(liveEvent), 'yes'),
        ),
      ).toHaveTextContent(/^Up · 6:00–6:15 PM ET64% to win/u);
    });

    it('hides Cash Out and disables Buy more once the Market stopped trading', async () => {
      const closed = withMarket(liveEvent, { status: 'closed' });
      serveEvent(closed, [upPosition(closed)]);
      const view = renderEvent(closed, UP_DOWN_ENABLED);
      await openPositionsTab(view);
      const id = marketId(closed);

      const buy = await view.findByTestId(
        EventMarketListTestIds.positionBuy(id, 'yes'),
      );

      expect(buy.props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );
      expect(
        view.queryByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('keeps Cash Out on a closed Market of a standard Event', async () => {
      const closed = withMarket(liveEvent, { status: 'closed' });
      serveEvent(closed, [upPosition(closed)]);
      const view = renderEvent(closed, {});
      await openPositionsTab(view);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionCashOut(marketId(closed), 'yes'),
        ),
      ).toBeOnTheScreen();
    });

    it('shows a lost Position as "Lost" with what it cost, and no buttons', async () => {
      const lost = upPosition(settledEvent, {
        status: 'settled',
        currentValue: '0.00',
        unrealizedPnl: '-12.80',
        unrealizedPnlPercent: '-100.00',
      });
      serveEvent(settledEvent, [lost]);
      const view = renderEvent(settledEvent, UP_DOWN_ENABLED);
      await openPositionsTab(view);
      const id = marketId(settledEvent);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(id, 'yes'),
        ),
      ).toHaveTextContent('Lost $12.80');
      expect(
        view.queryByTestId(EventMarketListTestIds.positionBuy(id, 'yes')),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(EventMarketListTestIds.positionCashOut(id, 'yes')),
      ).not.toBeOnTheScreen();
      expect(
        view.queryByTestId(EventMarketListTestIds.positionChance(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('shows a winning Position as "Won" with what it paid', async () => {
      const won = upPosition(settledEvent, {
        side: 'no',
        status: 'claimable',
        currentValue: '20.00',
        unrealizedPnl: '7.20',
        unrealizedPnlPercent: '56.25',
        context: { ...upContext(settledEvent), outcomeLabel: 'Down' },
      });
      serveEvent(settledEvent, [won]);
      const view = renderEvent(settledEvent, UP_DOWN_ENABLED);
      await openPositionsTab(view);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(marketId(settledEvent), 'no'),
        ),
      ).toHaveTextContent('Won $20.00');
    });

    describe('Won or Lost', () => {
      /** The settled Event's result is "no": Down won. */
      const downPosition = (overrides: Record<string, unknown>) =>
        upPosition(settledEvent, {
          side: 'no',
          status: 'settled',
          context: { ...upContext(settledEvent), outcomeLabel: 'Down' },
          ...overrides,
        });

      const resultText = async (
        event: PredictEvent,
        position: unknown,
        side: 'yes' | 'no',
      ) => {
        serveEvent(event, [position]);
        const view = renderEvent(event, UP_DOWN_ENABLED);
        await openPositionsTab(view);
        return view.findByTestId(
          EventMarketListTestIds.positionResult(marketId(event), side),
        );
      };

      it('shows "Won" for a winner whose PnL is zero because of the entry fee', async () => {
        const winner = downPosition({
          costBasis: '1.00',
          currentValue: '1.00',
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('shows "Won" for a winner whose PnL is below zero', async () => {
        const winner = downPosition({
          costBasis: '1.01',
          currentValue: '1.00',
          unrealizedPnl: '-0.01',
          unrealizedPnlPercent: '-0.99',
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('shows "Lost" with the cost when the Position has a cost but no value', async () => {
        const loser = upPosition(settledEvent, {
          status: 'settled',
          costBasis: '12.80',
          currentValue: undefined,
          unrealizedPnl: undefined,
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, loser, 'yes')).toHaveTextContent(
          'Lost $12.80',
        );
      });

      it('names the winning side for a winner that has no value', async () => {
        const winner = downPosition({
          costBasis: '12.80',
          currentValue: undefined,
          unrealizedPnl: undefined,
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(settledEvent, winner, 'no')).toHaveTextContent(
          'Down won',
        );
      });

      it('reads a payout above zero as a win when the Market has no result', async () => {
        const noResult = withMarket(settledEvent, { result: undefined });
        const winner = upPosition(noResult, {
          side: 'no',
          status: 'settled',
          costBasis: '1.00',
          currentValue: '1.00',
          unrealizedPnl: '0.00',
          unrealizedPnlPercent: undefined,
        });

        expect(await resultText(noResult, winner, 'no')).toHaveTextContent(
          'Won $1.00',
        );
      });

      it('reads a payout of zero as a loss when the Market has no result', async () => {
        const noResult = withMarket(settledEvent, { result: undefined });
        const loser = upPosition(noResult, {
          status: 'settled',
          costBasis: '12.80',
          currentValue: '0.00',
          unrealizedPnl: '-12.80',
        });

        expect(await resultText(noResult, loser, 'yes')).toHaveTextContent(
          'Lost $12.80',
        );
      });
    });

    it('says which side won from the Market result when the Position has no cost or value', async () => {
      const bare = upPosition(determinedEvent, {
        status: 'settled',
        costBasis: undefined,
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
      });
      serveEvent(determinedEvent, [bare]);
      const view = renderEvent(determinedEvent, UP_DOWN_ENABLED);
      await openPositionsTab(view);

      expect(
        await view.findByTestId(
          EventMarketListTestIds.positionResult(
            marketId(determinedEvent),
            'yes',
          ),
        ),
      ).toHaveTextContent('Down won');
    });

    it('shows no line for a resolved Position with neither cost and value nor a result', async () => {
      const unknown = withMarket(settledEvent, { result: undefined });
      const bare = upPosition(unknown, {
        status: 'settled',
        costBasis: undefined,
        currentValue: undefined,
        unrealizedPnl: undefined,
        unrealizedPnlPercent: undefined,
      });
      serveEvent(unknown, [bare]);
      const view = renderEvent(unknown, UP_DOWN_ENABLED);
      await openPositionsTab(view);
      const id = marketId(unknown);

      await view.findByTestId(EventMarketListTestIds.positionRow(id, 'yes'));

      expect(
        view.queryByTestId(EventMarketListTestIds.positionResult(id, 'yes')),
      ).not.toBeOnTheScreen();
    });

    it('lists no resolved Position on a standard Event', async () => {
      const lost = upPosition(settledEvent, {
        status: 'settled',
        currentValue: '0.00',
        unrealizedPnl: '-12.80',
      });
      serveEvent(settledEvent, [lost]);
      const view = renderEvent(settledEvent, {});

      await view.findByTestId(
        MarketStandardCardTestIds.card(marketId(settledEvent)),
      );
      await waitFor(() =>
        expect(
          messengerCall.mock.calls.some(
            ([action]) => action === 'PredictPortfolioService:getPositions',
          ),
        ).toBe(true),
      );

      expect(
        view.queryByTestId(EventMarketListTestIds.POSITIONS_TAB),
      ).not.toBeOnTheScreen();
    });
  });
});
